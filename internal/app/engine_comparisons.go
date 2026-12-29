package app

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
	p "github.com/your-org/kun/sdk/protocol"
)

// Comparisons reuse immutable task sets, but never a participant's ordinary
// project, conversation or previous output. Every sample uses a fresh session.
type EngineComparisonInput struct {
	TaskSetID      string `json:"taskSetId"`
	TaskSetHash    string `json:"taskSetHash"`
	CaseKey        string `json:"caseKey,omitempty"`
	KunID          string `json:"kunInstanceId"`
	KunRevision    int    `json:"kunRevision"`
	CodexID        string `json:"codexInstanceId"`
	CodexRevision  int    `json:"codexRevision"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
	Confirmed      bool   `json:"confirmed"`
}

type EngineSample struct {
	CaseKey      string              `json:"caseKey"`
	Engine       string              `json:"engine"`
	InstanceID   string              `json:"instanceId"`
	Revision     int                 `json:"revision"`
	Model        string              `json:"model,omitempty"`
	SessionID    string              `json:"sessionId,omitempty"`
	RunID        string              `json:"runId,omitempty"`
	Status       string              `json:"status"`
	Outcome      string              `json:"outcome"`
	Reason       string              `json:"reason,omitempty"`
	Millis       *int64              `json:"millis"`
	Tokens       *int64              `json:"tokens"`
	ModelCalls   *int                `json:"modelCalls"`
	ToolCalls    *int                `json:"toolCalls"`
	Replans      *int                `json:"replans"`
	ReplyEventID int64               `json:"replyEventId,omitempty"`
	Through      int64               `json:"through,omitempty"`
	ReplyRules   []KunRuleResult     `json:"replyRules,omitempty"`
	Artifacts    *p.ArtifactEvidence `json:"artifacts,omitempty"`
}
type EngineComparison struct {
	Summary   EnginePairSummary     `json:"summary"`
	ID        string                `json:"id"`
	CreatedAt string                `json:"createdAt"`
	Input     EngineComparisonInput `json:"input"`
	Demo      bool                  `json:"demo"`
	Status    string                `json:"status"`
	Samples   []EngineSample        `json:"samples"`
}

const comparisonRecord = "engine_comparison"

func (m *Manager) comparisonInstance(sample EngineSample) error {
	if sample.InstanceID == "" {
		return failure(400, "comparison_instance", "请明确选择两个实例")
	}
	i, err := m.Instance(sample.InstanceID)
	if err != nil {
		return err
	}
	if err = m.requireDailyInstance(i.ID); err != nil {
		return err
	}
	if i.Revision != sample.Revision || runtimeKind(i.AgentRuntime.Kind) != sample.Engine || i.Execution.normalized().Mode != "local" {
		return failure(409, "comparison_environment_changed", "请核对本机实例的类型与配置版本")
	}
	if i.Permissions.normalized().Sandbox == "danger-full-access" || i.AgentRuntime.AllowBash {
		return failure(409, "comparison_permissions", "评测使用工作区写入或只读权限，请关闭 Kun 主机 Bash")
	}
	return m.checkApplicationPresetExecution(SessionSource{}, i.ID, "")
}

func (m *Manager) startEngineComparison(in EngineComparisonInput) (EngineComparison, error) {
	var out EngineComparison
	set, err := m.KunTaskSet(in.TaskSetID)
	if err != nil {
		return out, err
	}
	if !in.Confirmed || in.TaskSetHash != set.Hash {
		return out, failure(409, "comparison_confirmation", "请确认固定任务集与两侧的真实执行")
	}
	if in.TimeoutSeconds < 5 || in.TimeoutSeconds > 1800 {
		return out, failure(400, "comparison_timeout", "单次超时需在 5 至 1800 秒之间")
	}
	pair := []EngineSample{
		{Engine: "kun", InstanceID: in.KunID, Revision: in.KunRevision, Status: "pending", Outcome: "unknown"},
		{Engine: "codex", InstanceID: in.CodexID, Revision: in.CodexRevision, Status: "pending", Outcome: "unknown"},
	}
	for _, side := range pair {
		if err = m.comparisonInstance(side); err != nil {
			return out, err
		}
	}
	var cases []KunTaskCase
	for _, c := range set.Cases {
		if in.CaseKey != "" && c.Key != in.CaseKey {
			continue
		}
		for _, side := range pair {
			side.CaseKey = c.Key
			out.Samples = append(out.Samples, side)
		}
		pair[0], pair[1] = pair[1], pair[0]
		cases = append(cases, c)
	}
	if len(cases) == 0 {
		return out, failure(400, "comparison_case", "案例不在此任务集中")
	}
	out.ID, out.CreatedAt, out.Input, out.Status, out.Demo = store.ID(), store.Now(), in, "running", m.Demo
	out.Summary = pairSummary(out.Samples)
	m.comparisonMu.Lock()
	defer m.comparisonMu.Unlock()
	if m.ctx.Err() != nil || m.comparisonActive != "" {
		return EngineComparison{}, failure(409, "comparison_busy", "已有双引擎评测在执行或服务正在关闭")
	}
	if err = m.Store.Put(comparisonRecord, out.ID, out); err != nil {
		return EngineComparison{}, err
	}
	ctx, cancel := context.WithCancel(m.ctx)
	m.comparisonCancel, m.comparisonActive = cancel, out.ID
	job := out
	job.Samples = append([]EngineSample(nil), out.Samples...)
	m.wg.Add(1)
	go m.runEngineComparison(ctx, job, cases)
	return out, nil
}

func (m *Manager) engineComparison(id string) (EngineComparison, error) {
	m.comparisonMu.Lock()
	defer m.comparisonMu.Unlock()
	var v EngineComparison
	if err := m.Store.Get(comparisonRecord, id, &v); err != nil || v.ID != id {
		return EngineComparison{}, failure(404, "comparison_missing", "未找到对比记录")
	}
	if v.Status == "running" && m.comparisonActive != id {
		v.Status = "interrupted"
		for i, sample := range v.Samples {
			if sample.Status == "starting" || sample.Status == "running" {
				v.Samples[i].Status = "interrupted"
			}
		}
	}
	v.Summary = pairSummary(v.Samples)
	return v, nil
}

func (m *Manager) runEngineComparison(ctx context.Context, v EngineComparison, cases []KunTaskCase) {
	defer m.wg.Done()
	defer func() {
		m.comparisonMu.Lock()
		m.comparisonCancel()
		m.comparisonCancel = nil
		m.comparisonActive = ""
		m.comparisonMu.Unlock()
	}()
	for n := range v.Samples {
		if ctx.Err() != nil {
			break
		}
		a := &v.Samples[n]
		c := cases[n/2]
		if err := m.comparisonInstance(*a); err != nil {
			a.Status, a.Reason = "blocked", "instance_changed"
			v.Status = "blocked"
			break
		}
		w, err := m.CreateWorkspace("评测 · "+c.Key+" · "+a.Engine, "")
		if err == nil {
			err = writeComparisonInputs(w.Path, c.WorkspaceFixture)
		}
		if err != nil {
			a.Status, a.Reason = "blocked", "fixture_unavailable"
			v.Status = "blocked"
			break
		}
		session, err := m.createDailySession(w.ID, "评测 · "+c.Title+" · "+a.Engine, "", a.InstanceID, SessionSource{}, a.Engine)
		if err != nil {
			a.Status, a.Reason = "blocked", "session_unavailable"
			v.Status = "blocked"
			break
		}
		a.SessionID, a.Model, a.Status = session.ID, session.Model, "starting"
		if m.Store.Put(comparisonRecord, v.ID, v) != nil {
			return
		}
		if ctx.Err() != nil {
			break
		}
		start := time.Now()
		session, err = m.Start(session.ID, Input{Text: c.Input, comparisonRevision: &a.Revision})
		if err != nil {
			a.Status, a.Reason = "blocked", "admission_failed"
			v.Status = "blocked"
			break
		}
		a.RunID, a.Status = session.RunID, "running"
		if m.Store.Put(comparisonRecord, v.ID, v) != nil {
			_ = m.StopRun(a.SessionID, a.RunID)
			return
		}
		m.awaitComparison(ctx, start, time.Duration(v.Input.TimeoutSeconds)*time.Second, a, w, c)
		m.releaseTaskConnection(Task{SessionID: a.SessionID, RunID: a.RunID})
		if a.Status == "timeout" || a.Status == "interrupted" {
			v.Status = "interrupted"
			break
		}
		if m.Store.Put(comparisonRecord, v.ID, v) != nil {
			return
		}
	}
	switch {
	case ctx.Err() != nil:
		v.Status = "stopped"
	case v.Status == "running":
		v.Status = "completed"
	}
	_ = m.Store.Put(comparisonRecord, v.ID, v)
}

func writeComparisonInputs(dir string, fixture *p.WorkspaceFixture) error {
	if fixture == nil {
		return nil
	}
	if err := p.ValidateWorkspaceFixture(fixture); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	for _, item := range fixture.Files {
		name := filepath.FromSlash(item.Path)
		if err := root.MkdirAll(filepath.Dir(name), 0700); err != nil {
			return err
		}
		f, err := root.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if err != nil {
			return err
		}
		_, err = f.WriteString(item.Content)
		closeErr := f.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return nil
}

func (m *Manager) awaitComparison(ctx context.Context, start time.Time, limit time.Duration, a *EngineSample, w Workspace, c KunTaskCase) {
	timer := time.NewTimer(time.Until(start.Add(limit)))
	defer timer.Stop()
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			a.Status, a.Reason = "interrupted", "stopped"
		case <-timer.C:
			a.Status, a.Reason = "timeout", "time_limit"
		case <-tick.C:
			s, err := m.Session(a.SessionID)
			if err != nil || s.RunID != a.RunID {
				a.Status, a.Reason = "interrupted", "session_changed"
				return
			}
			if active(s.Status) {
				continue
			}
			ms := time.Since(start).Milliseconds()
			a.Millis, a.Status = &ms, s.Status
			m.scoreComparison(a, s, w, c)
			return
		}
		_ = m.StopRun(a.SessionID, a.RunID)
		m.waitComparisonStop(ctx, a.SessionID, a.RunID)
		return
	}
}

// StopRun is cooperative. Wait briefly for the worker to release its admission
// slot before the resumable batch starts the next independent case.
func (m *Manager) waitComparisonStop(ctx context.Context, sessionID, runID string) {
	deadline := time.NewTimer(3 * time.Second)
	defer deadline.Stop()
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-deadline.C:
			return
		case <-tick.C:
			s, err := m.Session(sessionID)
			if err != nil || s.RunID != runID || !active(s.Status) {
				return
			}
		}
	}
}

func (s *Server) engineComparisonRoutes(mux *http.ServeMux) {
	m := s.Manager
	admin := func(w http.ResponseWriter, r *http.Request) bool {
		if human(r) != nil || principal(r) != nil {
			respond(w, nil, failure(403, "admin_only", "双引擎评测仅对管理员开放"))
			return false
		}
		return true
	}
	mux.HandleFunc("POST /api/engine-comparisons", func(w http.ResponseWriter, r *http.Request) {
		var in EngineComparisonInput
		if !admin(w, r) || !decode(w, r, &in) {
			return
		}
		out, err := m.startEngineComparison(in)
		respond(w, out, err)
	})
	mux.HandleFunc("GET /api/engine-comparisons/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !admin(w, r) {
			return
		}
		out, err := m.engineComparison(r.PathValue("id"))
		respond(w, out, err)
	})
	mux.HandleFunc("POST /api/engine-comparisons/{id}/stop", func(w http.ResponseWriter, r *http.Request) {
		if !admin(w, r) {
			return
		}
		id := r.PathValue("id")
		m.comparisonMu.Lock()
		if m.comparisonActive == id && m.comparisonCancel != nil {
			m.comparisonCancel()
		}
		m.comparisonMu.Unlock()
		out, err := m.engineComparison(id)
		respond(w, out, err)
	})
	mux.HandleFunc("GET /api/engine-comparisons", func(w http.ResponseWriter, r *http.Request) {
		if !admin(w, r) {
			return
		}
		id := r.URL.Query().Get("taskSetId")
		if id == "" {
			respond(w, nil, failure(400, "comparison_set", "请选择任务集"))
			return
		}
		rows, err := m.Store.List(comparisonRecord)
		if err != nil {
			respond(w, nil, err)
			return
		}
		records := []EngineComparison{}
		for _, raw := range rows {
			var v EngineComparison
			if json.Unmarshal(raw, &v) == nil && v.Input.TaskSetID == id {
				v.Summary = pairSummary(v.Samples)
				v.Samples = nil
				if v.Status == "running" {
					if snap, err := m.engineComparison(v.ID); err == nil {
						v.Status = snap.Status
					}
				}
				records = append(records, v)
			}
		}
		sort.Slice(records, func(i, j int) bool { return records[i].CreatedAt > records[j].CreatedAt })
		if len(records) > 20 {
			records = records[:20]
		}
		writeJSON(w, 200, records)
	})
}
