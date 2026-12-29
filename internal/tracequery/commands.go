package tracequery

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/shengjuntu/rundesk/internal/redaction"
)

// CommandInfo only describes recorded work. A nil exit code and an explicitly
// empty output are different from a zero exit code and a missing output.
type CommandInfo struct {
	Line        string `json:"line"`
	Directory   string `json:"directory,omitempty"`
	ExitCode    *int64 `json:"exitCode,omitempty"`
	OutputKnown bool   `json:"outputKnown"`
	TimedOut    bool   `json:"timedOut,omitempty"`
	Cancelled   bool   `json:"cancelled,omitempty"`
	Truncated   bool   `json:"truncated,omitempty"`
}

func isCommand(s Step) bool {
	// Reused/replayed tools are not new executions. Step.Title retains the
	// start-only function name when an end record omits the function object.
	return s.Type == "commandExecution" || (s.Type == "toolCall" && s.Title == "bash")
}

// Decode JSON embedded inside tool arguments/results using the same redaction
// and numeric precision as the transcript. Never parse ordinary shell output.
func commandObject(v any) map[string]any {
	if raw, ok := v.(string); ok && json.Valid([]byte(raw)) {
		var d map[string]any
		dec := json.NewDecoder(strings.NewReader(raw))
		dec.UseNumber()
		if dec.Decode(&d) == nil {
			return obj(redaction.Fields(d))
		}
	}
	return obj(v)
}

func commandContent(e *TranscriptEntry, p map[string]any, terminal bool) {
	kun := e.Activity.Type == "toolCall"
	args, result := p, p
	if kun {
		args = commandObject(obj(obj(p["call"])["function"])["arguments"])
		result = commandObject(p["output"])
	}
	c := &CommandInfo{Line: str(args["command"]), Directory: str(args["cwd"]), TimedOut: result["timedOut"] == true, Cancelled: result["cancelled"] == true || result["canceled"] == true, Truncated: result["truncated"] == true}
	e.Command = c
	if code, ok := integer(result["exitCode"]); e.Activity.EndObserved && ok && code >= -9007199254740991 && code <= 9007199254740991 {
		c.ExitCode = &code
	}
	if utf8.RuneCountInString(c.Line) > 12000 {
		c.Line = shortText(c.Line, 11960)
		e.ContentTruncated = true
	}
	if utf8.RuneCountInString(c.Directory) > 2048 {
		c.Directory = shortText(c.Directory, 2010)
		e.ContentTruncated = true
	}
	emit := func(label string, value any) {
		if s, ok := value.(string); ok {
			c.OutputKnown = true
			if terminal || !kun && label != "结果" {
				e.add("code", s, label, "")
			}
		}
	}
	if kun {
		emit("stdout", result["stdout"])
		emit("stderr", result["stderr"])
		if !c.OutputKnown && p["output"] != nil {
			if len(result) > 0 {
				if terminal {
					e.structured(result, "结果")
				}
				c.OutputKnown = true
			} else {
				emit("结果", p["output"])
			}
		}
	} else {
		emit("结果", p["aggregatedOutput"])
		if !c.OutputKnown {
			emit("stdout", p["stdout"])
			emit("stderr", p["stderr"])
		}
	}
	if hasError(p["error"]) && (terminal || !kun) {
		e.structured(p["error"], "错误")
	}
}

// Exact, redacted request identity. Pairing, ordering and per-entry results
// stay intact. Changes of directory/parameters and incomplete records break runs.
func repeatKey(e *TranscriptEntry, p map[string]any) string {
	a := e.Activity
	if e.Role != "tool" || a.RunID == "" || (a.Status != "completed" && a.Status != "succeeded") ||
		!a.StartObserved || !a.EndObserved || a.EvidenceTruncated || len(a.Issues) > 0 || len(a.Missing) > 0 ||
		e.ContentTruncated || e.ContentUnavailable || e.ContentPartial || hasError(p["error"]) || p["isError"] == true {
		return ""
	}
	if c := e.Command; c != nil && (c.Line == "" || c.Truncated || c.Cancelled || c.TimedOut || !c.OutputKnown || c.ExitCode != nil && *c.ExitCode != 0) {
		return ""
	}
	var input any
	switch a.Type {
	case "commandExecution":
		input = []any{p["command"], p["cwd"], p["source"], p["shell"]}
	case "mcpToolCall", "dynamicToolCall":
		if str(p["tool"]) == "" || p["arguments"] == nil {
			return ""
		}
		input = []any{p["server"], p["namespace"], p["tool"], p["arguments"]}
	case "toolCall":
		fn := obj(obj(p["call"])["function"])
		if str(fn["name"]) == "" || fn["arguments"] == nil {
			return ""
		}
		args := fn["arguments"]
		if value, ok := args.(string); ok {
			if !json.Valid([]byte(value)) {
				return ""
			}
			args = commandObject(value)
			if len(obj(args)) == 0 && strings.TrimSpace(value) != "{}" {
				return ""
			}
		}
		input = []any{fn["name"], args}
	case "webSearch":
		if str(p["query"]) == "" {
			return ""
		}
		input = []any{p["query"], p["action"]}
	default:
		return ""
	}
	b, err := json.Marshal([]any{a.RunID, a.Source, a.Type, a.Native.ThreadID, a.Native.TurnID, input})
	if err != nil || strings.Contains(string(b), "[redacted]") || strings.Contains(string(b), "[preview truncated]") {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256(b))
}
