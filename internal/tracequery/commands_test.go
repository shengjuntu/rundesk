package tracequery

import (
	"context"
	"fmt"
	"strings"
	"testing"
)

func TestCommandTranscriptGroupingAndAnchor(t *testing.T) {
	j, path := unifiedFixture(t)
	unifiedAdd(t, j, "run/input", "internal", map[string]any{"runId": "r", "input": map[string]string{"text": "inspect"}})
	var last int64
	for i := 0; i < 8; i++ {
		dir, code := "/work", 0
		if i == 5 {
			dir = "/other"
		}
		if i == 6 {
			code = 2
		}
		for _, phase := range []string{"started", "completed"} {
			item := map[string]any{"type": "commandExecution", "id": fmt.Sprint(i)}
			if phase == "started" {
				item["command"] = "test"
				item["cwd"] = dir
			} else {
				item["exitCode"] = code
				item["aggregatedOutput"] = fmt.Sprint(i)
			}
			last = unifiedAdd(t, j, "item/"+phase, "in", map[string]any{"runId": "r", "params": map[string]any{"turnId": "t", "item": item}}).ID
		}
	}
	r := unifiedRead(t, path, last)
	all := readTranscript(t, r, TranscriptArgs{Limit: 40})
	page := readTranscript(t, r, TranscriptArgs{Commands: true, Limit: 40})
	if page.Total != 8 || all.Total != 9 {
		t.Fatalf("filter: %d / %d", page.Total, all.Total)
	}
	first := page.Entries[0]
	if first.RepeatKey == "" || first.Command.Line != "test" || first.Command.Directory != "/work" || *first.Command.ExitCode != 0 {
		t.Fatal(first)
	}
	for i, e := range page.Entries {
		if e.ID != all.Entries[i+1].ID || len(e.Activity.Evidence) != 2 || entryText(e) != fmt.Sprint(i) {
			t.Fatal(e)
		}
		if (i < 5 || i == 7) != (first.RepeatKey == e.RepeatKey) {
			t.Fatal("request equality", i, e)
		}
		if i == 6 && (e.RepeatKey != "" || *e.Command.ExitCode != 2) {
			t.Fatal("nonzero exit folded")
		}
	}
	target := page.Entries[5].ID
	if p := readTranscript(t, r, TranscriptArgs{StepID: target, Limit: 3, Commands: true}); p.Offset != 3 || p.Entries[2].ID != target {
		t.Fatal("command page")
	}
	if p := readTranscript(t, r, TranscriptArgs{StepID: target, Limit: 3}); p.Offset != 6 || p.Entries[0].ID != target {
		t.Fatal("flow page")
	}
	for _, q := range []TranscriptArgs{{StepID: "missing"}, {StepID: target, RunID: "other"}, {StepID: target, Offset: 1}, {Commands: true, StepID: all.Entries[0].ID}} {
		if _, err := r.Transcript(context.Background(), q); err == nil {
			t.Fatal("accepted out-of-scope anchor", q)
		}
	}
}

func TestCommandDeltasCutoffAndMissingOutput(t *testing.T) {
	j, path := unifiedFixture(t)
	unifiedAdd(t, j, "run/input", "internal", map[string]any{"runId": "r"})
	send := func(method, turn, id, delta string) int64 {
		params := map[string]any{"turnId": turn, "itemId": id, "delta": delta, "item": map[string]any{"type": "commandExecution", "id": id, "command": "run"}}
		return unifiedAdd(t, j, method, "in", map[string]any{"runId": "r", "params": params}).ID
	}
	send("item/started", "t", "x", "")
	const method = "item/commandExecution/outputDelta"
	send(method, "other", "x", "foreign")
	send(method, "t", "y", "wrong")
	cut := send(method, "t", "x", "前")
	send(method, "t", "x", "后")
	send("item/completed", "t", "x", "")
	end := send(method, "t", "x", "late")
	for _, test := range []struct {
		id   int64
		text string
	}{{cut, "前"}, {end, "前后"}} {
		page := readTranscript(t, unifiedRead(t, path, test.id), TranscriptArgs{Commands: true})
		e := page.Entries[0]
		if entryText(e) != test.text || !e.ContentPartial || e.Command.ExitCode != nil || !e.Command.OutputKnown || e.RepeatKey != "" {
			t.Fatalf("%+v", e)
		}
		var prev int64
		for _, ref := range e.Activity.Evidence {
			if ref.EventID > test.id || ref.EventID <= prev {
				t.Fatal(ref)
			}
			prev = ref.EventID
		}
	}
}

func TestKunBashCommandHistory(t *testing.T) {
	j, path := unifiedFixture(t)
	unifiedAdd(t, j, "run/input", "internal", map[string]any{"runId": "k"})
	var end int64
	for i, name := range []string{"read_file", "bash", "bash", "bash"} {
		call := map[string]any{"id": fmt.Sprint(i), "function": map[string]string{"name": name, "arguments": `{"command":"make","apiKey":"secret"}`}}
		unifiedAdd(t, j, "kun/tool.started", "in", map[string]any{"sequence": 2*i + 1, "runId": "k", "data": map[string]any{"step": i + 1, "call": call}})
		out := `{"stdout":"start","stderr":"problem","exitCode":2,"truncated":true}`
		if i == 2 {
			out = `{"stdout":"","timedOut":true,"exitCode":null}`
		}
		if i == 3 {
			out = strings.Repeat("长", 14000)
		}
		end = unifiedAdd(t, j, "kun/tool.completed", "in", map[string]any{"sequence": 2*i + 2, "runId": "k", "data": map[string]any{"step": i + 1, "call": map[string]string{"id": fmt.Sprint(i)}, "output": out}}).ID
	}
	p := readTranscript(t, unifiedRead(t, path, end), TranscriptArgs{Commands: true})
	if p.Total != 3 {
		t.Fatal(p)
	}
	a, b, c := p.Entries[0], p.Entries[1], p.Entries[2]
	if a.Command.Line != "make" || !a.Command.Truncated || *a.Command.ExitCode != 2 || len(a.Blocks) != 2 || a.Blocks[1].Label != "stderr" || entryText(a) != "startproblem" {
		t.Fatal(a)
	}
	if !b.Command.OutputKnown || b.Command.ExitCode != nil || !b.Command.TimedOut || b.RepeatKey != "" {
		t.Fatal(b)
	}
	if !c.ContentTruncated || len([]rune(entryText(c))) != 12000 {
		t.Fatal("output bound")
	}
}
