package app

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/shengjuntu/rundesk/internal/tracequery"
)

func TestDebugAgentObservationsHTTP(t *testing.T) {
	m := testManager(t)
	w := m.Workspaces()[0]
	a, _, token := setupKey(t, m, "agent-trace", w.ID, "read")
	s, err := m.CreateSessionWithSource(w.ID, "agents", "", a.InstanceID, SessionSource{Kind: "application", AppID: a.AppID})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = m.Store.Add(s.ID, "internal", "run/input", map[string]string{"runId": "r"}); err != nil {
		t.Fatal(err)
	}
	add := func(phase, status string) int64 {
		e, err := m.Store.Add(s.ID, "in", "item/"+phase, map[string]any{"runId": "r", "params": map[string]any{"threadId": "root", "turnId": "t", "item": map[string]any{
			"id": "call", "type": "collabAgentToolCall", "tool": "wait", "receiverThreadIds": []string{"reader", "reviewer"},
			"agentsStates": map[string]any{"reader": map[string]string{"status": status}}}}})
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	start := add("started", "running")
	end := add("completed", "completed")
	h := NewHandler(m, userTestAdmin, true)
	for _, tc := range []struct {
		through int64
		count   int
		state   string
	}{{start, 1, "running"}, {end, 2, "completed"}} {
		url := fmt.Sprintf("/api/v1/sessions/%s/debug/query?kind=steps&runId=r&type=collabAgentToolCall&through=%d&offset=0&limit=25", s.ID, tc.through)
		res := appRequest(h, "GET", url, "", token, "")
		var page struct {
			Data struct {
				Steps           []tracequery.Step
				SessionID       string
				SnapshotThrough int64
				NextOffset      int
			}
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &page) != nil || page.Data.SnapshotThrough != tc.through || page.Data.SessionID != s.ID || len(page.Data.Steps) != 1 || page.Data.NextOffset != 1 {
			t.Fatalf("status %d: %s", res.Code, res.Body.String())
		}
		reports := page.Data.Steps[0].Collaboration
		if len(reports) != tc.count || reports[tc.count-1].ThreadID != "root" || reports[tc.count-1].States[0].Status != tc.state {
			t.Fatal(reports)
		}
	}
}
