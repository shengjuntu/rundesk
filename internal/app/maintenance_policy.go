package app

import "path/filepath"

func (m *Manager) maintenanceWorkspace(w Workspace) bool {
	for _, name := range []string{"build-assistant-workspaces", "setup-agent-workspace", "setup-repair-workspaces"} {
		if within(filepath.Join(m.Data, name), w.Path) {
			return true
		}
	}
	return false
}

func (m *Manager) requireDailyWorkspace(wid string) error {
	w, err := m.Workspace(wid)
	if err != nil {
		return err
	}
	if m.maintenanceWorkspace(w) {
		return failure(409, "maintenance_workspace_reserved", "此工作区由内部维护任务使用，请选择日常工作区")
	}
	return nil
}

// Reserve the host identity even if its runtime configuration changes.
// Other instances opt in through their persisted engine configuration.
func (m *Manager) requireDailyInstance(iid string) error {
	i, err := m.Instance(iid)
	if err != nil {
		return err
	}
	if i.ID == setupKunInstanceID {
		return failure(409, "kun_maintenance_only", "安装维护助手使用独立权限，请新建普通 Kun 实例")
	}
	switch runtimeKind(i.AgentRuntime.Kind) {
	case "codex":
		return nil
	case "kun":
		return m.validateInstanceRuntime(i, i.AgentRuntime.Normalized())
	default:
		return failure(409, "backend_unsupported", "此环境的引擎尚未注册，无法开始会话")
	}
}

func (m *Manager) requireDailySession(sid string) error {
	s, err := m.Session(sid)
	if err != nil {
		return err
	}
	if s.TraceOrigin != nil || s.KunCase != nil || s.KunFork != nil {
		return failure(409, "kun_maintenance_only", "诊断、案例及分叉记录不能作为普通任务继续")
	}
	if err := m.requireDailyInstance(s.InstanceID); err != nil {
		return err
	}
	if err := m.requireDailyWorkspace(s.WorkspaceID); err != nil {
		return err
	}
	return m.checkSessionExecution(s)
}

// Trace questions have a separate, restricted interactive path.
// Build/installation runs are controlled by their task-bound tools and queue.
func (m *Manager) allowInteractiveSession(sid string) error {
	s, err := m.Session(sid)
	if err != nil {
		return err
	}
	if runtimeKind(s.RuntimeKind) == "kun" && s.TraceOrigin != nil {
		return nil
	}
	return m.requireDailySession(sid)
}
