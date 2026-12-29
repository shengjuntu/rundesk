package kunworker

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWorkerPrecedence(t *testing.T) {
	dir := t.TempDir()
	host := filepath.Join(dir, "rundesk")
	sibling := selectFor(host, "", "", "").BundledPath
	configured := filepath.Join(dir, "legacy-"+filepath.Base(sibling))
	missing := filepath.Join(dir, "missing-"+filepath.Base(sibling))
	for _, name := range []string{sibling, configured} {
		if err := os.WriteFile(name, []byte("fixture, never executed"), 0700); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", dir)
	for _, tt := range []struct {
		cli, saved, mode, path, source string
		available                      bool
	}{
		{"", "", "", sibling, Bundled, true},
		{"", configured, "", configured, Configured, true},
		{"", missing, "", missing, Configured, false},
		{"", missing, Bundled, sibling, Bundled, true},
		{missing, configured, "", missing, CLI, false},
		{configured, sibling, Bundled, configured, CLI, true},
	} {
		got := selectFor(host, tt.cli, tt.saved, tt.mode)
		if got.Path != tt.path || got.Source != tt.source || got.Installed != tt.available {
			t.Errorf("%+v => %+v", tt, got)
		}
	}
	// No executable alongside the moved host: never pick an unrelated PATH entry.
	if s := selectFor(filepath.Join(dir, "elsewhere", "rundesk"), "", "", ""); s.Installed || s.Path == sibling {
		t.Fatal(s)
	}
	if s := selectFor("", "", "", ""); s.Installed || s.Path != "" {
		t.Fatal(s)
	}
}
