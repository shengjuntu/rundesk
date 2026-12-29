package app

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/shengjuntu/rundesk/internal/store"
)

// A host bot owns one application's standing mission. Receipts and inbox pages
// are separate SQLite objects; replay does not load an unbounded observation log.
type BotEvidence []map[string]any
type BotSeed struct {
	Judgment        string        `json:"judgment"`
	Evidence        BotEvidence   `json:"evidence"`
	NextQuestion    string        `json:"nextQuestion"`
	NextCheckAt     string        `json:"nextCheckAt"`
	Agenda          []BotQuestion `json:"agenda,omitempty"`
	WaitForEvidence bool          `json:"waitForEvidence,omitempty"`
}
type BotConfigInput struct {
	Mission   string   `json:"mission"`
	Enabled   bool     `json:"enabled"`
	Epoch     int64    `json:"epoch"`
	Seed      *BotSeed `json:"seed,omitempty"`
	AdoptSeed bool     `json:"adoptSeed,omitempty"`
}
type BotObservation struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Title       string `json:"title"`
	Summary     string `json:"summary"`
	Ref         string `json:"ref"`
	Fingerprint string `json:"fingerprint"`
	ObservedAt  string `json:"observedAt"`
}
type BotCoverage struct {
	Status  string `json:"status"`
	Through string `json:"through,omitempty"`
}
type BotObserveInput struct {
	Epoch    int64            `json:"epoch"`
	Items    []BotObservation `json:"items"`
	Coverage *BotCoverage     `json:"coverage,omitempty"`
}
type BotStepInput struct {
	Epoch     int64  `json:"epoch"`
	RequestID string `json:"requestId,omitempty"`
}
type BotQuestion struct {
	Question string    `json:"question"`
	DueAt    string    `json:"dueAt,omitempty"`
	Priority int       `json:"priority,omitempty"`
	Watch    *BotWatch `json:"watch,omitempty"`
}
type BotAgendaItem struct {
	BotQuestion
	ID                   string          `json:"id"`
	RetryAt              string          `json:"retryAt,omitempty"`
	WaitingForCoverage   bool            `json:"waitingForCoverage,omitempty"`
	LastCheck            *BotSourceCheck `json:"lastCheck,omitempty"`
	PendingInvestigation bool            `json:"pendingInvestigation,omitempty"`
}
type BotResultInput struct {
	Epoch        int64           `json:"epoch"`
	ActionID     string          `json:"actionId"`
	Changed      bool            `json:"changed"`
	Judgment     string          `json:"judgment"`
	Evidence     BotEvidence     `json:"evidence"`
	NextQuestion string          `json:"nextQuestion,omitempty"`
	NextCheckAt  string          `json:"nextCheckAt,omitempty"`
	Questions    []BotQuestion   `json:"questions,omitempty"`
	Coverage     *BotCoverage    `json:"coverage,omitempty"`
	Error        string          `json:"error,omitempty"`
	Check        *BotSourceCheck `json:"check,omitempty"`
}
type BotFeedbackInput struct {
	Epoch     int64  `json:"epoch"`
	RequestID string `json:"requestId"`
	Kind      string `json:"kind"`
}
type BotAction struct {
	ID                string           `json:"id"`
	Epoch             int64            `json:"epoch"`
	Kind              string           `json:"kind"`
	Reason            string           `json:"reason"`
	Question          string           `json:"question"`
	AgendaID          string           `json:"agendaId,omitempty"`
	Materials         []BotObservation `json:"materials"`
	CreatedAt         string           `json:"createdAt"`
	BasisIDs          []string         `json:"basisIds,omitempty"`
	Policy            string           `json:"policy"`
	CoverageUncertain bool             `json:"coverageUncertain,omitempty"`
	ObservationCount  int              `json:"observationCount,omitempty"`
	Watch             *BotWatch        `json:"watch,omitempty"`
	DueAt             string           `json:"dueAt,omitempty"`
	Check             *BotSourceCheck  `json:"check,omitempty"`
}
type BotRecord struct {
	Epoch        int64           `json:"epoch"`
	EvidenceRefs []string        `json:"evidenceRefs,omitempty"`
	Watch        *BotWatch       `json:"watch,omitempty"`
	Check        *BotSourceCheck `json:"check,omitempty"`
	ActionID     string          `json:"actionId"`
	Kind         string          `json:"kind"`
	Question     string          `json:"question"`
	At           string          `json:"at"`
	Changed      bool            `json:"changed"`
	Notify       bool            `json:"notify"`
	Judgment     string          `json:"judgment,omitempty"`
	Error        string          `json:"error,omitempty"`
}
type BotView struct {
	AppID        string          `json:"appId"`
	Key          string          `json:"key"`
	Mission      string          `json:"mission"`
	Enabled      bool            `json:"enabled"`
	Epoch        int64           `json:"epoch"`
	Judgment     string          `json:"judgment"`
	Evidence     BotEvidence     `json:"evidence"`
	Agenda       []BotAgendaItem `json:"agenda"`
	Coverage     BotCoverage     `json:"coverage"`
	Action       *BotAction      `json:"action"`
	LastDecision string          `json:"lastDecision"`
	LastError    string          `json:"lastError,omitempty"`
	Quiet        bool            `json:"quiet"`
	Notify       bool            `json:"notify"`
	BlockedUntil string          `json:"blockedUntil,omitempty"`
	UpdatedAt    string          `json:"updatedAt"`
	History      []BotRecord     `json:"history"`
}
type storedBot struct {
	BotView
	Generation  string
	Serial      uint64
	Initial     bool
	EventDriven bool
	Read, Tail  uint64
	Failures    int
}

var botKeyPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}$`)

func botHash(value any) string {
	encoded, _ := json.Marshal(value)
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:])
}
func botID(appID, key string) string { return appID + "/" + key }
func botMoment(raw string) (time.Time, error) {
	value, e := time.Parse(time.RFC3339Nano, raw)
	if e != nil {
		return time.Time{}, botBad("时间需要使用含时区的 RFC3339 格式")
	}
	return value.UTC(), nil
}
func botBad(message string) error      { return failure(400, "invalid_bot_input", message) }
func botConflict(message string) error { return failure(409, "bot_conflict", message) }
func botBounded(s string, n int) bool  { return utf8.RuneCountInString(s) <= n }
func botBotKey(appID, key string) error {
	if !applicationID.MatchString(appID) || !botKeyPattern.MatchString(key) {
		return botBad("应用或 Bot 标识无效")
	}
	return nil
}

func (m *Manager) loadBot(appID, key string) (storedBot, error) {
	var b storedBot
	if e := botBotKey(appID, key); e != nil {
		return b, e
	}
	e := m.Store.Get("bot", botID(appID, key), &b)
	if errors.Is(e, sql.ErrNoRows) {
		e = failure(404, "bot_not_found", "未找到这个 Bot")
	}
	return b, e
}
func (m *Manager) currentBot(appID, key string, epoch int64) (storedBot, error) {
	b, e := m.loadBot(appID, key)
	if e == nil && b.Epoch != epoch {
		e = botConflict("Bot 配置版本已变化")
	}
	return b, e
}
func (m *Manager) saveBot(b *storedBot, rs ...store.Record) error {
	b.Serial++
	b.UpdatedAt = store.Now()
	rs = append(rs, store.Record{Kind: "bot", ID: botID(b.AppID, b.Key), Value: b})
	return m.Store.PutMany(rs...)
}
func (m *Manager) ReadBot(appID, key string) (BotView, error) {
	b, e := m.loadBot(appID, key)
	return b.BotView, e
}
func (m *Manager) ListBots(appID string) ([]BotView, error) {
	rows, e := m.Store.List("bot")
	if e != nil {
		return nil, e
	}
	out := []BotView{}
	for _, r := range rows {
		var v BotView
		if e = json.Unmarshal(r, &v); e != nil {
			return nil, e
		}
		if appID == "" || v.AppID == appID {
			out = append(out, v)
		}
	}
	return out, nil
}

func (m *Manager) ConfigureBot(appID, key string, in BotConfigInput) (BotView, error) {
	if e := botBotKey(appID, key); e != nil {
		return BotView{}, e
	}
	in.Mission = strings.TrimSpace(in.Mission)
	if in.Epoch <= 0 || in.Mission == "" || !botBounded(in.Mission, 2000) {
		return BotView{}, botBad("需要使命和正整数配置版本")
	}
	m.botMu.Lock()
	defer m.botMu.Unlock()
	var b storedBot
	e := m.Store.Get("bot", botID(appID, key), &b)
	newBot := errors.Is(e, sql.ErrNoRows)
	if e != nil && !newBot {
		return BotView{}, e
	}
	if !newBot && in.Epoch <= b.Epoch {
		if in.Epoch == b.Epoch && in.Mission == b.Mission && in.Enabled == b.Enabled {
			return b.BotView, nil
		}
		return BotView{}, botConflict("Bot 配置已被更新")
	}
	if in.AdoptSeed && in.Seed == nil {
		return BotView{}, botBad("导入需要应用提供现有专题快照")
	}
	if newBot || b.Mission != in.Mission || in.AdoptSeed {
		fresh := storedBot{BotView: BotView{AppID: appID, Key: key, Mission: in.Mission, Evidence: BotEvidence{}, Agenda: []BotAgendaItem{}, History: b.History, Quiet: b.Quiet, Coverage: BotCoverage{Status: "unknown"}}, Generation: store.ID(), Initial: true, Serial: b.Serial}
		if fresh.History == nil {
			fresh.History = []BotRecord{}
		}
		if seed := in.Seed; seed != nil {
			fresh.Initial = !seed.WaitForEvidence
			fresh.EventDriven = seed.WaitForEvidence
			if !botBounded(seed.Judgment, 4000) {
				return BotView{}, botBad("历史判断过长")
			}
			if seed.Judgment != "" {
				if e = botValidateEvidence(seed.Evidence); e != nil {
					return BotView{}, e
				}
				fresh.Judgment, fresh.Evidence = seed.Judgment, seed.Evidence
				fresh.Initial = false
			}
			for _, q := range seed.Agenda {
				if e = botAddQuestion(&fresh, q); e != nil {
					return BotView{}, e
				}
				fresh.Initial = false
			}
			if seed.NextQuestion != "" || seed.NextCheckAt != "" {
				if seed.NextCheckAt == "" {
					return BotView{}, botBad("请提供复查时间")
				}
				if e = botAddQuestion(&fresh, BotQuestion{Question: seed.NextQuestion, DueAt: seed.NextCheckAt}); e != nil {
					return BotView{}, e
				}
				fresh.Initial = false
			}
		}
		b = fresh
	}
	// Leave inbox pages unacknowledged until an investigation succeeds. On
	// pause or reconfiguration the earlier action can no longer commit.
	b.Epoch, b.Enabled, b.Action = in.Epoch, in.Enabled, nil
	b.BlockedUntil, b.LastError, b.Failures = "", "", 0
	b.LastDecision = "wait"
	b.Notify = false
	if !b.Enabled {
		b.LastDecision = "paused"
	}
	e = m.saveBot(&b)
	return b.BotView, e
}

func botValidateEvidence(ev BotEvidence) error {
	if len(ev) == 0 || len(ev) > 64 {
		return botBad("变更判断需要 1 至 64 条证据引用")
	}
	size := 0
	for _, row := range ev {
		ok := false
		for _, k := range []string{"source_id", "sourceId", "url", "ref", "evidenceRef"} {
			v, _ := row[k].(string)
			if strings.TrimSpace(v) != "" {
				ok = true
				break
			}
		}
		raw, e := json.Marshal(row)
		if e != nil || !ok {
			return botBad("证据必须包含可回查的来源引用")
		}
		size += len(raw)
	}
	if size > 256*1024 {
		return botBad("证据摘录过大")
	}
	return nil
}
func botCheckCoverage(c *BotCoverage) error {
	if c == nil {
		return nil
	}
	switch c.Status {
	case "complete", "partial", "unknown":
	default:
		return botBad("未知的覆盖状态")
	}
	if c.Through != "" {
		_, e := botMoment(c.Through)
		return e
	}
	if c.Status == "complete" {
		return botBad("完整覆盖需要时间水位")
	}
	return nil
}
func botApplyCoverage(b *storedBot, c *BotCoverage) bool {
	if c == nil || b.Coverage == *c {
		return false
	}
	if c.Through != "" && b.Coverage.Through != "" {
		old, _ := botMoment(b.Coverage.Through)
		newer, _ := botMoment(c.Through)
		if newer.Before(old) {
			return false
		}
	}
	b.Coverage = *c
	if c.Status == "complete" {
		through, _ := botMoment(c.Through)
		for i, q := range b.Agenda {
			if q.WaitingForCoverage && botDue(q.DueAt, through) {
				b.Agenda[i].WaitingForCoverage = false
				b.Agenda[i].RetryAt = ""
			}
		}
	}
	return true
}

func (b *storedBot) inboxID(seq uint64) string { return botHash([]any{b.Generation, seq}) }

func (m *Manager) botReceipt(kind, key string) (string, bool, error) {
	var digest string
	e := m.Store.Get(kind, key, &digest)
	if errors.Is(e, sql.ErrNoRows) {
		return "", false, nil
	}
	return digest, e == nil, e
}
func (m *Manager) ObserveBot(appID, key string, in BotObserveInput) (BotView, error) {
	if len(in.Items) > 100 {
		return BotView{}, botBad("每批最多 100 条观察")
	}
	if e := botCheckCoverage(in.Coverage); e != nil {
		return BotView{}, e
	}
	m.botMu.Lock()
	defer m.botMu.Unlock()
	b, e := m.currentBot(appID, key, in.Epoch)
	if e != nil {
		return BotView{}, e
	}
	if !b.Enabled {
		return BotView{}, botConflict("Bot 已经暂停")
	}
	changed := botApplyCoverage(&b, in.Coverage)
	var records []store.Record
	ids := map[string]string{}
	contents := map[string]bool{}
	for _, v := range in.Items {
		if v.ID == "" || !botBounded(v.ID, 600) || !botBounded(v.Title, 1000) || !botBounded(v.Summary, 4000) || !botBounded(v.Kind, 64) || !botBounded(v.Ref, 3000) || !botBounded(v.Fingerprint, 256) {
			return BotView{}, botBad("无效或过长的观察")
		}
		if v.ObservedAt != "" {
			if _, e := botMoment(v.ObservedAt); e != nil {
				return BotView{}, e
			}
		}
		id := botHash([]string{b.Generation, v.ID})
		digest := botHash(v)
		old, exists := ids[id]
		if !exists {
			old, exists, e = m.botReceipt("bot.observed", id)
			if e != nil {
				return BotView{}, e
			}
		}
		if exists {
			if old != digest {
				return BotView{}, botConflict("同一观察编号收到不同内容，请使用新的修订编号")
			}
			continue
		}
		ids[id] = digest
		records = append(records, store.Record{Kind: "bot.observed", ID: id, Value: digest})
		fp := v.Fingerprint
		if fp == "" {
			fp = botHash([]string{v.Title, v.Summary, v.Ref})
		}
		contentKey := []string{b.Generation, fp}
		if b.EventDriven && v.Ref != "" {
			// Independent events may cite the same source material.
			contentKey = append(contentKey, v.Kind, v.Ref)
		}
		content := botHash(contentKey)
		if contents[content] {
			continue
		}
		_, known, e := m.botReceipt("bot.content", content)
		if e != nil {
			return BotView{}, e
		}
		if known {
			continue
		}
		contents[content] = true
		b.Tail++
		records = append(records, store.Record{Kind: "bot.content", ID: content, Value: v.ID}, store.Record{Kind: "bot.inbox", ID: b.inboxID(b.Tail), Value: v})
	}
	if changed || len(records) > 0 {
		e = m.saveBot(&b, records...)
	}
	return b.BotView, e
}
