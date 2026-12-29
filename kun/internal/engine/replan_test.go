package kun

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	p "github.com/your-org/kun/sdk/protocol"
)

func TestAdaptivePlanRepairsReadAndVerifies(t *testing.T) {
	var count atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var q map[string]any
		_ = json.NewDecoder(r.Body).Decode(&q)
		n := count.Add(1)
		planning := n == 1 || n == 3
		if planning != (q["tools"] == nil && q["tool_choice"] == "none") {
			t.Errorf("wrong tools at %d", n)
		}
		body := string(p.JSON(q["messages"]))
		switch n {
		case 1:
			planReply(w, `{"steps":["Read missing.txt"],"verify":"Check marker"}`)
		case 2:
			c := contextRead("missing")
			c.Function.Arguments = `{"path":"missing.txt"}`
			modelTools(w, []p.ToolCall{c}, map[string]int{"total_tokens": 4})
		case 3:
			if !strings.Contains(body, "Revise") || !strings.Contains(body, "missing.txt") || !strings.Contains(body, "tool_call_id") {
				t.Error("missing correction evidence")
			}
			planReply(w, `{"steps":["Read input.txt"],"verify":"Compare marker"}`)
		case 4:
			if !strings.Contains(body, "Compare marker") || strings.Contains(body, "Check marker") {
				t.Error("stale plan injected")
			}
			modelTools(w, []p.ToolCall{contextRead("corrected")}, map[string]int{"total_tokens": 5})
		default:
			if !strings.Contains(body, "marker-verified") {
				t.Error("missing observation")
			}
			planReply(w, "marker-verified")
		}
	}))
	defer server.Close()
	in := startRequest(t, server.URL)
	in.Config.Harness = p.HarnessConfig{Memory: "bounded-history-v1", LoopPolicy: "plan-act-v1"}
	in.Config.Budget.MaxReplans = 2
	if err := os.WriteFile(filepath.Join(in.Workspace, "input.txt"), []byte("marker-verified"), 0600); err != nil {
		t.Fatal(err)
	}
	e := newTestEngine(t)
	if _, err := e.Start(in); err != nil {
		t.Fatal(err)
	}
	s := waitTerminal(t, e)
	plan := currentPlan(s)
	if s.Status != "completed" || s.Step != 5 || s.Budget.Replans != 1 || s.Budget.ToolCalls != 2 || s.Budget.ReportedTokens != 30 || plan.Revision != 2 || plan.Reason != "read_failed" || plan.TriggerCallID != "missing" || plan.Verify != "Compare marker" || len(plan.Steps) != 1 || !compatibleHarness(s) {
		t.Fatalf("invalid result %s %s %+v %+v", s.Status, s.Error, s.Budget, plan)
	}
	events, _ := e.Events(0)
	revisions := 0
	for _, ev := range events {
		if ev.Type == "kun/model.completed" && strings.Contains(string(ev.Data), `"planning":`) {
			revisions++
		}
	}
	if revisions != 2 {
		t.Fatal("missing revisions", revisions)
	}
}

func TestAdaptiveBoundaries(t *testing.T) {
	e := newTestEngine(t)
	e.state = p.State{Config: p.Config{Kind: "kun", MaxSteps: 5, Harness: p.HarnessConfig{LoopPolicy: "plan-act-v1"}, Budget: p.BudgetLimits{MaxReplans: 1}}.Normalized(), Step: 2, Harness: p.Harness{ID: "plan-act-v1"}, Modules: map[string]p.ModuleState{"planning": {Phase: "ready", Data: p.JSON(planData{Plan: "read", Step: 1, MessageCount: 2})}}}
	before := clone(e.state)
	if !e.requestReplan("user_steer", "") || e.requestReplan("read_failed", "x") || currentPlan(e.state).Reason != "user_steer" {
		t.Fatal("coalescing failed")
	}
	for i := 0; i < 5; i++ {
		e.state = clone(before)
		switch i {
		case 0:
			e.state.Budget.Replans = 1
		case 1:
			e.state.Step = 4
		case 2:
			e.state.Config.Budget.MaxReplans = 0
		case 3:
			e.state.Budget.ConsecutiveFailures = 3
		case 4:
			e.state.Fork = &p.ForkState{}
		}
		if e.requestReplan("read_failed", "x") {
			t.Fatalf("unexpected revision %d", i)
		}
	}
	if repairableRead(contextRead("a"), toolIntent{}, "rejected") != "invalid_read_arguments" {
		t.Fatal("schema feedback missing")
	}
	for _, name := range []string{"bash", "write_file", "mcp", "delete"} {
		if repairableRead(p.ToolCall{Function: p.Function{Name: name}}, toolIntent{}, "failed") != "" {
			t.Fatal(name)
		}
	}
	if repairableRead(contextRead("x"), toolIntent{}, "declined") != "" || repairableRead(contextRead("x"), toolIntent{MCP: &p.MCPTool{}}, "failed") != "" {
		t.Fatal("unsafe trigger")
	}
	if steps, _ := planParts("plain text"); steps != nil {
		t.Fatal("invented steps")
	}
	if steps, v := planParts("\x60\x60\x60json\n{\"steps\":[\"test\"],\"verify\":\"ok\"}\n\x60\x60\x60"); len(steps) != 1 || v != "ok" {
		t.Fatal("code fence")
	}
	if (p.BudgetLimits{MaxReplans: 9}).Validate() == nil || (p.BudgetLimits{MaxReplans: -1}).Validate() == nil {
		t.Fatal("unbounded repair budget")
	}
}
