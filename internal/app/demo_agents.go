package app

import "fmt"

// demoCollaboration emits protocol notifications only in the explicit demo
// process. All messages and identities below are fixtures for the trace reader.
func demoCollaboration(thread, turn string, notify func(string, any), cancel <-chan struct{}) bool {
	type reports map[string]map[string]string
	running := map[string]string{"status": "running"}
	done := func(message string) map[string]string {
		return map[string]string{"status": "completed", "message": message}
	}
	const research, review, sources = "demo-research", "demo-review", "demo-sources"
	calls := []struct {
		tool, from, prompt string
		to                 []string
		start, end         reports
	}{
		{"spawnAgent", thread, "核对周报的数据来源。", []string{research}, nil, reports{research: running}},
		{"spawnAgent", thread, "复核图表口径。", []string{review}, nil, reports{review: running}},
		{"spawnAgent", research, "检查原表计价单位。", []string{sources}, nil, reports{sources: running}},
		{"wait", research, "", []string{sources}, nil, reports{sources: done("原表单位为百万美元。")}},
		{"wait", thread, "", []string{research, review}, reports{research: running, review: running}, reports{research: done("正文为累计同比，第三张图为单月同比。")}},
		{"wait", thread, "", []string{review}, nil, reports{review: {"status": "errored", "message": "第三张图缺少原始数据。"}}},
		{"resumeAgent", thread, "", []string{review}, nil, reports{review: running}},
		{"sendInput", thread, "已补充原表，请再次核对。", []string{review}, nil, nil},
		{"wait", thread, "", []string{review}, nil, reports{review: done("图注已复核。")}},
	}
	for n, call := range calls {
		for i, phase := range []string{"started", "completed"} {
			select {
			case <-cancel:
				return false
			default:
			}
			targets, state, status := call.to, call.start, "inProgress"
			if i == 1 {
				state, status = call.end, "completed"
			} else if call.tool == "spawnAgent" {
				targets = []string{}
			}
			if state == nil {
				state = reports{}
			}
			item := map[string]any{"id": fmt.Sprintf("demo-agent-%s-%d", turn, n), "type": "collabAgentToolCall", "tool": call.tool,
				"senderThreadId": call.from, "receiverThreadIds": targets, "agentsStates": state, "prompt": call.prompt, "status": status}
			notify("item/"+phase, map[string]any{"threadId": thread, "turnId": turn, "item": item})
		}
	}
	return true
}
