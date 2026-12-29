package app

import (
	"strings"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
)

func botAddQuestion(b *storedBot, q BotQuestion) error {
	q.Question = strings.TrimSpace(q.Question)
	if q.Question == "" || !botBounded(q.Question, 1000) || q.Priority < 0 || q.Priority > 10 {
		return botBad("议程问题或优先级无效")
	}
	if err := botValidateWatch(q); err != nil {
		return err
	}
	if q.DueAt != "" {
		at, e := botMoment(q.DueAt)
		if e != nil {
			return e
		}
		q.DueAt = at.Format(time.RFC3339Nano)
	}
	normalized := strings.Join(strings.Fields(strings.ToLower(q.Question)), " ")
	plainID := botHash(normalized)
	id := plainID
	if q.Watch != nil {
		watch := *q.Watch
		q.Watch = &watch
		id = botHash([]string{normalized, q.Watch.Source, q.Watch.Condition})
	}
	item := BotAgendaItem{BotQuestion: q, ID: id}
	for i, old := range b.Agenda {
		// A legacy suggestion can repeat a watched question. Keep the
		// source-specific schedule and its checkpoint in that case.
		if old.Watch != nil && q.Watch == nil && strings.Join(strings.Fields(strings.ToLower(old.Question)), " ") == normalized {
			return nil
		}
		if old.ID != id && !(q.Watch != nil && old.Watch == nil && old.ID == plainID) {
			continue
		}
		if q.DueAt == "" {
			item.DueAt = old.DueAt
			item.RetryAt = old.RetryAt
			item.WaitingForCoverage = old.WaitingForCoverage
		}
		if old.Watch != nil && item.Watch != nil {
			item.LastCheck = old.LastCheck
			item.PendingInvestigation = old.PendingInvestigation
			if old.LastCheck != nil || item.Watch.Baseline == "" {
				item.Watch.Baseline = old.Watch.Baseline
			}
		}
		b.Agenda[i] = item
		return nil
	}
	if len(b.Agenda) >= 100 {
		return botBad("开放议程已达 100 项，请先合并或处理已有问题")
	}
	b.Agenda = append(b.Agenda, item)
	return nil
}
func botDue(s string, at time.Time) bool {
	when, e := botMoment(s)
	return e == nil && !when.After(at)
}
func botEligibleItem(v BotView, now time.Time) *BotAgendaItem {
	var selected *BotAgendaItem
	var selectedAt time.Time
	for i := range v.Agenda {
		q := &v.Agenda[i]
		at, err := botMoment(q.DueAt)
		if err != nil || at.After(now) || (q.RetryAt != "" && !botDue(q.RetryAt, now)) {
			continue
		}
		if selected == nil || q.Priority > selected.Priority || (q.Priority == selected.Priority && at.Before(selectedAt)) {
			selected, selectedAt = q, at
		}
	}
	return selected
}

// NextBotDue lets the RunDesk clock prepare due actions while the connector is
// offline. Observation-derived and initial actions are considered on adapter polls.
func NextBotDue(v BotView, now time.Time) bool {
	return v.Enabled && v.Action == nil && v.LastDecision != "blocked" && (v.BlockedUntil == "" || botDue(v.BlockedUntil, now)) && botEligibleItem(v, now) != nil
}

func newBotAction(b *storedBot, now time.Time) *BotAction {
	return &BotAction{ID: store.ID(), Epoch: b.Epoch, Question: b.Mission, Kind: "investigate", Materials: []BotObservation{}, Policy: "rules-v1", CreatedAt: now.UTC().Format(time.RFC3339Nano)}
}

func (m *Manager) planBotAction(b *storedBot, manual bool, now time.Time) (*BotAction, error) {
	if !manual && (b.LastDecision == "blocked" || (b.BlockedUntil != "" && !botDue(b.BlockedUntil, now))) {
		return nil, nil
	}
	a := newBotAction(b, now)
	due := botEligibleItem(b.BotView, now)
	switch {
	case due != nil && due.Watch != nil:
		botPlanSourceAction(a, *due)
		return a, nil
	case manual:
		a.Reason = "manual"
	case due != nil:
		a.Reason = "due"
		a.Question = due.Question
		a.AgendaID = due.ID
		through, _ := botMoment(b.Coverage.Through)
		at, _ := botMoment(due.DueAt)
		if b.Coverage.Status != "complete" || through.Before(at) {
			// First ask the adapter to check its coverage. If that check was
			// inconclusive, perform one focused investigation at the next
			// eligible wake, keeping the missing coverage explicit.
			if due.WaitingForCoverage {
				a.CoverageUncertain = true
			} else {
				a.Kind = "observe"
			}
		}
	case b.Initial:
		a.Reason = "initial"
	case b.Read < b.Tail:
		a.Reason = "evidence"
	default:
		return nil, nil
	}
	if !b.EventDriven || a.Reason == "evidence" {
		if err := m.botAssignObservations(b, a); err != nil {
			return nil, err
		}
	}
	if a.Reason == "evidence" && len(b.Agenda) > 0 {
		// An unscheduled question can be reconsidered on new material. Due
		// expectations retain their own clock and are never implicitly closed.
		best := -1
		for i, q := range b.Agenda {
			if q.DueAt == "" && (best < 0 || q.Priority > b.Agenda[best].Priority) {
				best = i
			}
		}
		if best >= 0 {
			a.Question = b.Agenda[best].Question
			a.AgendaID = b.Agenda[best].ID
		}
	}
	return a, nil
}

// Earlier clients consume bounded inbox pages. Event-driven missions assign
// one event at a time. Consecutive snapshots for the same event may be folded
// into its newest material. The durable count acknowledges exactly that prefix.
func (m *Manager) botAssignObservations(b *storedBot, a *BotAction) error {
	for n := b.Read + 1; n <= b.Tail && n-b.Read <= 16; n++ {
		var item BotObservation
		if err := m.Store.Get("bot.inbox", b.inboxID(n), &item); err != nil {
			return err
		}
		if !b.EventDriven {
			a.Materials = append(a.Materials, item)
			continue
		}
		if len(a.Materials) == 0 {
			a.Materials = append(a.Materials, item)
		} else {
			current := a.Materials[0]
			if current.Ref == "" || current.Ref != item.Ref || current.Kind != item.Kind {
				break
			}
			currentAt, firstErr := botMoment(current.ObservedAt)
			itemAt, nextErr := botMoment(item.ObservedAt)
			if firstErr != nil || nextErr != nil || !itemAt.Before(currentAt) {
				a.Materials[0] = item
			}
		}
		a.ObservationCount++
	}
	return nil
}

func (m *Manager) StepBot(appID, key string, in BotStepInput) (BotView, error) {
	return m.stepBotAt(appID, key, in, time.Now().UTC())
}
func (m *Manager) stepBotAt(appID, key string, in BotStepInput, now time.Time) (BotView, error) {
	if !botBounded(in.RequestID, 200) {
		return BotView{}, botBad("复查请求编号过长")
	}
	m.botMu.Lock()
	defer m.botMu.Unlock()
	b, e := m.currentBot(appID, key, in.Epoch)
	if e != nil {
		return BotView{}, e
	}
	if !b.Enabled {
		return b.BotView, nil
	}
	var receipts []store.Record
	if in.RequestID != "" {
		id := botHash([]any{appID, key, b.Epoch, in.RequestID})
		_, seen, e := m.botReceipt("bot.manual", id)
		if e != nil {
			return BotView{}, e
		}
		if seen {
			return b.BotView, nil
		}
		receipts = append(receipts, store.Record{Kind: "bot.manual", ID: id, Value: in.RequestID})
	}
	if b.Action != nil {
		if len(receipts) > 0 {
			e = m.Store.PutMany(receipts...)
		}
		return b.BotView, e
	}
	a, e := m.planBotAction(&b, in.RequestID != "", now)
	if e != nil || a == nil {
		return b.BotView, e
	}
	id := botID(appID, key)
	if botPolicyEnabled(appID) && (a.Reason == "initial" || a.Reason == "evidence") && len(a.Materials) > 0 {
		if m.botDrafting == nil {
			m.botDrafting = map[string]bool{}
		}
		if m.botDrafting[id] {
			return b.BotView, nil
		}
		m.botDrafting[id] = true
		// The optional cognition provider only proposes a question; after I/O
		// verify that the same bot snapshot still owns the decision.
		m.botMu.Unlock()
		question, basis := botDraftQuestion(appID, b.Mission, b.Judgment, a.Materials)
		m.botMu.Lock()
		delete(m.botDrafting, id)
		current, e := m.currentBot(appID, key, in.Epoch)
		if e != nil {
			return BotView{}, e
		}
		if current.Serial != b.Serial || !current.Enabled || current.Action != nil {
			return current.BotView, nil
		}
		if question != "" && botBounded(question, 1000) && botBasisIsPresent(a.Materials, basis) {
			if question != a.Question {
				a.AgendaID = ""
			}
			a.Question, a.BasisIDs, a.Policy = question, basis, "model-v1"
		}
	}
	b.Action = a
	b.LastDecision = a.Kind
	b.BlockedUntil, b.LastError = "", ""
	e = m.saveBot(&b, receipts...)
	return b.BotView, e
}

func botBasisIsPresent(items []BotObservation, ids []string) bool {
	if len(ids) == 0 {
		return false
	}
	known := map[string]bool{}
	for _, v := range items {
		known[v.ID] = true
	}
	for _, id := range ids {
		if !known[id] {
			return false
		}
	}
	return true
}
func botFinishAgenda(b *storedBot, a BotAction, in BotResultInput, now time.Time) {
	if a.AgendaID == "" {
		return
	}
	for i, item := range b.Agenda {
		if item.ID != a.AgendaID {
			continue
		}
		if a.Watch != nil {
			// A standing watch keeps its updated baseline after investigation.
			b.Agenda[i].PendingInvestigation = false
			b.Agenda[i].DueAt = now.Add(24 * time.Hour).UTC().Format(time.RFC3339Nano)
			b.Agenda[i].RetryAt = ""
		} else if a.Kind == "observe" {
			due, _ := botMoment(item.DueAt)
			through, _ := botMoment(b.Coverage.Through)
			if b.Coverage.Status != "complete" || through.Before(due) {
				b.Agenda[i].WaitingForCoverage = true
				b.Agenda[i].RetryAt = now.Add(time.Hour).Format(time.RFC3339Nano)
			} else {
				b.Agenda[i].WaitingForCoverage = false
				b.Agenda[i].RetryAt = ""
			}
		} else if a.CoverageUncertain && !in.Changed {
			b.Agenda[i].WaitingForCoverage = false
			b.Agenda[i].RetryAt = now.Add(24 * time.Hour).Format(time.RFC3339Nano)
		} else if in.Changed || in.NextQuestion != "" {
			b.Agenda = append(b.Agenda[:i], b.Agenda[i+1:]...)
		} else if item.DueAt != "" {
			// The time arrived but nothing was confirmed. Leave the original
			// expectation available and recheck later, without waking each tick.
			b.Agenda[i].RetryAt = now.Add(24 * time.Hour).Format(time.RFC3339Nano)
		}
		return
	}
}
func (m *Manager) ResultBot(appID, key string, in BotResultInput) (BotView, error) {
	return m.resultBotAt(appID, key, in, time.Now().UTC())
}
func (m *Manager) resultBotAt(appID, key string, in BotResultInput, now time.Time) (BotView, error) {
	if in.ActionID == "" || len(in.ActionID) > 200 || !botBounded(in.Judgment, 4000) || !botBounded(in.Error, 2000) || len(in.Questions) > 16 {
		return BotView{}, botBad("无效或过大的行动结果")
	}
	if e := botCheckCoverage(in.Coverage); e != nil {
		return BotView{}, e
	}
	m.botMu.Lock()
	defer m.botMu.Unlock()
	b, e := m.currentBot(appID, key, in.Epoch)
	if e != nil {
		return BotView{}, e
	}
	receipt := botHash([]any{appID, key, in.Epoch, in.ActionID})
	digest := botHash(in)
	old, seen, e := m.botReceipt("bot.result", receipt)
	if e != nil {
		return BotView{}, e
	}
	if seen {
		if old != digest {
			return BotView{}, botConflict("该行动已提交不同的结果")
		}
		return b.BotView, nil
	}
	if !b.Enabled || b.Action == nil || b.Action.ID != in.ActionID {
		return BotView{}, botConflict("行动已结束或被替换")
	}
	a := *b.Action
	if err := botValidateSourceResult(a, in, now); err != nil {
		return BotView{}, err
	}
	started, _ := botMoment(a.CreatedAt)
	dates := []string{in.NextCheckAt}
	for _, q := range in.Questions {
		dates = append(dates, q.DueAt)
	}
	for _, raw := range dates {
		if raw != "" {
			t, e := botMoment(raw)
			if e != nil || !t.After(started) {
				return BotView{}, botBad("新议程的复查时间必须晚于本轮开始时间")
			}
		}
	}
	if in.Changed && (a.Kind == "observe" || in.Error != "" || strings.TrimSpace(in.Judgment) == "") {
		return BotView{}, botBad("仅成功调查能提交新的非空判断")
	}
	if in.Changed || len(in.Evidence) > 0 {
		if e = botValidateEvidence(in.Evidence); e != nil {
			return BotView{}, e
		}
	}
	b.Action = nil
	b.Notify = false
	b.LastError = in.Error
	if in.Error != "" {
		b.Failures++
		b.LastDecision = "retry"
		b.BlockedUntil = now.Add(time.Duration(b.Failures) * time.Minute).Format(time.RFC3339Nano)
		if b.Failures >= 3 {
			b.LastDecision = "blocked"
			b.BlockedUntil = ""
		}
	} else {
		b.Failures = 0
		b.BlockedUntil = ""
		b.LastDecision = "wait"
		oldJudgment := b.Judgment
		botApplyCoverage(&b, in.Coverage)
		// Set the fallback cooldown after merging any suggestions, including
		// a repeated suggestion naming the same still-unconfirmed question.
		unconfirmed := a.CoverageUncertain && !in.Changed
		if in.Check != nil {
			if e := botAdvanceSourceCheck(&b, a, in.Check, now); e != nil {
				return BotView{}, e
			}
		} else if !unconfirmed {
			botFinishAgenda(&b, a, in, now)
		}
		if a.Kind == "investigate" {
			b.Initial = false
			if a.ObservationCount > 0 {
				b.Read += uint64(a.ObservationCount)
			} else if a.Watch == nil {
				b.Read += uint64(len(a.Materials))
			}
			if in.Changed {
				b.Judgment, b.Evidence = strings.TrimSpace(in.Judgment), in.Evidence
				b.Notify = !b.Quiet && b.Judgment != oldJudgment
			}
		}
		if in.NextQuestion != "" || in.NextCheckAt != "" {
			if in.NextCheckAt == "" {
				return BotView{}, botBad("请同时提供下次复查问题和时间")
			}
			if e = botAddQuestion(&b, BotQuestion{Question: in.NextQuestion, DueAt: in.NextCheckAt}); e != nil {
				return BotView{}, e
			}
		}
		for _, q := range in.Questions {
			if e = botAddQuestion(&b, q); e != nil {
				return BotView{}, e
			}
		}
		if unconfirmed {
			botFinishAgenda(&b, a, in, now)
		}
	}
	record := BotRecord{Epoch: b.Epoch, ActionID: a.ID, Kind: a.Kind, At: now.Format(time.RFC3339Nano), Question: a.Question, Changed: in.Changed, Notify: b.Notify, Judgment: in.Judgment, Error: in.Error, Watch: a.Watch, Check: in.Check}
	if in.Check != nil && in.Check.EvidenceRef != "" {
		record.EvidenceRefs = []string{in.Check.EvidenceRef}
	}
	for _, row := range in.Evidence {
		for _, key := range []string{"source_id", "sourceId", "ref", "evidenceRef", "url"} {
			if ref, _ := row[key].(string); ref != "" && botBounded(ref, 3000) {
				record.EvidenceRefs = append(record.EvidenceRefs, ref)
				break
			}
		}
		if len(record.EvidenceRefs) >= 4 {
			break
		}
	}
	b.History = append([]BotRecord{record}, b.History...)
	if len(b.History) > 10 {
		b.History = b.History[:10]
	}
	// Preserve each accepted result alongside its replay receipt, including
	// immutable evidence refs, the question and the model's basis.
	archive := struct {
		Action BotAction
		Result BotResultInput
		Record BotRecord
	}{a, in, record}
	e = m.saveBot(&b, store.Record{Kind: "bot.result", ID: receipt, Value: digest}, store.Record{Kind: "bot.memory", ID: receipt, Value: archive})
	return b.BotView, e
}

func (m *Manager) FeedbackBot(appID, key string, in BotFeedbackInput) (BotView, error) {
	if in.RequestID == "" || !botBounded(in.RequestID, 200) || (in.Kind != "quieter" && in.Kind != "normal") {
		return BotView{}, botBad("需要反馈编号和 quieter 或 normal 反馈")
	}
	m.botMu.Lock()
	defer m.botMu.Unlock()
	b, e := m.currentBot(appID, key, in.Epoch)
	if e != nil {
		return BotView{}, e
	}
	id := botHash([]any{appID, key, in.Epoch, in.RequestID})
	old, seen, e := m.botReceipt("bot.feedback", id)
	if e != nil {
		return BotView{}, e
	}
	if seen {
		if old != in.Kind {
			return BotView{}, botConflict("同一编号的反馈内容已变化")
		}
		return b.BotView, nil
	}
	b.Quiet = in.Kind == "quieter"
	if b.Quiet {
		b.Notify = false
	}
	e = m.saveBot(&b, store.Record{Kind: "bot.feedback", ID: id, Value: in.Kind})
	return b.BotView, e
}
