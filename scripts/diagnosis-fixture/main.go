// Command diagnosis-fixture produces offline answers from synthetic journal
// records through the very same read-only projection used by the server.
package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
	"github.com/shengjuntu/rundesk/internal/tracequery"
)

type M = map[string]any

func must(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	dir, err := os.MkdirTemp("", "rundesk-report-")
	must(err)
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "fixture.db")
	db, err := store.Open(path)
	must(err)
	defer db.Close()
	const sid = "diagnostic-demo"
	db.Put("session", sid, M{"id": sid})
	var seq int64
	run := "export"
	var events []M
	add := func(ms int, method string, d M) {
		seq++
		at := time.Date(2026, 12, 29, 6, 30, 0, 0, time.UTC).Add(time.Duration(ms) * time.Millisecond).Format(time.RFC3339Nano)
		d["runId"] = run
		// Use explicit timestamps to reproduce overlapping intervals.
		ok, err := db.ImportKun(sid, seq, at, method, d)
		must(err)
		if !ok {
			panic("duplicate fixture row")
		}
		events = append(events, M{"id": seq, "time": at, "method": method, "data": d})
	}
	cmd := func(ms int, id, line string, exit any, output string) {
		item := M{"id": id, "type": "commandExecution", "command": line, "cwd": "/work/reports"}
		phase := "started"
		if exit != nil {
			phase = "completed"
			item["exitCode"] = exit
			item["aggregatedOutput"] = output
		}
		add(ms, "item/"+phase, M{"params": M{"turnId": run, "item": item}})
	}
	add(0, "run/input", M{"input": M{"text": "核查导出失败，修正周报配置并复验"}})
	cmd(200, "check", "python checks.py", nil, "")
	cmd(600, "check", "python checks.py", 2, "missing environment variable MODEL_ENDPOINT")
	cmd(900, "load", "python load_data.py", nil, "")
	cmd(1600, "test", "python -m pytest tests/test_currency.py -q", nil, "")
	cmd(3800, "test", "python -m pytest tests/test_currency.py -q", 1, "AssertionError: expected USD, received CNY")
	cmd(5800, "load", "python load_data.py", 0, "120 records loaded")
	cmd(6200, "again", "python checks.py", nil, "")
	cmd(6600, "again", "python checks.py", 0, "Endpoint configured")
	add(7400, "run/state", M{"status": "failed"})
	run = "verify"
	add(8200, "run/input", M{"input": M{"text": "复验修正后的币种配置"}})
	cmd(8300, "verify", "python -m pytest tests/test_currency.py -q", nil, "")
	cmd(9180, "verify", "python -m pytest tests/test_currency.py -q", 0, "2 passed")
	add(9500, "run/state", M{"status": "completed"})
	snapshots := map[int64]M{}
	ctx := context.Background()
	for through := int64(0); through <= seq; through++ {
		r, err := tracequery.Open(path, sid, through)
		must(err)
		call := func(name string, args tracequery.Args) any { v, err := r.Call(name, args); must(err); return v }
		runs, err := r.Runs()
		must(err)
		view := M{"runs": call("trace_list_runs", tracequery.Args{})}
		for _, row := range append(runs, tracequery.Run{}) {
			args := tracequery.Args{RunID: row.ID}
			page := M{"steps": call("trace_find_steps", args), "statistics": call("trace_statistics", args)}
			if row.ID != "" {
				page["diagnosis"] = call("trace_diagnose", args)
			}
			transcript, err := r.Transcript(ctx, tracequery.TranscriptArgs{RunID: row.ID, Limit: 40})
			must(err)
			page["transcript"] = transcript
			commands, err := r.Transcript(ctx, tracequery.TranscriptArgs{RunID: row.ID, Limit: 25, Commands: true})
			must(err)
			page["command"] = commands
			for _, name := range []string{"activity", "observations"} {
				v, err := r.Unified(ctx, name, tracequery.UnifiedArgs{RunID: row.ID, Limit: 200})
				must(err)
				page[name] = v
			}
			view[row.ID] = page
		}
		snapshots[through] = view
		r.Close()
	}
	must(json.NewEncoder(os.Stdout).Encode(M{"id": sid, "events": events, "snapshots": snapshots}))
}
