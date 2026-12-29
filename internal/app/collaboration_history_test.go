package app

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCollaborationHistoryStableOnPollingAndReload(t *testing.T) {
	m := testManager(t)
	m.collabMu.Lock()
	defer m.collabMu.Unlock()
	c := Collaboration{ID: "history", Status: "running", Rounds: 1, Work: []CollaborationWork{
		{ID: "a", Agent: "one", Status: "working", Prompt: "PRIVATE request"},
		{ID: "b", Agent: "two", Status: "queued", RemoteID: "PRIVATE remote"},
	}}
	save := func() {
		t.Helper()
		if err := m.saveCollaboration(&c); err != nil {
			t.Fatal(err)
		}
		v, err := m.collaboration(c.ID)
		if err != nil {
			t.Fatal(err)
		}
		c = v
	}
	save()
	save()
	if len(c.History) != 1 || len(c.History[0].Changes) != 2 {
		t.Fatal(c.History)
	}
	c.Work[0].Status = "completed"
	c.Work[0].Result = "PRIVATE result"
	c.Work[1].Status = "working"
	save()
	c.Work[0].Handled = true
	save()
	c.Status = "paused"
	save()
	save()
	if len(c.History) != 4 || c.History[0].Changes["a"].Status != "working" || len(c.History[1].Changes) != 2 || len(c.History[2].Changes) != 1 || !c.History[2].Changes["a"].Handled || len(c.History[3].Changes) != 0 {
		t.Fatal(c.History)
	}
	b, err := json.Marshal(c.History)
	if err != nil || strings.Contains(string(b), "PRIVATE") {
		t.Fatal("playback history contains payloads", err)
	}
}

func TestCollaborationHistoryRolloverKeepsCheckpoint(t *testing.T) {
	c := Collaboration{Status: "running", Work: []CollaborationWork{{ID: "a", Status: "working"}, {ID: "b", Status: "queued"}}}
	c.recordFrame()
	c.Work[0].Returned = true
	c.Work[1].Status = "completed"
	c.recordFrame()
	for i := 0; i < maxCollaborationFrames+12; i++ {
		if i%2 == 0 {
			c.Status = "paused"
		} else {
			c.Status = "running"
		}
		c.recordFrame()
	}
	if !c.HistoryTruncated || len(c.History) != maxCollaborationFrames || !c.History[0].Changes["a"].Returned || c.History[0].Changes["b"].Status != "completed" {
		t.Fatal("missing initial state after compaction")
	}
	c.recordFrame()
	if len(c.History[len(c.History)-1].Changes) > 0 {
		t.Fatal("unchanged work was duplicated")
	}
}
