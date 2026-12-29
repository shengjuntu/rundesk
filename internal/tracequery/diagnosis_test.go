package tracequery

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"github.com/shengjuntu/rundesk/internal/store"
)

func TestDiagnosisClockCoverageAndGap(t *testing.T) {
	p := project(t, input("r"),
		item("started", "t", "a", nil), item("started", "t", "b", nil),
		item("started", "t", "c", nil), item("completed", "t", "c", nil),
		item("completed", "t", "a", nil), item("completed", "t", "b", nil),
		record("run/state", map[string]any{"runId": "r", "status": "completed"}))
	v := diagnosticTiming(p.runs[0], p.steps)
	if v.Measured != 3 || v.Peak != 3 || *v.CoveredMS != 5000 || *v.OverlapMS != 3000 || *v.UncoveredMS != 2000 || v.Gap.DurationMS != 1000 ||
		*v.Longest[0].AloneMS != 1000 || *v.Longest[1].AloneMS != 1000 || *v.Longest[2].AloneMS != 0 {
		t.Fatalf("%+v", v)
	}
	// Do not mix host wall time with a worker-only interval, even if its stamps fit.
	p = project(t, input("r"), worker("model.started", "r", 1, map[string]any{"step": 1}), worker("model.completed", "r", 2, map[string]any{"step": 1}), record("run/state", map[string]any{"runId": "r", "status": "completed"}))
	v = diagnosticTiming(p.runs[0], p.steps)
	if !v.Window.Complete || v.Outside != 1 || *v.CoveredMS != 0 || v.Longest[0].AloneMS != nil {
		t.Fatal(v)
	}
	p = project(t, input("r"), item("started", "t", "a", nil), item("completed", "t", "a", nil), item("started", "t", "b", nil))
	v = diagnosticTiming(p.runs[0], p.steps)
	if v.Window.Complete || v.CoveredMS != nil || v.Gap != nil || v.Measured != 1 || v.Incomplete != 1 {
		t.Fatal(v)
	}
}

func TestDiagnosisFailureAndLaterSuccess(t *testing.T) {
	ready := func(id string) map[string]any { return item("started", "t", id, map[string]any{"cwd": "/shared"}) }
	fail := func(id string) map[string]any {
		return item("completed", "t", id, map[string]any{"exitCode": 1, "aggregatedOutput": "AssertionError example-SECRET"})
	}
	ok := func(id string) map[string]any {
		return item("completed", "t", id, map[string]any{"exitCode": 0, "aggregatedOutput": "Permission denied: text only"})
	}
	for _, overlap := range []bool{false, true} {
		events := []map[string]any{input("r"), ready("a"), fail("a"), ready("b"), ok("b")}
		if overlap {
			events[2], events[3] = events[3], events[2]
		}
		p := project(t, events...)
		v := diagnosisFor(p.runs[0], p.steps)
		if v.Failures != 1 || v.Findings[0].Code != "assertion" || (v.Findings[0].LaterSuccess == 5) == overlap {
			t.Fatal(v)
		}
		data, _ := json.Marshal(v)
		if strings.Contains(string(data), "example-SECRET") || strings.Contains(string(data), "/shared") {
			t.Fatal("payload leaked")
		}
	}
	p := project(t, input("r"), item("completed", "t", "open", map[string]any{"exitCode": 127, "aggregatedOutput": "command not found"}))
	v := diagnosisFor(p.runs[0], p.steps)
	if v.Findings[0].Code != "missing" || !v.Findings[0].Limited || v.Performance.Measured != 0 {
		t.Fatal(v)
	}
}
func TestDiagnosisWorkerAndAgentEvidence(t *testing.T) {
	call := map[string]any{"id": "c", "function": map[string]any{"name": "bash"}}
	p := project(t, input("r"), worker("tool.started", "r", 1, map[string]any{"step": 1, "call": call}), worker("tool.completed", "r", 2, map[string]any{"step": 1, "call": call, "output": `{"exitCode":124,"timedOut":true}`}))
	if d := diagnosisFor(p.runs[0], p.steps); d.Failures != 1 || d.Findings[0].Code != "timeout" {
		t.Fatal(d)
	}
	p = project(t, input("r"), item("started", "t", "w", map[string]any{"type": "collabAgentToolCall"}), item("completed", "t", "w", map[string]any{"type": "collabAgentToolCall", "tool": "wait", "receiverThreadIds": []string{"a", "b"}, "agentsStates": map[string]any{"a": map[string]any{"status": "completed"}}}))
	if d := diagnosisFor(p.runs[0], p.steps); d.Failures != 0 || d.Attention != 1 || d.Findings[0].Code != "partial" {
		t.Fatal(d)
	}
	p = project(t, input("r"), record("approval/pending", map[string]any{"id": "ask", "runId": "r"}))
	if d := diagnosisFor(p.runs[0], p.steps); d.Failures != 0 || d.Attention != 1 || d.Findings[0].Code != "approval" {
		t.Fatal(d)
	}
}
func TestDiagnosisJournalScopeAndCap(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state.db")
	s, err := store.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	s.Put("session", "source", map[string]string{"id": "source"})
	add := func(method string, obj any) int64 {
		e, err := s.Add("source", "in", method, obj)
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	add("run/input", map[string]any{"runId": "r"})
	for i := 0; i < 30; i++ {
		add("warning", map[string]any{"runId": "r", "message": fmt.Sprint("sensitive-", i)})
	}
	http := func(run string, status int) int64 {
		return add("llm/exchange", map[string]any{"labels": map[string]string{"runId": run}, "response": map[string]int{"status": status}})
	}
	http("other", 401)
	end := http("r", 429)
	http("r", 503)
	r, err := Open(path, "source", end)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	v, err := r.Call("trace_diagnose", Args{RunID: "r"})
	if err != nil {
		t.Fatal(err)
	}
	d := v.(Diagnosis)
	if d.HTTPCount != 1 || d.Failures != 1 || d.Attention != 30 || len(d.Findings) != 24 || d.Omitted != 7 || d.Findings[0].Code != "throttle" || d.Findings[0].EventIDs[0] != end {
		t.Fatalf("%+v", d)
	}
	data, _ := json.Marshal(d)
	if strings.Contains(string(data), "sensitive-") {
		t.Fatal("leak")
	}
	if _, err = r.Call("trace_diagnose", Args{}); err == nil {
		t.Fatal("unscoped diagnosis")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err = r.CallContext(ctx, "trace_diagnose", Args{RunID: "r"}); err == nil {
		t.Fatal("ignored cancellation")
	}
}
