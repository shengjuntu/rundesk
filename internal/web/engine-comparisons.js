"use strict";
window.RunDeskEngineComparisons=(()=>{
 const status={pending:"未开始",starting:"准备中",running:"执行中",completed:"已完成",stopped:"已停止",interrupted:"已中断",timeout:"超时",blocked:"已阻止",failed:"执行失败",canceled:"已取消"};
 const outcome={pass:"通过",fail:"未通过",unknown:"未知"};
 const format=n=>n==null?"—":Number(n).toLocaleString();
 function create({taskSet,isActive}){
  const node=el("section",{class:"engine-pair"});
  const notice=el("p",{role:"status"}),history=el("select",{"aria-label":"历史评测"}),results=el("div",{class:"pair-results"});
  const all=el("select",{"aria-label":"选择案例"},el("option",{value:""},"全部案例"),...taskSet.cases.map(c=>el("option",{value:c.key},c.title)));
  const seconds=el("input",{type:"number",min:5,max:1800,value:180,required:true});
  const candidates=state.instances.filter(i=>dailyAgent(i)&&(i.execution?.mode||"local")==="local"&&i.permissions?.sandbox!=="danger-full-access"&&!i.agentRuntime?.allowBash);
  function engine(kind){
   const items=candidates.filter(i=>(i.agentRuntime?.kind||"codex")===kind);
   const options=items.map(i=>el("option",{value:i.id},i.name+" · "+(i.agentRuntime?.model||i.defaultModel||"默认模型")));
   return el("select",{"aria-label":kind+" 实例"},...(items.length?options:[el("option",{value:""},"缺少可用实例")]));
  }
  const kun=engine("kun"),codex=engine("codex"),confirm=el("input",{type:"checkbox"});
  let current=null,watch=0,submitting=false;
  const start=button("开始对比",submit,"primary"),stop=button("停止评测",cancel);
  const count=el("p",{class:"help"});
  function update(){
   const running=current?.status==="running";
   start.disabled=!!(running||submitting||!confirm.checked||!kun.value||!codex.value||!seconds.checkValidity());
   stop.hidden=!running;
   for(const input of [kun,codex,seconds,all,confirm])input.disabled=running||submitting;
   history.disabled=submitting||running;
   count.textContent=(all.value?2:taskSet.caseCount*2)+" 次真实执行，每次新建独立工作区。两侧共用输入与规则，保留各自的模型、工具和审批设置。";
   if(!kun.value||!codex.value)count.textContent+=" 请先配置本机普通实例，评测不接受完全访问或主机 Bash。";
  }
  for(const field of [kun,codex,seconds,all])field.onchange=()=>{confirm.checked=false;update();};
  confirm.onchange=update;
  function show(v){
   if(v.input.taskSetId!==taskSet.id||v.input.taskSetHash!==taskSet.hash)throw Error("评测记录与固定任务集不匹配");
   current=v;update();
   notice.textContent=(status[v.status]||v.status)+" · "+v.samples.filter(a=>!["pending","running","starting"].includes(a.status)).length+" / "+v.samples.length+" · "+new Date(v.createdAt).toLocaleString();
   const pairs=v.summary;
   const summary=["kun","codex"].map(kind=>{
    const rows=v.samples.filter(a=>a.engine===kind);
    const total=rows.length,passed=rows.filter(a=>a.outcome==="pass").length,failed=rows.filter(a=>a.outcome==="fail").length;
    const known=rows.filter(a=>a.millis!=null);
    const mean=known.length?format(Math.round(known.reduce((n,a)=>n+a.millis,0)/known.length))+" ms":"—";
    return el("div",{},el("strong",{},kind==="kun"?"Kun":"Codex"),el("b",{},passed+" / "+total+" 通过"),
     el("span",{},"未通过 "+failed+" · 未判定 "+(total-passed-failed)+" · 平均耗时 "+mean+"（"+known.length+" 次）"));
   });
   const rows=v.samples.map(a=>{
    const evidence=a.sessionId?button("轨迹",async()=>{
     const s=await api("/sessions/"+encodeURIComponent(a.sessionId));
     if(isActive())window.RunDeskDebug.open(s,{runId:a.runId,...(a.through?{through:a.through}:{})});
    },"quiet"):"—";
    return el("tr",{},el("td",{},a.caseKey),el("td",{},a.engine==="kun"?"Kun":"Codex",el("small",{},a.model||"默认模型")),
     el("td",{},status[a.status]||a.status),el("td",{"data-outcome":a.outcome},outcome[a.outcome]),
     ...[a.millis,a.modelCalls,a.toolCalls,a.replans,a.tokens].map(n=>el("td",{},format(n))),el("td",{},evidence));
   });
   const save=button("导出 JSON",()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:"application/json"}));
    el("a",{href:url,download:"engine-comparison-"+v.id+".json"}).click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
   });
   results.replaceChildren(el("div",{class:"pair-summary"},...summary),
    el("p",{},"共同通过 "+pairs.bothPass+" · 仅 Kun 通过 "+pairs.kunOnly+" · 仅 Codex 通过 "+pairs.codexOnly+" · 共同未通过 "+pairs.bothFail+" · 未判定 "+pairs.unresolved),
    el("div",{class:"pair-scroll"},el("table",{},el("thead",{},el("tr",{},...["案例","引擎","运行","验收","耗时 ms","模型调用","工具记录","重规划","已报 token","证据"].map(t=>el("th",{},t)))),el("tbody",{},...rows))),
    el("p",{class:"help"},"未报告的用量显示为 —。耗时含启动与审批，工具记录按各自引擎事件统计。超时、中断或证据不足列为未判定。"),
    el("details",{},el("summary",{},"各项规则与产物记录"),el("pre",{},JSON.stringify(v,null,2))),save);
  }
  async function loadHistory(){
   const anchor=watch;
   const list=await api("/engine-comparisons?taskSetId="+encodeURIComponent(taskSet.id));
   if(!isActive()||anchor!==watch)return;
   history.replaceChildren(el("option",{value:""},"最近 20 次评测"),...list.map(v=>el("option",{value:v.id},new Date(v.createdAt).toLocaleString()+" · "+(status[v.status]||v.status))));
   if(current)history.value=current.id;
   else if(list.length)await read(list[0].id);
  }
  async function read(id){
   const token=++watch;
   try{
    const v=await api("/engine-comparisons/"+encodeURIComponent(id));
    if(!isActive()||token!==watch)return;
    const done=current?.status==="running"&&v.status!=="running";
    show(v);
    if(v.status==="running")setTimeout(()=>{if(isActive()&&watch===token)read(id);},1000);
    else if(done)await loadHistory();
   }catch(e){if(isActive()&&token===watch)notice.textContent=e.message;}
  }
  async function submit(){
   if(start.disabled)return;
   const revision=sel=>candidates.find(i=>i.id===sel.value).revision;
   const body={taskSetId:taskSet.id,taskSetHash:taskSet.hash,caseKey:all.value,kunInstanceId:kun.value,kunRevision:revision(kun),codexInstanceId:codex.value,codexRevision:revision(codex),timeoutSeconds:Number(seconds.value),confirmed:true};
   submitting=true;watch++;update();
   try{
    const v=await api("/engine-comparisons",{method:"POST",body});
    if(!isActive())return;
    confirm.checked=false;show(v);await read(v.id);
   }catch(e){notice.textContent=e.message;}
   finally{submitting=false;update();}
  }
  async function cancel(){
   if(current?.status!=="running")return;
   const id=current.id;
   await api("/engine-comparisons/"+encodeURIComponent(id)+"/stop",{method:"POST",body:{}});
   await read(id);
  }
  history.onchange=()=>{if(history.value)read(history.value);};
  node.append(el("h3",{},"Kun 与 Codex 对比评测"),
   el("div",{class:"pair-form"},...[[kun,"Kun 实例"],[codex,"Codex 实例"],[all,"评测范围"],[seconds,"每次超时（秒）"]].map(([input,title])=>el("label",{},title,input))),
   count,el("label",{class:"pair-confirm"},confirm,"我已核对实例和任务，确认调用模型并执行工具"),
   el("div",{class:"actions"},start,stop,history,button("刷新记录",()=>current?read(current.id):loadHistory())),notice,results);
  update();loadHistory().catch(e=>{if(isActive())notice.textContent=e.message;});
  return node;
 }
 return {create};
})();
