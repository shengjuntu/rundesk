package kun

import (
	"encoding/json"
	"fmt"
	"unicode/utf8"

	p "github.com/your-org/kun/sdk/protocol"
)

// Forks, diagnostic traces and Fast programs have separate replay semantics.
func ordinaryContext(s p.State) bool {
	return s.Fork == nil && s.Fast == nil && s.Diagnostic == nil
}

func readSignature(call p.ToolCall, output string) string {
	switch call.Function.Name {
	case "read_file", "list_files", "grep", "find":
	default:
		return ""
	}
	var args map[string]any
	if json.Unmarshal([]byte(call.Function.Arguments), &args) != nil || args == nil {
		return ""
	}
	// JSON map keys are sorted. Provider-generated call IDs are intentionally excluded.
	return fingerprint([]any{call.Function.Name, args, output})
}

func resetReadStreak(b *p.BudgetUsage) {
	b.LastReadSignature, b.RepeatedReads = "", 0
}

// Called before appending the observation, so only a single-call assistant
// turn qualifies. Intervening instructions and multi-call batches break a run.
func observeRead(s *p.State, call p.ToolCall, intent toolIntent, result toolResult, status string) {
	b := &s.Budget
	signature := ""
	if s.Config.Budget.MaxRepeatedReads > 0 && ordinaryContext(*s) && intent.MCP == nil && status == "succeeded" && !result.IsError && len(s.Messages) > 0 {
		prev := s.Messages[len(s.Messages)-1]
		if prev.Role == "assistant" && len(prev.ToolCalls) == 1 && prev.ToolCalls[0].ID == call.ID {
			signature = readSignature(call, result.Output)
		}
	}
	if signature == "" || signature != b.LastReadSignature {
		resetReadStreak(b)
	}
	if signature != "" {
		b.LastReadSignature = signature
		b.RepeatedReads++
	}
}

type boundedMemory struct{}

func (boundedMemory) Version() p.ModuleVersion { return moduleVersion("bounded-history-v1") }

func contextLimit(s p.State) int {
	if n := s.Config.Budget.MaxContextBytes; n > 0 {
		return n
	}
	return 256 << 10
}

// Remove only prefixes ending at user-turn boundaries. At admission the
// last message is always the new user input, even after an interrupted run.
// Never split a tool batch or mistake a steering message for a completed turn.
func trimConversation(s *p.State, admission bool) {
	ms := s.Messages
	if admission {
		s.Budget.HistoryMessagesRetained = len(ms) - 2
	}
	prior := s.Budget.HistoryMessagesRetained
	// Current-run replies can be followed by a queued steer. Only the prefix
	// inherited at Start is eligible, even after a checkpoint or a policy switch.
	if prior <= 0 || prior > len(ms)-2 {
		return
	}
	body, state := len(p.JSON(requestBody(*s))), 0
	if admission {
		state = len(p.JSON(*s))
	}
	limit := contextLimit(*s)
	if body <= limit && state <= 2<<20 {
		return
	}
	const note = "\nEarlier conversation turns were omitted for space. Ask for clarification if needed."
	overhead := 0
	if s.Budget.HistoryMessagesDropped == 0 {
		overhead = len(p.JSON(note)) - 2
	}
	cut := 1
	for i := 1; i <= prior; i++ {
		removed := len(p.JSON(ms[i])) + 1
		body -= removed
		state -= removed
		if i == prior || (ms[i+1].Role == "user" && ms[i].Role == "assistant" && len(ms[i].ToolCalls) == 0) {
			cut = i + 1
			if body+overhead <= limit && state+overhead+64 <= 2<<20 {
				break
			}
		}
	}
	if cut == 1 {
		return
	}
	// The advisory plan is spliced in by index. Shift it by exactly the
	// removed prefix length so it stays before all subsequent actions.
	if mod := s.Modules["planning"]; s.Harness.ID == "plan-act-v1" && (mod.Phase == "ready" || mod.Phase == "replanning") {
		var plan planData
		if json.Unmarshal(mod.Data, &plan) != nil || plan.MessageCount < cut {
			return
		}
		plan.MessageCount -= cut - 1
		mod.Data = p.JSON(plan)
		s.Modules["planning"] = mod
	}
	system := ms[0]
	if overhead > 0 {
		system.Content += note
	}
	s.Messages = append([]p.Message{system}, ms[cut:]...)
	s.Budget.HistoryMessagesDropped += cut - 1
	s.Budget.HistoryMessagesRetained -= cut - 1
}

func excerpt(text string) string {
	head, tail := 128, len(text)-128
	for !utf8.RuneStart(text[head]) {
		head--
	}
	for !utf8.RuneStart(text[tail]) {
		tail++
	}
	return text[:head] + fmt.Sprintf("\n[Kun omitted %d bytes. Full output in tool trace. Read again if needed.]\n", tail-head) + text[tail:]
}

// Build operates on prepareContext's working copy. Keep all message roles,
// IDs and indices stable (including the explicit plan insertion point).
func (boundedMemory) Build(s p.State) (ContextBundle, error) {
	if !ordinaryContext(s) {
		return (fixedMemory{}).Build(s)
	}
	size := len(p.JSON(requestBody(s)))
	b := ContextBundle{Messages: s.Messages, Tools: s.ToolDefinitions, Bytes: size, OriginalBytes: size, Limit: contextLimit(s)}
	start := len(s.Messages)
	for start > 0 && s.Messages[start-1].Role != "user" {
		start--
	}
	calls := map[string]p.ToolCall{}
	latest := -1
	for i := start; i < len(s.Messages); i++ {
		m := s.Messages[i]
		if m.Role == "assistant" && len(m.ToolCalls) > 0 {
			latest = i
			for _, call := range m.ToolCalls {
				calls[call.ID] = call
			}
		}
	}
	replace := func(i int, text string) {
		prev := len(p.JSON(s.Messages[i].Content))
		s.Messages[i].Content = text
		b.Bytes += len(p.JSON(text)) - prev
	}
	// First eliminate exact duplicates. The newest batch always remains complete.
	// Process other large reads oldest first only when the wire budget requires it.
	seen := map[string]bool{}
	var candidates []int
	for i := len(s.Messages) - 1; i >= start; i-- {
		m := s.Messages[i]
		if m.Role != "tool" || len(m.Content) <= 512 || s.Actions[m.ToolCallID] != "succeeded" {
			continue
		}
		sig := readSignature(calls[m.ToolCallID], m.Content)
		if sig == "" {
			continue
		}
		if i < latest {
			if seen[sig] {
				replace(i, fmt.Sprintf("[Kun omitted an identical %d-byte read. See the later matching call or the tool trace.]", len(m.Content)))
				b.Deduplicated++
			} else {
				candidates = append(candidates, i)
			}
		}
		seen[sig] = true
	}
	for j := len(candidates) - 1; j >= 0 && b.Bytes > b.Limit; j-- {
		i := candidates[j]
		replace(i, excerpt(s.Messages[i].Content))
		b.Shortened++
	}
	if b.Deduplicated+b.Shortened > 0 {
		b.Bytes = len(p.JSON(requestBody(s)))
	}
	if b.Bytes > b.Limit {
		return b, budgetError("context_bytes")
	}
	return b, nil
}
