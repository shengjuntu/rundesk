package kunproto

import (
	"encoding/json"
	"fmt"
)

// Module versions are persisted and checked during checkpoint restoration.
type ModuleVersion struct {
	ID                 string `json:"id"`
	Version            string `json:"version"`
	StateSchemaVersion int    `json:"stateSchemaVersion"`
}
type ModuleState struct {
	Implementation ModuleVersion   `json:"implementation"`
	Phase          string          `json:"phase"`
	Data           json.RawMessage `json:"data"`
}
type Harness struct {
	ID       string                   `json:"id"`
	Version  string                   `json:"version"`
	Revision int                      `json:"revision"`
	Modules  map[string]ModuleVersion `json:"modules"`
}
type BudgetLimits struct {
	MaxReplans             int   `json:"maxReplans,omitempty"`
	MaxContextBytes        int   `json:"maxContextBytes,omitempty"`
	MaxRepeatedReads       int   `json:"maxRepeatedReads,omitempty"`
	MaxToolCalls           int   `json:"maxToolCalls"`
	MaxTotalTokens         int64 `json:"maxTotalTokens"`
	MaxActiveSeconds       int   `json:"maxActiveSeconds"`
	MaxConsecutiveFailures int   `json:"maxConsecutiveFailures"`
}

func (b BudgetLimits) Normalized() BudgetLimits {
	if b.MaxToolCalls == 0 {
		b.MaxToolCalls = 64
	}
	if b.MaxActiveSeconds == 0 {
		b.MaxActiveSeconds = 900
	}
	if b.MaxConsecutiveFailures == 0 {
		b.MaxConsecutiveFailures = 3
	}
	return b
}
func (b BudgetLimits) Validate() error {
	b = b.Normalized()
	if b.MaxReplans < 0 || b.MaxReplans > 8 {
		return fmt.Errorf("maxReplans must be 0–8")
	}
	if b.MaxContextBytes != 0 && (b.MaxContextBytes < 16<<10 || b.MaxContextBytes > 2<<20) {
		return fmt.Errorf("maxContextBytes must be zero or 16384–2097152")
	}
	if b.MaxRepeatedReads != 0 && (b.MaxRepeatedReads < 2 || b.MaxRepeatedReads > 100) {
		return fmt.Errorf("maxRepeatedReads must be zero or 2–100")
	}
	if b.MaxToolCalls < 1 || b.MaxToolCalls > 3200 || b.MaxTotalTokens < 0 || b.MaxTotalTokens > 1_000_000_000 || b.MaxActiveSeconds < 1 || b.MaxActiveSeconds > 86400 || b.MaxConsecutiveFailures < 1 || b.MaxConsecutiveFailures > 100 {
		return fmt.Errorf("invalid Kun budget limits")
	}
	return nil
}

type BudgetUsage struct {
	Replans                 int    `json:"replans,omitempty"`
	RepeatedReads           int    `json:"repeatedReads,omitempty"`
	LastReadSignature       string `json:"lastReadSignature,omitempty"`
	HistoryMessagesDropped  int    `json:"historyMessagesDropped,omitempty"`
	HistoryMessagesRetained int    `json:"historyMessagesRetained,omitempty"`
	ToolCalls               int    `json:"toolCalls"`
	ReportedTokens          int64  `json:"reportedTokens"`
	UnreportedModelCalls    int    `json:"unreportedModelCalls"`
	ConsecutiveFailures     int    `json:"consecutiveFailures"`
	ActiveMillis            int64  `json:"activeMillis"`
	WaitMillis              int64  `json:"waitMillis"`
	StopReason              string `json:"stopReason,omitempty"`
}
