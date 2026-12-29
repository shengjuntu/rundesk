"use strict";
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const welcome = $("#messages").firstElementChild.cloneNode(true);
const state = {
  applications: [], view: "conversation", drafts: new Map(), taskAppID: "", draftContext: null,
  workspaces: [],
  instances: [],
  sessions: [],
  session: null,
  sending: false,
  lastSteerRequest: null,
  events: [],
  cursor: 0,
  stream: null,
  files: [],
  skills: [],
  chosenSkills: [],
  uploads: [],
  tab: "events",
  settingsTab: "notes",
  mcp: null,
  approvalSignature: null,
  selection: 0,
  rendering: false,
  demo: false,
  history: null,
  historyQuery: null,
  historyRequest: 0,
  historyMore: false,
  debugPaused: false,
};
const active = (s) =>
  ["starting", "running", "waiting", "stopping"].includes(s);
const statusLabel = {
  idle: rdText("就绪"),
  starting: rdText("正在启动"),
  running: rdText("正在运行"),
  waiting: rdText("等待确认"),
  stopping: rdText("正在停止"),
  completed: rdText("已完成"),
  interrupted: rdText("已停止"),
  failed: rdText("运行失败"),
};
let toastTimer;
function toast(text) {
  const message=text instanceof Error?text.message:String(text);
  $("#toast").textContent = message;
  const diagnostic=text?.diagnosticId?{id:text.diagnosticId}:window.RunDeskDiagnostics?.recent(message);
  if(diagnostic)$("#toast").append(button(rdText("查看详情"),()=>RunDeskDiagnostics.open(diagnostic.id),"diagnostics-link"));
  $("#toast").classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.add("hidden"), 6500);
}
// An engine is selected by its registered instance. The reserved setup
// identity is never a template for an ordinary user's model credentials.
function dailyAgent(i) {
  if (!i || i.id === "setup-kun") return false;
  const kind = i.agentRuntime?.kind || "codex";
  return kind === "codex" || kind === "kun" && (i.execution?.mode || "local") === "local";
}

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "text") n.textContent = v;
    else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c != null)
      n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}
function button(text, fn, cls = "") {
  return el(
    "button",
    { type: "button", class: cls, onclick: () => safe(fn) },
    text,
  );
}
async function safe(fn) {
  try {
    return await fn();
  } catch (e) {
    toast(e);
    console.error(e);
  }
}
const pendingAPI = new Map();
try { for(const item of JSON.parse(sessionStorage.getItem("rundesk-pending-api")||"[]")) if(Array.isArray(item)&&item.length===2) pendingAPI.set(...item); } catch {}
async function submissionSignature(path, body) {
  const text=path+"\n"+JSON.stringify(body);
  if(!crypto.subtle) return "memory:"+text;
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
function savePendingAPI() {
  try {sessionStorage.setItem("rundesk-pending-api",JSON.stringify([...pendingAPI].filter(([k])=>!k.startsWith("memory:"))));} catch {}
}
async function hasPendingSubmission(path,body) {return pendingAPI.has(await submissionSignature(path,body));}
async function api(path, options = {}) {
  const headers = { ...options.headers };
  const method=options.method||"GET", body=options.body;
  const deduplicate=method==="POST" && (!headers["Idempotency-Key"] && (/^\/build-center\/publications(?:\/[^/]+\/(?:cancel|check-public))?$/.test(path)||/^\/setup\/(?:codex-install|codex-installs|runtime-images|kun|repairs|auto-repairs|complete|model-test|experiences|discovery)$/.test(path)||/^\/engine-comparisons(?:\/[^/]+\/stop)?$/.test(path)||/^\/kun-benchmarks(?:\/[^/]+\/(?:start|stop|evaluate))?$/.test(path)||/^\/kun-skills(?:\/[^/]+\/(?:validations|promote|disable))?$/.test(path)||/^\/kun-skill-validations\/[^/]+\/(?:start|evaluate)$/.test(path)||/^\/kun-case-runs(?:\/[^/]+\/start)?$/.test(path)||/^\/kun-(?:rubrics|evaluations|task-sets)$/.test(path)||/^\/kun-forks(?:\/[^/]+\/(?:start|hypotheses))?$/.test(path)||/^\/experiments(?:\/[^/]+\/branches)?$/.test(path)||/^\/sessions\/[^/]+\/kun\/resume$/.test(path)||/^\/workspaces\/[^/]+\/mcp-tests(?:\?|$)/.test(path)||/^\/(instances|workspaces|sessions|tasks|schedules)$/.test(path)||/^\/sessions\/[^/]+\/(turns|recover)$/.test(path)));
  let signature;
  if(deduplicate) {
    signature=await submissionSignature(path,body);
    if(!pendingAPI.has(signature)) pendingAPI.set(signature,Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join(""));
    headers["Idempotency-Key"]=pendingAPI.get(signature);savePendingAPI();
  }
  if (body && !(body instanceof FormData) && !(body instanceof Blob)) {
    headers["Content-Type"] = "application/json";
    options={...options,body:JSON.stringify(body)};
  }
  const targetSession=path.match(/^\/sessions\/([^/?]+)/)?.[1];
  const target=targetSession?state.sessions.find(s=>s.id===targetSession):null;
  const context={sessionId:targetSession||((method==="POST"&&path==="/sessions")?undefined:state.session?.id),instanceId:path.match(/^\/instances\/([^/?]+)/)?.[1]||new URLSearchParams(path.split("?")[1]||"").get("instanceId")||body?.instanceId||target?.instanceId||$("#instance").value,workspaceId:path.match(/^\/workspaces\/([^/?]+)/)?.[1]||body?.workspaceId||target?.workspaceId||$("#workspace").value};
  try {
    const data=await RunDeskDiagnostics.request("/api/v1"+path,{...options,headers},context);
    if(signature){pendingAPI.delete(signature);savePendingAPI();}
    return data;
  } catch(error) {
    if(signature&&error.status>=400&&error.status<500&&!["request_in_progress","request_unconfirmed"].includes(error.code)){pendingAPI.delete(signature);savePendingAPI();}
    throw error;
  }
}

const ws = () => state.workspaces.find((w) => w.id === $("#workspace").value);
const instance = () =>
  state.instances.find((i) => i.id === $("#instance").value);
const configPath = (wid, iid) => (suffix, scope) =>
  "/workspaces/" +
  encodeURIComponent(wid) +
  suffix +
  "?" +
  new URLSearchParams({ instanceId: iid, ...(scope ? { scope } : {}) });
const wpath = (suffix) => "/workspaces/" + ws().id + suffix;
const json = (x) => JSON.stringify(x, null, 2);
function setLoading(target) {
  target.replaceChildren(
    el("div", { class: "loading" }, rdText("正在读取 Codex 配置…")),
  );
}
function prettySize(n) {
  return n > 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : n > 1024
      ? (n / 1024).toFixed(1) + " KB"
      : n + " B";
}
async function boot() {
 try {
  document.body.classList.add("rd-starting");
  $("#startup-loading")?.classList.remove("hidden");
  const rememberedInstance=localStorage.getItem("rundesk-instance")||"default";
  const identity=await api("/whoami");
  state.identity=identity;
  $("#nav-skills")?.classList.toggle("hidden",identity.kind!=="administrator");
  if(identity.kind==="user"){location.replace("/member.html");return;}
  const meta = await api("/meta");
  state.demo = meta.demo;
  $("#app-version").textContent = meta.version ? "v" + meta.version : "";
  $("#toast").classList.add("hidden");
  $("#demo-banner").classList.toggle("hidden", !meta.demo);
  $("#mode").textContent = meta.demo ? "DEMO" : "RunDesk";
  $("#login").classList.add("hidden");
  state.instances = await api("/instances");
  renderInstanceOptions(rememberedInstance);
  state.workspaces = await api("/workspaces");
  const last =
    localStorage.getItem("rundesk-assistant-workspace") ||
    localStorage.getItem("rundesk-workspace") ||
    localStorage.getItem("codex-base-workspace");
  $("#workspace").replaceChildren(
    ...state.workspaces.map((w) => el("option", { value: w.id }, w.name)),
  );
  if (state.workspaces.some((w) => w.id === last)) $("#workspace").value = last;
  updateWorkspaceLabel();
  await RunDeskSetup.maybeOpen();
  state.instances = await api("/instances");
  const requestedInstance=window.RunDeskOnboarding?.preferredInstance||rememberedInstance;
  const setupInstance=state.instances.some(row=>row.id===requestedInstance)?requestedInstance:"";
  renderInstanceOptions(setupInstance || $("#instance").value || "default");
  state.applications = await api("/applications");
  state.workspaces = await api("/workspaces");
  const selectedWorkspace=$("#workspace").value;
  $("#workspace").replaceChildren(...state.workspaces.map(w=>el("option",{value:w.id},w.name)));
  if(state.workspaces.some(w=>w.id===selectedWorkspace))$("#workspace").value=selectedWorkspace;
  updateWorkspaceLabel();
  await refreshSessions();
  state.booted = true;
  document.body.classList.remove("rd-starting");
  $("#startup-loading")?.remove();
  if(await RunDeskLanguage.restoreDraft())return;
  const linkedSession=new URLSearchParams(location.search).get("session");
  if(linkedSession){
    const showTrace=location.hash==="#trace";
    const linked=await api("/sessions/"+encodeURIComponent(linkedSession));
    renderInstanceOptions(linked.instanceId);
    $("#workspace").value=linked.workspaceId;
    updateWorkspaceLabel();
    await refreshSessions();
    setProductPage("conversation");
    await selectSession(linked.id);
    if(showTrace&&state.session?.id===linked.id)window.RunDeskTraceUI?.open();
    return;
  }
  if (await restoreProductRoute()) return;
  // A plain startup lands in a ready conversation, including installations
  // with stale Kun/removed Agent preferences from older initialization.
  await RunDeskConversations.open();
 } catch(error) {window.RunDeskOnboarding?.bootFailed(error);throw error;}
}
function updateWorkspaceLabel() {
  const w = ws();
  $("#workspace-name").textContent = w?.name || rdText("默认项目");
  updateProductNavigation();
  localStorage.setItem("rundesk-instance", instance()?.id || "default");
  if (!state.session) {$("#model").value = instance()?.agentRuntime?.kind==="kun"?instance().agentRuntime.model:(instance()?.defaultModel || "");$("#model").dataset.explicitModel="false";}
  localStorage.setItem("rundesk-workspace", w?.id || "");
  if(w&&instance())window.RunDeskInstances?.remember(instance().id,w.id);
  if(state.view==="conversation"&&state.session?.workspaceId===w?.id)window.RunDeskConversations?.remember(w.id,instance()?.id,state.session.id);
  if(instance()?.id==="default"&&!state.taskAppID)localStorage.setItem("rundesk-assistant-workspace",w?.id||"");
}
async function refreshSessions() {
  state.sessions = await api("/sessions");
  renderSessions();
  if (state.session) {
    const updated = state.sessions.find((s) => s.id === state.session.id);
    if (updated) {
      state.session = updated;
      renderStatus();
    }
  }
}
function wireSuggestions() {
  $$("[data-prompt]").forEach(
    (b) =>
      (b.onclick = () => {
        $("#prompt").value = b.dataset.prompt;
        $("#prompt").focus();
      }),
  );
}
function resetConversation() {
  state.draftRoutingError = "";
  $("#model").dataset.explicitModel="false";
  window.RunDeskTraceUI?.close(false);
  state.loadingSession=false;
  stashProductDraft(); state.draftContext=null; $("#prompt").value=""; state.taskAppID="";
  resetReplyActions();
  state.historyRequest++;
  $("#send-feedback").textContent = "";
  state.history = null;
  state.historyQuery = null;
  state.debugPaused = false;
  $("#event-search").disabled = false;
  $("#event-pause").textContent = rdText("暂停滚动");
  state.selection++;
  state.approvalSignature = null;
  if (state.stream) state.stream.close();
  state.stream = null;
  state.session = null;
  state.runtime = null;
  renderRuntimeBar();
  state.events = [];
  state.cursor = 0;
  state.files = [];
  state.uploads = [];
  state.chosenSkills = [];
  $("#messages").replaceChildren(welcome.cloneNode(true));
  $("#approvals").replaceChildren();
  wireSuggestions();
  renderStatus();
  renderAttachments();
  renderDebug();
}
$("#model").addEventListener("input",()=>{$("#model").dataset.explicitModel="true";});
async function newSession() {
  window.RunDeskConversations?.ensureDraftContext?.();
  if(!instance()||!ws())throw Error(rdText("尚无可用执行引擎"));
  const creationSelection=state.selection;
  const field=$("#model"),chosenModel=field.value.trim(),automaticModel=instance()?.agentRuntime?.kind==="kun"?instance().agentRuntime.model:(instance()?.defaultModel||"");
  const model = field.dataset.explicitModel==="true"||chosenModel!==automaticModel?chosenModel:"";
  const s = await api("/sessions", {
    method: "POST",
    body: { workspaceId: ws().id, instanceId: instance().id, runtimeKind:instance().agentRuntime?.kind||"codex", model, source:window.RunDeskConversations?RunDeskConversations.source(instance().id,ws().id):RunDeskInstances.source(instance().id) },
  });
  await refreshSessions();
  if(state.selection!==creationSelection)throw Error(rdText("会话已创建；页面已切换，消息尚未发送"));
  await selectSession(s.id);
  $("#prompt").focus();
  return s;
}
async function selectSession(id) {
  resetConversation();
  const selection = state.selection;
  state.loadingSession=true;renderStatus();
  let session;
  try {session=await api("/sessions/"+id);} finally {if(selection===state.selection){state.loadingSession=false;renderStatus();}}
  if (selection !== state.selection) return;
  state.session = session;
  state.taskAppID=session.source?.kind==="application"?session.source.appId:"";
  setProductPage("conversation");
  history.replaceState(null,"","#session/"+encodeURIComponent(session.id));
  safe(() => loadReplyFeedback(id, selection));
  $("#session-scope").value = session.archived ? "archived" : "active";
  $("#workspace").replaceChildren(...state.workspaces.map(w=>el("option",{value:w.id},w.name)));
  $("#workspace").value = session.workspaceId;
  renderInstanceOptions(session.instanceId);
  updateWorkspaceLabel();
  $("#model").value = session.model || "";
  if(session.instanceId==="default"&&session.source?.kind!=="application")localStorage.setItem("rundesk-session",id);
  restoreProductDraft();
  renderSessions();
  renderStatus();
  const stream = new EventSource(`/api/v1/sessions/${id}/events?stream=1`);
  state.stream = stream;
  let streamDisconnected=false;
  stream.onopen = () => {
    streamDisconnected=false;
    $("#connection").textContent = rdText("后台已连接");
  };
  stream.onerror = () => {
    if(state.session?.id!==id)return;
    $("#connection").textContent = rdText("正在重连…");
    if(!streamDisconnected){streamDisconnected=true;RunDeskDiagnostics.record({kind:"stream",message:rdText("事件连接中断，浏览器正在重连"),method:"GET",url:`/api/v1/sessions/${id}/events?stream=1`,sessionId:id,instanceId:state.session.instanceId,workspaceId:state.session.workspaceId,note:rdText("EventSource 未提供 HTTP 状态或响应正文。请结合请求错误和服务日志判断，不能仅据此认定 HTTP 500。")});}
  };
  stream.onmessage = (e) => {
    if (state.session?.id !== id) return;
    let event;
    try {
      event = JSON.parse(e.data);
    } catch {
      return;
    }
    if (event.id <= state.cursor) return;
    state.cursor = event.id;
    state.events.push(event);
    RunDeskDiagnostics.captureEvent(event,state.session);
    if (state.events.length > 12000) state.events.splice(0, 1000);
    scheduleRender();
    if (
      event.method.startsWith("approval/") || ["kun/approval.requested","kun/control.applied","kun/control.queued","kun/run.finished"].includes(event.method) ||
      event.method === "serverRequest/resolved" ||
      event.method === "turn/completed"
    )
      safe(() => refreshApprovals(id));
    if (
      event.method === "turn/started" ||
      event.method === "turn/completed" ||
      event.method === "run/state" || event.method === "run/retry" || event.method.startsWith("kun/")
    ) {
      safe(() => refreshRuntime(id));
      safe(refreshSessions);
      safe(loadFiles);
    }
  };
  await refreshApprovals(id);
  await refreshRuntime(id);
  await loadFiles();
  window.RunDeskTraceUI?.sessionChanged();
}
function scheduleRender() {
  if (state.rendering) return;
  state.rendering = true;
  setTimeout(() => {
    state.rendering = false;
    if (window.RunDeskTraceUI?.isOpen()) {
      window.RunDeskTraceUI.updateLive();
      return;
    }
    renderMessages();
    renderDebug();
  }, 90);
}
// A deliberately small Markdown renderer. It creates DOM nodes, never inserts HTML.
function inline(text, node) {
  const re = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g;
  let pos = 0,
    match;
  while ((match = re.exec(text))) {
    node.append(document.createTextNode(text.slice(pos, match.index)));
    if (match[2]) node.append(el("strong", {}, match[2]));
    else if (match[3]) node.append(el("code", {}, match[3]));
    else {
      let u;
      try {
        u = new URL(match[5], location.href);
      } catch {}
      if (u && ["https:", "http:"].includes(u.protocol))
        node.append(
          el(
            "a",
            { href: u.href, target: "_blank", rel: "noopener noreferrer" },
            match[4],
          ),
        );
      else node.append(document.createTextNode(match[0]));
    }
    pos = re.lastIndex;
  }
  node.append(document.createTextNode(text.slice(pos)));
}
function markdown(text) {
  const root = el("div", { class: "body" });
  const parts = text.split("```");
  parts.forEach((part, i) => {
    if (i % 2) {
      const first = part.indexOf("\n");
      const lang = first >= 0 ? part.slice(0, first) : "";
      const code = first >= 0 ? part.slice(first + 1) : part;
      root.append(el("div", {class:"code-block"},
        el("div", {class:"code-heading"}, el("span",{},lang.trim() || rdText("代码")), replyButton("copy",rdText("复制代码"),()=>copyReplyText(code))),
        el("pre", { "aria-label": lang || rdText("代码") }, el("code", {}, code))));
      return;
    }
    for (const para of part.split(/\n\s*\n/)) {
      if (!para.trim()) continue;
      let n;
      if (/^#{1,4} /.test(para)) {
        n = el("h3");
        inline(para.replace(/^#{1,4} /, ""), n);
      } else {
        n = el("p");
        para.split("\n").forEach((line, index) => {
          if (index) n.append(el("br"));
          inline(line, n);
        });
      }
      root.append(n);
    }
  });
  return root;
}
function renderMessages() {
  if (!state.session) return;
  const box = $("#messages");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 130;
  const items = [],
    map = new Map(), origins = new WeakMap();
  const projection = window.RunDeskConversationRounds?.project(state.events,state.session);
  let renderingEvent;
  const pushItem = item => {origins.set(item,renderingEvent.id);items.push(item);};
  for (const ev of state.events) {
    renderingEvent=ev;
    const p = ev.data?.params || {};
    if(["run/input","run/steer"].includes(ev.method)&&(!ev.data?.input||typeof ev.data.input!=="object"||ev.direction==="in")){
      pushItem({_key:"incomplete-input:"+ev.id,type:"error",text:document.documentElement.lang==='en'?'Input record is incomplete; inspect its source in the trace.':'输入记录不完整，可在轨迹中检查来源。',eventId:ev.id});continue;
    }
    if (ev.method === "run/input") {
      pushItem({
        _key: `input:${ev.id}`,
        type: "user",
        text: ev.data.input.text,
        files: ev.data.input.files,
      });
    } else if (["kun/model.completed","kun/fast.completed"].includes(ev.method) && ev.data.data?.purpose !== "plan" && ev.data.data?.message?.content) {
      pushItem({_key:"kun:"+ev.id,type:"agentMessage",text:ev.data.data.message.content,_eventId:ev.id});
    } else if (ev.method === "kun/tool.completed" && ev.data.data?.call?.function?.name === "trace_propose" && ev.data.data?.status === "succeeded" && !ev.data.data?.isError && RunDeskDebug.validSuggestion(ev.data.data?.result,state.session.traceOrigin)) {
      pushItem({_key:"diagnosis:"+ev.id,type:"diagnosticSuggestion",proposal:ev.data.data.result,eventId:ev.id,diagnosticSessionId:state.session.id});
    } else if (ev.method === "kun/control.queued" && ev.data.data?.command?.operation === "steer") {
      pushItem({_key:"kun-steer:"+ev.id,type:"user",text:ev.data.data.command.text,steering:true});
    } else if (ev.method === "run/steer") {
      pushItem({
        _key: `steer:${ev.data.requestId || ev.id}`,
        type: "user",
        text: ev.data.input.text,
        files: ev.data.input.files,
        steering: true,
      });
    } else if (
      ev.direction === "in" &&
      (ev.method === "item/started" || ev.method === "item/completed")
    ) {
      const item = p.item;
      if (!item || item.type === "userMessage") continue;
      const key = `${p.turnId || (projection?.origins.get(ev.id)?.runId ? "run:"+projection.origins.get(ev.id).runId : "event:"+ev.id)}:${item.id}`;
      let row = map.get(key);
      if (!row) {
        row = { ...item, _key: key };
        map.set(key, row);
        pushItem(row);
      } else Object.assign(row, item);
      if (ev.method === "item/completed") row._eventId = ev.id;
    } else if (
      ev.direction === "in" &&
      ev.method === "item/agentMessage/delta"
    ) {
      const key = `${p.turnId || (projection?.origins.get(ev.id)?.runId ? "run:"+projection.origins.get(ev.id).runId : "event:"+ev.id)}:${p.itemId}`;
      let row = map.get(key);
      if (!row) {
        row = { _key: key, id: p.itemId, type: "agentMessage", text: "" };
        map.set(key, row);
        pushItem(row);
      }
      row.text = (row.text || "") + (p.delta || "");
    } else if (
      ev.direction === "in" &&
      ev.method === "item/commandExecution/outputDelta"
    ) {
      const key = `${p.turnId || (projection?.origins.get(ev.id)?.runId ? "run:"+projection.origins.get(ev.id).runId : "event:"+ev.id)}:${p.itemId}`;
      let row = map.get(key);
      if (!row) {
        row = { _key: key, id: p.itemId, type: "commandExecution" };
        map.set(key, row);
        pushItem(row);
      }
      row.aggregatedOutput = (row.aggregatedOutput || "") + (p.delta || "");
    } else if (
      ev.direction === "in" &&
      ev.method === "item/reasoning/summaryTextDelta"
    ) {
      const key = `${p.turnId || (projection?.origins.get(ev.id)?.runId ? "run:"+projection.origins.get(ev.id).runId : "event:"+ev.id)}:${p.itemId}`;
      let row = map.get(key);
      if (!row) {
        row = { _key: key, id: p.itemId, type: "reasoning", summary: [] };
        map.set(key, row);
        pushItem(row);
      }
      const index =
        Number.isInteger(p.summaryIndex) &&
        p.summaryIndex >= 0 &&
        p.summaryIndex < 1000
          ? p.summaryIndex
          : 0;
      row.summary = [...(row.summary || [])];
      const previous = row.summary[index];
      row.summary[index] = {
        type: "summary_text",
        text:
          (typeof previous === "string" ? previous : previous?.text || "") +
          (p.delta || ""),
      };
    } else if ((ev.method === "run/state" || ev.method === "library/error") && ev.data.error) {
      pushItem({
        _key: `error:${ev.id}`,
        type: "error",
        text: ev.data.error,
        eventId:ev.id,
      });
    }
  }
  // Keep mounted cards: native disclosure state, focus and output scroll belong
  // to the reader, not the incoming event stream.
  const existing = new Map(
    [...box.querySelectorAll("[data-message-key]")].map((node) => [node.dataset.messageKey, node]),
  );
  const nodes = [],roundEntries=[];
  for (const item of items.slice(-200)) {
    const { _key, ...payload } = item;
    const key = JSON.stringify([state.session.id, _key, item.type]);
    let node = existing.get(key);
    const signature = JSON.stringify([payload,state.deletedFilePaths||[]]);
    if (!node) {
      if (item.type === "user") node = el("div", { class: "message user" });
      else if (item.type === "diagnosticSuggestion") node = el("article",{class:"message diagnostic-suggestion"});
      else if (item.type === "agentMessage")
        node = el("article", { class: "message assistant" });
      else if (item.type === "error")
        node = el("p", { class: "run-error error" });
      else
        node = el(
          "details",
          { class: "tool" },
          el("summary"),
          el("div", { class: "tool-content" }),
        );
      node.dataset.messageKey = key;
    }
    if (node._signature !== signature) {
      if (item.type === "user")
        node.replaceChildren(
          document.createTextNode(item.text || ""),
          ...(item.files?.length
            ? [
                el(
                  "div",
                  { class: "help" },
                  rdFormat("附件：${0}",item.files.map((path) => path.split("/").pop()+(state.deletedFilePaths?.includes(path)?rdText("（文件已删除）"):"")).join("、")),
                ),
              ]
            : []),
        );
      else if (item.type === "diagnosticSuggestion") RunDeskDebug.renderSuggestion(node,item.proposal,state.session.traceOrigin,{sessionId:item.diagnosticSessionId,eventId:item.eventId});
      else if (item.type === "agentMessage")
        renderAssistant(node, item);
      else if (item.type === "error") {
        node.replaceChildren(document.createTextNode(item.text),button(rdText("查看错误详情"),()=>{
          const event=state.events.find(e=>e.id===item.eventId),record=event&&RunDeskDiagnostics.captureEvent(event,state.session);
          RunDeskDiagnostics.open(record?.id);
        },"diagnostics-link"));
      }
      else {
        toolSummary(node.firstElementChild, item);
        const content = node.lastElementChild;
        // Human-readable primary content; retain the full protocol item on demand.
        let text = "";
        if (item.type === "commandExecution")
          text = [
            item.command,
            item.cwd ? rdFormat("工作目录：${0}",item.cwd) : "",
            item.aggregatedOutput,
            item.exitCode != null ? rdFormat("退出码：${0}",item.exitCode) : "",
          ]
            .filter(Boolean)
            .join("\n\n");
        else if (item.type === "reasoning")
          text = (item.summary?.length ? item.summary : item.content || [])
            .map((part) => (typeof part === "string" ? part : part.text || ""))
            .join("\n\n");
        if (!content.firstElementChild)
          content.append(
            el("pre", { class: "tool-readable" }),
            el(
              "details",
              { class: "tool-raw" },
              el("summary", {}, rdText("原始数据")),
              el("pre"),
            ),
          );
        const primary = content.firstElementChild;
        const display =
          text ||
          (item.type === "reasoning" ? rdText("暂无可显示的推理摘要") : json(payload));
        if (primary.textContent !== display) primary.textContent = display;
        const raw = content.lastElementChild.lastElementChild;
        if (raw.textContent !== json(payload)) raw.textContent = json(payload);
      }
      if (item.type === "user" && item.steering)
        node.append(
          el("div", { class: "help steer-label" }, rdText("补充指令 · 已接收")),
        );
      node._signature = signature;
    }
    nodes.push(node);roundEntries.push({node,eventId:origins.get(item)});
  }
  if (!nodes.length) {
    if (!box.querySelector(".welcome")) {
      box.replaceChildren(welcome.cloneNode(true));
      wireSuggestions();
    }
  } else if(window.RunDeskConversationRounds) {
    RunDeskConversationRounds.reconcile(box,roundEntries,projection,state.session,items.length>200);
  } else {
    const keep = new Set(nodes);
    for (const child of [...box.children]) if (!keep.has(child)) child.remove();
    nodes.forEach((node, index) => {
      if (box.children[index] !== node)
        box.insertBefore(node, box.children[index] || null);
    });
  }
  if (speechReply.node && !speechReply.node.isConnected) stopReplySpeech();
  // Reading an open disclosure must not be pulled back to the streaming tail.
  if (atBottom && !box.querySelector("details[open]:not(.conversation-round), details.conversation-round[data-manual-open='true'][open]"))
    box.scrollTop = box.scrollHeight;
}
const LONG_TEXT_THRESHOLD = 8000;
function diagnosticTextOnly(){return state.session?.runtimeKind==="kun"&&(!!state.session.traceOrigin||!!state.session.kunFork);}
function stageLongText(text) {
  if(diagnosticTextOnly())throw Error("诊断会话只接收问题文本，请直接输入或粘贴。");
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  if (blob.size > 32 * 1024 * 1024)
    throw Error(rdText("长文本超过 32 MiB，请拆分后发送"));
  const attachment = {
    name: `pasted-text-${Date.now()}-${state.uploads.length + 1}.txt`,
    text,
    chars: [...text].length,
    size: blob.size,
  };
  state.uploads.push(attachment);
  renderAttachments();
  return attachment;
}
$("#prompt").addEventListener("paste", (event) => {
  const text = event.clipboardData?.getData("text/plain");
  if (diagnosticTextOnly() || !text || [...text].length < LONG_TEXT_THRESHOLD) return;
  event.preventDefault();
  if (state.sending) {
    toast(rdText("正在发送，请稍后粘贴长文本"));
    return;
  }
  try {
    stageLongText(text);
    const prompt = $("#prompt");
    prompt.setRangeText("", prompt.selectionStart, prompt.selectionEnd, "end");
    toast(rdText("长文本已转为附件，可预览或移除后再发送"));
  } catch (err) {
    toast(err.message);
  }
});
async function sendMessage() {
  if (state.sending) return;
  window.RunDeskConversations?.ensureDraftContext?.();
  if(state.session?.kunFork&&!active(state.session.status)){toast("分叉已结束；请从来源创建新预览。");return;}
  if (diagnosticTextOnly() && (state.uploads.length || state.chosenSkills.length)) {toast("此会话只接收文本，请移除附件和技能。");return;}
  if (!diagnosticTextOnly() && [...$("#prompt").value].length >= LONG_TEXT_THRESHOLD) {
    stageLongText($("#prompt").value);
    $("#prompt").value = "";
  }
  const text =
    $("#prompt").value.trim() ||
    (state.uploads.length ? rdText("请阅读附件，并根据其中的内容和要求处理。") : "");
  if (!text) return;
  if (state.session?.archived) throw Error(rdText("请先恢复已归档会话"));
  if (["starting", "stopping"].includes(state.session?.status)) {
    toast(rdText("任务正在启动或停止，请稍后发送"));
    return;
  }
  const attachments = [...state.uploads],
    files = [],
    skills = [...state.chosenSkills];
  const sourceSelection = state.selection,
    workspaceId = ws().id;
  const draft = $("#prompt").value, sourceDraftKey=draftKey();
  state.sending = true;
  renderStatus();
  let id, selection;
  try {
    for (const attachment of attachments) {
      if (!attachment.path) {
        $("#send-feedback").textContent = rdText("正在上传长文本附件…");
        const form = new FormData();
        form.append(
          "file",
          new Blob([attachment.text], { type: "text/plain;charset=utf-8" }),
          attachment.name,
        );
        const result = await api(`/workspaces/${workspaceId}/uploads`, {
          method: "POST",
          body: form,
        });
        attachment.path = result.path;
      }
      files.push(attachment.path);
    }
    if (state.selection !== sourceSelection || ws().id !== workspaceId)
      throw Error(rdText("会话已切换，消息未发送"));
    if (!state.session) {
      const created=await newSession();
      if(state.session?.id!==created.id)throw Error(rdText("会话已切换，消息尚未发送"));
      $("#prompt").value=draft;
      state.uploads = attachments;
      state.chosenSkills = skills;
      renderAttachments();
    }
    id = state.session.id;
    selection = state.selection;
    const body = { text, files, skills };
    const retryStart=await hasPendingSubmission(`/sessions/${id}/turns`,body);
    const steering = active(state.session.status) && !retryStart;
    if (steering && !state.session.turnId)
      throw Error(rdText("正在确认当前任务，请稍后发送"));
    $("#send-feedback").textContent = steering
      ? rdText("正在提交补充指令…")
      : rdText("正在发送…");
    if (steering) {
      body.expectedTurnId = state.session.turnId;
      const signature = JSON.stringify([id, body]);
      if (state.lastSteerRequest?.signature !== signature) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        state.lastSteerRequest = {
          signature,
          requestId: Array.from(bytes, (b) =>
            b.toString(16).padStart(2, "0"),
          ).join(""),
        };
      }
      body.requestId = state.lastSteerRequest.requestId;
      await api(`/sessions/${id}/steer`, { method: "POST", body });
      state.lastSteerRequest = null;
    } else {
      await api(`/sessions/${id}/turns`, { method: "POST", body });
    }
    if(state.drafts.get(sourceDraftKey)?.text===draft)state.drafts.delete(sourceDraftKey);
    if (state.session?.id === id && state.selection === selection) {
      // Do not clear a draft typed while the request was in flight.
      if ($("#prompt").value === draft) $("#prompt").value = "";
      state.uploads = state.uploads.filter((f) => !files.includes(f.path));
      state.chosenSkills = state.chosenSkills.filter(
        (sk) => !skills.includes(sk),
      );
      renderAttachments();
      $("#send-feedback").textContent = steering
        ? rdText("补充指令已接收，将由当前任务处理。")
        : rdText("已发送");
    }
    await refreshSessions();
  } catch (err) {
    if (
      (!id || state.session?.id === id) &&
      (selection == null || state.selection === selection)
    )
      $("#send-feedback").textContent = rdText("发送未确认，输入已保留。");
    throw err;
  } finally {
    state.sending = false;
    renderStatus();
  }
}
function renderAttachments() {
  $("#attachments").replaceChildren(
    ...state.uploads.map((f, i) =>
      el(
        "span",
        { class: "chip" },
        f.text != null
          ? button(
              rdFormat("▧ ${0} · ${1} 字符",f.name,f.chars.toLocaleString()),
              () => {
                $("#preview-title").textContent = f.name;
                $("#preview-content").replaceChildren(
                  el("pre", {}, f.text.slice(0, 20000)),
                  ...(f.text.length > 20000
                    ? [
                        el(
                          "p",
                          { class: "help" },
                          rdText("预览仅显示前 20,000 个 UTF-16 单元；附件保留完整原文。"),
                        ),
                      ]
                    : []),
                );
                $("#preview").showModal();
              },
              "attachment-preview",
            )
          : "▧ " + f.name,
        button("×", () => {
          if (state.sending) return;
          state.uploads.splice(i, 1);
          renderAttachments();
        }),
      ),
    ),
    ...state.chosenSkills.map((sk, i) =>
      el(
        "span",
        { class: "chip" },
        "$" + sk.name,
        button("×", () => {
          state.chosenSkills.splice(i, 1);
          renderAttachments();
        }),
      ),
    ),
  );
}
async function uploadFiles(files) {
  if(diagnosticTextOnly())throw Error("诊断会话不接收文件，请输入问题文本。");
  const wid = ws().id;
  for (const file of files) {
    const form = new FormData();
    form.append("file", file);
    const result = await api("/workspaces/" + wid + "/uploads", {
      method: "POST",
      body: form,
    });
    if (wid === ws().id) state.uploads.push(result);
  }
  renderAttachments();
  toast(rdText("附件已上传"));
}
async function refreshApprovals(id = state.session?.id) {
  if (!id) return;
  if(state.session?.runtimeKind==="kun"&&state.session.id===id)return refreshKunApproval(id);
  const approvals = await api(`/sessions/${id}/approvals`);
  if (state.session?.id !== id) return;
  const signature = JSON.stringify(approvals.map((a) => a.id));
  if (signature === state.approvalSignature) return;
  state.approvalSignature = signature;
  $("#approvals").replaceChildren(...approvals.map((a) => approvalCard(a, id)));
}

async function loadFiles() {
  const id = state.session?.id;
  if (!id) {
    state.files = [];
    return;
  }
  const [files,refs] = await Promise.all([api(`/sessions/${id}/files`),api("/library/deleted-references")]);
  if (state.session?.id === id) {
    state.files = files;
    state.deletedFilePaths=refs.filter(x=>x.workspaceId===state.session.workspaceId).map(x=>x.path);renderMessages();
    if (state.tab === "files") renderDebug();
  }
}
function fileURL(path, preview = false) {
  return (
    "/api/v1" +
    wpath("/file") +
    "?path=" +
    encodeURIComponent(path) +
    (preview ? "&preview=1" : "")
  );
}
async function previewFile(file) {
 if(file.deleted){toast(rdText("文件已删除"));return;}
  $("#preview-title").textContent = file.name;
  const target = $("#preview-content");
  target.replaceChildren(el("p", { class: "loading" }, rdText("正在加载…")));
  $("#preview").showModal();
  const ext = file.name.split(".").pop().toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
    target.replaceChildren(
      el("img", { src: fileURL(file.path, true), alt: file.name }),
    );
  } else if (["mp3", "wav", "mp4"].includes(ext)) {
    target.replaceChildren(
      el(ext === "mp4" ? "video" : "audio", {
        src: fileURL(file.path, true),
        controls: true,
      }),
    );
  } else if (
    ["txt", "md", "json", "log"].includes(ext) &&
    file.size < 1048576
  ) {
    const text = await RunDeskDiagnostics.request(fileURL(file.path,true),{},{sessionId:state.session?.id,workspaceId:ws()?.id},"text");
    target.replaceChildren(el("pre", {}, text));
  } else {
    target.replaceChildren(
      el(
        "p",
        { class: "help" },
        rdText("该文件可下载后查看。HTML、SVG 等主动内容不在管理页面执行。"),
      ),
      el("a", { href: fileURL(file.path) }, rdText("下载文件 ↓")),
    );
  }
}
async function openSettings(tab = "overview") {
  window.RunDeskTraceUI?.close();
  if (state.view === "application" && tab === "overview") tab = "instances";
  state.settingsTab = tab;
  $("#settings").showModal();
  await renderSettings();
}
async function renderSettings() {
  const shared=instance()?.id==="default"&&!!state.taskAppID;
  const appBinding=state.view==="application"?currentApplicationBinding():null;
  $("#settings-title").textContent=appBinding?appBinding.name+rdText(" · 能力配置"):(shared?rdText("通用助手（历史任务共享）"):contextTitle())+rdText(" · 设置");
  $("#settings-context").textContent=shared?rdText("这条历史应用任务沿用通用助手配置；保存也影响通用助手。"):rdFormat("配置对象：${0} · 当前项目：${1}",contextTitle(),ws()?.name||"");
  const target = el("div");
  $("#settings-content").replaceChildren(target);
  $$("[data-settings-tab]").forEach((b) => {
    b.classList.toggle("selected", b.dataset.settingsTab === state.settingsTab);
    b.classList.toggle("hidden", b.dataset.settingsTab==="kun" || state.view==="application"&&!["instances","plugins","skills","mcp"].includes(b.dataset.settingsTab));
  });
  setLoading(target);
  const tab = state.settingsTab;
  try {
    if(instance()?.agentRuntime?.kind==="kun"&&["overview","instances"].includes(tab)) await renderKunSettings(target);
    else if (tab === "overview") await renderConfigurationOverview(target);
    else if (tab === "kun") await renderKunSettings(target);
    else if (tab === "instances") await renderAssistantSettings(target);
    else if (tab === "notes") renderNotes(target);
    else if (tab === "plugins") await RunDeskNativePlugins.render(target);
    else if (tab === "skills") await renderSkills(target);
    else if (tab === "mcp") await renderMCP(target);
    else await renderRuntime(target);
    compactConfigurationForms(target,tab);
  } catch (e) {
    target.replaceChildren(
      el("div", { class: "run-error error" }, e.message),
      el(
        "p",
        { class: "help" },
        instance()?.agentRuntime?.kind==="kun"?rdText("请检查 Kun 运行环境与模型设置。"):rdText("检查 Codex 是否安装、登录，以及运行后台是否能找到 codex 可执行文件。"),
      ),
      button(rdText("重试"), renderSettings),
    );
  }
}
function renderNotes(target) {
  const w = ws();
  const input = el(
    "textarea",
    { rows: 12, placeholder: rdText("项目约定、偏好或持续需要遵循的背景…") },
    w.notes || "",
  );
  target.replaceChildren(
    el(
      "div",
      { class: "card" },
      el("h3", {}, rdText("项目笔记")),
      el(
        "p",
        {},
        rdText("由你维护的持久笔记。每次提交任务时显式注入；调试台记录当时的内容和版本。Codex 原生上下文仍由 Codex 管理。"),
      ),
      input,
      el(
        "div",
        { class: "actions" },
        button(
          rdText("保存笔记"),
          async () => {
            const updated = await api("/workspaces/" + w.id + "/notes", {
              method: "PUT",
              body: { text: input.value, revision: w.revision },
            });
            Object.assign(w, updated);
            toast(rdFormat("已保存 · 版本 ${0}",updated.revision));
            renderNotes(target);
          },
          "primary",
        ),
        el("span", { class: "help" }, rdFormat("版本 ${0} · 最多 16 KiB",w.revision)),
      ),
    ),
  );
}
$("#login-form").onsubmit = (e) => {
  e.preventDefault();
  safe(async () => {
    try {
      await api("/login", {
        method: "POST",
        body: { token: $("#token").value },
      });
      $("#token").value = "";
      $("#login-error").textContent = "";
      await boot();
    } catch (e) {
      $("#login-error").textContent = e.message;
    }
  });
};
$("#logout").onclick = () =>
  safe(async () => {
    await api("/logout", { method: "POST" });
    RunDeskDiagnostics.clear();
    if (state.stream) state.stream.close();
    location.reload();
  });
$("#new-session").onclick = () => safe(()=>RunDeskConversations.open(ws()?.purpose==="maintenance"?undefined:ws()?.id,{fresh:true}));
$("#workspace").onchange = () => safe(()=>RunDeskConversations.open($("#workspace").value));
$("#add-workspace").onclick = () => safe(()=>RunDeskConversations.createWorkspace());
$("#composer").onsubmit = (e) => {
  e.preventDefault();
  safe(sendMessage);
};
$("#prompt").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    safe(sendMessage);
  }
};
$("#stop").onclick = () =>
  safe(async () => {
    if (state.session) {
      await api(`/sessions/${state.session.id}/stop`, { method: "POST", body:{expectedRunId:state.session.runId} });
      await refreshSessions();
    }
  });
$("#nav-library").onclick=()=>RunDeskLibrary.open();
$("#attach").onclick = () => {const wid=ws()?.id;RunDeskLibrary.menu(()=>$("#upload").click(),async f=>{if(ws()?.id!==wid)throw Error(rdText("项目已改变，请重新选择附件"));const body=new FormData();body.append("libraryFileId",f.id);const result=await api(`/workspaces/${wid}/uploads`,{method:"POST",body});if(ws()?.id!==wid)return;state.uploads.push(result);renderAttachments();});};
$("#upload").onchange = () =>
  safe(async () => {
    await uploadFiles([...$("#upload").files]);
    $("#upload").value = "";
  });
$("#skill-picker").onclick = () => safe(() => openSettings("skills"));
$("#settings-button").onclick = () => safe(() => openSettings());
$("#close-settings").onclick = () => closeSettings();
$("#close-preview").onclick = () => $("#preview").close();
function toggleDebug() {
  $("#debug").classList.toggle("hidden");
  renderDebug();
  if (!$("#debug").classList.contains("hidden")) safe(loadFiles);
}
$("#debug-button").onclick = toggleDebug;
$("#close-debug").onclick = toggleDebug;
$$("[data-debug-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      state.tab = b.dataset.debugTab;
      $$("[data-debug-tab]").forEach((x) =>
        x.classList.toggle("selected", x === b),
      );
      renderDebug();
      if (state.tab === "files") safe(loadFiles);
    }),
);
$$("[data-settings-tab]").forEach(
  (b) =>
    (b.onclick = () =>
      safe(async () => {
        state.settingsTab = b.dataset.settingsTab;
        await renderSettings();
      })),
);
$("#export").onclick = () => {
  if (state.session)
    location.href = "/api/v1/sessions/" + state.session.id + "/export";
  else toast(rdText("请先创建会话"));
};
document.onkeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "j") {
    e.preventDefault();
    toggleDebug();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "k") {
    e.preventDefault();
    $("#new-session").click();
  }
};
setInterval(() => {
  if (state.booted && !document.hidden && $("#login").classList.contains("hidden"))
    safe(async () => {
      await refreshSessions();
      if (active(state.session?.status)) await refreshApprovals();
      if (state.session) await refreshRuntime();
    });
}, 4000);
