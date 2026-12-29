package app

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/shengjuntu/rundesk/internal/store"
)

func TestCheckpointIsolationAndTail(t *testing.T) {
	m, _, _, viewer, code, shared, private := userFixture(t)
	h := NewHandler(m, userTestAdmin, true)
	routes := map[string]string{"/api/v1/sessions/" + shared.ID + "/debug/query?": userTestAdmin, "/api/v1/member/" + viewer.Grants[0].ID + "/sessions/" + shared.ID + "/debug/query?": code}
	seq := map[string]int64{}
	add := func(s Session, method string, data any) int64 {
		t.Helper()
		seq[s.ID]++
		if ok, err := m.Store.ImportKun(s.ID, seq[s.ID], time.Now().UTC().Format(time.RFC3339Nano), method, data); err != nil || !ok {
			t.Fatal(ok, err)
		}
		x, err := m.Store.LatestEvent(s.ID, method)
		if err != nil {
			t.Fatal(err)
		}
		return x.ID
	}
	a := add(shared, "run/input", map[string]string{"runId": "r", "text": "one"})
	b := add(shared, "turn/started", map[string]any{"params": map[string]string{"turnId": "t"}})
	foreign := add(private, "private/data", map[string]string{"secret": "not shared"})
	c := add(shared, "item/started", map[string]any{"params": map[string]any{"turnId": "t", "item": map[string]string{"type": "commandExecution", "id": "c0", "command": "pwd"}}})
	for i := 0; i < 5; i++ {
		add(shared, "item/completed", map[string]any{"params": map[string]any{"turnId": "t", "item": map[string]any{"type": "commandExecution", "id": fmt.Sprint("c", i), "command": "pwd", "exitCode": 0}}})
	}
	for path, token := range routes {
		get := func(q string) store.CheckpointPage {
			t.Helper()
			res := appRequest(h, "GET", path+"kind=checkpoints&"+q, "", token, "")
			var v struct{ Data store.CheckpointPage }
			if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &v) != nil {
				t.Fatal(res.Code, res.Body)
			}
			return v.Data
		}
		page := get(fmt.Sprintf("after=%d&through=%d&limit=1", a, c))
		if page.Pending != 2 || page.Through != c || len(page.Events) != 1 || page.Events[0].ID != c || !page.HasMore || page.NextThrough != foreign {
			t.Fatal(page)
		}
		older := get(fmt.Sprintf("after=%d&through=%d", a, page.NextThrough))
		if older.Pending != 1 || older.HasMore || len(older.Events) != 1 || older.Events[0].ID != b {
			t.Fatal(older)
		}
		if zero := get("through=0"); zero.Pending != 0 || zero.Through != 0 || len(zero.Events) != 0 {
			t.Fatal(zero)
		}
		head := get(fmt.Sprintf("after=%d&limit=1", c))
		if head.Pending != 5 || len(head.Events) != 1 || head.Through != head.Events[0].ID {
			t.Fatal(head)
		}
		if get(fmt.Sprintf("after=%d", head.Through)).Pending != 0 {
			t.Fatal("idle")
		}
		for _, q := range []string{"kind=checkpoints&after=1&through=0", "kind=checkpoints&through=9000000", "kind=checkpoints&runId=r", "kind=checkpoints&limit=201", "kind=steps&sort=latest", "kind=transcript&sort=duration_asc", "kind=transcript&sort=latest&offset=2", "kind=transcript&sort=latest&stepId=bogus"} {
			if res := appRequest(h, "GET", path+q, "", token, ""); res.Code != 400 {
				t.Fatal(q, res.Code)
			}
		}
		res := appRequest(h, "GET", path+"kind=transcript&type=command&runId=r&sort=latest&limit=2", "", token, "")
		var v struct {
			Data struct {
				Total, Offset, NextOffset int
				HasMore                   bool
			}
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &v) != nil || v.Data.Total != 5 || v.Data.Offset != 4 || v.Data.NextOffset != 5 || v.Data.HasMore {
			t.Fatal(res.Code, res.Body)
		}
	}
	res := appRequest(h, "GET", "/api/v1/member/"+viewer.Grants[0].ID+"/sessions/"+private.ID+"/debug/query?kind=checkpoints", "", code, "")
	if res.Code != 403 && res.Code != 404 {
		t.Fatal(res.Code)
	}
}
