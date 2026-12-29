package app

import (
	"strings"
	"time"
)

type BotWatch struct {
	Source    string `json:"source"`
	Condition string `json:"condition"`
	Baseline  string `json:"baseline,omitempty"`
}

// Each check covers one source and condition in the action's frozen watch.
// Global ingestion coverage cannot satisfy a source check.
type BotSourceCheck struct {
	Source      string `json:"source"`
	Outcome     string `json:"outcome"`
	CheckedAt   string `json:"checkedAt"`
	Through     string `json:"through,omitempty"`
	EvidenceRef string `json:"evidenceRef,omitempty"`
	Baseline    string `json:"baseline,omitempty"`
	Detail      string `json:"detail,omitempty"`
}

func botValidateWatch(q BotQuestion) error {
	w := q.Watch
	if w == nil {
		return nil
	}
	if q.DueAt == "" || strings.TrimSpace(w.Source) == "" || w.Source != strings.TrimSpace(w.Source) || !botBounded(w.Source, 2048) ||
		strings.TrimSpace(w.Condition) == "" || !botBounded(w.Condition, 1000) || !botBounded(w.Baseline, 512) {
		return botBad("指定来源的复查需要时间、来源标识和核查条件")
	}
	return nil
}

func botValidateSourceResult(a BotAction, in BotResultInput, now time.Time) error {
	if a.Kind != "observe" || a.Watch == nil {
		if in.Check != nil {
			return botBad("来源核查结果仅适用于指定来源的观察行动")
		}
		return nil
	}
	c := in.Check
	if c == nil || c.Source != a.Watch.Source {
		return botBad("请提交与本次观察来源相同的核查结果")
	}
	if in.Error != "" || in.Coverage != nil || in.Changed || in.Judgment != "" || len(in.Evidence) > 0 || len(in.Questions) > 0 || in.NextQuestion != "" || in.NextCheckAt != "" {
		return botBad("请单独提交来源核查结果")
	}
	if !botBounded(c.Baseline, 512) || !botBounded(c.EvidenceRef, 3000) || !botBounded(c.Detail, 1000) {
		return botBad("来源核查记录过长")
	}
	checked, err := botMoment(c.CheckedAt)
	started, _ := botMoment(a.CreatedAt)
	// Some clients timestamp reads with second precision.
	if err != nil || checked.Before(started.Truncate(time.Second)) || checked.After(now.Add(time.Minute)) {
		return botBad("核查时间必须对应本次行动")
	}
	if c.Through != "" {
		through, err := botMoment(c.Through)
		if err != nil || through.After(checked) {
			return botBad("覆盖时间不能晚于核查时间")
		}
	}
	switch c.Outcome {
	case "changed", "no_change":
		if strings.TrimSpace(c.EvidenceRef) == "" {
			return botBad("来源核查需要可回查的证据引用")
		}
		if c.Outcome == "no_change" {
			through, err := botMoment(c.Through)
			if err != nil || !botDue(a.DueAt, through) {
				return botBad("判断没有变化需要覆盖本次复查时间")
			}
		}
	case "unavailable":
		if c.Through != "" {
			return botBad("来源不可用时无法确认覆盖时间")
		}
		// The first successful sample establishes a comparison point without
		// asserting either change or stability. Later failures cannot replace it.
		if c.Baseline != "" && (a.Watch.Baseline != "" || strings.TrimSpace(c.EvidenceRef) == "") {
			return botBad("仅首次取样且有证据引用时可以建立初始基准")
		}
	default:
		return botBad("未知的来源核查结果")
	}
	return nil
}

func botPlanSourceAction(a *BotAction, q BotAgendaItem) {
	watch := *q.Watch
	a.Watch, a.DueAt, a.Question, a.AgendaID = &watch, q.DueAt, q.Question, q.ID
	a.Kind, a.Reason = "observe", "due"
	if !q.PendingInvestigation || q.LastCheck == nil {
		return
	}
	c := *q.LastCheck
	a.Kind, a.Reason, a.Check = "investigate", "source_changed", &c
	summary := c.Detail
	if summary == "" {
		summary = q.Question
	}
	id := botHash([]string{q.ID, c.CheckedAt, c.EvidenceRef})
	a.Materials = []BotObservation{{ID: id, Kind: "source_check", Title: watch.Condition, Summary: summary, Ref: c.EvidenceRef, ObservedAt: c.CheckedAt, Fingerprint: c.Baseline}}
	a.BasisIDs = []string{id}
}

func botAdvanceSourceCheck(b *storedBot, a BotAction, c *BotSourceCheck, now time.Time) error {
	for i := range b.Agenda {
		q := &b.Agenda[i]
		if q.ID != a.AgendaID || q.Watch == nil {
			continue
		}
		q.LastCheck = c
		q.RetryAt = ""
		if c.Baseline != "" {
			q.Watch.Baseline = c.Baseline
		}
		switch c.Outcome {
		case "changed":
			q.PendingInvestigation = true
			next := newBotAction(b, now)
			botPlanSourceAction(next, *q)
			b.Action, b.LastDecision = next, next.Kind
		case "no_change":
			q.DueAt = now.Add(24 * time.Hour).UTC().Format(time.RFC3339Nano)
		case "unavailable":
			q.RetryAt = now.Add(time.Hour).UTC().Format(time.RFC3339Nano)
		}
		return nil
	}
	return botConflict("核查议程项已被替换")
}
