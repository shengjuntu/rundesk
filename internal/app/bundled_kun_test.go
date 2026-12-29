package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/shengjuntu/rundesk/internal/kunworker"
	p "github.com/your-org/kun/sdk/protocol"
)

func TestBundledKunCheckUsesActiveWorkerWithoutSaving(t *testing.T) {
	m := testManager(t)
	m.Demo = false
	m.Kun = buildKunTestBinary(t)
	h := NewHandler(m, "", true)
	dir := t.TempDir()
	t.Setenv("TMPDIR", dir)
	t.Setenv("TMP", dir)
	t.Setenv("TEMP", dir)
	check := func(want bool) {
		t.Helper()
		res := v1Request(h, "POST", "/setup/check", `{"kind":"kun-worker"}`, "")
		var response struct {
			OK     bool             `json:"ok"`
			Result kunworker.Report `json:"result"`
			Error  string           `json:"error"`
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &response) != nil || response.OK != want {
			t.Fatal(res.Code, res.Body.String())
		}
		if want {
			report := response.Result
			if report.Runtime.Path != m.Kun || report.Runtime.Source != kunworker.CLI || report.Protocol != p.Version || !report.Diagnostics || !report.Checkpoint || report.EngineVersion == "" {
				t.Fatal(report)
			}
		} else if response.Error == "" {
			t.Fatal("missing error")
		}
		status, err := m.setupKunStatus()
		if err != nil || status.Configured || status.Ready || status.Available || status.Revision != 0 {
			t.Fatal(status, err)
		}
		if files, err := os.ReadDir(dir); err != nil || len(files) != 0 {
			t.Fatal(files, err)
		}
	}
	check(true)
	m.Kun = filepath.Join(dir, "absent-worker")
	check(false)
}

func TestBundledKunLegacyPathAndOverride(t *testing.T) {
	m := testManager(t)
	m.Demo = false
	legacy := filepath.Join(t.TempDir(), "old worker")
	// v0.86 stored an absolute path without a workerSource field.
	if err := m.Store.Put("system", "setup-kun", map[string]any{"kunPath": legacy, "revision": 3}); err != nil {
		t.Fatal(err)
	}
	status, err := m.setupKunStatus()
	if err != nil || status.Runtime.Source != kunworker.Configured || status.Runtime.Path != legacy || m.kunExecutable() != legacy || status.Runtime.Installed {
		t.Fatal(status, err)
	}
	m.Kun = buildKunTestBinary(t)
	status, err = m.setupKunStatus()
	if err != nil || status.Runtime.Path != m.Kun || status.Runtime.Source != kunworker.CLI || status.KunPath != legacy || status.Ready || status.Available {
		t.Fatal(status, err)
	}
	m.Kun = ""
	if err := m.Store.Put("system", "setup-kun", setupKunConfig{KunPath: legacy, WorkerSource: kunworker.Bundled}); err != nil {
		t.Fatal(err)
	}
	if got := m.kunWorker(); got.Source != kunworker.Bundled || got.Path != got.BundledPath || got.Path == legacy {
		t.Fatal(got)
	}
}
