package app

import (
	"encoding/json"

	"github.com/shengjuntu/rundesk/internal/store"
	"github.com/your-org/kun/sdk/evaluation"
	p "github.com/your-org/kun/sdk/protocol"
)

// Use terminal responses only. Do not treat plans, interim commentary,
// deltas or the absence of a reply as a successful negative assertion.
type comparisonEvidence struct {
	reply        string
	replyID      int64
	calls, tools int
	tokens       *int64
	budget       *p.BudgetUsage
	finished     bool
}

func (ev *comparisonEvidence) add(s Session, event store.Event) {
	if s.RuntimeKind == "kun" {
		switch event.Method {
		case "kun/model.completed", "kun/run.finished":
			var k p.Event
			if json.Unmarshal(event.Data, &k) != nil || k.RunID != s.RunID || k.SessionID != s.ID || k.Type != event.Method {
				return
			}
			var data struct {
				Budget  *p.BudgetUsage `json:"budget"`
				Message p.Message      `json:"message"`
				Purpose string         `json:"purpose"`
				Status  string         `json:"status"`
			}
			if json.Unmarshal(k.Data, &data) != nil {
				return
			}
			if k.Type == "kun/run.finished" {
				ev.budget = data.Budget
				ev.finished = data.Status == "completed"
			} else {
				ev.calls++
				ev.reply, ev.replyID = "", 0
				if data.Purpose == "act" && len(data.Message.ToolCalls) == 0 && data.Message.Role == "assistant" && data.Message.Content != "" {
					ev.reply, ev.replyID = data.Message.Content, event.ID
				}
			}
		}
		return
	}
	if event.Direction != "in" || (event.Method != "item/completed" && event.Method != "thread/tokenUsage/updated" && event.Method != "turn/completed") {
		return
	}
	var raw struct {
		Params struct {
			TurnID   string `json:"turnId"`
			ThreadID string `json:"threadId"`
			Turn     struct {
				ID     string `json:"id"`
				Status string `json:"status"`
			} `json:"turn"`
			Item struct {
				Type  string `json:"type"`
				Text  string `json:"text"`
				Phase string `json:"phase"`
			} `json:"item"`
			TokenUsage struct {
				Total struct {
					Tokens *int64 `json:"totalTokens"`
				} `json:"total"`
			} `json:"tokenUsage"`
		} `json:"params"`
	}
	if json.Unmarshal(event.Data, &raw) != nil {
		return
	}
	v := raw.Params
	if s.TurnID == "" || (v.ThreadID != "" && s.ThreadID != "" && s.ThreadID != v.ThreadID) {
		return
	}
	if event.Method == "turn/completed" {
		if v.Turn.ID == s.TurnID {
			ev.finished = v.Turn.Status == "completed"
		}
		return
	}
	if v.TurnID != s.TurnID {
		return
	}
	if event.Method == "thread/tokenUsage/updated" {
		// Each comparison creates a new thread. Its last cumulative snapshot
		// covers this one turn. Repeated snapshots must not be summed.
		n := v.TokenUsage.Total.Tokens
		if n != nil && *n >= 0 {
			ev.tokens = n
		}
		return
	}
	switch v.Item.Type {
	case "agentMessage":
		if v.Item.Phase != "commentary" && v.Item.Text != "" {
			ev.reply, ev.replyID = v.Item.Text, event.ID
		}
	case "commandExecution", "fileChange", "mcpToolCall", "dynamicToolCall", "webSearch", "imageView", "collabAgentToolCall":
		ev.tools++
	}
}

func (m *Manager) scoreComparison(a *EngineSample, s Session, w Workspace, c KunTaskCase) {
	a.Outcome = "unknown"
	if s.Status != "completed" {
		a.Reason = "execution_incomplete"
		return
	}
	var ev comparisonEvidence
	// Bound the journal scan. Missing or incomplete evidence is never a win.
	for n := 0; n < 200; n++ {
		events, err := m.Store.Events(s.ID, a.Through, 100)
		if err != nil {
			a.Reason = "journal_unavailable"
			return
		}
		for _, event := range events {
			a.Through = event.ID
			ev.add(s, event)
		}
		if len(events) < 100 {
			break
		}
		if n == 199 {
			a.Reason = "journal_limit"
			return
		}
	}
	if !ev.finished {
		a.Reason = "terminal_missing"
		return
	}
	if a.Engine == "kun" {
		if b := ev.budget; b != nil {
			a.ModelCalls, a.ToolCalls, a.Replans = &ev.calls, &b.ToolCalls, &b.Replans
			if ev.calls > 0 && b.UnreportedModelCalls == 0 {
				a.Tokens = &b.ReportedTokens
			}
		}
	} else {
		a.Tokens, a.ToolCalls = ev.tokens, &ev.tools
	}
	if ev.replyID == 0 || len(ev.reply) > maxKunEvaluationReply {
		a.Reason = "reply_missing_or_large"
		return
	}
	a.ReplyEventID = ev.replyID
	a.Outcome = "pass"
	for i, r := range c.Rules {
		row := KunRuleResult{Index: i, Kind: r.Kind, Status: "pass", Reason: "matched", EventID: ev.replyID}
		if !matchesReply(ev.reply, r) {
			row.Status, row.Reason = "fail", "not_matched"
			a.Outcome = "fail"
		}
		a.ReplyRules = append(a.ReplyRules, row)
	}
	a.Artifacts = evaluation.CaptureArtifacts(w.Path, c.ArtifactRules)
	if a.Artifacts != nil {
		for _, r := range a.Artifacts.Results {
			if r.Status == "fail" || (r.Status == "unknown" && a.Outcome != "fail") {
				a.Outcome = r.Status
			}
		}
	}
	if current, err := m.Session(s.ID); err != nil || current.RunID != s.RunID || current.Status != "completed" {
		a.Outcome, a.Reason = "unknown", "session_changed"
	}
}

// Count only pairs with two known verdicts. A missing measurement never
// contributes a zero to either average.
type EnginePairSummary struct {
	BothPass   int `json:"bothPass"`
	KunOnly    int `json:"kunOnly"`
	CodexOnly  int `json:"codexOnly"`
	BothFail   int `json:"bothFail"`
	Unresolved int `json:"unresolved"`
}

func pairSummary(rows []EngineSample) EnginePairSummary {
	var counts EnginePairSummary
	pairs := map[string]map[string]string{}
	for _, a := range rows {
		if pairs[a.CaseKey] == nil {
			pairs[a.CaseKey] = map[string]string{}
		}
		pairs[a.CaseKey][a.Engine] = a.Outcome
	}
	for _, p := range pairs {
		switch p["kun"] + "/" + p["codex"] {
		case "pass/pass":
			counts.BothPass++
		case "pass/fail":
			counts.KunOnly++
		case "fail/pass":
			counts.CodexOnly++
		case "fail/fail":
			counts.BothFail++
		default:
			counts.Unresolved++
		}
	}
	return counts
}
