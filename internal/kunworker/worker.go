// Package kunworker selects the process used by the RunDesk host.
// It depends only on the Kun SDK. Discovery never starts a process.
package kunworker

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"

	kc "github.com/your-org/kun/sdk/client"
	p "github.com/your-org/kun/sdk/protocol"
)

const (
	Bundled    = "bundled"
	Configured = "configured"
	CLI        = "cli"
)

type Selection struct {
	Source        string `json:"source"`
	Path          string `json:"path"`
	BundledPath   string `json:"bundledPath"`
	Installed     bool   `json:"installed"`
	Protocol      int    `json:"expectedProtocol"`
	EngineVersion string `json:"bundledVersion"`
}

// Select never substitutes a different executable for an invalid explicit path.
// A bundled selection follows the host after moving a portable installation.
// Pre-0.87 entries with no source marker retain their absolute path.
func Select(cli, saved, source string) Selection {
	host, err := os.Executable()
	if err != nil {
		host = ""
	}
	return selectFor(host, cli, saved, source)
}

func selectFor(host, cli, saved, source string) Selection {
	s := Selection{Source: Bundled, Protocol: p.Version, EngineVersion: p.EngineVersion}
	if filepath.IsAbs(host) {
		name := "kun"
		if runtime.GOOS == "windows" {
			name += ".exe"
		}
		s.BundledPath = filepath.Join(filepath.Dir(host), name)
	}
	s.Path = s.BundledPath
	if cli != "" {
		s.Source, s.Path = CLI, cli
	} else if saved != "" && source != Bundled && saved != s.BundledPath {
		s.Source, s.Path = Configured, saved
	}
	if s.Path != "" {
		if path, err := exec.LookPath(s.Path); err == nil {
			if abs, err := filepath.Abs(path); err == nil {
				s.Path = abs
				info, err := os.Stat(abs)
				s.Installed = err == nil && info.Mode().IsRegular()
			}
		}
	}
	return s
}

// Probe speaks the same hello protocol as the session launcher. The worker
// owns a disposable directory and receives no start command or user data.
func Probe(ctx context.Context, path string) (p.Hello, error) {
	if path == "" {
		return p.Hello{}, fmt.Errorf("cannot locate Kun next to RunDesk")
	}
	dir, err := os.MkdirTemp("", "rundesk-kun-check-")
	if err != nil {
		return p.Hello{}, err
	}
	defer os.RemoveAll(dir)
	client, err := kc.Launch(ctx, path, dir)
	if err != nil {
		return p.Hello{}, fmt.Errorf("Kun handshake: %w", err)
	}
	defer client.Close()
	return client.Info(), nil
}

type Report struct {
	Runtime       Selection `json:"runtime"`
	EngineVersion string    `json:"engineVersion"`
	Protocol      int       `json:"protocolVersion"`
	Diagnostics   bool      `json:"diagnosticProvider"`
	Checkpoint    bool      `json:"checkpoint"`
}

func (s Selection) Check(ctx context.Context) (Report, error) {
	r := Report{Runtime: s}
	if !s.Installed {
		return r, fmt.Errorf("Kun executable is missing or not executable: %q", s.Path)
	}
	h, err := Probe(ctx, s.Path)
	if err != nil {
		return r, err
	}
	r.EngineVersion = h.EngineVersion
	r.Protocol = h.ProtocolVersion
	r.Diagnostics = h.Capabilities["diagnosticProvider"]
	r.Checkpoint = h.Capabilities["checkpoint"]
	return r, nil
}
