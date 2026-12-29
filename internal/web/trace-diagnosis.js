// Read-only diagnosis of one host snapshot. The user must submit any follow-up
// from the existing isolated question panel. No model or task writes here.
window.RunDeskTraceDiagnosis=(()=>{
 const t=s=>rdText(s);
 const n=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
 const div=(cls,...kids)=>n('div',cls,...kids),span=(cls,s)=>n('span',cls,s);
 const act=(label,fn,cls='')=>button(t(label),fn,cls);
 const ms=x=>x==null?'—':x<1000?x+' ms':+(x/1000).toFixed(3)+' s';
 const pct=(a,b)=>b>0?Math.round(a/b*1000)/10+'%':'—';
 const validID=x=>Number.isSafeInteger(x)&&x>0;
 const advice={
  model:['模型调用','分开检查模型排队、首个响应和输出阶段。用相同输入比较首个响应与完成时间。'],
  agent:['协作调用','核对等待涉及的接收方和最晚回报。先验证依赖关系，再评估并行调整。'],
  mcp:['MCP 调用','分开核对连接、服务端处理和返回耗时。用相同参数比较多次调用。'],
  approval:['审批等待','对照申请和决定时间，确认审批通知是否及时送达。'],
  command:['命令执行','查看终端输出，分开测量启动、输入读取和实际计算时间。用相同输入复测。'],
  file:['文件变更','核对涉及文件数量与写入量。用相同输入比较批量写入前后的耗时。'],
  tool:['工具调用','对照工具参数、调用边界和等待时间，用相同输入复测。']
 };
 const names={agentMessage:'助手消息',reasoning:'推理',commandExecution:'命令执行',mcpToolCall:'MCP 调用',fileChange:'文件变更',approval:'审批等待',modelCall:'模型调用',collabAgentToolCall:'协作调用'};
 const number=x=>Number.isSafeInteger(x)&&x>=0;
 function validate(p,sid,scope){
  const guard=ok=>{if(!ok)throw Error(t('诊断结果与当前快照不一致。'));};
  const ids=a=>Array.isArray(a)&&a.length<=16&&a.every(id=>validID(id)&&id<=scope.through);
  guard(p?.sessionId===sid&&p.runId===scope.runId&&p.snapshotThrough===scope.through&&
   [p.failures,p.attention,p.gaps,p.omitted,p.httpCount].every(number)&&Array.isArray(p.findings)&&p.findings.length<=24&&
   p.failures+p.attention+p.gaps===p.findings.length+p.omitted);
  const perf=p.performance,w=perf?.window;
  guard(w?.runId===scope.runId&&ids(perf.windowIds)&&Array.isArray(perf.longest)&&perf.longest.length<=5);
  if(w.complete)guard([w.durationMs,perf.coveredMs,perf.overlapMs,perf.uncoveredMs].every(number)&&perf.overlapMs<=perf.coveredMs&&
   perf.coveredMs+perf.uncoveredMs===w.durationMs);
  if(perf.gap)guard(ids(perf.gap.eventIds)&&number(perf.gap.durationMs));
  for(const x of perf.longest)guard(number(x.durationMs)&&ids(x.eventIds)&&x.stepId&&Object.hasOwn(advice,x.advice));
  for(const f of p.findings)guard(['error','warning','gap'].includes(f.level)&&f.advice?.title&&ids(f.eventIds)&&f.eventIds.length>0&&
   (f.laterSuccess==null||ids([f.laterSuccess])&&f.laterSuccess>f.eventIds.at(-1)));
 }
 function mount({host,read,session,chooseRun,openEvidence,openStep,openTimeline,openTransport,openTerminal,prepare}){
  let ctrl,scope,closed=false;
  const reset=()=>{ctrl?.abort();ctrl=null;host.replaceChildren();};
  function render(p,signal){
   const perf=p.performance,w=perf.window;
   const safe=fn=>()=>{if(!closed&&!signal.aborted)return fn();};
   const root=div('rdx');
   const evidence=(ids,transport=false)=>ids.map(id=>button('#'+id,safe(()=>transport?openTransport(id):openEvidence(id)),'rdx-id'));
   const level=p.failures?'error':p.attention?'warning':p.gaps?'gap':'ok';
   const headline=p.failures?'发现失败信号':p.attention?'有待核对的记录':p.gaps?'部分证据不完整':'当前范围未发现失败信号';
   const metric=(label,value)=>div('rdx-metric',n('strong','',value),span('',t(label)));
   root.append(div('rdx-summary rdx-'+level,div('rdx-title',n('h3','',t(headline)),
    span('rdx-sub',t('宿主快照')+' #'+p.snapshotThrough+' · '+t('本轮全部记录')+' · '+t('只读'))),
    div('rdx-counts',metric('失败信号',p.failures),metric('待核对',p.attention),metric('证据缺口',p.gaps),metric('完整区间',perf.measured))));
   const grid=div('rdx-grid'),left=div('rdx-findings'),right=div('rdx-performance');
   grid.append(left,right);root.append(grid);
   left.append(n('h3','',t('异常归因与建议')),n('p','rdx-sub',t('优先展示失败信号，同级按事件顺序排列。先后关系不能单独证明因果。')));
   if(!p.findings.length)left.append(n('p','rdx-empty',t('当前证据未触发异常规则。请结合任务目标核对实际产物。')));
   const levels={error:'失败',warning:'关注',gap:'证据缺口'};
   p.findings.forEach((f,i)=>{
    const a=f.advice,http=f.httpStatus!=null||f.code==='capture';
    const facts=[f.exitCode!=null?t('退出码')+' '+f.exitCode:'',f.httpStatus?'HTTP '+f.httpStatus:'',f.limited?t('证据有限'):''].filter(Boolean).join(' · ');
    const item=el('details',{class:'rdx-item rdx-'+f.level,open:i===0});
    item.append(n('summary','',span('rdx-level',t(levels[f.level])),n('strong','',t(a.title)),span('rdx-meta',facts||'#'+f.eventIds.at(-1))));
    const body=div('rdx-body',n('p','rdx-reason',t(a.assessment)));
    if(f.laterSuccess)body.append(div('rdx-later',t('同目录、同命令后续退出码为 0，仍需核对产物。'),...evidence([f.laterSuccess])));
    for(const [key,value] of [['建议',a.next],['复验',a.verify]])body.append(div('rdx-line',n('b','',t(key)),span('',t(value))));
    const actions=div('rdx-links',...evidence(f.eventIds,http));
    if(f.stepId)actions.append(act('检查步骤',safe(()=>openStep(f.stepId)),'rdx-step'));
    if(openTerminal&&f.stepId&&(f.type==='commandExecution'||f.exitCode!=null))actions.append(act('在终端查看',safe(()=>openTerminal(f.stepId)),'rdx-command'));
    if(prepare)actions.append(act('准备追问',safe(()=>prepare(p,[...f.eventIds,...(f.laterSuccess?[f.laterSuccess]:[])],t(a.title))),'rdx-ask'));
    body.append(actions);item.append(body);left.append(item);
   });
   if(p.omitted)left.append(n('p','rdx-sub',t('其余信号数量')+' '+p.omitted+' · '+t('可在步骤与耗时中继续检查。')));
   right.append(n('h3','',t('性能瓶颈分析')),div('rdx-wall',span('',t(w.clock==='kun_worker'?'Kun 执行区间':w.startMethod==='turn/started'?'原生执行区间':'本轮总耗时')),n('strong','',ms(w.durationMs)),...evidence(perf.windowIds)));
   const total=w.durationMs;
   if(w.complete&&total>0){
    const stack=div('rdx-stack'),legend=div('rdx-legend');
    for(const [key,label,value] of [['single','单步骤覆盖',perf.coveredMs-perf.overlapMs],['overlap','重叠区间',perf.overlapMs],['gap','未覆盖区间',perf.uncoveredMs]]){
     const bar=span('rdx-'+key,'');bar.style.width=value/total*100+'%';stack.append(bar);
     legend.append(div('rdx-legend-item',span('rdx-swatch rdx-'+key,''),span('',t(label)),n('b','',ms(value)),span('rdx-ratio',pct(value,total))));
    }
    right.append(stack,legend,n('p','rdx-sub',t('仅合并同一时钟内的有效区间。重叠只计一次，未覆盖时间可能包含等待或未采集的工作。')));
    if(perf.gap&&perf.gap.durationMs>=(perf.longest[0]?.durationMs||0)){
     right.append(div('rdx-gap-note',n('strong','',t('优先核对未覆盖区间')+' · '+ms(perf.gap.durationMs)),n('p','',t('检查两个边界事件之间的排队、启动或记录缺口。')),...evidence(perf.gap.eventIds)));
    }
   }else right.append(n('p','rdx-empty',t('缺少可比较的完整轮次区间，仅展示已知步骤耗时。')));
   if(perf.incomplete||perf.outside)right.append(n('p','rdx-sub',t('不完整或配对不明')+' '+perf.incomplete+' · '+t('跨时钟或超出区间')+' '+perf.outside));
   right.append(n('h4','',t('耗时最长的步骤')));
   if(!perf.longest.length)right.append(n('p','rdx-sub',t('尚无完整、可计时的步骤。')));
   for(const [i,c] of perf.longest.entries()){
    const [label,tip]=advice[c.advice];
    const row=el('details',{class:'rdx-cost',open:i===0}),fill=span('rdx-fill','');
    fill.style.width=c.durationMs/Math.max(1,perf.longest[0].durationMs)*100+'%';
    row.append(n('summary','',span('rdx-rank',String(i+1)),span('rdx-kind',t(Object.hasOwn(names,c.type)?names[c.type]:label)),div('rdx-track',fill),n('b','',ms(c.durationMs))));
    const more=div('rdx-cost-body',span('rdx-sub',c.stepId+' · '+t(c.clock==='kun_worker'?'Kun 时钟':'宿主时钟')+
     (c.aloneMs!=null?' · '+t('单独覆盖')+' '+ms(c.aloneMs):'')),n('p','',t(tip)));
    const links=div('rdx-links',...evidence(c.eventIds),act('检查步骤',safe(()=>openStep(c.stepId)),'rdx-step'));
    if(openTimeline)links.append(act('定位时间轴',safe(()=>openTimeline(p.runId,c.stepId)),'rdx-timeline'));
    if(prepare)links.append(act('准备追问',safe(()=>prepare(p,c.eventIds,t('分析该步骤耗时'))),'rdx-ask'));
    more.append(links);row.append(more);right.append(row);
   }
   root.append(n('p','rdx-foot',t('按保留记录进行规则分析，不自动执行建议。')+' '+t('已关联模型通信')+' '+p.httpCount+(p.httpLimited?'+':'')+' · '+t('通信记录不与运行步骤重复计时。')));
   host.replaceChildren(root);
  }
  async function setScope(value,runs){
   reset();scope={...value};
   if(closed||value.through==null)return;
   if(!scope.runId){
    const node=div('rdx-pick',n('h3','',t('选择轮次进行诊断')),n('p','rdx-sub',t('按单轮分析异常与耗时，避免合并不同任务。')));
    for(const r of runs)node.append(button((r.question||r.id).slice(0,120),()=>chooseRun(r.id),'rdx-run'));
    if(!runs.length)node.append(n('p','',t('此快照没有可诊断的轮次。')));
    host.replaceChildren(node);return;
   }
   const c=ctrl=new AbortController(),s=scope;
   host.replaceChildren(el('p',{role:'status'},t('正在核对本轮证据…')));
   try{
    const reply=await read({kind:'diagnosis',...s},{signal:c.signal});
    if(c.signal.aborted||closed)return;
    validate(reply.data,session.id,s);render(reply.data,c.signal);
   }catch(e){
    if(c.signal.aborted||closed)return;
    host.replaceChildren(el('p',{class:'error',role:'alert'},e.message),act('重试',()=>setScope(s,runs)));
   }
  }
  return {setScope,reset,destroy(){closed=true;reset();}};
 }
 return {mount,validate};
})();
