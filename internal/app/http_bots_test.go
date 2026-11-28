package app

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
)

func TestBotAPIApplicationScopeAndReceipts(t *testing.T) {
	m := testManager(t)
	wid := m.Workspaces()[0].ID
	_, _, owner := setupKey(t, m, "news", wid, "read", "run")
	_, _, foreign := setupKey(t, m, "weather", wid, "read", "run")
	_, reader, err := m.CreateApplicationKey("news", KeyInput{Name: "view", WorkspaceIDs: []string{wid}, Scopes: []string{"read"}})
	if err != nil {
		t.Fatal(err)
	}
	other, err := m.CreateWorkspace("other", "")
	if err != nil {
		t.Fatal(err)
	}
	_, restricted, err := m.CreateApplicationKey("news", KeyInput{Name: "other workspace", WorkspaceIDs: []string{other.ID}, Scopes: []string{"read", "run"}})
	if err != nil {
		t.Fatal(err)
	}
	const admin = "admin-secret-01234567890123456789"
	h := NewHandler(m, admin, true)
	const collection = "/applications/news/bots"
	const bot = collection + "/markets"
	call := func(token, method, path, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := appRequest(h, method, "/api/v1"+path, body, token, "")
		if r.Code != want {
			t.Fatalf("%s %s returned %d, want %d: %s", method, path, r.Code, want, r.Body.String())
		}
		return r
	}
	const config = `{"mission":"Track markets","enabled":true,"epoch":1}`
	call(reader, "PUT", bot, config, 403)
	call(foreign, "PUT", bot, config, 403)
	call(restricted, "PUT", bot, config, 403)
	call(admin, "PUT", "/applications/missing/bots/bot", config, 404)
	missing := call(admin, "GET", "/applications/missing/bots", "", 404)
	if object(t, missing)["code"] != "application_not_found" {
		t.Fatal(missing.Body.String())
	}
	missing = call(admin, "GET", "/applications/missing/bots/bot", "", 404)
	if object(t, missing)["code"] != "application_not_found" {
		t.Fatal(missing.Body.String())
	}
	missing = call(owner, "GET", bot, "", 404)
	if object(t, missing)["code"] != "bot_not_found" {
		t.Fatal(missing.Body.String())
	}
	call(owner, "PUT", bot, `{"mission":"Track markets","epoch":1}`, 400)
	call(owner, "PUT", bot, config, 200)
	call(reader, "GET", collection, "", 200)
	call(reader, "GET", bot, "", 200)
	call(foreign, "GET", bot, "", 403)
	call(restricted, "GET", bot, "", 403)
	call(owner, "GET", "/bots", "", 403)
	call(owner, "GET", "/applications/weather/bots", "", 403)
	var bots []BotView
	r := call(admin, "GET", "/bots", "", 200)
	if err := json.Unmarshal(r.Body.Bytes(), &bots); err != nil || len(bots) != 1 || bots[0].AppID != "news" {
		t.Fatalf("unexpected host projection: %s", r.Body.String())
	}
	const feedback = `{"epoch":1,"kind":"quieter","requestId":"change-1"}`
	for i := 0; i < 2; i++ {
		r = call(owner, "POST", bot+"/feedback", feedback, 200)
		if object(t, r)["quiet"] != true {
			t.Fatal("missing persisted preference", r.Body.String())
		}
	}
	call(owner, "POST", bot+"/step", `{"epoch":1,"extra":true}`, 400)
	call(owner, "PUT", bot, `{"mission":"Track markets","enabled":false,"epoch":2}`, 200)
	call(owner, "POST", bot+"/feedback", feedback, 409)
	call(reader, "POST", bot+"/observations", `{"epoch":2,"items":[]}`, 403)
}

func TestBotAPIMembersCannotReadHostOrApplicationMemory(t *testing.T) {
	m, user, member, _, _, _, _ := userFixture(t)
	h := NewHandler(m, userTestAdmin, true)
	for _, path := range []string{"/bots", "/applications/news-members/bots", "/member/" + user.Grants[0].ID + "/bots"} {
		r := appRequest(h, "GET", "/api/v1"+path, "", member, "")
		if r.Code != 403 {
			t.Fatalf("member GET %s returned %d", path, r.Code)
		}
	}
}
