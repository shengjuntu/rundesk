package app

import (
	"encoding/json"
	"fmt"
	p "github.com/your-org/kun/sdk/protocol"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestDailyEngineAdmissionAndPinning(t *testing.T) {
	m := testManager(t)
	cfg := p.Config{Kind: "kun", Endpoint: "http://127.0.0.1:8080/v1", Model: "fixture"}
	before := len(m.Instances())
	create := func() (Instance, error) { return m.CreateInstance(InstancePatch{Name: "Daily", AgentRuntime: &cfg}) }
	if _, err := create(); err == nil {
		t.Fatal("demo accepted Kun")
	}
	m.Demo = false
	cfg.AllowBash = true
	if _, err := create(); err == nil || len(m.Instances()) != before {
		t.Fatal("unsafe or partial instance")
	}
	cfg.AllowBash = false
	i, err := create()
	if err != nil {
		t.Fatal(err)
	}
	w := m.Workspaces()[0]
	if _, err = m.createDailySession(w.ID, "", "", i.ID, SessionSource{}, "codex"); err == nil {
		t.Fatal("stale selection accepted")
	}
	if _, err = m.Enqueue(TaskSpec{InstanceID: i.ID, WorkspaceID: w.ID, RuntimeKind: "codex", Input: Input{Text: "test"}}); err == nil || len(m.Tasks()) > 0 || len(m.Sessions()) > 0 {
		t.Fatal("stale task created records")
	}
	s, err := m.CreateSession(w.ID, "daily", "", i.ID)
	if err != nil || s.RuntimeKind != "kun" || s.Model != "fixture" {
		t.Fatal(s, err)
	}
	if _, err = m.SubmitTask(TaskSubmission{SessionID: s.ID, Spec: TaskSpec{RuntimeKind: "codex", Input: Input{Text: "different engine"}}}); err == nil {
		t.Fatal("continued with another engine")
	}
	if _, err = m.SetAgentRuntime(i.ID, i.Revision, p.Config{Kind: "codex"}); err != nil {
		t.Fatal(err)
	}
	if err = m.requireDailySession(s.ID); err == nil {
		t.Fatal("old session silently switched engines")
	}
	if _, err = m.CreateSession(w.ID, "default", ""); err != nil {
		t.Fatal(err)
	}
}

func TestKunDailyAndApplicationWorker(t *testing.T) {
	m := testManager(t)
	m.Demo = false
	m.Kun = buildKunTestBinary(t)
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/v1/chat/completions" {
			t.Errorf("path %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"choices":[{"message":{"role":"assistant","content":"finished"},"finish_reason":"stop"}]}`)
	}))
	defer server.Close()
	pair := func(name string) (Instance, Workspace) {
		i, err := m.CreateInstance(InstancePatch{Name: name, AgentRuntime: &p.Config{Kind: "kun", Endpoint: server.URL + "/v1", Model: "fixture"}})
		if err != nil {
			t.Fatal(err)
		}
		w, err := m.CreateWorkspace(name, "")
		if err != nil {
			t.Fatal(err)
		}
		return i, w
	}
	daily, w := pair("daily")
	s, err := m.CreateSession(w.ID, "chat", "", daily.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, msg := range []string{"say hello", "continue"} {
		if _, err = m.Start(s.ID, Input{Text: msg}); err != nil {
			t.Fatal(err)
		}
		waitState(t, m, s.ID, "completed")
	}
	base, err := m.CreateWorkspace("codex", "")
	if err != nil {
		t.Fatal(err)
	}
	app, _, legacy := setupKey(t, m, "dual-engine", base.ID, "read", "run")
	i, work := pair("kun dedicated")
	preset, err := m.PutApplicationRuntimePreset(app.AppID, "local", ApplicationRuntimePresetInput{Name: "Local", InstanceID: i.ID, WorkspaceID: work.ID})
	if err != nil || preset.RuntimeKind != "kun" {
		t.Fatal(preset, err)
	}
	v, err := m.PrepareApplicationRuntime(app.AppID, ApplicationRuntimeInput{Probe: true, PresetID: preset.ID})
	if err != nil || v["runtimeKind"] != "kun" || v["probed"] != true || v["modelTested"] != false || strings.Contains(string(p.JSON(v)), server.URL) || calls.Load() != 2 {
		t.Fatal(v, err, calls.Load())
	}
	b, err := m.PutApplicationProjectEnvironment(app.AppID, "0123456789abcdef01234567", preset.ID, ApplicationProjectEnvironmentInput{})
	if err != nil || b.WorkspaceID == preset.WorkspaceID || len(m.Environments(i.ID)) != 0 {
		t.Fatal(b, err)
	}
	_, token, err := m.CreateApplicationKey(app.AppID, KeyInput{Name: "local", PresetIDs: []string{preset.ID}, Scopes: []string{"read", "run"}})
	if err != nil {
		t.Fatal(err)
	}
	h := NewHandler(m, userTestAdmin, true)
	body := `{"runtimeKind":"kun","source":{"presetId":"local"},"input":{"text":"run a task"}}`
	if r := appRequest(h, "POST", "/api/v1/tasks", body, legacy, "engine-deny-001"); r.Code != 403 {
		t.Fatal(r.Code, r.Body.String())
	}
	r := appRequest(h, "POST", "/api/v1/tasks", body, token, "engine-allow-001")
	var task Task
	if r.Code != 202 || json.Unmarshal(r.Body.Bytes(), &task) != nil || task.Spec.RuntimeKind != "kun" || task.Spec.InstanceID != i.ID {
		t.Fatal(r.Code, r.Body.String())
	}
	waitState(t, m, task.SessionID, "completed")
	spec := presetTaskSpec(preset)
	spec.WorkspaceID = b.WorkspaceID
	spec.Source.ProjectID = b.ProjectID
	task, err = m.Enqueue(spec)
	if err != nil {
		t.Fatal(err)
	}
	waitState(t, m, task.SessionID, "completed")
	off := false
	_, err = m.PutApplicationRuntimePreset(app.AppID, preset.ID, ApplicationRuntimePresetInput{Name: preset.Name, WorkspaceID: work.ID, InstanceID: i.ID, Revision: &preset.Revision, Enabled: &off})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = m.Enqueue(spec); err == nil || calls.Load() != 4 {
		t.Fatal("disabled preset admitted", err, calls.Load())
	}
}
