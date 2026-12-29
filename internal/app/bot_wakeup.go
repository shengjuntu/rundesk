package app

import (
	"log"
	"time"
)

// A due expectation is actionable even while its application is disconnected.
// Reserving an action is local: the adapter can collect it after reconnecting.
func (m *Manager) botWakeLoop() {
	defer m.wg.Done()
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		m.wakeDueBots(time.Now())
		select {
		case <-m.ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (m *Manager) wakeDueBots(now time.Time) {
	bots, err := m.ListBots("")
	if err != nil {
		log.Printf("bot agenda lookup: %v", err)
		return
	}
	for _, bot := range bots {
		if m.ctx.Err() != nil {
			return
		}
		if NextBotDue(bot, now) {
			if _, err := m.stepBotAt(bot.AppID, bot.Key, BotStepInput{Epoch: bot.Epoch}, now.UTC()); err != nil {
				log.Printf("bot agenda wake %s/%s: %v", bot.AppID, bot.Key, err)
			}
		}
	}
}
