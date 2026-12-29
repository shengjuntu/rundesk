package app

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
	p "github.com/your-org/kun/sdk/protocol"
)

func comparisonFixture(t *testing.T, m *Manager, url string) (EngineComparisonInput, KunTaskSet) {
	t.Helper()
	i, err := m.CreateInstance(InstancePatch{Name: "Paired Kun", AgentRuntime: &p.Config{Kind: "kun", Endpoint: url + "/v1", Model: "fixture", Harness: p.HarnessConfig{LoopPolicy: "plan-act-v1"}, Budget: p.BudgetLimits{MaxReplans: 1}}})
	if err != nil {
		t.Fatal(err)
	}
	codex, _ := m.Instance(DefaultInstance)
	set, err := m.CreateKunTaskSet(KunTaskSetInput{Title: "paired", Cases: []KunTaskCase{{Key: "sample", Title: "answer", Input: "report marker", Rules: []KunReplyRule{{Kind: "reply_contains", Value: "marker"}}, WorkspaceFixture: &p.WorkspaceFixture{Files: []p.FixtureFile{{Path: "data/a.txt", Content: "same"}}}, ArtifactRules: []p.ArtifactRule{{Path: "data/a.txt", Kind: "file_equals", Value: "same"}}}}})
	if err != nil {
		t.Fatal(err)
	}
	return EngineComparisonInput{TaskSetID: set.ID, TaskSetHash: set.Hash, KunID: i.ID, KunRevision: i.Revision, CodexID: codex.ID, CodexRevision: codex.Revision, TimeoutSeconds: 20, Confirmed: true}, set
}

func TestEngineComparisonEndToEnd(t *testing.T) {
	m := testManager(t)
	m.Kun = buildKunTestBinary(t)
	m.Demo = false
	m.Codex, _ = os.Executable()
	t.Setenv("RUNDESK_PAIR_TEST", "1")
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Messages []p.Message `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&q)
		n := calls.Add(1)
		if q.Messages[1].Content != "report marker" {
			t.Error("input changed")
		}
		w.Header().Set("Content-Type", "application/json")
		content := "marker"
		if n == 1 {
			content = `{"steps":["read"],"verify":"check"}`
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": p.Message{Role: "assistant", Content: content}, "finish_reason": "stop"}}, "usage": map[string]int{"total_tokens": 12}})
	}))
	defer server.Close()
	in, set := comparisonFixture(t, m, server.URL)
	h := NewHandler(m, userTestAdmin, true)
	start := func() EngineComparison {
		r := appRequest(h, "POST", "/api/v1/engine-comparisons", string(p.JSON(in)), userTestAdmin, "paired-start-01")
		var v EngineComparison
		if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &v) != nil {
			t.Fatal(r.Code, r.Body.String())
		}
		return v
	}
	v := start()
	if start().ID != v.ID || v.Status != "running" || len(v.Samples) != 2 {
		t.Fatal(v)
	}
	deadline := time.Now().Add(22 * time.Second)
	for v.Status == "running" && time.Now().Before(deadline) {
		time.Sleep(100 * time.Millisecond)
		v, _ = m.engineComparison(v.ID)
	}
	if v.Status != "completed" || calls.Load() != 2 {
		t.Fatalf("bad execution %+v (%d calls)", v, calls.Load())
	}
	a, b := v.Samples[0], v.Samples[1]
	if v.Summary.KunOnly != 1 || v.Summary.Unresolved != 0 || a.Outcome != "pass" || b.Outcome != "fail" || a.Tokens == nil || *a.Tokens != 24 || b.Tokens == nil || *b.Tokens != 230 || b.ModelCalls != nil || b.ReplyEventID == 0 || b.Artifacts == nil || b.Artifacts.Results[0].Status != "pass" {
		t.Fatalf("wrong scores %s", p.JSON(v))
	}
	first, _ := m.Session(a.SessionID)
	second, _ := m.Session(b.SessionID)
	if first.WorkspaceID == second.WorkspaceID || a.RunID == b.RunID {
		t.Fatal("shared execution state")
	}
	w, _ := m.Workspace(first.WorkspaceID)
	_ = os.WriteFile(filepath.Join(w.Path, "data/a.txt"), []byte("edited"), 0600)
	got, _ := m.engineComparison(v.ID)
	if forkDigest(got) != forkDigest(v) {
		t.Fatal("report changed after workspace mutation")
	}
	r := appRequest(h, "GET", "/api/v1/engine-comparisons?taskSetId="+set.ID, "", userTestAdmin, "")
	if r.Code != 200 || !strings.Contains(r.Body.String(), v.ID) {
		t.Fatal(r.Code, r.Body.String())
	}
}

func TestEngineComparisonAdmissionAndStop(t *testing.T) {
	m := testManager(t)
	m.Demo = false
	in, _ := comparisonFixture(t, m, "http://127.0.0.1:1")
	for n := 0; n < 6; n++ {
		v := in
		switch n {
		case 0:
			v.Confirmed = false
		case 1:
			v.TaskSetHash = "other"
		case 2:
			v.CaseKey = "other"
		case 3:
			v.CodexID = v.KunID
		case 4:
			v.KunRevision++
		case 5:
			v.TimeoutSeconds = 0
		}
		if _, err := m.startEngineComparison(v); err == nil {
			t.Fatalf("admitted %d", n)
		}
	}
	if err := writeComparisonInputs(t.TempDir(), &p.WorkspaceFixture{Files: []p.FixtureFile{{Path: "../invalid", Content: "x"}}}); err == nil {
		t.Fatal("unsafe fixture")
	}
	if err := m.Store.Put(comparisonRecord, "stale", EngineComparison{ID: "stale", Status: "running"}); err != nil {
		t.Fatal(err)
	}
	if v, _ := m.engineComparison("stale"); v.Status != "interrupted" {
		t.Fatal("stale job not marked interrupted")
	}
}

func TestEngineComparisonMissingAndDuplicateUsage(t *testing.T) {
	s := Session{ID: "s", ThreadID: "th", TurnID: "t", RuntimeKind: "codex"}
	var v comparisonEvidence
	for _, n := range []int{9, 9, 10} {
		v.add(s, store.Event{Method: "thread/tokenUsage/updated", Direction: "in", Data: json.RawMessage(fmt.Sprintf(`{"params":{"turnId":"t","tokenUsage":{"total":{"totalTokens":%d}}}}`, n))})
	}
	v.add(s, store.Event{ID: 1, Method: "item/completed", Direction: "in", Data: json.RawMessage(`{"params":{"turnId":"t","item":{"type":"agentMessage","phase":"commentary","text":"not final"}}}`)})
	v.add(s, store.Event{ID: 2, Method: "item/completed", Direction: "in", Data: json.RawMessage(`{"params":{"turnId":"other","item":{"type":"agentMessage","text":"wrong"}}}`)})
	if v.replyID != 0 || v.tokens == nil || *v.tokens != 10 {
		t.Fatal(v)
	}
}

func TestEngineComparisonStopCancelsActiveAndPending(t *testing.T) {
	m := testManager(t)
	m.Demo = false
	m.Kun = buildKunTestBinary(t)
	started := make(chan struct{}, 1)
	unblock := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case started <- struct{}{}:
		default:
		}
		select {
		case <-unblock:
		case <-r.Context().Done():
		}
	}))
	defer server.Close()
	defer close(unblock)
	in, _ := comparisonFixture(t, m, server.URL)
	v, err := m.startEngineComparison(in)
	if err != nil {
		t.Fatal(err)
	}
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("worker never started")
	}
	if _, err = m.startEngineComparison(in); err == nil {
		t.Fatal("duplicate job admitted")
	}
	h := NewHandler(m, userTestAdmin, true)
	r := appRequest(h, "POST", "/api/v1/engine-comparisons/"+v.ID+"/stop", "{}", userTestAdmin, "paired-stop-01")
	if r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
	deadline := time.Now().Add(6 * time.Second)
	for time.Now().Before(deadline) {
		snap, _ := m.engineComparison(v.ID)
		if snap.Status == "stopped" {
			if snap.Samples[1].SessionID != "" || snap.Summary.Unresolved != 1 || snap.Samples[0].Outcome != "unknown" {
				t.Fatal(snap)
			}
			return
		}
		time.Sleep(40 * time.Millisecond)
	}
	t.Fatal("comparison not stopped")
}
func TestPairSummaryOrderAndMissing(t *testing.T) {
	rows := []EngineSample{{CaseKey: "a", Engine: "codex", Outcome: "pass"}, {CaseKey: "a", Engine: "kun", Outcome: "fail"}, {CaseKey: "b", Engine: "kun", Outcome: "pass"}, {CaseKey: "c", Engine: "kun", Outcome: "fail"}, {CaseKey: "c", Engine: "codex", Outcome: "fail"}}
	if got := pairSummary(rows); got != (EnginePairSummary{CodexOnly: 1, Unresolved: 1, BothFail: 1}) {
		t.Fatal(got)
	}
}
