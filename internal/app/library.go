package app

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/shengjuntu/rundesk/internal/resource"
	"github.com/shengjuntu/rundesk/internal/store"
)

const personalFileLimit int64 = 512 << 20

type PersonalFile struct {
	ID         string               `json:"id"`
	Owner      string               `json:"owner"`
	Name       string               `json:"name"`
	Size       int64                `json:"size"`
	SHA256     string               `json:"sha256"`
	Created    string               `json:"created"`
	Kind       string               `json:"kind"`
	SessionID  string               `json:"sessionId,omitempty"`
	RunID      string               `json:"runId,omitempty"`
	Deleted    bool                 `json:"deleted"`
	Storage    resource.Storage     `json:"storage"`
	Source     *resource.FileSource `json:"source,omitempty"`
	SnapshotAt string               `json:"snapshotAt,omitempty"`
}
type libraryLink struct {
	FileID      string `json:"fileId"`
	WorkspaceID string `json:"workspaceId"`
	Path        string `json:"path"`
	// Original links index a workspace-owned source; removing its personal
	// catalog entry must not revoke access to the independently owned source.
	Original bool `json:"original,omitempty"`
}
type libraryRun struct {
	TraceManifest   json.RawMessage      `json:"traceManifest,omitempty"`
	ArtifactJournal bool                 `json:"artifactJournal,omitempty"`
	Owner           string               `json:"owner"`
	SessionID       string               `json:"sessionId"`
	RunID           string               `json:"runId"`
	WorkspaceID     string               `json:"workspaceId,omitempty"`
	Before          map[string]string    `json:"before"`
	Artifacts       *RunArtifactManifest `json:"artifacts,omitempty"`
	Done            bool                 `json:"done"`
}

// This is historical evidence about changed output bytes, not a download
// capability. The run ID refers to that run's recorded execution binding.
type RunArtifactManifest struct {
	SessionID   string        `json:"sessionId"`
	RunID       string        `json:"runId"`
	WorkspaceID string        `json:"workspaceId"`
	Basis       string        `json:"basis"`
	Files       []RunArtifact `json:"files"`
}
type RunArtifact struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
}

func personalOwner(r *http.Request) string {
	if u := human(r); u != nil {
		return u.User.ID
	}
	if principal(r) != nil {
		return ""
	}
	return "administrator"
}
func libraryLinkID(wid, p string) string {
	s := sha256.Sum256([]byte(wid + "/" + p))
	return hex.EncodeToString(s[:])
}
func (m *Manager) personalFile(id string) (PersonalFile, error) {
	var f PersonalFile
	e := m.Store.Get("personal-file", id, &f)
	if e == nil && f.Storage == "" {
		f.Storage = resource.Managed // v0.52.0 records own their bytes.
	}
	return f, e
}
func (m *Manager) ownedFile(owner, id string) (PersonalFile, error) {
	f, e := m.personalFile(id)
	if errors.Is(e, sql.ErrNoRows) || (e == nil && (owner == "" || f.Owner != owner)) {
		return f, failure(404, "personal_file_not_found", "文件不存在")
	}
	if e != nil {
		return f, e
	}
	if f.Deleted {
		return f, failure(410, "personal_file_deleted", "文件已删除")
	}
	return f, nil
}
func (m *Manager) libraryPath(f PersonalFile) string {
	return filepath.Join(m.Data, "personal-files", f.Owner, f.ID)
}
func (m *Manager) PersonalFiles(owner, q string) ([]PersonalFile, error) {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	rows, e := m.Store.List("personal-file")
	out := []PersonalFile{}
	if e != nil {
		return out, e
	}
	q = strings.ToLower(q)
	for _, b := range rows {
		var f PersonalFile
		if e = json.Unmarshal(b, &f); e != nil {
			return out, e
		}
		if f.Owner == owner && !f.Deleted && strings.Contains(strings.ToLower(f.Name), q) {
			if f.Storage == "" {
				f.Storage = resource.Managed
			}
			out = append(out, f)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Created > out[j].Created })
	return out, nil
}
func cleanPersonalName(name string) string {
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"|?*`, r) {
			return '_'
		}
		return r
	}, name)
	if name == "" || name == "." || len(name) > 160 {
		return "file" + filepath.Ext(name)
	}
	return name
}
func (m *Manager) savePersonalLocked(owner, name, kind, sid, key string, src io.Reader) (PersonalFile, error) {
	var f PersonalFile
	if key != "" {
		var link libraryLink
		if e := m.Store.Get("library-capture", key, &link); e == nil {
			return m.personalFile(link.FileID)
		} else if !errors.Is(e, sql.ErrNoRows) {
			return f, e
		}
	}
	used, e := m.personalUsageLocked(owner)
	if e != nil {
		return f, e
	}
	f = PersonalFile{ID: store.ID(), Owner: owner, Name: cleanPersonalName(name), Created: store.Now(), Kind: kind, SessionID: sid, Storage: resource.Managed}
	dir := filepath.Dir(m.libraryPath(f))
	if e = os.MkdirAll(dir, 0700); e != nil {
		return f, e
	}
	out, e := os.OpenFile(m.libraryPath(f), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return f, e
	}
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(out, h), io.LimitReader(src, personalFileLimit+1))
	ce := out.Close()
	if e == nil {
		e = ce
	}
	if n > personalFileLimit || used+n > 10<<30 {
		e = failure(413, "personal_file_limit", "文件超过 512 MiB 或个人库超过 10 GiB")
	}
	if e != nil {
		os.Remove(m.libraryPath(f))
		return f, e
	}
	f.Size = n
	f.SHA256 = hex.EncodeToString(h.Sum(nil))
	records := []store.Record{{Kind: "personal-file", ID: f.ID, Value: f}}
	if key != "" {
		records = append(records, store.Record{Kind: "library-capture", ID: key, Value: libraryLink{FileID: f.ID}})
	}
	if e = m.Store.PutMany(records...); e != nil {
		os.Remove(m.libraryPath(f))
		return f, e
	}
	return f, e
}
func (m *Manager) saveUploaded(owner, wid, p, name string) (PersonalFile, error) {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	return m.savePersonalReferenceLocked(owner, name, "upload", "", "", "", resource.FileSource{WorkspaceID: wid, Path: p}, "")
}
func (m *Manager) AttachPersonal(owner, id, wid string) (map[string]any, error) {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	f, e := m.ownedFile(owner, id)
	if e != nil {
		return nil, e
	}
	ws, e := m.Workspace(wid)
	if e != nil {
		return nil, e
	}
	src, e := m.openPersonalContent(f)
	if e != nil {
		return nil, e
	}
	defer src.Close()
	if f.Storage == resource.Reference && f.Source.WorkspaceID == wid && strings.HasPrefix(f.Source.Path, "uploads/") {
		return map[string]any{"name": f.Name, "size": f.Size, "path": f.Source.Path, "libraryFileId": f.ID, "materialized": false}, nil
	}
	root, e := os.OpenRoot(ws.Path)
	if e != nil {
		return nil, e
	}
	defer root.Close()
	if e = root.MkdirAll("uploads", 0700); e != nil {
		return nil, e
	}
	p := "uploads/" + store.ID() + "-" + f.Name
	out, e := root.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return nil, e
	}
	e = copyPersonalVerified(out, src, f)
	ce := out.Close()
	if e == nil {
		e = ce
	}
	if e != nil {
		root.Remove(p)
		return nil, e
	}
	e = m.Store.Put("library-link", libraryLinkID(wid, p), libraryLink{FileID: f.ID, WorkspaceID: wid, Path: p})
	if e != nil {
		root.Remove(p)
		return nil, e
	}
	return map[string]any{"name": f.Name, "size": f.Size, "path": p, "libraryFileId": f.ID, "materialized": true}, nil
}
func (m *Manager) libraryPathDeleted(wid, p string) error {
	var link libraryLink
	e := m.Store.Get("library-link", libraryLinkID(wid, p), &link)
	if errors.Is(e, sql.ErrNoRows) {
		return nil
	}
	if e != nil {
		return e
	}
	if link.Original {
		return nil
	}
	f, e := m.personalFile(link.FileID)
	if e != nil {
		return e
	}
	if f.Deleted {
		return failure(410, "personal_file_deleted", "文件已删除")
	}
	return nil
}
func (m *Manager) DeletePersonal(owner, id string) error {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	f, e := m.personalFile(id)
	if errors.Is(e, sql.ErrNoRows) || e == nil && f.Owner != owner {
		return failure(404, "personal_file_not_found", "文件不存在")
	}
	if e != nil {
		return e
	}
	f.Deleted = true
	if e = m.Store.Put("personal-file", id, f); e != nil {
		return e
	}
	if f.Storage != resource.Reference {
		if e = os.Remove(m.libraryPath(f)); e != nil && !os.IsNotExist(e) {
			return e
		}
	}
	return nil
}
func (m *Manager) outputHashes(s Session, optional bool, sizes map[string]int64) (map[string]string, error) {
	ws, e := m.Workspace(s.WorkspaceID)
	if e != nil {
		return nil, e
	}
	root, e := os.OpenRoot(ws.Path)
	if e != nil {
		return nil, e
	}
	defer root.Close()
	out := map[string]string{}
	prefix := "outputs/" + s.ID
	for _, dir := range []string{"outputs", prefix} {
		st, err := root.Lstat(dir)
		if os.IsNotExist(err) {
			return out, nil
		}
		if err != nil {
			return nil, err
		}
		if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
			return nil, errors.New("产物目录无效")
		}
	}
	var total int64
	e = fs.WalkDir(root.FS(), prefix, func(p string, d fs.DirEntry, e error) error {
		if errors.Is(e, fs.ErrNotExist) && p == prefix {
			return nil
		}
		if e != nil {
			return e
		}
		if d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		if d.IsDir() {
			return nil
		}
		info, e := d.Info()
		if e != nil {
			return e
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		if len(out) >= 1000 {
			return failure(413, "personal_output_limit", "单次产物超过 1000 个文件")
		}
		if info.Size() > personalFileLimit {
			return failure(413, "personal_file_limit", "产物超过 512 MiB，未自动入库："+d.Name())
		}
		total += info.Size()
		if optional && total > personalFileLimit {
			return failure(413, "output_scan_limit", "产物超出本轮版本采集范围")
		}
		f, e := root.Open(p)
		if e != nil {
			return e
		}
		size, digest, e := personalDigest(f)
		f.Close()
		if e != nil {
			return e
		}
		out[p] = digest
		if sizes != nil {
			sizes[p] = size
		}
		return nil
	})
	return out, e
}
func (m *Manager) preparePersonalRun(s Session, run, owner string) error {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	var previous libraryRun
	if err := m.Store.Get("library-run", run, &previous); err == nil {
		if previous.RunID != run || previous.SessionID != s.ID || previous.Owner != owner || (previous.WorkspaceID != "" && previous.WorkspaceID != s.WorkspaceID) {
			return failure(409, "artifact_run_mismatch", "产物记录属于另一个运行范围")
		}
		return nil // an admission retry must preserve the original baseline and captured versions
	} else if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	before, err := m.outputHashes(s, owner == "", nil)
	if err != nil && owner != "" {
		return err
	}
	// An application with an unavailable baseline can still run; retries
	// keep that unknown origin instead of attributing later bytes to it.
	return m.Store.Put("library-run", run, libraryRun{Owner: owner, SessionID: s.ID, RunID: run, WorkspaceID: s.WorkspaceID, Before: before, Done: err != nil})
}
func (m *Manager) capturePersonalRun(s Session) {
	m.captureOutputVersions(s, true)
}
func (m *Manager) captureOutputVersions(s Session, atCompletion bool) {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	var r libraryRun
	if e := m.Store.Get("library-run", s.RunID, &r); e != nil || r.Done || r.RunID != s.RunID || r.SessionID != s.ID || (r.WorkspaceID != "" && r.WorkspaceID != s.WorkspaceID) {
		return
	}
	fail := func(e error) {
		m.event(s.ID, "internal", "library/error", map[string]string{"runId": s.RunID, "error": "文件自动保存失败：" + e.Error()})
	}
	if r.Artifacts == nil {
		if r.Before == nil {
			return // No baseline to distinguish existing files from new outputs.
		}
		sizes := map[string]int64{}
		hashes, err := m.outputHashes(s, r.Owner == "", sizes)
		if err != nil {
			fail(err)
			return
		}
		files := []RunArtifact{}
		for path, hash := range hashes {
			if r.Before[path] != hash {
				files = append(files, RunArtifact{Path: path, SHA256: hash})
			}
		}
		sort.Slice(files, func(i, j int) bool { return files[i].Path < files[j].Path })
		basis := "changed_outputs_at_completion"
		if !atCompletion {
			basis = "recovery_scan"
		}
		r.Artifacts = &RunArtifactManifest{SessionID: s.ID, RunID: s.RunID, WorkspaceID: s.WorkspaceID, Basis: basis, Files: files}
		// Only the changed metadata goes into the session timeline. Recovery
		// cannot establish when bytes changed, so it never creates historical evidence.
		changes := []map[string]any{}
		if atCompletion {
			for _, file := range files {
				item := map[string]any{"path": file.Path, "sha256": file.SHA256, "size": sizes[file.Path], "change": "created"}
				if prev, exists := r.Before[file.Path]; exists {
					item["change"] = "updated"
					item["previousSha256"] = prev
				}
				changes = append(changes, item)
			}
			for path, prev := range r.Before {
				if _, ok := hashes[path]; !ok {
					changes = append(changes, map[string]any{"path": path, "change": "removed", "previousSha256": prev})
				}
			}
			sort.Slice(changes, func(i, j int) bool { return changes[i]["path"].(string) < changes[j]["path"].(string) })
		}
		r.ArtifactJournal = true
		r.Before = nil
		// Freeze the versions before attempting any personal reference. A
		// quota error or later retry cannot assign replacement bytes to this run.
		if len(changes) > 0 {
			manifest := map[string]any{"runId": s.RunID, "sessionId": s.ID, "workspaceId": s.WorkspaceID, "basis": basis, "files": changes}
			// Session event readers may lack file grants. Keep the
			// manifest in the protected record and expose only a boundary.
			r.TraceManifest, err = json.Marshal(manifest)
			if err == nil {
				err = m.Store.FreezeRunArtifacts(s.ID, s.RunID, r, map[string]any{"runId": s.RunID, "basis": basis, "count": len(changes)})
			}
		} else {
			err = m.Store.Put("library-run", r.RunID, r)
		}
		if err != nil {
			fail(err)
			return
		}
	}
	if r.Owner != "" {
		runID := ""
		if r.Artifacts.Basis == "changed_outputs_at_completion" {
			runID = r.RunID
		}
		for _, file := range r.Artifacts.Files {
			key := libraryLinkID(r.Owner, s.RunID+"/"+file.Path+"/"+file.SHA256)
			_, err := m.savePersonalReferenceLocked(r.Owner, filepath.Base(file.Path), "generated", s.ID, runID, key, resource.FileSource{WorkspaceID: s.WorkspaceID, Path: file.Path}, file.SHA256)
			if err != nil {
				fail(err)
				return
			}
		}
	}
	r.Done = true
	if e := m.Store.Put("library-run", s.RunID, r); e != nil {
		fail(e)
	}
}
func (m *Manager) capturePendingPersonal() {
	rows, e := m.Store.List("library-run")
	if e != nil {
		return
	}
	for _, b := range rows {
		var r libraryRun
		if json.Unmarshal(b, &r) != nil || r.Done {
			continue
		}
		s, e := m.Session(r.SessionID)
		if e == nil && s.RunID == r.RunID && !active(s.Status) {
			m.captureOutputVersions(s, false)
		}
	}
}
func (m *Manager) deletedPersonalRefs(owner string) ([]libraryLink, error) {
	m.libraryMu.Lock()
	defer m.libraryMu.Unlock()
	rows, e := m.Store.List("library-link")
	out := []libraryLink{}
	if e != nil {
		return out, e
	}
	for _, b := range rows {
		var link libraryLink
		if e = json.Unmarshal(b, &link); e != nil {
			return out, e
		}
		f, e := m.personalFile(link.FileID)
		if e != nil {
			return out, e
		}
		if f.Owner == owner && f.Deleted && !link.Original {
			out = append(out, link)
		}
	}
	return out, nil
}
func (s *Server) libraryRoutes(mux *http.ServeMux) {
	m := s.Manager
	var artifacts PersonalArtifacts = m
	mux.HandleFunc("GET /api/library/deleted-references", func(w http.ResponseWriter, r *http.Request) {
		v, e := m.deletedPersonalRefs(personalOwner(r))
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/library", func(w http.ResponseWriter, r *http.Request) {
		v, e := artifacts.PersonalFiles(personalOwner(r), r.URL.Query().Get("q"))
		respond(w, v, e)
	})
	mux.HandleFunc("POST /api/library", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 33<<20)
		if e := r.ParseMultipartForm(1 << 20); e != nil {
			if r.MultipartForm != nil {
				r.MultipartForm.RemoveAll()
			}
			respond(w, nil, failure(400, "invalid_upload", "请上传文件，最大 32 MiB"))
			return
		}
		defer r.MultipartForm.RemoveAll()
		f, h, e := r.FormFile("file")
		if e != nil {
			respond(w, nil, e)
			return
		}
		defer f.Close()
		if h.Size > 32<<20 {
			respond(w, nil, failure(413, "upload_limit", "上传最多 32 MiB"))
			return
		}
		m.libraryMu.Lock()
		v, e := m.savePersonalLocked(personalOwner(r), h.Filename, "upload", "", "", f)
		m.libraryMu.Unlock()
		respond(w, v, e)
	})
	mux.HandleFunc("DELETE /api/library/{fid}", func(w http.ResponseWriter, r *http.Request) {
		e := artifacts.DeletePersonal(personalOwner(r), r.PathValue("fid"))
		respond(w, map[string]bool{"ok": e == nil}, e)
	})
	mux.HandleFunc("POST /api/library/{fid}/snapshot", func(w http.ResponseWriter, r *http.Request) {
		v, e := artifacts.SnapshotPersonal(personalOwner(r), r.PathValue("fid"))
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/library/{fid}/content", func(w http.ResponseWriter, r *http.Request) {
		m.libraryMu.Lock()
		f, e := m.ownedFile(personalOwner(r), r.PathValue("fid"))
		var src *os.File
		var cleanup func()
		if e == nil {
			src, cleanup, e = m.openPersonalDownload(f)
		}
		m.libraryMu.Unlock()
		if e != nil {
			respond(w, nil, e)
			return
		}
		defer cleanup()
		ext := strings.ToLower(filepath.Ext(f.Name))
		typ := mime.TypeByExtension(ext)
		inline := strings.Contains("|.png|.jpg|.jpeg|.gif|.webp|.mp3|.wav|.mp4|.txt|.md|.json|.log|", "|"+ext+"|") && ext != ""
		if r.URL.Query().Get("preview") == "1" && inline {
			if ext == ".txt" || ext == ".md" || ext == ".json" || ext == ".log" {
				typ = "text/plain; charset=utf-8"
			}
			w.Header().Set("Content-Type", typ)
			w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
		} else {
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": f.Name}))
		}
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("ETag", `"sha256-`+f.SHA256+`"`)
		at, _ := time.Parse(time.RFC3339Nano, f.Created)
		http.ServeContent(w, r, f.Name, at, src)
	})
}
