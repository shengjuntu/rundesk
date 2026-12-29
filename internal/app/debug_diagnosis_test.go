package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/shengjuntu/rundesk/internal/tracequery"
	p "github.com/your-org/kun/sdk/protocol"
)

func diagnosisSample(t *testing.T, m *Manager, sid string) (int64, int64) {
	t.Helper()
	add := func(method string, v map[string]any) int64 {
		v["runId"] = "review"
		e, err := m.Store.Add(sid, "in", method, v)
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	add("run/input", map[string]any{})
	item := func(phase string, fields map[string]any) int64 {
		fields["id"] = "check"
		fields["type"] = "commandExecution"
		fields["command"] = "check --config"
		fields["cwd"] = "/work"
		return add("item/"+phase, map[string]any{"params": map[string]any{"turnId": "turn", "item": fields}})
	}
	start := item("started", map[string]any{})
	end := item("completed", map[string]any{"exitCode": 2, "aggregatedOutput": "missing environment variable MODEL_ENDPOINT"})
	add("error", map[string]any{"message": "FUTURE-PRIVATE-ERROR"})
	return start, end
}
func TestDiagnosisAdminMemberAndBoundaries(t *testing.T) {
	m, _, _, viewer, code, shared, private := userFixture(t)
	h := NewHandler(m, userTestAdmin, true)
	start, end := diagnosisSample(t, m, shared.ID)
	for path, token := range map[string]string{"/api/v1/sessions/" + shared.ID + "/debug/query?kind=diagnosis": userTestAdmin, "/api/v1/member/" + viewer.Grants[0].ID + "/sessions/" + shared.ID + "/debug/query?kind=diagnosis": code} {
		for _, id := range []int64{start, end} {
			res := appRequest(h, "GET", fmt.Sprintf("%s&runId=review&through=%d", path, id), "", token, "")
			var v struct{ Data tracequery.Diagnosis }
			if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &v) != nil {
				t.Fatal(res.Code, res.Body)
			}
			d := v.Data
			if d.SnapshotThrough != id || d.RunID != "review" || d.SessionID != shared.ID || strings.Contains(res.Body.String(), "MODEL_ENDPOINT") {
				t.Fatal(d)
			}
			if id == start && (d.Failures != 0 || d.Performance.Measured != 0) {
				t.Fatal(d)
			}
			if id == end && (d.Failures != 1 || d.Findings[0].Code != "config" || d.Findings[0].EventIDs[1] != end) {
				t.Fatal(d)
			}
		}
		for _, q := range []string{"", "&runId=review&limit=2", "&runId=review&through=999999", "&runId=review&through=0", "&runId=foreign"} {
			if r := appRequest(h, "GET", path+q, "", token, ""); r.Code != 400 && r.Code != 409 {
				t.Fatal(q, r.Code)
			}
		}
	}
	res := appRequest(h, "GET", "/api/v1/member/"+viewer.Grants[0].ID+"/sessions/"+private.ID+"/debug/query?kind=diagnosis&runId=review", "", code, "")
	if res.Code != 403 && res.Code != 404 {
		t.Fatal(res.Code)
	}
}

// A real worker talks only to a loopback model fixture. The cited failure
// comes from the same frozen report that populates the workbench.
func TestKunDiagnosisFailedStepCitation(t *testing.T) {
	t.Setenv("CODEX_HOME", t.TempDir())
	m, err := New(t.TempDir(), "no-codex-needed", false)
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	m.Kun = buildKunTestBinary(t)
	var calls atomic.Int32
	var step string
	var cited int64
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Messages []p.Message `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
			t.Error(err)
			return
		}
		text := string(p.JSON(input))
		if strings.Contains(text, "FUTURE-PRIVATE-ERROR") {
			t.Error("later evidence in diagnostic request")
		}
		var msg p.Message
		finish := "tool_calls"
		switch calls.Add(1) {
		case 1:
			msg = p.Message{Role: "assistant", ToolCalls: []p.ToolCall{{ID: "inspect", Type: "function", Function: p.Function{Name: "trace_get_step", Arguments: fmt.Sprintf(`{"stepId":%q}`, step)}}}}
		case 2:
			if !strings.Contains(text, "MODEL_ENDPOINT") {
				t.Error("failed step missing from worker context")
			}
			msg = p.Message{Role: "assistant", ToolCalls: []p.ToolCall{{ID: "cite", Type: "function", Function: p.Function{Name: "trace_propose", Arguments: fmt.Sprintf(`{"runId":"review","proposal":{"kind":"inspect","reason":"配置检查退出码为 2","text":"核对配置来源","evidenceIds":[%d]}}`, cited)}}}}
		default:
			if !strings.Contains(text, "suggestion_only") {
				t.Error("review-only proposal missing")
			}
			msg = p.Message{Role: "assistant", Content: fmt.Sprintf("检查事件 #%d 的环境配置。", cited)}
			finish = "stop"
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": msg, "finish_reason": finish}}, "usage": map[string]any{"total_tokens": 12}})
	}))
	defer provider.Close()
	i, _ := m.Instance()
	if _, err = m.SetAgentRuntime(i.ID, i.Revision, p.Config{Kind: "kun", Endpoint: provider.URL + "/v1", Model: "diagnostic-fixture", MaxSteps: 5}); err != nil {
		t.Fatal(err)
	}
	source, err := createInternalSessionFixture(m, m.Workspaces()[0].ID, "failed command", "")
	if err != nil {
		t.Fatal(err)
	}
	_, end := diagnosisSample(t, m, source.ID)
	handler := NewHandler(m, userTestAdmin, true)
	res := appRequest(handler, "GET", fmt.Sprintf("/api/v1/sessions/%s/debug/query?kind=diagnosis&runId=review&through=%d", source.ID, end), "", userTestAdmin, "")
	var v struct{ Data tracequery.Diagnosis }
	if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &v) != nil || len(v.Data.Findings) != 1 {
		t.Fatal(res.Body)
	}
	f := v.Data.Findings[0]
	step = f.StepID
	cited = f.EventIDs[len(f.EventIDs)-1]
	if f.Code != "config" || cited != end || calls.Load() != 0 {
		t.Fatal("unexpected automatic diagnosis", f)
	}
	before, _ := m.Store.DebugEvents(source.ID, 0, nil, 200)
	session, err := m.CreateMaintenanceTraceAnalysis(TraceSelection{SessionID: source.ID, RunID: "review", Through: &end, EventIDs: f.EventIDs})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = m.Start(session.ID, Input{Text: "核对失败步骤，引用原始事件。"}); err != nil {
		t.Fatal(err)
	}
	waitState(t, m, session.ID, "completed")
	after, _ := m.Store.DebugEvents(source.ID, 0, nil, 200)
	if before.Through != after.Through || calls.Load() != 3 {
		t.Fatal("unexpected original write or worker call count", calls.Load())
	}
	client, err := m.kunClient(session.ID)
	if err != nil {
		t.Fatal(err)
	}
	var state p.State
	if err = client.Call(context.Background(), "state", nil, &state); err != nil || state.Diagnostic == nil {
		t.Fatal("missing diagnostic scope", err)
	}
}
