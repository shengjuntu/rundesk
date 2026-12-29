package kun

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
	"unicode/utf8"

	p "github.com/your-org/kun/sdk/protocol"
)

func contextRead(id string) p.ToolCall {
	return p.ToolCall{ID: id, Type: "function", Function: p.Function{Name: "read_file", Arguments: `{"path":"input.txt"}`}}
}

func TestReadStreakBoundaries(t *testing.T) {
	s := p.State{Config: p.Config{Budget: p.BudgetLimits{MaxRepeatedReads: 3}.Normalized(), MaxSteps: 20}}
	observe := func(c p.ToolCall, out string, want int, intent toolIntent, status string, extra ...p.ToolCall) {
		t.Helper()
		s.Messages = []p.Message{{Role: "assistant", ToolCalls: append([]p.ToolCall{c}, extra...)}}
		observeRead(&s, c, intent, toolResult{Output: out, IsError: status == "failed"}, status)
		if s.Budget.RepeatedReads != want {
			t.Fatalf("expected %d, got %+v", want, s.Budget)
		}
	}
	a, b := contextRead("a"), contextRead("b")
	b.Function.Arguments = `{ "path": "input.txt" }`
	observe(a, "old", 1, toolIntent{}, "succeeded")
	observe(b, "old", 2, toolIntent{}, "succeeded")
	observe(a, "changed", 1, toolIntent{}, "succeeded")
	c := a
	c.Function.Arguments = `{"path":"different.txt"}`
	observe(c, "changed", 1, toolIntent{}, "succeeded")
	observe(a, "changed", 0, toolIntent{}, "succeeded", b)
	observe(b, "changed", 1, toolIntent{}, "succeeded")
	observe(a, "changed", 0, toolIntent{}, "failed")
	observe(b, "changed", 1, toolIntent{}, "succeeded")
	observe(a, "changed", 0, toolIntent{MCP: &p.MCPTool{}}, "succeeded")
	observe(a, "changed", 1, toolIntent{}, "succeeded")
	observe(writeCall("w", "notes"), "changed", 0, toolIntent{}, "succeeded")
	for n := 1; n <= 3; n++ {
		observe(a, "same", n, toolIntent{}, "succeeded")
	}
	if budgetReason(s, "model") != "repeated_reads" || budgetReason(s, "tool") != "" {
		t.Fatal("guard must stop at a model boundary")
	}
	s.Config.Budget.MaxRepeatedReads = 0
	observe(a, "same", 0, toolIntent{}, "succeeded")
}

func TestBoundedReadBatchAndEvidence(t *testing.T) {
	s := p.State{Messages: []p.Message{{Role: "system", Content: "rules"}, {Role: "user", Content: "read"}},
		Actions: map[string]string{}, Config: p.Config{Budget: p.BudgetLimits{MaxContextBytes: 16384}}}
	a, b, c, d := contextRead("a"), contextRead("b"), contextRead("c"), contextRead("d")
	large := strings.Repeat("中文<&", 1800)
	for _, call := range []p.ToolCall{a, b} {
		s.Messages = append(s.Messages, p.Message{Role: "assistant", ToolCalls: []p.ToolCall{call}}, p.Message{Role: "tool", ToolCallID: call.ID, Content: large})
		s.Actions[call.ID] = "succeeded"
	}
	s.Messages = append(s.Messages, p.Message{Role: "assistant", ToolCalls: []p.ToolCall{c, d}},
		p.Message{Role: "tool", ToolCallID: c.ID, Content: "observed"}, p.Message{Role: "tool", ToolCallID: d.ID, Content: "failure"})
	s.Actions["c"] = "succeeded"
	s.Actions["d"] = "failed"
	before := clone(s)
	bnd, err := (boundedMemory{}).Build(s)
	if err != nil || bnd.Deduplicated != 1 || bnd.Shortened != 1 || bnd.OriginalBytes != len(p.JSON(requestBody(before))) || bnd.Bytes != len(p.JSON(requestBody(s))) || bnd.Bytes > 16384 {
		t.Fatalf("%v %d %d %d", err, bnd.Deduplicated, bnd.Shortened, bnd.Bytes)
	}
	if !utf8.ValidString(bnd.Messages[5].Content) || !strings.Contains(bnd.Messages[5].Content, "tool trace") {
		t.Fatal("invalid excerpt")
	}
	for i, m := range bnd.Messages {
		old := before.Messages[i]
		if i == 3 || i == 5 {
			old.Content = m.Content
		}
		if fingerprint(old) != fingerprint(m) {
			t.Fatalf("changed protected message %d", i)
		}
	}
	before.Actions["a"] = "failed"
	if _, err := (boundedMemory{}).Build(before); err != budgetError("context_bytes") {
		t.Fatalf("error observation must never be compacted: %v", err)
	}
}

func TestWindowRetainsSteeringAndPlan(t *testing.T) {
	s := p.State{Messages: []p.Message{{Role: "system", Content: "rules"}, {Role: "user", Content: strings.Repeat("x", 18000)}, {Role: "assistant", Content: "old final"}, {Role: "user", Content: "goal"}, {Role: "assistant", ToolCalls: []p.ToolCall{contextRead("x")}}, {Role: "tool", ToolCallID: "x", Content: "observed"}, {Role: "user", Content: "steer"}},
		Harness: p.Harness{ID: "plan-act-v1"}, Modules: map[string]p.ModuleState{"planning": {Phase: "ready", Data: p.JSON(planData{MessageCount: 4, Plan: "review", Step: 1})}}, Config: p.Config{Budget: p.BudgetLimits{MaxContextBytes: 16384}}}
	s.Budget.HistoryMessagesRetained = 2
	trimConversation(&s, false)
	ms := requestBody(s)["messages"].([]p.Message)
	if len(ms) != 6 || s.Budget.HistoryMessagesDropped != 2 || !strings.Contains(ms[0].Content, "rules") || ms[1].Content != "goal" || !strings.Contains(ms[2].Content, "review") || ms[3].ToolCalls[0].ID != ms[4].ToolCallID || ms[5].Content != "steer" {
		t.Fatal("turn or plan order changed")
	}
}

func TestOversizeRequestStopsBeforeModel(t *testing.T) {
	var count atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { count.Add(1); final(w, "unexpected") }))
	defer server.Close()
	e := newTestEngine(t)
	in := startRequest(t, server.URL)
	in.Config.Harness.Memory = "bounded-history-v1"
	in.Config.Budget.MaxContextBytes = 16384
	in.Input = strings.Repeat("x", 18000)
	if _, err := e.Start(in); err != nil {
		t.Fatal(err)
	}
	s := waitTerminal(t, e)
	if count.Load() != 0 || s.Status != "failed" || s.Budget.StopReason != "context_bytes" || s.Messages[len(s.Messages)-1].Content != in.Input {
		t.Fatalf("wrong stop: %s %+v", s.Status, s.Budget)
	}
}

func TestReadGuardRechecksChangedFiles(t *testing.T) {
	var count atomic.Int32
	dir := t.TempDir()
	path := filepath.Join(dir, "input.txt")
	if err := os.WriteFile(path, []byte("first"), 0600); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := count.Add(1)
		if n == 2 {
			if err := os.WriteFile(path, []byte("updated"), 0600); err != nil {
				t.Error(err)
			}
		}
		modelTools(w, []p.ToolCall{contextRead(fmt.Sprint(n))}, nil)
	}))
	defer server.Close()
	e := newTestEngine(t)
	in := startRequest(t, server.URL)
	in.Workspace = dir
	in.Config.Harness.Memory = "bounded-history-v1"
	in.Config.Budget.MaxRepeatedReads = 2
	if _, err := e.Start(in); err != nil {
		t.Fatal(err)
	}
	s := waitTerminal(t, e)
	if count.Load() != 3 || s.Status != "failed" || s.Budget.StopReason != "repeated_reads" || s.Budget.ToolCalls != 3 {
		t.Fatalf("wrong stop: %s %+v", s.Status, s.Budget)
	}
	var data map[string]any
	if err := json.Unmarshal(s.Modules["memory"].Data, &data); err != nil || data["maxContextBytes"] != float64(262144) {
		t.Fatal("missing memory metrics")
	}
}

func TestContextBudgetConfig(t *testing.T) {
	for _, b := range []p.BudgetLimits{{MaxContextBytes: 16383}, {MaxContextBytes: 2097153}, {MaxRepeatedReads: 1}, {MaxRepeatedReads: 101}, {MaxRepeatedReads: -1}} {
		if b.Validate() == nil {
			t.Fatalf("accepted invalid budget %+v", b)
		}
	}
	if (p.HarnessConfig{}).Normalized().Memory != "full-history-v1" || (p.BudgetLimits{}).Normalized().MaxRepeatedReads != 0 {
		t.Fatal("legacy defaults changed")
	}
}

func TestSteeringAfterReplyCannotEvictCurrentInput(t *testing.T) {
	s := p.State{Messages: []p.Message{{Role: "system", Content: "rules"}, {Role: "user", Content: "old"}, {Role: "assistant", Content: "previous"}, {Role: "user", Content: strings.Repeat("x", 13000)}}, Config: p.Config{Budget: p.BudgetLimits{MaxContextBytes: 16384}}}
	trimConversation(&s, true)
	s.Messages = append(s.Messages, p.Message{Role: "assistant", Content: "reply"}, p.Message{Role: "user", Content: strings.Repeat("y", 5000)})
	trimConversation(&s, false)
	if s.Budget.HistoryMessagesRetained != 0 || s.Budget.HistoryMessagesDropped != 2 || len(s.Messages) != 4 || len(s.Messages[1].Content) != 13000 {
		t.Fatal("steer removed goal")
	}
	if _, err := (boundedMemory{}).Build(s); err != budgetError("context_bytes") {
		t.Fatalf("expected explicit refusal to discard input: %v", err)
	}
}

func TestSteerResetsReadGuard(t *testing.T) {
	e := newTestEngine(t)
	var count atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := count.Add(1)
		if n == 2 {
			if _, err := e.Control(p.Control{RequestID: "steer-read", RunID: "run-one", ExpectedRevision: -1, Operation: "steer", Text: "check again"}); err != nil {
				t.Error(err)
			}
		}
		if n == 3 {
			final(w, "done")
			return
		}
		modelTools(w, []p.ToolCall{contextRead(fmt.Sprint(n))}, nil)
	}))
	defer server.Close()
	in := startRequest(t, server.URL)
	in.Config.Budget.MaxRepeatedReads = 2
	in.Config.Harness.Memory = "bounded-history-v1"
	if err := os.WriteFile(filepath.Join(in.Workspace, "input.txt"), []byte("same"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := e.Start(in); err != nil {
		t.Fatal(err)
	}
	s := waitTerminal(t, e)
	if count.Load() != 3 || s.Status != "completed" || s.Budget.RepeatedReads != 0 {
		t.Fatalf("steer did not reset guard %s %+v", s.Status, s.Budget)
	}
}
