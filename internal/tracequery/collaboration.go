package tracequery

import (
	"sort"
	"strings"
	"unicode/utf8"
)

// Keep the two reports apart. The merged generic preview can overwrite an
// earlier state or spend its entire text budget before reaching receiver IDs.
type AgentObservation struct {
	EventID           int64         `json:"eventId"`
	Phase             string        `json:"phase"`
	Tool              string        `json:"tool,omitempty"`
	SenderThreadID    string        `json:"senderThreadId,omitempty"`
	ThreadID          string        `json:"threadId,omitempty"`
	ReceiverThreadIDs []string      `json:"receiverThreadIds,omitempty"`
	States            []AgentReport `json:"states,omitempty"`
	Prompt            string        `json:"prompt,omitempty"`
	Truncated         bool          `json:"truncated,omitempty"`
}

type AgentReport struct {
	ThreadID string `json:"threadId"`
	Status   string `json:"status,omitempty"`
	Message  string `json:"message,omitempty"`
}

// The caller supplies a redacted journal item. Never shorten an identity to
// fit the preview budget, since two different threads could then compare equal.
func agentObservation(id int64, phase string, params, item map[string]any) AgentObservation {
	const limit = 32
	o := AgentObservation{EventID: id, Phase: phase}
	identifier := func(v any) string {
		if v == nil {
			return ""
		}
		s, ok := v.(string)
		if !ok || len(s) > 256 || strings.Contains(s, "[redacted]") || strings.TrimSpace(s) == "" || s != strings.TrimSpace(s) || strings.ContainsAny(s, "\x00\r\n\t") {
			o.Truncated = true
			return ""
		}
		return s
	}
	o.Tool = identifier(item["tool"])
	o.SenderThreadID = identifier(item["senderThreadId"])
	o.ThreadID = identifier(params["threadId"])
	seen := map[string]bool{}
	receivers, ok := item["receiverThreadIds"].([]any)
	if !ok && item["receiverThreadIds"] != nil {
		o.Truncated = true
	}
	for _, v := range receivers {
		s := identifier(v)
		if s == "" || seen[s] {
			continue
		}
		if len(seen) == limit {
			o.Truncated = true
			break
		}
		seen[s] = true
		o.ReceiverThreadIDs = append(o.ReceiverThreadIDs, s)
	}
	states, ok := item["agentsStates"].(map[string]any)
	if !ok && item["agentsStates"] != nil {
		o.Truncated = true
	}
	keys := make([]string, 0, len(states))
	for k := range states {
		if identifier(k) != "" && !strings.Contains(k, "/_rundesk_observe/") {
			keys = append(keys, k)
		} else {
			o.Truncated = true
		}
	}
	sort.Strings(keys)
	budget := 2048
	for i, k := range keys {
		if i == limit {
			o.Truncated = true
			break
		}
		raw := obj(states[k])
		status := identifier(raw["status"])
		message := str(raw["message"])
		n := min(budget, 768)
		if utf8.RuneCountInString(message) > n {
			o.Truncated = true
			message = string([]rune(message)[:n])
		}
		budget -= utf8.RuneCountInString(message)
		o.States = append(o.States, AgentReport{ThreadID: k, Status: status, Message: message})
	}
	prompt := str(item["prompt"])
	o.Prompt = shortText(prompt, 1024)
	if o.Prompt != prompt {
		o.Truncated = true
	}
	return o
}
