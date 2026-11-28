package app

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
)

func openTestBot(t *testing.T, path string) *Manager {
	t.Helper()
	s, e := store.Open(path)
	if e != nil {
		t.Fatal(e)
	}
	return &Manager{Store: s}
}
func checkBotError(t *testing.T, e error, code int) {
	t.Helper()
	var api *apiError
	if !errors.As(e, &api) || api.Status != code {
		t.Fatalf("wanted status %d, got %v", code, e)
	}
}
func TestBotMissionInboxRestartAndFencing(t *testing.T) {
	const app, key = "news2douyin", "tariff"
	db := filepath.Join(t.TempDir(), "bot.db")
	m := openTestBot(t, db)
	cfg := BotConfigInput{Epoch: 1, Enabled: true, Mission: "track the tariff"}
	if _, e := m.ConfigureBot(app, key, cfg); e != nil {
		t.Fatal(e)
	}
	story := BotObservation{ID: "source-a/v1", Title: "new rates", Ref: "article:a", Fingerprint: "wire-copy"}
	repost := story
	repost.ID = "source-b/v3"
	repost.Ref = "article:b"
	batch := BotObserveInput{Epoch: 1, Items: []BotObservation{story, repost}}
	if _, e := m.ObserveBot(app, key, batch); e != nil {
		t.Fatal(e)
	}
	bad := story
	bad.Title = "different revision"
	if _, e := m.ObserveBot(app, key, BotObserveInput{Epoch: 1, Items: []BotObservation{bad}}); e == nil {
		t.Fatal("mutable observation ID accepted")
	}
	if _, e := m.ObserveBot(app, key, batch); e != nil {
		t.Fatal(e)
	}
	v, e := m.StepBot(app, key, BotStepInput{Epoch: 1})
	if e != nil || v.Action == nil || len(v.Action.Materials) != 1 || v.Action.Reason != "initial" {
		t.Fatalf("initial action %+v %v", v.Action, e)
	}
	id := v.Action.ID
	var group sync.WaitGroup
	for range 8 {
		group.Add(1)
		go func() {
			defer group.Done()
			v, e := m.StepBot(app, key, BotStepInput{Epoch: 1})
			if e != nil || v.Action == nil || v.Action.ID != id {
				t.Errorf("raced action: %+v %v", v.Action, e)
			}
		}()
	}
	group.Wait()
	m.Store.Close()
	m = openTestBot(t, db)
	defer m.Store.Close()
	v, e = m.StepBot(app, key, BotStepInput{Epoch: 1})
	if e != nil || v.Action.ID != id {
		t.Fatal("lost action", e)
	}
	result := BotResultInput{Epoch: 1, ActionID: id, Changed: true, Judgment: "New rate effective", Evidence: BotEvidence{{"source_id": "s1", "quote": "effective"}}, NextQuestion: "Where is the decree?", NextCheckAt: time.Now().Add(2 * time.Hour).UTC().Format(time.RFC3339), Questions: []BotQuestion{{Question: "Any exemption?", Priority: 3}}}
	v, e = m.ResultBot(app, key, result)
	if e != nil || len(v.Agenda) != 2 || !v.Notify || v.History[0].Epoch != 1 {
		t.Fatalf("result %+v %v", v, e)
	}
	v, e = m.ResultBot(app, key, result)
	if e != nil || len(v.History) != 1 {
		t.Fatal("duplicate result", e)
	}
	if _, e = m.ConfigureBot(app, key, cfg); e != nil {
		t.Fatal(e)
	}
	v, e = m.StepBot(app, key, BotStepInput{Epoch: 1})
	if e != nil || v.Action != nil {
		t.Fatal("duplicate evidence triggered a run", e)
	}
	_, e = m.FeedbackBot(app, key, BotFeedbackInput{Epoch: 1, RequestID: "preference", Kind: "quieter"})
	if e != nil {
		t.Fatal(e)
	}
	manual := BotStepInput{Epoch: 1, RequestID: "manual1"}
	v, e = m.StepBot(app, key, manual)
	if e != nil || v.Action.Reason != "manual" {
		t.Fatal("manual", e)
	}
	result.ActionID = v.Action.ID
	result.Judgment = "Amended scope"
	v, e = m.ResultBot(app, key, result)
	if e != nil || v.Notify || !v.Quiet {
		t.Fatal("notification preference ignored", e)
	}
	v, e = m.StepBot(app, key, manual)
	if e != nil || v.Action != nil {
		t.Fatal("manual replay", e)
	}
	cfg.Epoch = 2
	cfg.Enabled = false
	if _, e = m.ConfigureBot(app, key, cfg); e != nil {
		t.Fatal(e)
	}
	_, e = m.ResultBot(app, key, result)
	checkBotError(t, e, 409)
	cfg.Epoch = 3
	cfg.Enabled = true
	cfg.AdoptSeed = true
	cfg.Seed = &BotSeed{Judgment: "The local owner updated the conclusion", Evidence: BotEvidence{{"ref": "s2"}}, Agenda: []BotQuestion{{Question: "New agenda after transfer"}}}
	v, e = m.ConfigureBot(app, key, cfg)
	if e != nil || v.Judgment != cfg.Seed.Judgment || len(v.Agenda) != 1 || len(v.History) != 2 || !v.Quiet {
		t.Fatalf("handoff %+v %v", v, e)
	}
	_, e = m.ReadBot("other", key)
	checkBotError(t, e, 404)
}

func TestBotObservationCoverageAndAgenda(t *testing.T) {
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	now := time.Now().UTC()
	due := now.Add(-time.Minute).Format(time.RFC3339Nano)
	cfg := BotConfigInput{Epoch: 1, Enabled: true, Mission: "verify releases", Seed: &BotSeed{NextQuestion: "Were figures released?", NextCheckAt: due, Agenda: []BotQuestion{{Question: "Open unrelated lead"}}}}
	v, e := m.ConfigureBot("news", "report", cfg)
	if e != nil || !NextBotDue(v, now) {
		t.Fatal("not due", e)
	}
	v, e = m.StepBot("news", "report", BotStepInput{Epoch: 1})
	if e != nil || v.Action.Kind != "observe" || v.Action.Reason != "due" {
		t.Fatal("empty stream inferred as healthy", e)
	}
	v, e = m.ResultBot("news", "report", BotResultInput{Epoch: 1, ActionID: v.Action.ID, Coverage: &BotCoverage{Status: "partial", Through: due}})
	if e != nil || NextBotDue(v, now) || len(v.Agenda) != 2 {
		t.Fatal("unknown scope lost due", v, e)
	}
	v, e = m.ObserveBot("news", "report", BotObserveInput{Epoch: 1, Coverage: &BotCoverage{Status: "complete", Through: now.Format(time.RFC3339Nano)}})
	if e != nil || !NextBotDue(v, now) {
		t.Fatal("coverage recovery did not reactivate due question", e)
	}
	v, e = m.StepBot("news", "report", BotStepInput{Epoch: 1})
	if e != nil || v.Action.Kind != "investigate" || v.Action.Question != "Were figures released?" || len(v.Action.Materials) != 0 {
		t.Fatal("no evidence due", v, e)
	}
	v, e = m.ResultBot("news", "report", BotResultInput{Epoch: 1, ActionID: v.Action.ID, Changed: true, Judgment: "Official data released", Evidence: BotEvidence{{"ref": "official:2026"}}})
	if e != nil || len(v.Agenda) != 1 || v.Agenda[0].Question != "Open unrelated lead" {
		t.Fatal("other agenda affected", e)
	}
	// A blank round can never publish an unsupported changed judgment.
	v, e = m.StepBot("news", "report", BotStepInput{Epoch: 1, RequestID: "probe"})
	if e != nil {
		t.Fatal(e)
	}
	_, e = m.ResultBot("news", "report", BotResultInput{Epoch: 1, ActionID: v.Action.ID, Changed: true, Judgment: "published"})
	checkBotError(t, e, 400)
	v, e = m.ReadBot("news", "report")
	if e != nil || v.Action == nil {
		t.Fatal("rejected result acknowledged the action")
	}
}

func TestBotPendingEvidenceSurvivesFailureAndInputBurst(t *testing.T) {
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	in := BotConfigInput{Epoch: 1, Enabled: true, Mission: "track"}
	if _, e := m.ConfigureBot("news", "key", in); e != nil {
		t.Fatal(e)
	}
	var items []BotObservation
	for i := range 21 {
		items = append(items, BotObservation{ID: fmt.Sprint(i), Title: fmt.Sprint(i)})
	}
	if _, e := m.ObserveBot("news", "key", BotObserveInput{Epoch: 1, Items: items}); e != nil {
		t.Fatal(e)
	}
	v, e := m.StepBot("news", "key", BotStepInput{Epoch: 1})
	if e != nil || len(v.Action.Materials) != 16 {
		t.Fatal(e)
	}
	id := v.Action.ID
	v, e = m.ResultBot("news", "key", BotResultInput{Epoch: 1, ActionID: id, Error: "worker unavailable"})
	if e != nil || v.LastError == "" || v.BlockedUntil == "" {
		t.Fatal(e)
	}
	v, e = m.StepBot("news", "key", BotStepInput{Epoch: 1, RequestID: "repair"})
	if e != nil || v.Action.ID == id || len(v.Action.Materials) != 16 {
		t.Fatal("lost inputs after failure", e)
	}
	_, e = m.ResultBot("news", "key", BotResultInput{Epoch: 1, ActionID: v.Action.ID})
	if e != nil {
		t.Fatal(e)
	}
	v, e = m.StepBot("news", "key", BotStepInput{Epoch: 1})
	if e != nil || len(v.Action.Materials) != 5 || v.Action.Reason != "evidence" {
		t.Fatal("tail not drained", e)
	}
}

func TestBotDraftCannotCommitAfterMissionChange(t *testing.T) {
	waiting, release := make(chan struct{}), make(chan struct{})
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(waiting)
		<-release
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"{\"question\":\"Old mission?\",\"basisIds\":[\"old\"]}"}}]}`)
	}))
	defer provider.Close()
	t.Setenv("RUNDESK_BOT_POLICY_APP", "news")
	t.Setenv("RUNDESK_BOT_POLICY_URL", provider.URL)
	t.Setenv("RUNDESK_BOT_POLICY_MODEL", "test")
	m := testManager(t)
	_, err := m.ConfigureBot("news", "trade", BotConfigInput{Mission: "Old mission", Enabled: true, Epoch: 1})
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.ObserveBot("news", "trade", BotObserveInput{Epoch: 1, Items: []BotObservation{{ID: "old", Title: "Old notice"}}})
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := m.StepBot("news", "trade", BotStepInput{Epoch: 1}); done <- err }()
	select {
	case <-waiting:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatal("policy did not start")
	}
	changed := make(chan error, 1)
	go func() {
		_, err := m.ConfigureBot("news", "trade", BotConfigInput{Mission: "New mission", Enabled: true, Epoch: 2})
		changed <- err
	}()
	select {
	case err := <-changed:
		if err != nil {
			close(release)
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatal("pending provider call blocked mission change")
	}
	close(release)
	checkBotError(t, <-done, 409)
	view, err := m.ReadBot("news", "trade")
	if err != nil || view.Epoch != 2 || view.Action != nil {
		t.Fatalf("stale policy overwrote new mission: %+v, %v", view, err)
	}
}

func TestBotUnknownCoverageFirstObservesThenInvestigates(t *testing.T) {
	now := time.Date(2026, 1, 1, 8, 0, 0, 0, time.UTC)
	m := openTestBot(t, filepath.Join(t.TempDir(), "state"))
	defer m.Store.Close()
	const app, key = "news", "released"
	questions := []BotQuestion{{Question: "Was the release published?", DueAt: now.Format(time.RFC3339)}, {Question: "Unrelated finding?"}}
	view, err := m.ConfigureBot(app, key, BotConfigInput{Mission: "Track release", Enabled: true, Epoch: 1, Seed: &BotSeed{Agenda: questions}})
	if err != nil {
		t.Fatal(err)
	}
	step := func(at time.Time) *BotAction {
		t.Helper()
		v, e := m.stepBotAt(app, key, BotStepInput{Epoch: 1}, at)
		if e != nil {
			t.Fatal(e)
		}
		return v.Action
	}
	a := step(now)
	if a == nil || a.Kind != "observe" {
		t.Fatal(a)
	}
	view, err = m.resultBotAt(app, key, BotResultInput{Epoch: 1, ActionID: a.ID, Coverage: &BotCoverage{Status: "unknown"}}, now)
	if err != nil || !view.Agenda[0].WaitingForCoverage {
		t.Fatal(view, err)
	}
	if a = step(now.Add(59 * time.Minute)); a != nil {
		t.Fatal("early poll unexpectedly committed work", a)
	}
	retry := now.Add(time.Hour)
	a = step(retry)
	if a == nil || a.Kind != "investigate" || !a.CoverageUncertain || a.Question != questions[0].Question {
		t.Fatal(a)
	}
	view, err = m.resultBotAt(app, key, BotResultInput{Epoch: 1, ActionID: a.ID, NextQuestion: questions[0].Question, NextCheckAt: retry.Add(time.Minute).Format(time.RFC3339)}, retry)
	if err != nil || len(view.Agenda) != 2 || view.Agenda[0].RetryAt != retry.Add(24*time.Hour).Format(time.RFC3339Nano) || view.Agenda[0].WaitingForCoverage || view.Coverage.Status != "unknown" || view.Notify || view.Judgment != "" {
		t.Fatal("lost unconfirmed expectation after fallback", view, err)
	}
	if a = step(retry.Add(time.Hour)); a != nil {
		t.Fatal("repeat investigation before cooldown", a)
	}
	if a = step(retry.Add(24 * time.Hour)); a == nil || a.Kind != "observe" {
		t.Fatal("coverage cycle did not restart", a)
	}
}
