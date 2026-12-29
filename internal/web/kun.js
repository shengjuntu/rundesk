async function renderKunSettings(target){
 target.replaceChildren(el("p",{class:"help"},rdText("日常会话和应用统一使用 Codex。Kun 维护配置请从左侧环境设置进入。")));
}

async function refreshKunApproval(sid){
 let current;
 try{current=await api("/sessions/"+sid+"/kun/state");}catch(e){if(e.code!=="kun_offline")throw e;}
 if(state.session?.id!==sid)return;
 const target=$("#approvals"),approval=current?.approval;
 if(!approval||approval.decision){target.replaceChildren();state.approvalSignature=null;return;}
 const signature=JSON.stringify([current.runId,current.revision,approval.callId]);
 if(signature===state.approvalSignature)return;state.approvalSignature=signature;
 const status=el("p",{role:"status"});
 const decide=async operation=>{
  try{await api("/sessions/"+sid+"/kun/control",{method:"POST",body:{requestId:crypto.randomUUID(),runId:current.runId,expectedStateRevision:current.revision,operation,callId:approval.callId}});await refreshKunApproval(sid);}catch(e){status.textContent=e.message;state.approvalSignature=null;}
 };
 target.replaceChildren(el("section",{class:"card kun-approval"},el("h3",{},approval.kind==="builtin"?"Kun 请求执行 Bash 命令":"Kun 请求调用 MCP 工具"),el("p",{},approval.server+" / "+approval.tool),el("pre",{},approval.arguments),el("p",{class:"help"},approval.kind==="builtin"?"本次命令尚未执行。批准后使用宿主权限；可在 Agent 引擎配置中设置 Bash 的审批方式，下一轮生效。":"本次工具尚未执行。要允许后续自动调用，可在工具 MCP 页面将该工具设为“始终允许”，下一轮生效。"),el("div",{class:"actions"},button("允许本次",()=>decide("approve"),"primary"),button("拒绝本次",()=>decide("reject"))),status));
}

// Mount only the developer tools. Daily sessions still use the current runtime configuration.
window.RunDeskKun={
 open(selection={}){
  if(!state.session||state.session.runtimeKind!=="kun")throw Error("请先选择 Kun 会话");
  return RunDeskDebug.open(state.session,{...selection,panel:"kun"});
 },
 async mount({host,session,scope:initialScope,selection={}}){
  const tr=text=>typeof rdText==="function"?rdText(text):text;
  const sid=encodeURIComponent(session.id);
  if(session.runtimeKind!=="kun" || !Number.isSafeInteger(initialScope.through) || initialScope.through<0)throw Error(tr("Kun 调试范围无效"));
  let active=true,revision=0,request=0,selectVersion=0;
  let scope={runId:"",...initialScope},destroyed=false,live=false;
  const dialog=el("section",{id:"kun-devtools",class:"kun-devtools kun-embedded","aria-label":tr("Kun 高级调试")});
  const summary=el("p",{class:"help"}),feedback=el("p",{role:"status"}),list=el("div",{class:"kun-call-list"}),detail=el("div",{class:"kun-detail"});
  const tabs=el("div",{class:"tabs"}),controls=el("div",{class:"kun-controls"}),controlHint=el("p",{class:"help kun-control-hint",role:"status"});
  const controlButtons=new Map();let controlBusy=false,currentFloor=0;
  let panel="network",current=null,selected=null,events=[],recoveryCheck=null;const snapshots=new Map();
  const acceptCurrent=value=>{if(value&&Number.isSafeInteger(value.revision)&&value.revision>=currentFloor){current=value;currentFloor=value.revision;}return current;};
  const inspectState=()=>selected?snapshots.get(selected.data.sequence)?.state:null;
  const loadSelected=async()=>{const event=selected,version=revision;if(event&&!snapshots.has(event.data.sequence)){try{
   const value=await api("/sessions/"+sid+"/kun/snapshots/"+event.data.sequence);
   if(destroyed||version!==revision)return;
   if((value?.sequence!=null&&value.sequence!==event.data.sequence)||(value?.state?.runId && value.state.runId!==event.data.runId))throw Error(tr("快照与所选轮次不一致"));
   snapshots.set(event.data.sequence,value);
   while(snapshots.size>12){const key=[...snapshots.keys()].find(k=>k!==selected?.data.sequence);if(key===undefined)break;snapshots.delete(key);}
  }catch(e){if(selected===event)feedback.textContent=e.message;}}};
  const selectEvent=async event=>{if(!events.includes(event)||destroyed)return;selection={};selected=event;live=false;redraw();await loadSelected();if(!destroyed)redraw();};
  const openEvidence=event=>{panel="network";return selectEvent(event);};
  const kinds={network:"Network · 调用",elements:"Elements · 上下文",sources:"Sources · 控制",performance:"Performance · 用量",application:"Application · MCP",layers:"Layers · 模块",console:"Console · 查询"};
  let detailKey="";
  const redraw=()=>{
   const key=panel+":"+(selected?.data.sequence||"live");
   const same=key===detailKey;
   const opened=new Map(same?[...detail.querySelectorAll("details")].map(d=>[kunDetailKey(d),d.open]):[]);
   const scroll=same?detail.scrollTop:0;
   paint();
   if(same)[...detail.querySelectorAll("details")].forEach(d=>{d.open=!!opened.get(kunDetailKey(d));});
   detail.scrollTop=scroll;detailKey=key;
  };
  const paint=()=>{
   if(destroyed)return;
   list.replaceChildren();detail.replaceChildren();diffView.update();updateControlButtons();harnessSwitch.update();
   dialog.dataset.panel=panel;list.classList.toggle("hidden",!["network","elements"].includes(panel));
   summary.textContent=current?"状态："+current.status+" · "+current.phase+" · 版本 "+current.revision+" · 模型步骤 "+current.step:"历史记录";
   if(current?.fork)summary.textContent+=current.fork.origin.mode==="live"?" · Live · 真实工具执行":" · Hybrid · 工具仅回放";
   if(historyLimited)summary.textContent+=" · 缓存已截断，部分事件可能缺失";
   if(historyPending)summary.textContent+=" · 正在补取历史事件";
   summary.textContent+=" · 共享历史 ≤ #"+scope.through+(scope.runId?" · 所选轮次 "+scope.runId:"");
   summary.textContent+=(selected?" · 固定快照 #"+selected.data.sequence:live?" · 检查当前控制状态":" · 尚未选定历史快照");
   const inspected=selected?inspectState():live?current:null;
   for(const b of tabs.children)b.classList.toggle("selected",b.dataset.panel===panel);
   controls.classList.toggle("hidden",panel!=="sources");
   consoleView.node.classList.toggle("hidden",panel!=="console");consoleView.update();
   if(current?.debug?.pause)summary.textContent+=" · 暂停："+(current.debug.pause.ruleIds?.join(", ")||current.debug.pause.reason)+(current.debug.pause.deadline?" · 到期 "+new Date(current.debug.pause.deadline).toLocaleTimeString():"");
   if(panel==="console")return;
   if(panel==="sources"){detail.append(kunRenderSources(current,selected,events,openEvidence));return;}
   if(panel==="application"){detail.append(kunRenderApplication(inspected,selected,events,openEvidence,()=>{panel="sources";redraw();}));return;}
   if(panel==="layers"){harnessView.update();detail.append(kunRenderLayers(inspected,selected,events,openEvidence),harnessSwitch.node,harnessView.node);return;}
   if(panel==="performance"){detail.append(kunRenderPerformance(inspected,selected,events,openEvidence));return;}
   if(panel==="elements"){
    for(const event of events.filter(e=>e.method==="kun/model.started")){
     const b=button("#"+event.data.sequence+" · "+(event.data.data.purpose==="plan"?"规划模型 ":"执行模型 ")+event.data.data.step+" · "+event.data.runId,()=>selectEvent(event));
     b.classList.toggle("selected",selected?.data.sequence===event.data.sequence);list.append(b);
    }
    detail.append(kunRenderContext(selected,selected?snapshots.get(selected.data.sequence):null,live?current:null));return;
   }
   const rows=kunCallRows(selected&&!events.some(e=>e.data.sequence===selected.data.sequence)?[selected,...events]:events);
   for(const row of rows){
    const event=row.end||row.start;
    const b=button("#"+event.data.sequence+" · "+kunCallName(row)+" · "+kunCallStatus(row)+" · "+row.runId,()=>selectEvent(event));
    b.classList.toggle("selected",row.events.some(e=>e.data.sequence===selected?.data.sequence));list.append(b);
   }
   const row=selected&&rows.find(r=>r.events.some(e=>e.data.sequence===selected.data.sequence));
   if(row){
    detail.append(kunRenderCall(row,selected.data.sequence));
    if(row.start)detail.append(button("查看请求快照 #"+row.start.data.sequence,()=>selectEvent(row.start)));
    if(row.end)detail.append(button("查看结果快照 #"+row.end.data.sequence,()=>selectEvent(row.end)));
   }else if(selected){detail.append(kunRenderEvent(selected));list.prepend(button("选定事件 #"+selected.data.sequence+" · "+selected.method,()=>selectEvent(selected)));}
   else detail.append(el("p",{},tr("选择左侧调用，检查请求、结果及证据序号。")));
  };
  for(const [key,label]of Object.entries(kinds)){const b=button(tr(label),async()=>{panel=key;await loadSelected();redraw();});b.dataset.panel=key;tabs.append(b);}
  let refreshPending=null,lastEventId=0,historyLimited=false,historyPending=false,retainedBytes=0;const eventSizes=new WeakMap();
  const refresh=()=>{
   if(refreshPending)return refreshPending;
   const version=revision,ticket=++request;
   refreshPending=(async()=>{
    // Incremental host-event cursor; commit only complete fetches, and serialize
    // manual/timer refreshes so an older response cannot rewind the cursor.
    let after=lastEventId,lastBatchSize=0;const incoming=[];
    for(let page=0;page<2&&after<scope.through;page++){
     const value=await api("/sessions/"+sid+"/events?after="+after+"&limit=1000&method=kun%2F");
     if(destroyed||version!==revision)return;
     const batch=Array.isArray(value)?value:value.events||value.items||[];lastBatchSize=batch.length;
     if(!batch.length){after=scope.through;break;}
     if(!Number.isSafeInteger(batch.at(-1)?.id)||batch.at(-1).id<=after)throw Error(tr("Kun 事件游标无效"));
     incoming.push(...batch.filter(e=>e.id>after&&e.id<=scope.through&&e.method?.startsWith("kun/")&&Number.isSafeInteger(e.data?.sequence)&&e.data.sequence>0&&(!scope.runId||e.data.runId===scope.runId)));after=Math.min(scope.through,batch.at(-1).id);
     if(batch.length<1000){after=scope.through;break;}
    }
    historyPending=lastBatchSize===1000&&after<scope.through;
    for(const event of incoming){const bytes=JSON.stringify(event).length*2;eventSizes.set(event,bytes);retainedBytes+=bytes;events.push(event);}lastEventId=after;
    let trim=0;while(events.length-trim>1&&(events.length-trim>20000||retainedBytes>64*1024*1024)){retainedBytes-=eventSizes.get(events[trim++])||0;historyLimited=true;}
    if(trim)events=events.slice(trim);
    try{
     const value=await api("/sessions/"+sid+"/kun/state");
     if(destroyed||version!==revision)return;
     acceptCurrent(value);
    }catch(e){if(destroyed||version!==revision)return;current=null;feedback.textContent=e.message;}
    if(!selected&&!live&&(events.length||selection.sequence)){
     selected=selection.sequence?events.find(e=>e.data.sequence===selection.sequence):events.at(-1);
     if(selected)await loadSelected();
     else if(!historyPending)feedback.textContent=tr("所选 Kun 序号不在当前历史范围内。");
    }
    if(!destroyed&&version===revision)redraw();
   })().catch(e=>{
    if(!destroyed&&version===revision){feedback.textContent=e.message;current=null;redraw();}
   }).finally(()=>{if(ticket===request)refreshPending=null;});
   return refreshPending;
  };
  const scopeControlReason=()=>{
   const inspectedRun=scope.runId||selected?.data?.runId;
   if(!current||!inspectedRun||current.runId===inspectedRun)return "";
   return scope.runId?tr("所选历史轮次不是当前运行，请在工作台选择当前轮次后操作。"):tr("正在查看其他轮次的快照。请先点击“检查当前控制状态”。");
  };
  const updateControlButtons=()=>{
   for(const [op,b]of controlButtons){let reason=controlBusy?"控制提交中…":scopeControlReason()||kunControlReason(current,op);
    if(op==="set_breakpoints"&&!reason){if(!policyBase)reason="请先读取当前断点";else if(policyBase.runId!==current.runId||policyBase.revision!==current.revision)reason="读取后运行状态已变化，请重新读取断点";}
    b.disabled=!!reason;b.title=reason;
   }
   if(policyBase&&current&&(policyBase.runId!==current.runId||policyBase.revision!==current.revision))policyHint.textContent="读取后状态已变化，应用前请重新读取；草稿仍保留。";else policyHint.textContent="规则仅作用于当前运行及其检查点续跑。";
   recoverButton.disabled=controlBusy||!!scopeControlReason()||!recoveryCheck?.eligible||!current||recoveryCheck.selection.sourceRunId!==current.runId||recoveryCheck.selection.expectedStateRevision!==current.revision;
   controlHint.textContent=scopeControlReason()||(current?"控制对象："+current.runId+" · 当前版本 "+current.revision+"。 ":"")+(controlBusy?"正在提交当前运行控制…":!current?"worker 离线。控制不可用；历史记录仍可检查。":current.approval?(current.approval.decision?"审批决定已提交，等待引擎处理。":"工具审批须明确允许或拒绝；继续/单步不可代替审批。"):!["running","paused","pausing"].includes(current.status)?"运行已结束。可检查历史或展开恢复检查。":"操作会校验当前运行和状态版本，过期时需刷新。");
  };
  const sendControl=async(operation,text)=>{
   if(destroyed||!active)return;
   const reason=controlBusy?"控制提交中…":scopeControlReason()||kunControlReason(current,operation);if(reason){feedback.textContent=reason;return;}
   const command={requestId:crypto.randomUUID(),runId:current.runId,expectedStateRevision:current.revision,operation};
   if(operation==="approve"||operation==="reject")command.callId=current.approval.callId;
   if(operation==="steer")command.text=text;
   controlBusy=true;updateControlButtons();
   try{
    const receipt=await api("/sessions/"+sid+"/kun/control",{method:"POST",body:command});
    feedback.textContent=receipt.status==="queued"?"命令已接收，等待安全点。":"命令已生效。";
    if(operation==="steer")steer.value="";
    try{acceptCurrent(await api("/sessions/"+sid+"/kun/state"));}catch(e){current=null;feedback.textContent+=" "+e.message;}
   }catch(e){feedback.textContent=e.message;}
   finally{controlBusy=false;redraw();}
  };
  for(const [op,label]of [["pause","暂停"],["resume","继续"],["step","单步"],["cancel","停止"],["approve","允许本次工具调用"],["reject","拒绝本次工具调用"]]){
   const b=button(label,()=>sendControl(op));controlButtons.set(op,b);controls.append(b);
  }
  controls.append(controlHint);
  const runtimePolicy=kunPolicyEditor(),policyStatus=el("p",{role:"status"}),policyHint=el("p",{class:"help"});let policyBase=null;
  const policyLoad=button(tr("读取当前断点"),async()=>{try{acceptCurrent(await api("/sessions/"+sid+"/kun/state"));runtimePolicy.set(current.debug?.policy);policyBase={runId:current.runId,revision:current.revision};policyStatus.textContent="已读取规则版本 "+(current.debug?.revision||0)+"，状态版本 "+current.revision;redraw();}catch(e){policyStatus.textContent=e.message;}});
  const policyApply=button(tr("应用断点到当前运行"),async()=>{
   if(controlBusy||!policyBase||policyBase.runId!==current?.runId||policyBase.revision!==current?.revision||scopeControlReason()||kunControlReason(current,"set_breakpoints"))return;
   try{
    const debug=runtimePolicy.get();controlBusy=true;updateControlButtons();
    const receipt=await api("/sessions/"+sid+"/kun/control",{method:"POST",body:{requestId:crypto.randomUUID(),runId:policyBase.runId,expectedStateRevision:policyBase.revision,operation:"set_breakpoints",debug}});
    policyStatus.textContent="规则已更新："+receipt.status+"。已有暂停需显式继续。";policyBase=null;await refresh();
   }catch(e){policyStatus.textContent=e.message;}finally{controlBusy=false;updateControlButtons();}
  });controlButtons.set("set_breakpoints",policyApply);
  controls.append(el("details",{class:"kun-control-section"},el("summary",{},"编辑当前断点"),runtimePolicy.node,
   el("p",{class:"help"},"先读取当前规则再编辑。清空规则不会解除已有暂停，也不改变模型前固定暂停。重新读取会替换当前草稿。"),policyLoad,policyApply,policyHint,policyStatus));
  const diffView=kunDiffView({sid,getSelected:()=>selected});
  const harnessView=kunHarnessCompare({sid,getSelected:()=>selected});
  const harnessSwitch=kunHarnessSwitch({sid,getCurrent:()=>current,getSelected:()=>selected||(!live||scopeControlReason()?{}:null),refresh,isActive:()=>dialog.isConnected&&!destroyed});
  const consoleView=kunConsole({sid,getCurrent:()=>scopeControlReason()?null:current,getSelected:()=>selected,refresh});
  const steer=el("textarea",{rows:"2",placeholder:"给当前运行补充文本指令"});
  const recoveryStatus=el("p",{role:"status",class:"help"});
  const recoveryReasons={live_use_new_fork:"Live 分支需重新创建固定预览",hybrid_use_new_fork:"Hybrid 分支需重新创建固定预览",run_not_stopped:"当前运行尚未结束",run_still_closing:"运行正在关闭，请稍后重试",inflight_action_or_unapplied_control:"模型/工具结果未知，或有未应用指令",no_safe_checkpoint:"没有可用安全检查点（旧版本记录不能恢复）",runtime_manifest_changed:"配置、项目版本、凭据或技能已变化",checkpoint_incompatible:"引擎或模块版本不兼容",checkpoint_consumed:"检查点已使用",no_run:"会话没有运行记录"};
  const recoverButton=button("从检查点继续",async()=>{
   if(controlBusy||scopeControlReason()||!recoveryCheck?.eligible||recoveryCheck.selection.sourceRunId!==current?.runId||recoveryCheck.selection.expectedStateRevision!==current?.revision)return;controlBusy=true;updateControlButtons();
   try{const session=await api("/sessions/"+sid+"/kun/resume",{method:"POST",body:recoveryCheck.selection});
    if(state.session?.id===sid)state.session=session;
    state.sessions=state.sessions.map(s=>s.id===sid?session:s);
    recoveryStatus.textContent="恢复已提交：新运行 "+session.runId+"。MCP 将重连并核对工具定义，需要审批的调用会重新询问。";
    recoveryCheck=null;await refresh();
   }catch(e){recoveryStatus.textContent=e.message;}finally{controlBusy=false;updateControlButtons();}
  });recoverButton.disabled=true;
  controls.append(el("details",{class:"kun-control-section"},el("summary",{},"检查点恢复"),el("p",{class:"help"},"中断恢复沿用最近安全检查点和剩余预算，不回滚项目文件。检查只读取状态；恢复提交后才会重连 MCP 并验证工具定义。"),button("检查恢复条件",async()=>{
   recoveryCheck=null;recoverButton.disabled=true;
   try{recoveryCheck=await api("/sessions/"+sid+"/kun/checkpoint");
    try{acceptCurrent(await api("/sessions/"+sid+"/kun/state"));}catch{current=null;}updateControlButtons();
    recoveryStatus.textContent=recoveryCheck.eligible?"可提交恢复：检查点 #"+recoveryCheck.selection.sequence+" · 待执行工具 "+recoveryCheck.pending+" · 已用工具调用 "+recoveryCheck.budget.toolCalls+"。保留既有工具结果，旧的一次性审批不复用。":"不能恢复："+(recoveryReasons[recoveryCheck.reason]||(recoveryCheck.reason.startsWith("budget_")?"执行预算已用尽："+recoveryCheck.reason.slice(7):recoveryCheck.reason));
   }catch(e){recoveryStatus.textContent=e.message;}
  }),recoverButton,recoveryStatus));
  controls.append(button(tr("预览运行时分叉"),()=>window.RunDeskKunForks.open({sessionId:sid})));
  const steerButton=button("提交补充指令",()=>{if(!steer.value.trim()){feedback.textContent="请输入补充指令。";return;}return sendControl("steer",steer.value);});
  controlButtons.set("steer",steerButton);controls.append(steer,steerButton);
  dialog.append(el("p",{class:"help"},tr("历史检查沿用工作台的轮次与固定范围。Sources 控制操作始终校验当前运行和状态版本。")),summary,tabs,button(tr("刷新当前状态"),refresh),button(tr("检查当前控制状态"),()=>{selected=null;live=true;panel="sources";redraw();}),controls,consoleView.node,feedback,diffView.node,el("div",{class:"kun-inspector"},list,detail));
  host.replaceChildren(dialog);await refresh();
  let refreshing=false;
  const timer=setInterval(async()=>{if(!dialog.isConnected||destroyed){clearInterval(timer);return;}if(refreshing||!active||controlBusy)return;refreshing=true;try{await refresh();}catch(e){feedback.textContent=e.message;}finally{refreshing=false;}},1500);
  return {
   setActive(value){active=!!value;},
   async setScope(value){
    if(destroyed||!Number.isSafeInteger(value.through)||value.through<0)return;
    const token=++selectVersion;
    const changed=scope.through!==value.through||scope.runId!==(value.runId||"");
    if(changed){
     scope={through:value.through,runId:value.runId||""};
     revision++;refreshPending=null;events=[];lastEventId=0;retainedBytes=0;
     historyLimited=false;historyPending=false;selected=null;live=false;current=null;
     snapshots.clear();policyBase=null;recoveryCheck=null;selection={sequence:value.sequence};
     feedback.textContent="";redraw();await refresh();
    }
    if(token!==selectVersion||destroyed)return;
    if(value.sequence){
     panel="network";
     const found=events.find(e=>e.data.sequence===value.sequence);
     if(found)await selectEvent(found);
     else{selection={sequence:value.sequence};selected=null;live=false;feedback.textContent=historyPending?"正在补取历史事件":tr("所选 Kun 序号不在当前历史范围内。");redraw();}
    }
   },
   destroy(){destroyed=true;revision++;selectVersion++;clearInterval(timer);snapshots.clear();events=[];dialog.remove();}
  };
 }
};
