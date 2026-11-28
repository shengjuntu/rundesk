package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestBotPolicyReceivesOnlyBoundedSignalsForSelectedApplication(t *testing.T) {
	const note = "private-evidence-location"
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer test-key" {
			t.Error("invalid model request")
		}
		data, _ := io.ReadAll(r.Body)
		if strings.Contains(string(data), note) || strings.Contains(string(data), strings.Repeat("a", 401)) ||
			strings.Contains(string(data), "\"tools\"") {
			t.Error("unexpected information in agenda input")
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{
			"content": `{"question":"Which goods are exempt?","basisIds":["revision-1"]}`,
		}}}})
	}))
	defer srv.Close()
	t.Setenv("RUNDESK_BOT_POLICY_APP", "news")
	t.Setenv("RUNDESK_BOT_POLICY_URL", srv.URL)
	t.Setenv("RUNDESK_BOT_POLICY_MODEL", "test-small")
	t.Setenv("RUNDESK_BOT_POLICY_API_KEY", "test-key")
	signals := []BotObservation{{ID: "revision-1", Title: "New tariff exemptions", Summary: strings.Repeat("a", 800), Ref: note}}
	if q, _ := botDraftQuestion("other", "policy", "", signals); q != "" || calls.Load() != 0 {
		t.Fatal("model must be scoped to a single application")
	}
	q, refs := botDraftQuestion("news", "policy", "", signals)
	if q != "Which goods are exempt?" || len(refs) != 1 || refs[0] != "revision-1" || calls.Load() != 1 {
		t.Fatalf("draft %q %v, calls %d", q, refs, calls.Load())
	}
}

func TestBotPolicyDiscardsUnfoundedProposal(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"{\"question\":\"Unfounded?\",\"basisIds\":[\"unseen\"]}"}}]}`)
	}))
	defer srv.Close()
	t.Setenv("RUNDESK_BOT_POLICY_APP", "news")
	t.Setenv("RUNDESK_BOT_POLICY_URL", srv.URL)
	t.Setenv("RUNDESK_BOT_POLICY_MODEL", "test")
	if q, refs := botDraftQuestion("news", "goal", "", []BotObservation{{ID: "known", Title: "Notice"}}); q != "" || len(refs) != 0 {
		t.Fatal("accepted a proposal that could not be traced to the supplied input")
	}
}

func TestBotAgendaModelProposalIsDurableAndScopedToTheAction(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{
			"content": `{"question":"Which imports qualify?","basisIds":["notice-1"]}`,
		}}}})
	}))
	defer srv.Close()
	t.Setenv("RUNDESK_BOT_POLICY_APP", "news")
	t.Setenv("RUNDESK_BOT_POLICY_URL", srv.URL)
	t.Setenv("RUNDESK_BOT_POLICY_MODEL", "agenda-small")

	m := testManager(t)
	_, err := m.ConfigureBot("news", "trade", BotConfigInput{Mission: "Follow tariffs", Enabled: true, Epoch: 1})
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.ObserveBot("news", "trade", BotObserveInput{Epoch: 1, Items: []BotObservation{{ID: "notice-1", Title: "Tariff exemptions", Ref: "article-723"}}})
	if err != nil {
		t.Fatal(err)
	}
	view, err := m.StepBot("news", "trade", BotStepInput{Epoch: 1})
	if err != nil {
		t.Fatal(err)
	}
	a := view.Action
	if a == nil || a.Policy != "model-v1" || a.Kind != "investigate" || a.Question != "Which imports qualify?" || len(a.BasisIDs) != 1 || a.BasisIDs[0] != "notice-1" {
		t.Fatalf("unexpected model proposal: %+v", a)
	}
	replay, err := m.StepBot("news", "trade", BotStepInput{Epoch: 1})
	if err != nil || replay.Action == nil || a.ID != replay.Action.ID || calls.Load() != 1 {
		t.Fatalf("duplicate deliberation or lost pending action: %+v %v", replay.Action, err)
	}
}
