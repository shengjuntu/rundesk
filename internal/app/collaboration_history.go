package app

import "maps"

// Each saved change is one observation. Several tasks may change in a single
// scheduler tick. Do not invent an execution order between those tasks.
const maxCollaborationFrames = 256

type CollaborationFrame struct {
	At      string                           `json:"at"`
	Status  string                           `json:"status"`
	Rounds  int                              `json:"rounds"`
	Changes map[string]CollaborationProgress `json:"changes,omitempty"`
}

// Work IDs, agents, parents and continuation links are immutable. Never copy
// prompts, replies, artifacts or remote credentials into playback records.
type CollaborationProgress struct {
	Status   string `json:"status"`
	Handled  bool   `json:"handled,omitempty"`
	Returned bool   `json:"returned,omitempty"`
}

func (c *Collaboration) recordFrame() {
	n := len(c.History)
	previous := make(map[string]CollaborationProgress, len(c.Work))
	for i := n - 1; i >= 0 && len(previous) < len(c.Work); i-- {
		for id, state := range c.History[i].Changes {
			if _, exists := previous[id]; !exists {
				previous[id] = state
			}
		}
	}
	frame := CollaborationFrame{At: c.Updated, Status: c.Status, Rounds: c.Rounds, Changes: map[string]CollaborationProgress{}}
	for _, w := range c.Work {
		now := CollaborationProgress{Status: w.Status, Handled: w.Handled, Returned: w.Returned}
		if old, ok := previous[w.ID]; !ok || old != now {
			frame.Changes[w.ID] = now
		}
	}
	if n > 0 && len(frame.Changes) == 0 && c.History[n-1].Status == c.Status && c.History[n-1].Rounds == c.Rounds {
		return
	}
	if n >= maxCollaborationFrames {
		// Fold the discarded prefix into a complete checkpoint for the first
		// retained frame. A pause/resume loop cannot grow the record indefinitely.
		first := n - maxCollaborationFrames + 1
		base := map[string]CollaborationProgress{}
		for _, f := range c.History[:first+1] {
			maps.Copy(base, f.Changes)
		}
		retained := make([]CollaborationFrame, n-first, maxCollaborationFrames)
		copy(retained, c.History[first:])
		retained[0].Changes = base
		c.History = retained
		c.HistoryTruncated = true
	}
	c.History = append(c.History, frame)
}
