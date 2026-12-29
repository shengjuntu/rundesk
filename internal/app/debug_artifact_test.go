package app

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/shengjuntu/rundesk/internal/tracequery"
)

func TestArtifactHTTPHistoryAndVersionGuard(t *testing.T) {
	m := testManager(t)
	ws := m.Workspaces()[0]
	app, _, token := setupKey(t, m, "history", ws.ID, "read", "files")
	_, _, foreign := setupKey(t, m, "other-history", ws.ID, "read", "files")
	_, read, err := m.CreateApplicationKey(app.AppID, KeyInput{Name: "read", WorkspaceIDs: []string{ws.ID}, Scopes: []string{"read"}})
	if err != nil {
		t.Fatal(err)
	}
	s, err := m.CreateSessionWithSource(ws.ID, "outputs", "", app.InstanceID, SessionSource{Kind: "application", AppID: app.AppID})
	if err != nil {
		t.Fatal(err)
	}
	h := NewHandler(m, userTestAdmin, true)
	query := "/api/v1/sessions/" + s.ID + "/debug/query?kind=artifacts"
	request := func(uri, key string, code int) string {
		t.Helper()
		res := appRequest(h, "GET", uri, "", key, "")
		if res.Code != code {
			t.Fatal(uri, res.Code, res.Body.String())
		}
		return res.Body.String()
	}
	page := func(suffix string) tracequery.ArtifactPage {
		t.Helper()
		var response struct{ Data tracequery.ArtifactPage }
		if err := json.Unmarshal([]byte(request(query+suffix, token, 200)), &response); err != nil {
			t.Fatal(err)
		}
		return response.Data
	}
	add := func(direction, method string, d any) int64 {
		e, err := m.Store.Add(s.ID, direction, method, d)
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	begin := func(r string) {
		s.RunID = r
		if err := m.preparePersonalRun(s, r, ""); err != nil {
			t.Fatal(err)
		}
		add("internal", "run/input", map[string]string{"runId": r})
	}
	path := "outputs/" + s.ID + "/a b.csv"
	full := filepath.Join(ws.Path, path)
	write := func(name, body string) {
		if err := os.WriteFile(name, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	begin("first")
	if err := os.MkdirAll(filepath.Dir(full), 0700); err != nil {
		t.Fatal(err)
	}
	write(full, "中文\n")
	write(filepath.Join(filepath.Dir(full), "no-patch.md"), "note")
	step := func(phase string) int64 {
		item := map[string]any{"type": "fileChange", "id": "w", "status": "completed"}
		if phase == "completed" {
			item["changes"] = []any{map[string]any{"path": full, "diff": "@@ -0,0 +1 @@\n+中文\n", "kind": map[string]string{"type": "add"}}}
		}
		return add("in", "item/"+phase, map[string]any{"runId": s.RunID, "params": map[string]any{"turnId": "t", "item": item}})
	}
	start := step("started")
	cut := step("completed")
	m.capturePersonalRun(s)
	m.capturePersonalRun(s)
	got := page("")
	if got.Total != 2 || got.Confirmed != 1 || got.Entries[1].Source != "unknown" || got.Entries[0].StepID != fmt.Sprint("step-", start) {
		t.Fatalf("%+v", got)
	}
	v := got.Entries[0]
	if *v.Size != 7 || v.Change != "created" || page("&through=0").Total != 0 || page(fmt.Sprint("&through=", cut)).Total != 0 || page("&runId=other").Total != 0 || page("&stepId="+v.StepID).Total != 1 || page("&query=.CSV").Total != 1 || page("&limit=1&offset=1").Entries[0].Path != got.Entries[1].Path {
		t.Fatal(got)
	}
	if strings.Contains(request(fmt.Sprintf("/api/v1/sessions/%s/debug/query?kind=event&eventId=%d", s.ID, v.EventID), read, 200), ".csv") {
		t.Fatal("file metadata escaped grant")
	}
	request(query, foreign, 403)
	request(query, read, 403)
	request(query+"&limit=51", token, 400)
	request(query+"&type=command", token, 400)
	uri := "/api/v1/workspaces/" + ws.ID + "/file?path=" + url.QueryEscape(path) + "&sha256=" + v.SHA256
	if request(uri, token, 200) != "中文\n" || !strings.Contains(request(uri+"&verify=1", token, 200), `"verified":true`) {
		t.Fatal("verification failed")
	}
	request(uri, read, 403)
	request(uri, foreign, 403)
	request(uri+"&sha256=x", token, 400)
	begin("second")
	write(full, "新文\n")
	m.capturePersonalRun(s)
	request(uri, token, 409)
	request(uri+"&verify=1", token, 409)
	now := page("")
	if page("&type=path&query="+url.QueryEscape(path)).Total != 2 || page("&type=path&query=.csv").Total != 0 || now.Entries[0].Revision != 2 || now.Entries[2].Revisions != 1 || now.Total != 3 || now.Entries[0].Change != "updated" || now.Entries[0].PreviousSHA256 != v.SHA256 || now.Entries[0].Source != "unknown" || page(fmt.Sprint("&through=", v.EventID)).Total != 2 {
		t.Fatal(now)
	}
	begin("third")
	if err := os.Remove(full); err != nil {
		t.Fatal(err)
	}
	m.capturePersonalRun(s)
	request(uri, token, 403) // Application file grants reject missing paths before verification.
	latest := page("")
	if latest.Removed != 1 || latest.Total != 4 || latest.Entries[0].Change != "removed" || latest.Entries[0].SHA256 != "" || page("&runId=first").Entries[0].SHA256 != v.SHA256 {
		t.Fatal(latest)
	}
	if err := os.Symlink("no-patch.md", full); err == nil {
		request(uri, token, 403)
	}
}

func TestArtifactKunEvidenceAndLegacyCutoff(t *testing.T) {
	m, _, _, _, _, s, _ := userFixture(t)
	ws, _ := m.Workspace(s.WorkspaceID)
	base := "outputs/" + s.ID + "/"
	run := "archive"
	add := func(dir, method string, data any) int64 {
		ev, e := m.Store.Add(s.ID, dir, method, data)
		if e != nil {
			t.Fatal(e)
		}
		return ev.ID
	}
	add("internal", "run/input", map[string]string{"runId": run})
	write := func(n int, name, body, status string) {
		args, _ := json.Marshal(map[string]string{"path": base + name, "content": body})
		call := map[string]any{"id": fmt.Sprint(n), "function": map[string]string{"name": "write_file", "arguments": string(args)}}
		for i, phase := range []string{"started", "completed"} {
			add("in", "kun/tool."+phase, map[string]any{"sequence": n*2 + i, "runId": run, "data": map[string]any{"step": n, "status": status, "call": call}})
		}
	}
	write(1, "a", "value", "succeeded")
	write(2, "b", "value", "failed")
	write(3, "c", "value", "succeeded")
	write(4, "c", "value", "succeeded")
	write(5, "d", "other", "succeeded")
	end := add("in", "kun/run.finished", map[string]any{"runId": run, "data": map[string]string{"status": "completed"}})
	manifest := &RunArtifactManifest{SessionID: s.ID, WorkspaceID: ws.ID, RunID: run, Basis: "changed_outputs_at_completion"}
	for _, name := range []string{"a", "b", "c", "d", "../other"} {
		manifest.Files = append(manifest.Files, RunArtifact{Path: base + name, SHA256: fmt.Sprintf("%x", sha256.Sum256([]byte("value")))})
	}
	rec := libraryRun{SessionID: s.ID, WorkspaceID: ws.ID, RunID: run, Artifacts: manifest, Done: true}
	if e := m.Store.Put("library-run", run, rec); e != nil {
		t.Fatal(e)
	}
	history := func(cursor int64) tracequery.ArtifactPage {
		r, e := tracequery.Open(filepath.Join(m.Data, "state.db"), s.ID, cursor)
		if e != nil {
			t.Fatal(e)
		}
		defer r.Close()
		page, e := r.Artifacts(t.Context(), ws.ID, ws.Path, tracequery.Args{})
		if e != nil {
			t.Fatal(e)
		}
		return page
	}
	p := history(end)
	if p.Total != 4 || p.Confirmed != 1 || !p.Entries[0].Legacy || p.Entries[0].StepType != "write_file" || len(p.Entries[1].Related) != 0 || len(p.Entries[2].Related) != 2 || len(p.Entries[3].Related) != 1 || history(end-1).Total != 0 {
		t.Fatal(p)
	}
	manifest.Basis = "recovery_scan"
	m.Store.Put("library-run", run, rec)
	if history(end).Total != 0 {
		t.Fatal("recovery scan attributed to historical run")
	}
}
