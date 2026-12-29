package tracequery

import (
	"fmt"
	"strings"
	"testing"
)

func TestAgentBoundariesAtSnapshot(t *testing.T) {
	j, path := unifiedFixture(t)
	add := func(run, method, status string) int64 {
		e := unifiedAdd(t, j, "item/"+method, "in", map[string]any{
			"runId": run, "params": map[string]any{"turnId": "turn-" + run, "threadId": "context", "item": map[string]any{
				"id": "wait", "type": "collabAgentToolCall", "tool": "wait", "senderThreadId": "root", "receiverThreadIds": []string{"one", "two", "one"},
				"agentsStates": map[string]any{"one": map[string]any{"status": status, "message": "result", "unrelated": "ignore"}}}}})
		return e.ID
	}
	unifiedAdd(t, j, "run/input", "in", map[string]any{"runId": "r"})
	first := add("r", "started", "running")
	second := add("r", "completed", "errored")
	last := add("other", "completed", "completed")
	read := func(through int64) Step {
		r := unifiedRead(t, path, through)
		v, err := r.Call("trace_find_steps", Args{RunID: "r", Type: "collabAgentToolCall"})
		if err != nil {
			t.Fatal(err)
		}
		list := v.(map[string]any)["steps"].([]Step)
		if len(list) != 1 {
			t.Fatalf("steps: %+v", list)
		}
		return list[0]
	}
	a := read(first)
	if len(a.Collaboration) != 1 || a.EndObserved || a.Collaboration[0].EventID != first || a.Collaboration[0].Phase != "start" {
		t.Fatalf("early: %+v", a)
	}
	b := read(last)
	if len(b.Collaboration) != 2 || !b.EndObserved || b.Status != "completed" {
		t.Fatalf("pair: %+v", b)
	}
	x, y := b.Collaboration[0], b.Collaboration[1]
	if x.ThreadID != "context" || x.SenderThreadID != "root" || len(x.ReceiverThreadIDs) != 2 || x.States[0].Status != "running" ||
		y.EventID != second || y.Phase != "end" || len(y.States) != 1 || y.States[0].ThreadID != "one" || y.States[0].Status != "errored" || y.States[0].Message != "result" {
		t.Fatalf("observations: %+v", b.Collaboration)
	}
}
func TestAgentBoundsAndMissingStart(t *testing.T) {
	states := map[string]any{}
	ids := []string{strings.Repeat("x", 257), " "}
	for i := 0; i < 40; i++ {
		id := fmt.Sprintf("%02d", i)
		ids = append(ids, id)
		states[id] = map[string]any{"status": "running", "message": strings.Repeat("甲", 1000)}
	}
	p := project(t, input("r"), item("completed", "t", "a", map[string]any{"type": "collabAgentToolCall", "tool": "spawnAgent", "senderThreadId": strings.Repeat("x", 257), "receiverThreadIds": ids, "agentsStates": states, "prompt": strings.Repeat("乙", 4000)}), item("started", "t", "b", nil))
	s := stepsOf(p, "collabAgentToolCall")[0]
	if s.StartObserved || len(s.Collaboration) != 1 || len(stepsOf(p, "commandExecution")[0].Collaboration) > 0 {
		t.Fatal("unexpected boundary")
	}
	o := s.Collaboration[0]
	n := 0
	for _, r := range o.States {
		n += len([]rune(r.Message))
	}
	if !o.Truncated || o.SenderThreadID != "" || len(o.ReceiverThreadIDs) != 32 || len(o.States) != 32 || o.States[0].ThreadID != "00" || n != 2048 || !strings.HasSuffix(o.Prompt, "[preview truncated]") {
		t.Fatalf("bad observation: %+v", o)
	}
}
