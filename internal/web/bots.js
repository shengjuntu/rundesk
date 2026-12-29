"use strict";
window.RunDeskBots = (() => {
  const panel = document.getElementById("bot-panel");
  const list = document.getElementById("bot-list");
  const message = document.getElementById("bot-message");
  let lastRefresh = 0, loading = false, signature = "", editing = false;
  let revision = 0, reload = false;
  const pending = new Map();

  const labels = {
    observe: "采集观察", investigate: "调查", initial: "首次检查", manual: "手动请求",
    evidence: "新证据", due: "议程到期", complete: "已覆盖", partial: "部分覆盖",
    unknown: "覆盖范围未知", wait: "等待下一次检查", paused: "已暂停",
    retry: "等待重试", blocked: "等待人工处理", source_changed: "指定来源有变化",
    changed: "发现匹配条目变化", no_change: "本次未见变化", unavailable: "未取得可比材料"
  };
  const label = value => rdText(labels[value] || value || "—");
  const formatTime = value => value ? new Date(value).toLocaleString() : "";
  function field(title, content) {
    return el("div", {}, el("dt", {}, rdText(title)), el("dd", {}, content));
  }
  function items(rows, show, empty) {
    return rows?.length ? el("ul", {}, ...rows.map(row => el("li", {}, show(row)))) : rdText(empty);
  }
  function evidence(row) {
    const ref = row.ref || row.evidenceRef || row.url || row.sourceId || row.source_id || "";
    const text = [row.title, row.quote || row.summary].filter(Boolean).join(" · ");
    let link;
    try {
      const url = new URL(ref);
      if (["http:", "https:"].includes(url.protocol)) {
        link = el("a", {href: url.href, target: "_blank", rel: "noopener noreferrer"}, ref);
      }
    } catch {}
    return el("span", {}, text || null, text && ref ? " · " : null, link || ref || (text ? null : "—"));
  }
  function watchSummary(watch) {
    if (!watch) return null;
    return el("div", {}, rdText("核查来源"), " · ", evidence({ref: watch.source}),
      " · ", rdText("核查条件"), " · ", watch.condition);
  }
  function checkSummary(check) {
    if (!check) return null;
    const outcome = check.outcome === "unavailable" && check.baseline
      ? rdText("已建立基线，待下次比对") : label(check.outcome);
    return el("div", {}, outcome, " · ", formatTime(check.checkedAt),
      check.through ? " · " + rdText("覆盖至") + " " + formatTime(check.through) : null,
      check.detail ? " · " + check.detail : null,
      check.evidenceRef ? [" · ", evidence({ref: check.evidenceRef})] : null);
  }
  function agendaItem(item) {
    const next = item.retryAt || item.dueAt;
    const schedule = next ? " · " + rdText("下次复查") + " " + formatTime(next) : "";
    return el("div", {}, item.question, schedule,
      item.waitingForCoverage ? " · " + rdText("待补充感知覆盖") : null,
      watchSummary(item.watch), checkSummary(item.lastCheck));
  }
  function render(bot, open) {
    const identity = JSON.stringify([bot.appId, bot.key]);
    const action = bot.action;
    const buttonText = bot.quiet ? "恢复常规通知" : "减少通知";
    const feedback = button(rdText(buttonText), async () => {
      if (editing) return;
      editing = true;
      revision++;
      feedback.disabled = true;
      const kind = bot.quiet ? "normal" : "quieter";
      const attempt = JSON.stringify([identity, bot.epoch, kind]);
      if (!pending.has(attempt)) {
        pending.set(attempt, Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join(""));
      }
      try {
        await api("/applications/" + encodeURIComponent(bot.appId) + "/bots/" + encodeURIComponent(bot.key) + "/feedback",
          {method: "POST", body: {epoch: bot.epoch, kind, requestId: pending.get(attempt)}});
        pending.delete(attempt);
      } catch (error) {
        message.textContent = error.message;
        return;
      } finally {
        editing = false;
        feedback.disabled = false;
      }
      await refresh(true);
    }, "quiet");
    feedback.dataset.control = "feedback";
    const details = el("details", {class: "queue-task bot-card", open, "data-bot": identity},
      el("summary", {}, el("span", {}, el("strong", {}, bot.mission),
        el("small", {}, bot.appId + " / " + bot.key)), el("span", {class: "badge"}, rdText(bot.enabled ? "已启用" : "已暂停"))),
      el("dl", {},
        field("当前判断", bot.judgment || rdText("等待首个判断")),
        field("判断依据", items(bot.evidence, evidence, "尚无证据")),
        field("感知覆盖", [label(bot.coverage?.status || "unknown"), formatTime(bot.coverage?.through)].filter(Boolean).join(" · ")),
        field("待查议程", items(bot.agenda, agendaItem, "暂无待查问题")),
        field("当前行动", action ? el("div", {},
          [label(action.kind), label(action.reason), action.question, action.coverageUncertain ? rdText("感知覆盖尚未确认") : ""].filter(Boolean).join(" · "),
          watchSummary(action.watch)) : rdText("等待下一次检查")),
        field("最近决策", label(bot.lastDecision)),
        bot.lastError ? field("最近错误", [bot.lastError, formatTime(bot.blockedUntil)].filter(Boolean).join(" · ")) : null,
        bot.history?.length ? field("行动记录", items(bot.history,
          row => el("div", {}, [formatTime(row.at), label(row.kind), row.question, row.error || row.judgment].filter(Boolean).join(" · "),
            checkSummary(row.check)), "")) : null,
        field("通知偏好", rdText(bot.quiet ? "减少通知" : "常规通知"))),
      feedback);
    return details;
  }
  async function refresh(force = false) {
    if (!panel.open || state.view !== "tasks" || editing || (!force && Date.now() - lastRefresh < 10000)) return;
    if (loading) {
      reload ||= force;
      return;
    }
    loading = true;
    const started = revision;
    lastRefresh = Date.now();
    try {
      const bots = await api("/bots");
      if (!panel.open || state.view !== "tasks" || editing || started !== revision) return;
      const next = JSON.stringify(bots);
      message.textContent = "";
      if (signature === next) return;
      const opened = new Set([...list.querySelectorAll("details[open]")].map(card => card.dataset.bot));
      const active = document.activeElement;
      const focusCard = active?.closest("[data-bot]")?.dataset.bot;
      const focusControl = active?.dataset.control;
      const cards = bots.map(bot => render(bot, opened.has(JSON.stringify([bot.appId, bot.key]))));
      list.replaceChildren(...(cards.length ? cards : [el("p", {class: "empty"}, rdText("接入应用配置主动 Bot 后，其判断、议程和行动会显示在这里。"))]));
      if (focusCard) {
        const card = cards.find(c => c.dataset.bot === focusCard);
        card?.querySelector(focusControl === "feedback" ? "button" : "summary")?.focus({preventScroll: true});
      }
      signature = next;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      loading = false;
      if (reload) { reload = false; await refresh(true); }
    }
  }
  panel.addEventListener("toggle", () => { if (panel.open) refresh(true); });
  return {refresh};
})();
