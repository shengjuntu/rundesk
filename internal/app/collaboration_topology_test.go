package app

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestCollaborationSchedulingEvidence(t *testing.T) {
	m := testManager(t)
	m.collabMu.Lock()
	defer m.collabMu.Unlock()
	c := Collaboration{ID: "topology", Leader: "lead", Status: "running", Mode: "p2p", MaxRounds: 8, Wake: true, Agents: []CollaborationAgent{{ID: "lead"}, {ID: "a"}, {ID: "b"}}}
	advance := func() {
		t.Helper()
		if err := m.advanceCollaboration(&c); err != nil {
			t.Fatal(err)
		}
	}
	advance()
	lead := c.Work[0].ID
	c.Work[0].Status = "completed"
	c.Work[0].Result = `{"action":"delegate","tasks":[{"agent":"a","text":"read"},{"agent":"b","text":"check"}]}`
	advance()
	left, right := c.Work[1].ID, c.Work[2].ID
	c.Work[1].Status = "completed"
	c.Work[1].Result = `{"action":"delegate","tasks":[{"agent":"b","text":"verify"}]}`
	c.Work[2].Status = "completed"
	advance()
	child := c.Work[3].ID
	c.Work[3].Status = "completed"
	advance()
	resume := c.Work[4].ID
	c.Work[4].Status = "completed"
	advance()
	last := c.Work[5].ID
	if err := m.saveCollaboration(&c); err != nil {
		t.Fatal(err)
	}
	saved, err := m.collaboration(c.ID)
	want := map[string][]string{lead: {}, left: {lead}, right: {lead}, child: {left}, resume: {child}, last: {lead, left, right, child, resume}}
	if err != nil || !reflect.DeepEqual(saved.Dependencies, want) || saved.Continuations[resume] != left || saved.Work[4].Parent != lead {
		t.Fatalf("work prerequisites %v, want %v (%v)", saved.Dependencies, want, err)
	}
}

func TestCollaborationTimingProjection(t *testing.T) {
	m := testManager(t)
	m.collabMu.Lock()
	defer m.collabMu.Unlock()
	c := Collaboration{ID: "timing", Agents: []CollaborationAgent{{ID: "a"}, {ID: "b", Endpoint: "https://invalid.example"}}, Work: []CollaborationWork{
		{ID: "local", Agent: "a", TaskID: "collab-local"}, {ID: "other", Agent: "a", TaskID: "collab-local"},
		{ID: "gone", Agent: "a", TaskID: "collab-gone"}, {ID: "remote", Agent: "b", TaskID: "collab-remote"},
	}}
	m.queueMu.Lock()
	for _, id := range []string{"collab-local", "collab-remote"} {
		m.tasks[id] = Task{ID: id, Status: "completed", SessionID: "hiddenSID", Spec: TaskSpec{Title: "hiddenPrompt"}, Created: "t0", StartedAt: "t1", FinishedAt: "t2"}
	}
	m.queueMu.Unlock()
	v := m.collaborationView(c)
	if len(v.TaskTimings) != 1 || v.TaskTimings["local"] != (collaborationTiming{"t0", "t1", "t2"}) {
		t.Fatalf("timing join: %+v", v.TaskTimings)
	}
	data, _ := json.Marshal(v)
	if strings.Contains(string(data), "hidden") || !strings.Contains(string(data), `"taskTimings":{"local":`) {
		t.Fatal(string(data))
	}
	orig, _ := json.Marshal(c)
	if strings.Contains(string(orig), "taskTimings") {
		t.Fatal("timing persisted")
	}
}
