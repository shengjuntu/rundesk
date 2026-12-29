package tracequery

import (
	"context"
	"errors"
	"sort"
	"strings"
	"time"
)

// Findings contain typed facts and pointers only. Do not copy prompts, shell
// output, model content, request URLs, or arbitrary error text into a report.
type Finding struct {
	Code         string           `json:"code"`
	Level        string           `json:"level"`
	StepID       string           `json:"stepId,omitempty"`
	Type         string           `json:"type,omitempty"`
	EventIDs     []int64          `json:"eventIds"`
	ExitCode     *int64           `json:"exitCode,omitempty"`
	HTTPStatus   int              `json:"httpStatus,omitempty"`
	LaterSuccess int64            `json:"laterSuccess,omitempty"`
	Limited      bool             `json:"limited,omitempty"`
	Advice       DiagnosticAdvice `json:"advice"`
}
type DiagnosticAdvice struct {
	Title      string `json:"title"`
	Assessment string `json:"assessment"`
	Next       string `json:"next"`
	Verify     string `json:"verify"`
}
type Diagnosis struct {
	SessionID       string                `json:"sessionId"`
	RunID           string                `json:"runId"`
	SnapshotThrough int64                 `json:"snapshotThrough"`
	Status          string                `json:"status"`
	Findings        []Finding             `json:"findings"`
	Failures        int                   `json:"failures"`
	Attention       int                   `json:"attention"`
	Gaps            int                   `json:"gaps"`
	Omitted         int                   `json:"omitted"`
	HTTPCount       int                   `json:"httpCount"`
	HTTPLimited     bool                  `json:"httpLimited"`
	Performance     DiagnosticPerformance `json:"performance"`
}

func uncertainPair(s Step) bool {
	for _, v := range s.Issues {
		switch v {
		case "ambiguous_pair", "missing_identity", "run_unassigned", "invalid_clock":
			return true
		}
	}
	return false
}
func lastID(s Step) int64 { return s.EventIDs[len(s.EventIDs)-1] }

func commandFacts(s Step) (map[string]any, string) {
	args, out := s.Payload, s.Payload
	if s.Type == "toolCall" {
		args = commandObject(obj(obj(s.Payload["call"])["function"])["arguments"])
		out = commandObject(s.Payload["output"])
	}
	if s.PreviewTruncated || !s.EndObserved || !s.StartObserved || uncertainPair(s) || str(args["command"]) == "" || str(args["cwd"]) == "" {
		return out, ""
	}
	return out, key(s.Type, str(args["cwd"]), str(args["command"]))
}

// Text matches are hints only, considered on a failed execution, never on a
// successful log line, an argument, a model reply or a replay.
func failedCommandCode(p map[string]any) string {
	text := strings.ToLower(str(p["stderr"]) + "\n" + str(p["aggregatedOutput"]))
	switch {
	case strings.Contains(text, "permission denied") || strings.Contains(text, "access is denied") || strings.Contains(text, "eacces"):
		return "permission"
	case strings.Contains(text, "command not found") || strings.Contains(text, "no module named") || strings.Contains(text, "no such file or directory"):
		return "missing"
	case strings.Contains(text, "缺少配置项") || strings.Contains(text, "missing environment variable") || strings.Contains(text, "missing required configuration"):
		return "config"
	case strings.Contains(text, "assertionerror") || strings.Contains(text, "assertion failed"):
		return "assertion"
	case strings.Contains(text, "connection refused") || strings.Contains(text, "could not resolve host"):
		return "connection"
	}
	return "command"
}
func stepFinding(s Step) Finding {
	f := Finding{Type: s.Type, StepID: s.ID, EventIDs: s.EventIDs, Level: "error", Limited: s.EvidenceTruncated || s.PreviewTruncated || uncertainPair(s) || !s.Point && (!s.StartObserved || !s.EndObserved)}
	failed := isFailure(s.Status) || s.Status == "rejected"
	switch {
	case s.Type == "approval" || s.Type == "approval/expired":
		if s.Status == "pending" {
			f.Code = "approval"
			f.Level = "warning"
		} else if failed {
			f.Code = "denied"
			f.Level = "warning"
		}
	case s.Status == "canceled" || s.Status == "cancelled" || s.Status == "interrupted":
		f.Code = "cancelled"
		f.Level = "warning"
	case isCommand(s) && s.EndObserved:
		p, _ := commandFacts(s)
		code, ok := integer(p["exitCode"])
		if ok && code >= -9007199254740991 && code <= 9007199254740991 {
			f.ExitCode = &code
		}
		switch {
		case p["cancelled"] == true || p["canceled"] == true:
			f.Code = "cancelled"
			f.Level = "warning"
		case p["timedOut"] == true:
			f.Code = "timeout"
		case failed || ok && code != 0:
			f.Code = failedCommandCode(p)
		}
	case failed:
		switch s.Type {
		case "mcpExchange", "mcpToolCall", "kun/mcp.failed":
			f.Code = "mcp"
		case "modelCall":
			f.Code = "model"
		case "fileChange":
			f.Code = "file"
		case "toolCall", "dynamicToolCall":
			f.Code = "tool"
		case "collabAgentToolCall":
			f.Code = "agent"
		default:
			f.Code = "failure"
		}
	case s.Type == "collabAgentToolCall":
		for _, o := range s.Collaboration {
			if o.Phase != "end" {
				continue
			}
			f.Limited = f.Limited || o.Truncated
			for _, state := range o.States {
				if isFailure(state.Status) || state.Status == "errored" {
					f.Code = "agent"
					break
				}
			}
			if f.Code == "" && o.Tool == "wait" && len(o.ReceiverThreadIDs) > 0 {
				seen := map[string]bool{}
				for _, state := range o.States {
					seen[state.ThreadID] = true
				}
				for _, id := range o.ReceiverThreadIDs {
					if !seen[id] {
						f.Code = "partial"
						f.Level = "warning"
						break
					}
				}
			}
		}
	case s.Status == "warning":
		f.Code = "warning"
		f.Level = "warning"
	}
	if f.Code == "" && (uncertainPair(s) || s.Status == "unknown" || !s.Point && !s.StartObserved) {
		f.Code = "incomplete"
		f.Level = "gap"
	}
	return f
}

func (d *Diagnosis) add(f Finding) {
	if f.Code == "" || len(f.EventIDs) == 0 {
		return
	}
	switch f.Level {
	case "error":
		d.Failures++
	case "warning":
		d.Attention++
	default:
		d.Gaps++
	}
	f.Advice = diagnosticRules[f.Code]
	d.Findings = append(d.Findings, f)
}

func diagnosisFor(run Run, steps []Step) Diagnosis {
	d := Diagnosis{RunID: run.ID, Status: run.Status, Findings: []Finding{}, Performance: diagnosticTiming(run, steps)}
	// Pair a failed command with an observed later success only for identical
	// commands in the same known directory and non-overlapping event order.
	successes := map[string]int64{}
	for i := len(steps) - 1; i >= 0; i-- {
		s := steps[i]
		if len(s.EventIDs) == 0 {
			continue
		}
		f := stepFinding(s)
		if isCommand(s) && s.EndObserved {
			_, identity := commandFacts(s)
			if identity != "" {
				if f.Level == "error" && f.Code != "" {
					f.LaterSuccess = successes[identity]
				}
				if f.Code == "" && f.ExitCode != nil && *f.ExitCode == 0 && (s.Status == "completed" || s.Status == "succeeded") {
					successes[identity] = lastID(s)
				}
			}
		}
		d.add(f)
	}
	// A successful completion which began before the failure is not a retry.
	starts := map[int64]int64{}
	for _, s := range steps {
		if len(s.EventIDs) > 0 {
			starts[lastID(s)] = s.EventIDs[0]
		}
	}
	for i, f := range d.Findings {
		if f.LaterSuccess != 0 && starts[f.LaterSuccess] <= f.EventIDs[len(f.EventIDs)-1] {
			d.Findings[i].LaterSuccess = 0
		}
	}
	if isFailure(run.Status) && d.Failures == 0 && len(run.EventIDs) > 0 {
		b := run.timing.host.end
		if b.id == 0 {
			b = run.timing.worker.end
		}
		if b.id != 0 {
			level, code := "error", "run"
			if run.Status != "failed" && run.Status != "error" {
				level, code = "warning", "cancelled"
			}
			d.add(Finding{Code: code, Level: level, EventIDs: []int64{b.id}})
		}
	}
	return d
}

func (r *Reader) diagnose(ctx context.Context, runID string) (Diagnosis, error) {
	var selected *Run
	for i := range r.runs {
		if r.runs[i].ID == runID {
			selected = &r.runs[i]
			break
		}
	}
	if selected == nil || runID == "" {
		return Diagnosis{}, errors.New("diagnosis requires a run in this snapshot")
	}
	var steps []Step
	for _, s := range r.steps {
		if s.RunID == runID {
			steps = append(steps, s)
		}
	}
	d := diagnosisFor(*selected, steps)
	d.SessionID = r.SessionID
	d.SnapshotThrough = r.Through
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	// Transport attempts are not added to model-step durations and do not
	// establish a one-to-one relationship with any particular runtime call.
	rows, err := r.db.QueryContext(ctx, `SELECT id,coalesce(CAST(json_extract(data,'$.response.status') AS INTEGER),0),
 coalesce(json_extract(data,'$.incomplete'),0)`+observationScope+` AND json_extract(data,'$.labels.runId')=? ORDER BY id LIMIT 2001`, r.SessionID, r.Through, runID)
	if err != nil {
		return Diagnosis{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var status int
		var partial bool
		if err := rows.Scan(&id, &status, &partial); err != nil {
			return Diagnosis{}, err
		}
		if d.HTTPCount == 2000 {
			d.HTTPLimited = true
			break
		}
		d.HTTPCount++
		f := Finding{Level: "error", EventIDs: []int64{id}, HTTPStatus: status, Limited: partial}
		switch {
		case status == 429:
			f.Code = "throttle"
		case status == 401 || status == 403:
			f.Code = "auth"
		case status == 408 || status == 504:
			f.Code = "http_timeout"
		case status >= 500 && status <= 599:
			f.Code = "upstream"
		case status >= 400 && status <= 499:
			f.Code = "request"
		case partial || status == 0:
			f.Code = "capture"
			f.Level = "gap"
		}
		d.add(f)
	}
	if err := rows.Err(); err != nil {
		return Diagnosis{}, err
	}
	rank := map[string]int{"error": 0, "warning": 1, "gap": 2}
	sort.SliceStable(d.Findings, func(i, j int) bool {
		a, b := d.Findings[i], d.Findings[j]
		if a.Level != b.Level {
			return rank[a.Level] < rank[b.Level]
		}
		return a.EventIDs[len(a.EventIDs)-1] < b.EventIDs[len(b.EventIDs)-1]
	})
	if len(d.Findings) > 24 {
		d.Omitted = len(d.Findings) - 24
		d.Findings = d.Findings[:24]
	}
	return d, nil
}
