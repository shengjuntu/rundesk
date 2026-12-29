package app

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

func TestBotScheduledSourceCheckLifecycle(t *testing.T) {
	const app, key = "news", "agency"
	open := func(path string) *Manager {
		m := openTestBot(t, path)
		m.ctx = context.Background()
		return m
	}
	path := filepath.Join(t.TempDir(), "state")
	m := open(path)
	defer func() { m.Store.Close() }()
	now := time.Date(2026, 12, 10, 11, 15, 0, 0, time.UTC)
	ts := func(at time.Time) string { return at.UTC().Format(time.RFC3339Nano) }
	q := BotQuestion{Question: "Has the agency revised the release?", DueAt: ts(now), Watch: &BotWatch{Source: "agency:bulletins", Condition: "release 17"}}
	config := BotConfigInput{Epoch: 1, Enabled: true, Mission: "Track the release", Seed: &BotSeed{Agenda: []BotQuestion{q}}}
	if _, err := m.ConfigureBot(app, key, config); err != nil {
		t.Fatal(err)
	}
	// A complete local stream and an unrelated article cannot fulfill the watch.
	other := BotObservation{ID: "other", Ref: "article:other"}
	if _, err := m.ObserveBot(app, key, BotObserveInput{Epoch: 1, Coverage: &BotCoverage{Status: "complete", Through: ts(now)}, Items: []BotObservation{other}}); err != nil {
		t.Fatal(err)
	}
	m.wakeDueBots(now.Add(-time.Nanosecond))
	v, err := m.ReadBot(app, key)
	if err != nil || v.Action != nil {
		t.Fatal(v.Action, err)
	}
	m.wakeDueBots(now)
	v, err = m.ReadBot(app, key)
	if err != nil || v.Action == nil || v.Action.Kind != "observe" || v.Action.Watch == nil || *v.Action.Watch != *q.Watch || v.Action.DueAt != q.DueAt || len(v.Action.Materials) != 0 {
		t.Fatal(v.Action, err)
	}
	first := v.Action.ID
	m.Store.Close()
	m = open(path)
	step := func(at time.Time) *BotAction {
		t.Helper()
		view, e := m.stepBotAt(app, key, BotStepInput{Epoch: 1}, at)
		if e != nil {
			t.Fatal(e)
		}
		return view.Action
	}
	if action := step(now); action == nil || action.ID != first {
		t.Fatal("lost scheduled action across reconnect", action)
	}

	res := BotResultInput{Epoch: 1, ActionID: first, Check: &BotSourceCheck{Source: q.Watch.Source, Outcome: "unavailable", CheckedAt: ts(now), EvidenceRef: "archive:first", Baseline: "v1", Detail: "first sample"}}
	v, err = m.resultBotAt(app, key, res, now)
	if err != nil || v.Action != nil || v.Agenda[0].Watch.Baseline != "v1" || v.Agenda[0].RetryAt != ts(now.Add(time.Hour)) || v.Coverage.Through != ts(now) || v.Notify {
		t.Fatal(v, err)
	}
	if NextBotDue(v, now.Add(59*time.Minute)) {
		t.Fatal("initial sample should wait for the next comparison")
	}
	now = now.Add(time.Hour)
	m.wakeDueBots(now)
	v, err = m.ReadBot(app, key)
	if err != nil || v.Action == nil || v.Action.Watch.Baseline != "v1" || v.Action.Kind != "observe" {
		t.Fatal(v.Action, err)
	}
	res = BotResultInput{Epoch: 1, ActionID: v.Action.ID, Check: &BotSourceCheck{Source: q.Watch.Source, Outcome: "no_change", CheckedAt: ts(now), Through: ts(now), EvidenceRef: "archive:same"}}
	v, err = m.resultBotAt(app, key, res, now)
	if err != nil || v.Action != nil || v.Agenda[0].DueAt != ts(now.Add(24*time.Hour)) || v.Agenda[0].RetryAt != "" || v.Agenda[0].LastCheck.Outcome != "no_change" || v.Notify || v.Judgment != "" || v.History[0].Check.EvidenceRef != "archive:same" {
		t.Fatal(v, err)
	}
	now = now.Add(24 * time.Hour)
	observe := step(now)
	if observe == nil || observe.Kind != "observe" || observe.Watch.Baseline != "v1" {
		t.Fatal(observe)
	}
	res = BotResultInput{Epoch: 1, ActionID: observe.ID, Check: &BotSourceCheck{Source: q.Watch.Source, Outcome: "changed", CheckedAt: ts(now), Baseline: "v2", EvidenceRef: "archive:amendment", Detail: "Scope was amended"}}
	v, err = m.resultBotAt(app, key, res, now)
	investigate := v.Action
	if err != nil || investigate == nil || investigate.Kind != "investigate" || investigate.Reason != "source_changed" || investigate.Question != q.Question || investigate.AgendaID != observe.AgendaID || investigate.Check == nil || *investigate.Check != *res.Check || len(investigate.Materials) != 1 || investigate.Materials[0].Ref != res.Check.EvidenceRef || v.Notify || v.Judgment != "" {
		t.Fatal(v, err)
	}
	v, err = m.resultBotAt(app, key, res, now.Add(time.Minute))
	if err != nil || v.Action.ID != investigate.ID || len(v.History) != 3 || v.History[0].Watch.Baseline != "v1" {
		t.Fatal("check replay changed the investigation or its original baseline", v, err)
	}
	m.Store.Close()
	m = open(path)
	if next := step(now); next == nil || next.ID != investigate.ID {
		t.Fatal("lost investigation on restart", next)
	}
	view, err := m.resultBotAt(app, key, BotResultInput{Epoch: 1, ActionID: investigate.ID, Error: "temporary"}, now)
	if err != nil || view.Action != nil || !view.Agenda[0].PendingInvestigation {
		t.Fatal(view, err)
	}
	now = now.Add(time.Minute)
	retry := step(now)
	if retry == nil || retry.Reason != "source_changed" || retry.ID == investigate.ID || retry.Materials[0].ID != investigate.Materials[0].ID {
		t.Fatal("failed investigation lost its frozen source", retry)
	}
	view, err = m.resultBotAt(app, key, BotResultInput{Epoch: 1, ActionID: retry.ID, Changed: true, Judgment: "The agency amended the scope", Evidence: BotEvidence{{"ref": "archive:amendment"}}}, now)
	if err != nil || !view.Notify || len(view.Agenda) != 1 || view.Agenda[0].PendingInvestigation || view.Agenda[0].Watch.Baseline != "v2" || NextBotDue(view, now) {
		t.Fatal(view, err)
	}
	if evidence := step(now); evidence == nil || evidence.Reason != "evidence" || len(evidence.Materials) != 1 || evidence.Materials[0].ID != other.ID {
		t.Fatal("source investigation consumed unrelated inbox evidence", evidence)
	}
}

func TestBotSourceCheckValidationAndEpoch(t *testing.T) {
	const app, key = "news", "authority"
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	at := now.Format(time.RFC3339)
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	q := BotQuestion{Question: "Release?", Watch: &BotWatch{Source: "authority", Condition: "release", Baseline: "old"}}
	config := BotConfigInput{Epoch: 1, Enabled: true, Mission: "Look up release", Seed: &BotSeed{Agenda: []BotQuestion{q}}}
	_, e := m.ConfigureBot(app, key, config)
	checkBotError(t, e, 400)
	config.Seed.Agenda[0].DueAt = at
	if _, err := m.ConfigureBot(app, key, config); err != nil {
		t.Fatal(err)
	}
	v, e := m.stepBotAt(app, key, BotStepInput{Epoch: 1}, now)
	if e != nil || v.Action == nil {
		t.Fatal(e)
	}
	id := v.Action.ID
	base := BotSourceCheck{Source: q.Watch.Source, Outcome: "no_change", CheckedAt: at, Through: at, EvidenceRef: "official"}
	for label, invalidate := range map[string]func(*BotResultInput){
		"local coverage":       func(in *BotResultInput) { in.Check = nil; in.Coverage = &BotCoverage{Status: "complete", Through: at} },
		"wrong source":         func(in *BotResultInput) { in.Check.Source = "other" },
		"unknown outcome":      func(in *BotResultInput) { in.Check.Outcome = "maybe" },
		"missing evidence":     func(in *BotResultInput) { in.Check.EvidenceRef = "" },
		"missing coverage":     func(in *BotResultInput) { in.Check.Through = "" },
		"short coverage":       func(in *BotResultInput) { in.Check.Through = now.Add(-time.Nanosecond).Format(time.RFC3339Nano) },
		"future coverage":      func(in *BotResultInput) { in.Check.Through = now.Add(time.Second).Format(time.RFC3339) },
		"stale read":           func(in *BotResultInput) { in.Check.CheckedAt = now.Add(-time.Minute).Format(time.RFC3339) },
		"future read":          func(in *BotResultInput) { in.Check.CheckedAt = now.Add(time.Hour).Format(time.RFC3339) },
		"unsupported switch":   func(in *BotResultInput) { in.Changed = true; in.Judgment = "changed" },
		"unavailable coverage": func(in *BotResultInput) { in.Check.Outcome = "unavailable" },
		"unavailable reset": func(in *BotResultInput) {
			in.Check.Outcome = "unavailable"
			in.Check.Through = ""
			in.Check.Baseline = "new"
		},
	} {
		t.Run(label, func(t *testing.T) {
			c := base
			in := BotResultInput{Epoch: 1, ActionID: id, Check: &c}
			invalidate(&in)
			_, err := m.resultBotAt(app, key, in, now)
			checkBotError(t, err, 400)
		})
	}
	v, e = m.ReadBot(app, key)
	if e != nil || v.Action.ID != id || len(v.History) != 0 || v.Judgment != "" {
		t.Fatal(v, e)
	}
	c := BotSourceCheck{Source: q.Watch.Source, Outcome: "unavailable", CheckedAt: at}
	in := BotResultInput{Epoch: 1, ActionID: id, Check: &c}
	v, e = m.resultBotAt(app, key, in, now)
	if e != nil || v.Agenda[0].Watch.Baseline != "old" || v.Agenda[0].LastCheck.Through != "" || v.Coverage.Status != "unknown" {
		t.Fatal(v, e)
	}
	conflicting := in
	conflicting.Check = &base
	_, e = m.resultBotAt(app, key, conflicting, now)
	checkBotError(t, e, 409)
	config.Epoch = 2
	config.Enabled = false
	_, e = m.ConfigureBot(app, key, config)
	if e != nil {
		t.Fatal(e)
	}
	_, e = m.resultBotAt(app, key, in, now)
	checkBotError(t, e, 409)
}

func TestBotEventOnlyMissionWaitsForEvidence(t *testing.T) {
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	cfg := BotConfigInput{Mission: "Track the focus", Enabled: true, Epoch: 1, Seed: &BotSeed{WaitForEvidence: true}}
	if _, err := m.ConfigureBot("news", "focus", cfg); err != nil {
		t.Fatal(err)
	}
	view, err := m.StepBot("news", "focus", BotStepInput{Epoch: 1})
	if err != nil || view.Action != nil {
		t.Fatal(view, err)
	}
	item := BotObservation{ID: "first-event", Ref: "article:first"}
	if _, err := m.ObserveBot("news", "focus", BotObserveInput{Epoch: 1, Items: []BotObservation{item}}); err != nil {
		t.Fatal(err)
	}
	view, err = m.StepBot("news", "focus", BotStepInput{Epoch: 1})
	if err != nil || view.Action == nil || view.Action.Reason != "evidence" || len(view.Action.Materials) != 1 || view.Action.Materials[0].ID != item.ID {
		t.Fatal(view, err)
	}
}

func TestBotEventBurstAssignsOneEventAndAcknowledgesOnlyOnSuccess(t *testing.T) {
	const app, key = "news", "focus"
	now := time.Now().UTC()
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	_, err := m.ConfigureBot(app, key, BotConfigInput{Mission: "Track the focus", Enabled: true, Epoch: 1, Seed: &BotSeed{WaitForEvidence: true}})
	if err != nil {
		t.Fatal(err)
	}
	items := []BotObservation{
		{ID: "A-1", Kind: "event", Ref: "event:A", Title: "original", ObservedAt: now.Add(-time.Hour).Format(time.RFC3339Nano)},
		{ID: "A-3", Kind: "event", Ref: "event:A", Title: "latest", Fingerprint: "shared-material", ObservedAt: now.Format(time.RFC3339Nano)},
		{ID: "A-2", Kind: "event", Ref: "event:A", Title: "late delivery", ObservedAt: now.Add(-time.Minute).Format(time.RFC3339Nano)},
		{ID: "B", Kind: "event", Ref: "event:B", Title: "independent", Fingerprint: "shared-material"},
		{ID: "A-4", Kind: "event", Ref: "event:A", Title: "subsequent revision"},
	}
	batch := BotObserveInput{Epoch: 1, Items: items}
	if _, err := m.ObserveBot(app, key, batch); err != nil {
		t.Fatal(err)
	}
	step := func(want string, count int) *BotAction {
		t.Helper()
		view, err := m.stepBotAt(app, key, BotStepInput{Epoch: 1}, now)
		if err != nil || view.Action == nil || len(view.Action.Materials) != 1 || view.Action.Materials[0].ID != want || view.Action.ObservationCount != count {
			t.Fatalf("expected %s from %d observations, got %+v, %v", want, count, view.Action, err)
		}
		return view.Action
	}
	finish := func(id, failure string) {
		t.Helper()
		in := BotResultInput{Epoch: 1, ActionID: id, Error: failure}
		if _, err := m.resultBotAt(app, key, in, now); err != nil {
			t.Fatal(err)
		}
	}
	first := step("A-3", 3)
	finish(first.ID, "temporary")
	now = now.Add(time.Minute)
	retry := step("A-3", 3)
	if retry.ID == first.ID {
		t.Fatal("reused failed action")
	}
	finish(retry.ID, "")
	b := step("B", 1)
	// Replaying a successful receipt while the next independent action is
	// outstanding can neither consume that action nor rewind the inbox cursor.
	finish(retry.ID, "")
	if got := step("B", 1); got.ID != b.ID {
		t.Fatal("old receipt replaced independent investigation")
	}
	finish(b.ID, "")
	finish(step("A-4", 1).ID, "")
	if _, err := m.ObserveBot(app, key, batch); err != nil {
		t.Fatal(err)
	}
	view, err := m.stepBotAt(app, key, BotStepInput{Epoch: 1}, now)
	if err != nil || view.Action != nil {
		t.Fatal("replaying observations recreated consumed work", view, err)
	}
}
