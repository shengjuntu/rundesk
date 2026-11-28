package app

import (
	"database/sql"
	"errors"
	"net/http"
)

func botApplication(m *Manager, appID string) error {
	var registered Application
	err := m.Store.Get("application", appID, &registered)
	if errors.Is(err, sql.ErrNoRows) {
		return failure(404, "application_not_found", "应用尚未登记")
	}
	return err
}

// Requests have domain keys: config epochs, immutable observation IDs, and
// action/result IDs. Polling must always read the latest decision.
func botMutation[T any](m *Manager, update func(string, string, T) (BotView, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		appID := r.PathValue("appId")
		if err := botApplication(m, appID); err != nil {
			respond(w, nil, err)
			return
		}
		var input T
		if !decode(w, r, &input) {
			return
		}
		view, err := update(appID, r.PathValue("key"), input)
		respond(w, view, err)
	}
}

// Presence matters on PUT: omitting enabled must not pause a running mission.
type botConfigRequest struct {
	BotConfigInput
	Enabled *bool `json:"enabled"`
}

func (s *Server) botRoutes(mux *http.ServeMux) {
	m := s.Manager
	mux.HandleFunc("GET /api/bots", func(w http.ResponseWriter, r *http.Request) {
		views, err := m.ListBots("")
		respond(w, views, err)
	})
	mux.HandleFunc("GET /api/applications/{appId}/bots", func(w http.ResponseWriter, r *http.Request) {
		if err := botApplication(m, r.PathValue("appId")); err != nil {
			respond(w, nil, err)
			return
		}
		views, err := m.ListBots(r.PathValue("appId"))
		respond(w, views, err)
	})
	mux.HandleFunc("GET /api/applications/{appId}/bots/{key}", func(w http.ResponseWriter, r *http.Request) {
		if err := botApplication(m, r.PathValue("appId")); err != nil {
			respond(w, nil, err)
			return
		}
		view, err := m.ReadBot(r.PathValue("appId"), r.PathValue("key"))
		respond(w, view, err)
	})
	mux.HandleFunc("PUT /api/applications/{appId}/bots/{key}", botMutation(m, func(appID, key string, in botConfigRequest) (BotView, error) {
		if in.Enabled == nil {
			return BotView{}, failure(400, "invalid_bot_input", "请明确指定 Bot 的启停状态")
		}
		in.BotConfigInput.Enabled = *in.Enabled
		return m.ConfigureBot(appID, key, in.BotConfigInput)
	}))
	mux.HandleFunc("POST /api/applications/{appId}/bots/{key}/observations", botMutation(m, m.ObserveBot))
	mux.HandleFunc("POST /api/applications/{appId}/bots/{key}/step", botMutation(m, m.StepBot))
	mux.HandleFunc("POST /api/applications/{appId}/bots/{key}/results", botMutation(m, m.ResultBot))
	mux.HandleFunc("POST /api/applications/{appId}/bots/{key}/feedback", botMutation(m, m.FeedbackBot))
}
