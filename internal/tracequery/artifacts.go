package tracequery

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Artifact history is built solely from retained metadata. No file is opened
// during a query. An exact write link needs independent content evidence.
type Artifact struct {
	Revision       int      `json:"revision"`
	Revisions      int      `json:"revisions"`
	Path           string   `json:"path"`
	SHA256         string   `json:"sha256,omitempty"`
	PreviousSHA256 string   `json:"previousSha256,omitempty"`
	Size           *int64   `json:"size,omitempty"`
	Change         string   `json:"change"`
	RunID          string   `json:"runId"`
	EventID        int64    `json:"eventId"`
	Time           string   `json:"time"`
	Legacy         bool     `json:"legacy,omitempty"`
	Source         string   `json:"source"`
	StepID         string   `json:"stepId,omitempty"`
	StepType       string   `json:"stepType,omitempty"`
	Evidence       []int64  `json:"evidence,omitempty"`
	Related        []string `json:"related,omitempty"`
}
type ArtifactPage struct {
	SessionID       string     `json:"sessionId"`
	SnapshotThrough int64      `json:"snapshotThrough"`
	Entries         []Artifact `json:"entries"`
	Total           int        `json:"total"`
	Offset          int        `json:"offset"`
	NextOffset      int        `json:"nextOffset"`
	HasMore         bool       `json:"hasMore"`
	Confirmed       int        `json:"confirmed"`
	Removed         int        `json:"removed"`
}
type artifactManifest struct {
	SessionID   string     `json:"sessionId"`
	RunID       string     `json:"runId"`
	WorkspaceID string     `json:"workspaceId"`
	Basis       string     `json:"basis"`
	Files       []Artifact `json:"files"`
}

func validDigest(s string) bool {
	if len(s) != 64 {
		return false
	}
	_, err := hex.DecodeString(s)
	return err == nil
}
func digestText(s string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(s))) }

func outputPath(name, root, sid string) string {
	name = filepath.ToSlash(name)
	if root != "" && filepath.IsAbs(name) {
		prefix := strings.TrimSuffix(filepath.ToSlash(root), "/") + "/"
		if !strings.HasPrefix(name, prefix) {
			return ""
		}
		name = strings.TrimPrefix(name, prefix)
	}
	name = strings.TrimPrefix(name, "./")
	if !utf8.ValidString(name) || len(name) > 4096 || path.Clean(name) != name || strings.ContainsAny(name, "\\\x00") || !strings.HasPrefix(name, "outputs/"+sid+"/") {
		return ""
	}
	return name
}

// A legacy library-run can be surfaced only after the matching terminal
// boundary. Modern captures have their own journal position, committed together
// with the library record. Recovery scans are never backdated.
func (r *Reader) artifactHistory(ctx context.Context, wid, run string) ([]Artifact, error) {
	rows, err := r.db.QueryContext(ctx, `
 SELECT e.id,e.time,e.method,o.id,json_extract(o.data,'$.traceManifest')
 FROM events e JOIN objects o ON o.kind='library-run' AND o.id=json_extract(e.data,'$.runId')
 WHERE e.session=? AND e.id<=? AND e.method='artifact/manifest' AND e.direction='internal'
 AND json_extract(o.data,'$.sessionId')=e.session AND json_extract(o.data,'$.runId')=o.id
 AND json_extract(o.data,'$.artifactJournal')=1
 UNION ALL
 SELECT e.id,e.time,e.method,o.id,json_extract(o.data,'$.artifacts')
 FROM events e JOIN objects o ON o.kind='library-run' AND o.id=json_extract(e.data,'$.runId')
 WHERE e.session=? AND e.id<=? AND
 ((e.method='run/state' AND e.direction='internal' AND json_extract(e.data,'$.status') IN ('completed','succeeded','failed','interrupted','cancelled','canceled')) OR
 (e.method='kun/run.finished' AND e.direction='in'))
 AND coalesce(json_extract(o.data,'$.artifactJournal'),0)=0
 AND json_extract(o.data,'$.sessionId')=e.session AND json_extract(o.data,'$.runId')=o.id
 AND json_extract(o.data,'$.artifacts.basis')='changed_outputs_at_completion'
 ORDER BY 1 DESC LIMIT 20001`, r.SessionID, r.Through, r.SessionID, r.Through)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	seen := map[string]bool{}
	out := []Artifact{}
	size, count := 0, 0
	for rows.Next() {
		var id int64
		var at, method, rid string
		var raw []byte
		if err := rows.Scan(&id, &at, &method, &rid, &raw); err != nil {
			return nil, err
		}
		size += len(raw)
		count++
		if count > 20000 || size > 64<<20 || len(raw) > 8<<20 {
			return nil, ErrProjectionLimit
		}
		if rid == "" || seen[rid] || run != "" && rid != run {
			continue
		}
		var m artifactManifest
		if json.Unmarshal(raw, &m) != nil || m.SessionID != r.SessionID || m.RunID != rid || m.WorkspaceID != wid || m.Basis != "changed_outputs_at_completion" {
			continue
		}
		seen[rid] = true
		for _, v := range m.Files {
			if v.Path == "" || outputPath(v.Path, "", r.SessionID) != v.Path {
				continue
			}
			legacy := method != "artifact/manifest"
			if legacy {
				v.Change = "recorded"
			}
			switch v.Change {
			case "removed":
				if v.SHA256 != "" || !validDigest(v.PreviousSHA256) {
					continue
				}
			case "created", "updated", "recorded":
				if !validDigest(v.SHA256) {
					continue
				}
			default:
				continue
			}
			out = append(out, Artifact{Path: v.Path, SHA256: v.SHA256, PreviousSHA256: v.PreviousSHA256, Size: v.Size, Change: v.Change, RunID: rid, EventID: id, Time: at, Legacy: legacy, Source: "unknown"})
			if len(out) > 20000 {
				return nil, ErrProjectionLimit
			}
		}
	}
	return out, rows.Err()
}

type writeProof struct {
	step   string
	kind   string
	ids    []int64
	hashes []string
}

var addHeader = regexp.MustCompile(`^@@ -0,0 \+1(?:,([0-9]+))? @@(?: .*)?$`)

// Only an entire added file can be reconstructed from a patch without a
// baseline. Truncated hunks, context fragments and updates never prove bytes.
func addedFileHashes(diff string) []string {
	if diff == "" || strings.Contains(diff, "[preview truncated]") {
		return nil
	}
	hashes := []string{digestText(diff)} // Some emitters provide literal new file text.
	lines := strings.Split(strings.TrimSuffix(diff, "\n"), "\n")
	if len(lines) > 2 && strings.HasPrefix(lines[0], "--- ") && strings.HasPrefix(lines[1], "+++ ") {
		lines = lines[2:]
	}
	match := addHeader.FindStringSubmatch(lines[0])
	if match == nil {
		return hashes
	}
	n := 1
	if match[1] != "" {
		n, _ = strconv.Atoi(match[1])
	}
	lines = lines[1:]
	final := true
	if len(lines) > 0 && lines[len(lines)-1] == `\ No newline at end of file` {
		final = false
		lines = lines[:len(lines)-1]
	}
	if len(lines) != n {
		return nil
	}
	var text strings.Builder
	for i, line := range lines {
		if !strings.HasPrefix(line, "+") {
			return nil
		}
		text.WriteString(line[1:])
		if final || i < len(lines)-1 {
			text.WriteByte('\n')
		}
	}
	return []string{digestText(text.String())}
}

func (r *Reader) artifactWrites(ctx context.Context, root string, runs map[string]bool) (map[string][]writeProof, error) {
	proofs := map[string][]writeProof{}
	budget := 64 << 20
	for _, s := range r.steps {
		if !runs[s.RunID] || !s.StartObserved || !s.EndObserved || s.EvidenceTruncated || len(s.Issues) > 0 || len(s.Missing) > 0 || len(s.EventIDs) != 2 ||
			(s.Association != "observed" && s.Association != "reconstructed") ||
			(s.Status != "completed" && s.Status != "succeeded") ||
			(s.Type != "fileChange" && !(s.Type == "toolCall" && (s.Title == "write_file" || s.Title == "edit_file"))) {
			continue
		}
		data := map[string]any{}
		for _, id := range s.EventIDs {
			raw, ok, err := r.transcriptEvent(ctx, id, &budget)
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrProjectionLimit
			}
			if s.Type == "fileChange" {
				transcriptMerge(data, obj(obj(raw["params"])["item"]))
			} else {
				transcriptMerge(data, obj(raw["data"]))
			}
		}
		if hasError(data["error"]) || data["replay"] != nil || data["reusedFrom"] != nil || data["isError"] == true || data["success"] == false {
			continue
		}
		add := func(name, typ string, hashes ...string) {
			rel := outputPath(name, root, r.SessionID)
			if rel == "" {
				return
			}
			k := key(s.RunID, rel)
			proofs[k] = append(proofs[k], writeProof{s.ID, typ, s.EventIDs, hashes})
		}
		if s.Type == "fileChange" {
			changes, _ := data["changes"].([]any)
			for _, value := range changes {
				c := obj(value)
				kind := obj(c["kind"])
				op := first(str(kind["type"]), str(c["kind"]))
				if op == "delete" {
					continue
				}
				name := first(str(kind["move_path"]), str(kind["movePath"]), str(c["move_path"]), str(c["movePath"]), str(c["path"]))
				var hashes []string
				if sum := str(c["sha256"]); validDigest(sum) {
					hashes = []string{strings.ToLower(sum)}
				} else if op == "add" {
					hashes = addedFileHashes(first(str(c["diff"]), str(c["patch"])))
				}
				add(name, "fileChange", hashes...)
			}
		} else {
			fn := obj(obj(data["call"])["function"])
			if str(fn["name"]) != s.Title {
				continue
			}
			args := commandObject(fn["arguments"])
			var hashes []string
			if s.Title == "write_file" {
				if body, ok := args["content"].(string); ok {
					hashes = []string{digestText(body)}
				}
			} else if sum := str(commandObject(data["output"])["sha256"]); validDigest(sum) {
				hashes = []string{strings.ToLower(sum)}
			}
			add(str(args["path"]), s.Title, hashes...)
		}
	}
	return proofs, nil
}

func (r *Reader) Artifacts(ctx context.Context, wid, root string, a Args) (ArtifactPage, error) {
	page := ArtifactPage{SessionID: r.SessionID, SnapshotThrough: r.Through, Entries: []Artifact{}}
	if a.Type != "" && (a.Type != "path" || a.Query == "") || wid == "" || a.Offset < 0 || a.Limit < 0 || a.Limit > 50 {
		return page, errors.New("invalid artifact selectors")
	}
	if a.Limit == 0 {
		a.Limit = 40
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	history, err := r.artifactHistory(ctx, wid, a.RunID)
	if err != nil {
		return page, err
	}
	if len(history) == 0 {
		return page, nil
	}
	if err = r.load(ctx); err != nil {
		return page, err
	}
	runs := map[string]bool{}
	totals := map[string]int{}
	for i := len(history) - 1; i >= 0; i-- {
		v := &history[i]
		runs[v.RunID] = true
		totals[v.Path]++
		v.Revision = totals[v.Path]
	}
	writes, err := r.artifactWrites(ctx, root, runs)
	if err != nil {
		return page, err
	}
	needle := strings.ToLower(a.Query)
	for _, v := range history {
		v.Revisions = totals[v.Path]
		if a.Type == "path" && v.Path != a.Query || a.Type == "" && !strings.Contains(strings.ToLower(v.Path), needle) {
			continue
		}
		matches := 0
		related := false
		if v.Change != "removed" {
			for _, candidate := range writes[key(v.RunID, v.Path)] {
				if candidate.ids[1] >= v.EventID {
					continue
				}
				if a.StepID == candidate.step {
					related = true
					v.Related = appendUnique(v.Related, candidate.step)
				}
				if len(v.Related) < 8 {
					v.Related = appendUnique(v.Related, candidate.step)
				}
				for _, hash := range candidate.hashes {
					if hash == v.SHA256 {
						matches++
						v.StepID = candidate.step
						v.StepType = candidate.kind
						v.Evidence = candidate.ids
						break
					}
				}
			}
			if matches == 1 {
				v.Source = "verified"
				v.Related = nil
			} else {
				v.StepID = ""
				v.StepType = ""
				v.Evidence = nil
			}
		}
		if a.StepID != "" && v.StepID != a.StepID && (v.Source == "verified" || !related) {
			continue
		}
		if v.Source == "verified" {
			page.Confirmed++
		}
		if v.Change == "removed" {
			page.Removed++
		}
		if page.Total >= a.Offset && len(page.Entries) < a.Limit {
			page.Entries = append(page.Entries, v)
		}
		page.Total++
	}
	page.Offset = min(a.Offset, page.Total)
	page.NextOffset = page.Offset + len(page.Entries)
	page.HasMore = page.NextOffset < page.Total
	return page, nil
}
