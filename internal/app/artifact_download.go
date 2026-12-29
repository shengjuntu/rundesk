package app

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"
	"time"

	"github.com/shengjuntu/rundesk/internal/resource"
)

// The file route has already enforced workspace and file grants. Never serve
// from a mutable path after verification, even if a writer replaces it in place.
func (s *Server) checkedArtifact(w http.ResponseWriter, r *http.Request, wid, p string) {
	w.Header().Set("Cache-Control", "private, no-store")
	q := r.URL.Query()
	want := q.Get("sha256")
	if _, err := hex.DecodeString(want); err != nil || len(want) != 64 || len(q["sha256"]) != 1 || !strings.HasPrefix(p, "outputs/") || q.Has("verify") && (len(q["verify"]) != 1 || q.Get("verify") != "1") {
		respond(w, nil, failure(400, "invalid_artifact_version", "无效的制品版本"))
		return
	}
	file, err := s.Manager.openArtifactSource(resource.FileSource{WorkspaceID: wid, Path: p})
	if err != nil {
		respond(w, nil, failure(410, "artifact_unavailable", "此版本的来源文件不可用"))
		return
	}
	defer file.Close()
	var dst io.Writer = io.Discard
	var temp *os.File
	if !q.Has("verify") {
		temp, err = os.CreateTemp("", "rundesk-verified-*")
		if err != nil {
			respond(w, nil, failure(500, "artifact_copy_failed", "无法暂存此版本"))
			return
		}
		defer os.Remove(temp.Name())
		defer temp.Close()
		dst = temp
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), io.LimitReader(file, personalFileLimit+1))
	if err != nil {
		respond(w, nil, failure(500, "artifact_read_failed", "无法读取此版本"))
		return
	}
	if n > personalFileLimit || !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), want) {
		respond(w, nil, failure(409, "artifact_version_changed", "同名文件的内容已变化"))
		return
	}
	if temp == nil {
		writeJSON(w, 200, map[string]any{"verified": true, "sha256": strings.ToLower(want), "size": n})
		return
	}
	if _, err = temp.Seek(0, io.SeekStart); err != nil {
		respond(w, nil, failure(500, "artifact_copy_failed", "无法暂存此版本"))
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": path.Base(p)}))
	http.ServeContent(w, r, path.Base(p), time.Time{}, temp)
}
