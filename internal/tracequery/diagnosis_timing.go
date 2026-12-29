package tracequery

import (
	"sort"
	"strings"
	"time"
)

// These are measured intervals, not a dependency graph. A sole observed step
// can include waiting or unobserved work and is not necessarily a critical path.
type DiagnosticCost struct {
	StepID     string  `json:"stepId"`
	Type       string  `json:"type"`
	Clock      string  `json:"clock"`
	EventIDs   []int64 `json:"eventIds"`
	DurationMS int64   `json:"durationMs"`
	AloneMS    *int64  `json:"aloneMs,omitempty"`
	Advice     string  `json:"advice"`
}
type DiagnosticGap struct {
	DurationMS int64   `json:"durationMs"`
	EventIDs   []int64 `json:"eventIds"`
}
type DiagnosticPerformance struct {
	Window      RunTiming        `json:"window"`
	WindowIDs   []int64          `json:"windowIds"`
	Measured    int              `json:"measured"`
	Incomplete  int              `json:"incomplete"`
	Outside     int              `json:"outside"`
	Included    int              `json:"included"`
	CoveredMS   *int64           `json:"coveredMs,omitempty"`
	OverlapMS   *int64           `json:"overlapMs,omitempty"`
	UncoveredMS *int64           `json:"uncoveredMs,omitempty"`
	Peak        int              `json:"peak"`
	Gap         *DiagnosticGap   `json:"gap,omitempty"`
	Longest     []DiagnosticCost `json:"longest"`
}
type costEdge struct {
	at    int64
	id    int64
	index int
	start bool
}

func costAdvice(s Step) string {
	switch {
	case isCommand(s):
		return "command"
	case s.Type == "approval":
		return "approval"
	case s.Type == "modelCall" || s.Type == "agentMessage" || s.Type == "reasoning":
		return "model"
	case s.Type == "mcpToolCall" || s.Type == "mcpExchange":
		return "mcp"
	case s.Type == "collabAgentToolCall":
		return "agent"
	case s.Type == "fileChange":
		return "file"
	default:
		return "tool"
	}
}
func diagnosticTiming(run Run, steps []Step) DiagnosticPerformance {
	w := runTiming(run)
	out := DiagnosticPerformance{Window: w, WindowIDs: []int64{}, Longest: []DiagnosticCost{}}
	b := run.timing.host
	if w.Clock == "kun_worker" {
		b = run.timing.worker
	}
	if w.StartObserved {
		out.WindowIDs = append(out.WindowIDs, b.start.id)
	}
	if w.EndObserved {
		out.WindowIDs = append(out.WindowIDs, b.end.id)
	}
	var edges []costEdge
	base, _ := time.Parse(time.RFC3339Nano, w.Start)
	end, _ := time.Parse(time.RFC3339Nano, w.End)
	for _, s := range steps {
		if s.Point {
			continue
		}
		if s.DurationMS == nil || !s.StartObserved || !s.EndObserved || len(s.EventIDs) < 2 || uncertainPair(s) {
			out.Incomplete++
			continue
		}
		clock := "host_journal"
		if strings.HasPrefix(s.Clock, "Kun ") {
			clock = "kun_worker"
		}
		c := DiagnosticCost{StepID: s.ID, Type: s.Type, Clock: clock, EventIDs: s.EventIDs, DurationMS: *s.DurationMS, Advice: costAdvice(s)}
		left, right := s.EventIDs[0], s.EventIDs[len(s.EventIDs)-1]
		a, _ := time.Parse(time.RFC3339Nano, s.Start)
		z, _ := time.Parse(time.RFC3339Nano, s.End)
		if w.Complete && w.Clock == clock && left >= b.start.id && right <= b.end.id && !a.Before(base) && !z.After(end) {
			c.AloneMS = new(int64)
			out.Included++
			// Quantize relative to one start so adjacent regions exactly partition the window.
			from, to := a.Sub(base).Milliseconds(), z.Sub(base).Milliseconds()
			if to > from {
				edges = append(edges, costEdge{from, left, out.Measured, true}, costEdge{to, right, out.Measured, false})
			}
		} else if w.Complete {
			out.Outside++
		}
		out.Longest = append(out.Longest, c)
		out.Measured++
	}
	if w.Complete {
		sort.SliceStable(edges, func(i, j int) bool {
			if edges[i].at != edges[j].at {
				return edges[i].at < edges[j].at
			}
			if edges[i].start != edges[j].start {
				return !edges[i].start
			}
			return edges[i].id < edges[j].id
		})
		var covered, overlap, last int64
		lastID := b.start.id
		// XOR tracks the only active index in O(1) when concurrency falls to one.
		active, sole := 0, 0
		for _, e := range append(edges, costEdge{at: *w.DurationMS, id: b.end.id, index: -1}) {
			elapsed := e.at - last
			if active > 0 {
				covered += elapsed
				if active > 1 {
					overlap += elapsed
				} else {
					*out.Longest[sole].AloneMS += elapsed
				}
			} else if elapsed > 0 && (out.Gap == nil || out.Gap.DurationMS < elapsed) {
				out.Gap = &DiagnosticGap{elapsed, []int64{lastID, e.id}}
			}
			if e.index < 0 {
				break
			}
			if e.start {
				active++
			} else {
				active--
			}
			sole ^= e.index
			if active > out.Peak {
				out.Peak = active
			}
			last = e.at
			lastID = e.id
		}
		uncovered := *w.DurationMS - covered
		out.CoveredMS = &covered
		out.OverlapMS = &overlap
		out.UncoveredMS = &uncovered
	}
	sort.SliceStable(out.Longest, func(i, j int) bool { return out.Longest[i].DurationMS > out.Longest[j].DurationMS })
	if len(out.Longest) > 5 {
		out.Longest = out.Longest[:5]
	}
	return out
}
