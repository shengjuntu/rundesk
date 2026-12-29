package store

import (
	"context"
	"fmt"
)

// A checkpoint identifies a reproducible upper bound in the host journal.
// Listing it never reads the payload or creates a worker snapshot.
type Checkpoint struct {
	ID     int64  `json:"id"`
	Time   string `json:"time"`
	Method string `json:"method"`
}
type CheckpointPage struct {
	Through     int64        `json:"through"`
	After       int64        `json:"after"`
	Pending     int64        `json:"pending"`
	Events      []Checkpoint `json:"events"`
	HasMore     bool         `json:"hasMore"`
	NextThrough int64        `json:"nextThrough"`
}

// Checkpoints counts rows, not cursor distance: IDs interleave across sessions.
// Bound all reads by the same head even as new records are appended.
func (s *Store) Checkpoints(ctx context.Context, session string, after int64, through *int64, limit int) (CheckpointPage, error) {
	p := CheckpointPage{After: after, Events: []Checkpoint{}}
	if limit < 1 || limit > 200 || after < 0 {
		return p, fmt.Errorf("invalid checkpoint page")
	}
	if err := s.db.QueryRowContext(ctx, "SELECT coalesce(max(id),0) FROM events WHERE session=?", session).Scan(&p.Through); err != nil {
		return p, err
	}
	if through != nil {
		if *through < 0 || *through > p.Through {
			return p, fmt.Errorf("invalid checkpoint cursor")
		}
		p.Through = *through
	}
	if after > p.Through {
		return p, fmt.Errorf("checkpoint ahead of journal")
	}
	if after == p.Through {
		return p, nil
	}
	const bounds = " FROM events WHERE session=? AND id>? AND id<=?"
	if err := s.db.QueryRowContext(ctx, "SELECT count(*)"+bounds, session, after, p.Through).Scan(&p.Pending); err != nil {
		return p, err
	}
	rows, err := s.db.QueryContext(ctx, "SELECT id,time,method"+bounds+" ORDER BY id DESC LIMIT ?", session, after, p.Through, limit)
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var c Checkpoint
		if err := rows.Scan(&c.ID, &c.Time, &c.Method); err != nil {
			return p, err
		}
		p.Events = append(p.Events, c)
	}
	if err := rows.Err(); err != nil {
		return p, err
	}
	if p.Pending > int64(len(p.Events)) && len(p.Events) > 0 {
		p.HasMore = true
		p.NextThrough = p.Events[len(p.Events)-1].ID - 1
	}
	return p, nil
}
