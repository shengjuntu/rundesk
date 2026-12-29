package kun

import (
	p "github.com/your-org/kun/sdk/protocol"
	"testing"
)

func TestNormalizeContentToolCall(t *testing.T) {
	m := p.Message{Role: "assistant", Content: `<tool_call>{"name":"read_file","arguments":{"path":"data.txt"}}</tool_call>`}
	normalizeContentToolCall(&m)
	if m.Content != "" || len(m.ToolCalls) != 1 || m.ToolCalls[0].Function.Name != "read_file" || m.ToolCalls[0].Function.Arguments != `{"path":"data.txt"}` {
		t.Fatalf("content tool call was not normalized: %+v", m)
	}
}

func TestNormalizeContentToolCallKeepsFinalText(t *testing.T) {
	m := p.Message{Role: "assistant", Content: `{"answer":"READY"}`}
	normalizeContentToolCall(&m)
	if m.Content == "" || len(m.ToolCalls) != 0 {
		t.Fatalf("ordinary JSON answer was converted: %+v", m)
	}
}

func TestRepairQwenReadArguments(t *testing.T) {
	call := p.ToolCall{Function: p.Function{Name: "read_file", Arguments: `{"path":"settings.ini","content":"port=8080"}`}}
	fixed, changed := repairQwenReadArguments("Qwen2.5-Coder-0.5B", call)
	if !changed || fixed.Function.Arguments != `{"path":"settings.ini"}` {
		t.Fatalf("read-only Qwen repair failed: %s %v", fixed.Function.Arguments, changed)
	}
	if _, changed = repairQwenReadArguments("gpt-6", call); changed {
		t.Fatal("non-Qwen calls must remain strict")
	}
}

func TestNormalizeMarkdownToolCall(t *testing.T) {
	m := p.Message{Role: "assistant", Content: "```json\n{\"name\":\"read_file\",\"arguments\":{\"path\":\"data.txt\"}}\n```"}
	normalizeContentToolCall(&m)
	if len(m.ToolCalls) != 1 || m.ToolCalls[0].Function.Name != "read_file" {
		t.Fatalf("markdown tool call was not normalized: %+v", m)
	}
}
