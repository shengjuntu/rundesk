// Read-only collaboration evidence. A successful wait is not a child outcome.
// Order columns by journal id. Never interpolate a child's lifetime between calls.
window.RunDeskTraceAgents=(()=>{
  'use strict';
  const type='collabAgentToolCall',t=x=>typeof rdText==='function'?rdText(x):x;
  const text=x=>typeof x==='string'?x:'';
  const id=x=>text(x)&&x.length<=256&&x===x.trim()&&!x.includes('[redacted]')&&!x.includes('/_rundesk_observe/')&&!/[\0\r\n\t]|\[preview truncated\]$/.test(x)?x:'';
  const list=x=>Array.isArray(x)?x:[];
  const unique=xs=>[...new Set(xs.filter(Boolean))];
  const key=x=>text(x).toLowerCase().replace(/[_-]/g,'');
  const tools={spawnagent:'委派',sendinput:'发送',wait:'等待',waitagent:'等待',resumeagent:'恢复',closeagent:'关闭'};
  const statuses={running:'运行中',inprogress:'进行中',pendinginit:'初始化',completed:'已完成',succeeded:'已完成',failed:'失败',errored:'出错',error:'出错',cancelled:'已取消',canceled:'已取消',interrupted:'中断',shutdown:'已关闭',notfound:'未找到',rejected:'已拒绝'};
  const label=(dict,k,other)=>Object.hasOwn(dict,key(k))?t(dict[key(k)]):text(k)||t(other);
  const state=k=>label(statuses,k,'状态未知');
  const bad=k=>['failed','errored','error','cancelled','canceled','interrupted','notfound','rejected'].includes(key(k));
  const finished=k=>['completed','succeeded','shutdown'].includes(key(k));
  const guard=ok=>{if(!ok)throw Error(t('协作记录与所选快照不一致。'));};

  function observations(s){
    const raw=list(s.collaboration);
    if(raw.length)return raw;
    // Older servers only retain a merged preview. Do not assign its states to
    // both boundaries, or use a clipped payload as an identity source.
    const p=s.preview||{};
    return [{eventId:s.eventIds.at(-1),phase:'preview',tool:p.tool,prompt:p.prompt,
      senderThreadId:p.senderThreadId,receiverThreadIds:p.receiverThreadIds,
      states:Object.entries(p.agentsStates||{}).map(([threadId,r])=>({threadId,status:r?.status,message:r?.message})),
      truncated:s.previewTruncated}];
  }
  function parse(s){
    const obs=observations(s).map(o=>{
      const reports=new Map();
      for(const r of list(o.states)){
        const who=id(r?.threadId);
        if(who)reports.set(who,{thread:who,status:text(r.status),message:text(r.message)});
      }
      const states=[...reports.values()];
      return {event:o.eventId,phase:o.phase,sender:id(o.senderThreadId),context:id(o.threadId),
        targets:unique(list(o.receiverThreadIds).map(id)),states,tool:text(o.tool),prompt:text(o.prompt),
        partial:!!o.truncated,parallel:states.filter(r=>key(r.status)==='running').length>=2};
    }).sort((a,b)=>a.event-b.event);
    const senders=unique(obs.map(o=>o.sender)),contexts=unique(obs.map(o=>o.context));
    const sources=senders.length?senders:contexts,caller=sources.length===1?sources[0]:'';
    const targets=unique(obs.flatMap(o=>o.targets)),states=obs.flatMap(o=>o.states);
    const participants=unique([caller,...targets,...states.map(r=>r.thread)]);
    const tool=obs.find(o=>o.tool)?.tool||'',name=label(tools,tool,'协作调用');
    const end=obs.find(o=>o.phase==='end')||obs.at(-1);
    const wait=['wait','waitagent'].includes(key(tool));
    const missing=wait&&!s.awaiting?targets.filter(x=>!end.states.some(r=>r.thread===x)):[];
    const notes=[];
    if(!caller)notes.push(sources.length>1?'发起线程记录冲突':'缺少发起线程');
    if(!targets.length&&!(s.awaiting&&key(tool)==='spawnagent'))notes.push('缺少接收线程');
    if(!s.startObserved)notes.push('缺少开始记录');
    if(!s.endObserved&&!s.awaiting)notes.push('缺少结束记录');
    if(s.association==='inferred'||s.association==='missing')notes.push('轮次归属待确认');
    if(s.issues?.includes('ambiguous_pair'))notes.push('无法唯一配对');
    if(s.issues?.includes('missing_identity'))notes.push('缺少调用标识');
    if(obs.some(o=>o.partial)||s.evidenceTruncated)notes.push('协作预览已截断');
    if(obs.some(o=>o.phase==='preview'))notes.push('仅有合并预览');
    const failed=bad(s.status)||states.some(r=>bad(r.status));
    const attention=!!(failed||missing.length||notes.length||s.issues?.length||states.some(r=>!r.status||!targets.includes(r.thread)));
    return {step:s,obs,targets,participants,caller,contextual:!!caller&&!senders.length,
      name,tool,notes,missing,failed,attention,parallel:obs.some(o=>o.parallel)};
  }

  // Use the journal order, never step order or wall time. A legacy merged
  // preview is one observation at the last source event, never a fake start.
  function playbackFrames(steps){
    return steps.flatMap(s=>observations(s).map(o=>o.eventId)).sort((a,b)=>a-b);
  }
  function playbackAt(steps,through){
    const visible=[];
    for(const s of steps){
      const collaboration=observations(s).filter(x=>x.eventId<=through);
      if(!collaboration.length)continue;
      const merged=collaboration[0].phase==='preview';
      const started=merged?s.startObserved:collaboration.some(x=>x.phase==='start');
      const ended=merged?s.endObserved:collaboration.some(x=>x.phase==='end');
      // Whitelist the fields that can be known at this cursor. In particular
      // never spread s or the merged preview into an unfinished call.
      const slice={id:s.id,runId:s.runId,type:s.type,collaboration,
        eventIds:collaboration.map(x=>x.eventId),startObserved:started,endObserved:ended,
        start:started?s.start:undefined,awaiting:!ended&&!merged,
        status:ended||merged?s.status:'running'};
      if(ended||merged){
        Object.assign(slice,{end:s.end,durationMs:s.durationMs,issues:s.issues,association:s.association,
          evidenceTruncated:s.evidenceTruncated});
      }
      visible.push(slice);
    }
    return project(visible,true);
  }

  function project(steps,replay=false){
    const calls=steps.map(parse).sort((a,b)=>a.obs[0].event-b.obs[0].event);
    const columns=[],threads=new Map(),origins=new Set(),children=new Set();
    function note(id,report){
      if(!id)return;
      if(!threads.has(id))threads.set(id,{id,number:threads.size+1});
      if(report)threads.get(id).last=report;
    }
    for(const c of calls){
      if(key(c.tool)==='spawnagent'&&c.caller&&c.targets.length){
        origins.add(c.caller);
        for(const target of c.targets)children.add(target);
      }
      const seen=new Set();
      for(const o of c.obs){
        const outgoing=o.targets.filter(v=>!seen.has(v));
        o.targets.forEach(v=>seen.add(v));
        const waitEnd=['wait','waitagent'].includes(key(c.tool))&&o.phase!=='start'&&o.states.length>0;
        const reports=o.states.filter(r=>seen.has(r.thread)&&(waitEnd||!outgoing.includes(r.thread)));
        // A report without an explicit receiver is evidence only, not a new edge.
        const first=o===c.obs[0],only=c.obs.length===1;
        if(!replay&&!outgoing.length&&!o.states.length&&!only&&(!first||c.targets.length))continue;
        const inbound=waitEnd||(!outgoing.length&&o.states.length>0);
        let title=c.name;
        if(inbound)title=t(reports.some(r=>bad(r.status)||finished(r.status))?'回报':'状态');
        else if(replay&&o.phase==='end'&&!outgoing.length)title=t('结束');
        else if(replay&&o.phase==='start'&&!outgoing.length&&key(c.tool)==='spawnagent')title=t('发起');
        const links=c.caller?(inbound?reports.map(r=>r.thread):outgoing).filter(x=>x!==c.caller):[];
        const ids=unique([c.caller,...(inbound?[]:outgoing),...o.states.map(r=>r.thread)]);
        columns.push({c,o,title,inbound,links,ids});
      }
    }
    columns.sort((a,b)=>a.o.event-b.o.event);
    for(const col of columns){
      col.ids.forEach(x=>note(x));
      for(const r of col.o.states)note(r.thread,{...r,event:col.o.event});
    }
    const roots=[...origins].filter(x=>!children.has(x));
    return {calls,columns,threads,root:roots.length===1?roots[0]:''};
  }

  function validate(d,p,sessionId){
    guard(p?.sessionId===sessionId&&p.snapshotThrough===d.scope.through&&Array.isArray(p.steps)&&p.steps.length<=25&&
      Number.isSafeInteger(p.total)&&p.total>=0&&(d.total===null||p.total===d.total)&&
      p.nextOffset===d.offset+p.steps.length&&p.nextOffset<=p.total&&p.hasMore===(p.nextOffset<p.total)&&(!p.hasMore||p.steps.length));
    const ids=new Set(),events=new Set();
    for(const s of p.steps){
      guard(s?.runId===d.scope.runId&&s.type===type&&text(s.id)&&!d.steps.has(s.id)&&!ids.has(s.id)&&list(s.eventIds).length);
      ids.add(s.id);
      for(const e of s.eventIds){
        guard(Number.isSafeInteger(e)&&e>0&&e<=d.scope.through&&!events.has(e)&&!d.events.has(e));
        events.add(e);
      }
      guard(s.eventIds.every((e,i)=>i===0||e>s.eventIds[i-1]));
      if(s.collaboration!=null){
        guard(Array.isArray(s.collaboration)&&s.collaboration.length===s.eventIds.length);
        s.collaboration.forEach((o,i)=>guard(o?.eventId===s.eventIds[i]&&['start','end'].includes(o.phase)));
      }
    }
    for(const s of p.steps)d.steps.set(s.id,s);
    for(const e of events)d.events.add(e);
    d.offset=p.nextOffset;d.more=p.hasMore;d.total=p.total;
  }
  function mount({host,read,session,chooseRun,openStep,openEvidence,openTimeline}){
    const node=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
    const act=(title,fn,cls='')=>button(title,fn,cls);
    const muted=s=>node('span','ra-muted',s);
    const badge=(s,cls='')=>node('span','ra-badge '+cls,s);
    const pill=k=>badge(state(k),bad(k)?'ra-fail':finished(k)?'ra-ok':'');
    const pressed=(b,yes)=>{b.setAttribute('aria-pressed',String(yes));return b;};
    const root=node('div','rd-agents'),notice=el('div',{class:'ra-notice',role:'status'});
    const controls=node('div','ra-controls'),diagram=node('div','ra-diagram'),bottom=node('div','ra-bottom');
    const playback=node('div','ra-playback');
    let player=null,closeGraph=null;
    root.append(notice,controls,playback,diagram,bottom);host.replaceChildren(root);
    let data=null,disposed=false,target='',focus='',filter='all',selected=0,page=0;
    const valid=d=>!!d&&!disposed&&d===data&&!d.controller.signal.aborted;
    const size=12, rowHeight=52;
    function clear(){focus=target='';filter='all';selected=page=0;}
    function topology(d,model,event,seek){
      player?.pause();
      const scope=[event?'#'+event:t('当前快照'),d.more?t('仅已加载的调用'):''].filter(Boolean).join(' · ');
      closeGraph=window.RunDeskTopology.open(window.RunDeskTopology.session(model,scope),{
        onSelect:(step,at)=>{
          if(!valid(d))return;
          if(seek){seek(at);return;}
          clear();target=step;render(d);
        }
      });
    }
    function stopPlayback(){
      closeGraph?.();closeGraph=null;
      player?.destroy();player=null;
      root.classList.remove('ra-playing');
      playback.replaceChildren();controls.hidden=false;notice.hidden=false;
    }
    function startPlayback(d,from=0){
      if(player||!valid(d)||d.busy||!window.RunDeskPlayback)return;
      const steps=[...d.steps.values()],frames=playbackFrames(steps);
      if(!frames.length)return;
      const pos=frames.indexOf(from),bar=node('div','ra-player'),info=node('div','ra-now');
      const index=new Map(frames.map((e,i)=>[e,i]));
      controls.replaceChildren();controls.hidden=true;notice.hidden=true;root.classList.add('ra-playing');
      playback.replaceChildren(bar,info);
      const exit=()=>{
        stopPlayback();
        if(valid(d)){render(d);controls.querySelector('.ra-launch')?.focus({preventScroll:true});}
      };
      player=window.RunDeskPlayback.mount({host:bar,count:frames.length,initial:Math.max(0,pos),
        autoplay:pos<0,onExit:exit,onFrame:i=>{
          if(!valid(d))return;
          const event=frames[i],model=playbackAt(steps,event),current=model.columns.at(-1);
          const view={model,replay:true,seek:e=>player?.seek(index.get(e))};
          const {c,o}=current;
          const phase=t(o.phase==='start'?'发起':o.phase==='end'?'结束记录':'合并预览');
          const line=node('div','ra-row',badge('#'+event),node('strong','',c.name+' · '+phase),
            muted(model.threads.size+' '+t('个线程')+' · '+model.calls.length+' '+t('次调用')));
          const reports=o.states.map(r=>name(view,r.thread)+' · '+state(r.status));
          if(reports.length)line.append(node('span','ra-outcome',reports.slice(0,2).join('   /   ')+(reports.length>2?' …':'')));
          const ongoing=model.calls.filter(c=>c.step.awaiting).length;
          if(ongoing)line.append(badge(t('尚未见结束')+' '+ongoing));
          if(d.more)line.append(badge(t('只回放已加载的调用'),'ra-warn'));
          const when=o.phase==='start'?c.step.start:o.phase==='end'?c.step.end:'';
          if(window.RunDeskTopology)line.append(act(t('线程拓扑'),()=>topology(d,model,event,view.seek),'ra-topology'));
          info.replaceChildren(line,muted(when||''));
          diagram.replaceChildren();bottom.replaceChildren();
          draw(view,model.columns.slice(-size),current);
        }});
      player.start();
    }

    function reset(){
      stopPlayback();
      data?.controller.abort();data=null;clear();
      for(const n of [notice,controls,diagram,bottom])n.replaceChildren();
    }
    function setScope(scope,runs=[],stepId=''){
      if(disposed||scope.through==null)return;
      if(data&&scope.runId===data.scope.runId&&scope.through===data.scope.through){
        if(stepId&&player){stopPlayback();clear();target=stepId;render(data);return;}
        if(stepId&&!data.model.columns.some(x=>x.o.event===selected&&x.c.step.id===stepId)){
          clear();target=stepId;render(data);
        }
        return;
      }
      reset();
      if(!scope.runId){
        notice.append(muted(t('请选择一轮查看协作轨迹。')));
        for(const run of [...runs].reverse())notice.append(act(run.question||run.id,()=>chooseRun(run.id)));
        return;
      }
      target=stepId;
      data={scope:{runId:scope.runId,through:scope.through},controller:new AbortController(),
        steps:new Map(),events:new Set(),more:true,offset:0,total:null,busy:false,error:'',model:project([])};
      return load(data);
    }
    async function load(d){
      if(!valid(d)||d.busy||player)return;
      d.busy=true;d.error='';status(d);
      try{
        for(let i=0;i<4&&d.more;i++){
          const {data:p}=await read({kind:'steps',...d.scope,type,offset:d.offset,limit:25},{signal:d.controller.signal});
          if(!valid(d))return;
          validate(d,p,session.id);
        }
      }catch(err){if(valid(d))d.error=err.message||t('读取失败');}
      if(!valid(d))return;
      d.busy=false;d.model=project([...d.steps.values()]);render(d);
    }
    function status(d){
      notice.replaceChildren();
      if(d.error)notice.append(el('span',{class:'error',role:'alert'},d.error));
      if(d.busy)notice.append(muted(t('正在读取协作记录…')));
      else if(d.more)notice.append(muted(t('仅统计已加载的调用')+' · '+d.offset+' / '+(d.total??'…')),
        act(t(d.error?'重试':'继续加载'),()=>load(d),'ra-more'));
      else if(!d.steps.size)notice.append(muted(t(session.runtimeKind==='kun'?
        '此轮没有协作事件。Kun 的普通工具调用不计为子 Agent。':'此轮没有记录到多 Agent 协作调用。')));
      if(target&&!d.busy)notice.append(muted(t(d.more?'目标步骤尚未加载。':'所选快照中没有此协作步骤。')));
    }
    function name(d,v){
      if(!v)return t('发起方未知');
      return v===d.model.root?t('主 Agent')+' *':'Agent '+d.model.threads.get(v)?.number;
    }
    function full(d,v){return name(d,v)+(v?' · '+v:'');}
    function changeFocus(d,v){focus=v;target='';selected=page=0;render(d);}
    function render(d){
      if(!valid(d))return;
      const m=d.model;
      if(target&&d.steps.has(target)){
        const col=m.columns.find(x=>x.c.step.id===target);
        if(col)selected=col.o.event;
        target='';
      }
      status(d);
      if(!m.calls.length)return;
      const relevant=c=>!focus||c.participants.includes(focus);
      const subset=m.calls.filter(relevant);
      controls.replaceChildren(node('strong','ra-count',m.threads.size+' '+t('个线程')));
      for(const [k,title] of [['all','全部调用'],['parallel','并行回报'],['attention','需关注']]){
        const count=k==='all'?subset.length:subset.filter(c=>c[k]).length;
        const b=act(t(title)+' '+count,()=>{filter=k;selected=page=0;target='';render(d);},'ra-filter');
        b.dataset.filter=k;controls.append(pressed(b,filter===k));
      }
      if(window.RunDeskPlayback){
        const launch=act(t('动态回放'),()=>startPlayback(d),'ra-launch');
        launch.prepend(window.RunDeskPlayback.icon('play'));
        launch.title=t('按事件顺序回放已加载的全部调用');
        controls.append(launch);
      }
      if(window.RunDeskTopology)controls.append(act(t('线程拓扑'),()=>topology(d,m),'ra-topology'));
      const picker=el('select',{'aria-label':t('聚焦线程')},el('option',{value:''},t('全部线程')));
      for(const v of m.threads.keys())picker.append(el('option',{value:v},full(d,v)));
      picker.value=focus;picker.onchange=()=>changeFocus(d,picker.value);controls.append(picker);
      const cols=m.columns.filter(x=>relevant(x.c)&&(filter==='all'||(filter==='parallel'?x.o.parallel:x.c.attention)));
      const index=cols.findIndex(x=>x.o.event===selected);
      if(index>=0)page=Math.floor(index/size);
      if(cols.length>size){
        const go=i=>{page=i;selected=0;render(d);};
        const prev=act(t('上一页'),()=>go(page-1)),next=act(t('下一页'),()=>go(page+1));
        prev.disabled=!page;next.disabled=(page+1)*size>=cols.length;
        controls.append(prev,muted((page+1)+' / '+Math.ceil(cols.length/size)),next);
      }
      diagram.replaceChildren();bottom.replaceChildren();
      const part=cols.slice(page*size,(page+1)*size);
      if(!part.length){
        diagram.append(node('p','ra-muted',t('没有符合筛选的协作记录。'),' ',act(t('清除筛选'),()=>{clear();render(d);})));
        return;
      }
      const chosen=part.find(x=>x.o.event===selected)||part[0];
      selected=chosen.o.event;
      draw(d,part,chosen);
    }
    function draw(d,part,chosen){
      const ids=new Set(part.flatMap(x=>x.ids));
      const rows=[...d.model.threads.keys()].filter(x=>ids.has(x));
      const showUnknown=part.some(x=>!x.c.caller);
      if(showUnknown)rows.push('');
      const scroller=node('div','ra-scroll'),grid=node('div','ra-grid'),labels=node('div','ra-labels');
      labels.append(node('div','ra-corner',t('线程'),muted(t('最近回报'))));
      grid.append(labels);
      for(const v of rows){
        const thread=d.model.threads.get(v),last=thread?.last;
        const b=act('',()=>changeFocus(d,focus===v?'':v),'ra-lane');
        b.disabled=!v||!!d.replay;b.title=full(d,v)+(last?' · #'+last.event+' '+state(last.status):'');
        b.append(node('span','ra-identity',node('b','',name(d,v)),muted(v||'—')),last?pill(last.status):muted('—'));
        labels.append(pressed(b,!!v&&focus===v));
      }
      const keys=[],links=[];
      function path(col){
        const sender=name(d,col.c.caller);
        if(!col.links.length)return (col.o.states.length?col.o.states.map(r=>name(d,r.thread)).join('、'):sender);
        const recipients=col.links.map(v=>name(d,v)).join('、');
        return col.inbound?recipients+' → '+sender:sender+' → '+recipients;
      }
      function select(col,scroll=false,initial=false){
        if(d.replay&&!initial){d.seek(col.o.event);return;}
        if(!d.replay)selected=col.o.event;
        if(!initial){target='';status(d);}
        for(let i=0;i<part.length;i++){
          pressed(keys[i],part[i]===col);
          pressed(links[i],part[i]===col);
          if(part[i]===col){
            const rail=links[i].parentNode;
            const r=rail.getBoundingClientRect(),item=links[i].getBoundingClientRect();
            if(item.top<r.top||item.bottom>r.bottom)rail.scrollTop+=item.top-r.top;
            if(item.left<r.left||item.right>r.right)rail.scrollLeft+=item.left-r.left;
          }
        }
        if(scroll){
          const b=keys[part.indexOf(col)],box=b.getBoundingClientRect(),clip=scroller.getBoundingClientRect();
          if(box.left<clip.left+labels.offsetWidth||box.right>clip.right)
            scroller.scrollLeft+=box.left-clip.left-labels.offsetWidth;
        }
        inspect(d,col);
      }
      for(const col of part){
        const {c,o,title,inbound}=col;
        const cls=o.states.some(r=>bad(r.status))||bad(c.step.status)?'ra-danger':inbound?'ra-return':key(c.tool)==='wait'?'ra-wait':'ra-send';
        const b=act('',()=>select(col),'ra-column '+cls);
        b.dataset.event=String(o.event);
        const description='#'+o.event+' '+title+' · '+path(col);
        b.title=description;b.setAttribute('aria-label',description);
        const head=node('span','ra-head',node('b','',title),muted('#'+o.event));
        b.append(head);
        const track=node('span','ra-track');
        track.style.height=rowHeight*rows.length+'px';
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('width','40');svg.setAttribute('height',String(rowHeight*rows.length));
        svg.setAttribute('aria-hidden','true');
        function shape(tag,attrs){
          const n=document.createElementNS(svg.namespaceURI,tag);
          for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
          svg.append(n);
        }
        const y=v=>(rows.indexOf(v)+.5)*rowHeight,base=y(c.caller);
        // Separate branches sideways so an intermediate receiver cannot look
        // like the parent of the next one.
        for(const v of col.links){
          const from=inbound?y(v):base,to=inbound?base:y(v);
          const x=to>from?30:10;
          const sign=x>20?1:-1;
          shape('path',{d:'M20 '+from+' H'+(x+sign*5)+' V'+to+' H'+(20+sign*6),
            stroke:'currentColor','stroke-width':1.7,fill:'none','stroke-dasharray':c.contextual?'4 3':'none'});
          shape('path',{d:'M'+(20+sign*5)+' '+to+' l'+(sign*7)+' -4 v8 z',fill:'currentColor'});
        }
        for(const v of unique([...col.ids,c.caller]).concat(c.caller?[]:[''])){
          const r=o.states.find(r=>r.thread===v);
          const color=bad(r?.status)?'#c34239':finished(r?.status)?'#087962':'currentColor';
          shape('circle',{cx:20,cy:y(v),r:4.5,stroke:color,'stroke-width':2,fill:v===c.caller&&v?'currentColor':'white'});
          if(r){
            const mark=node('span','ra-mark',state(r.status));
            mark.style.top=(y(v)+8)+'px';mark.title=r.status;track.append(mark);
          }
        }
        track.prepend(svg);b.append(track);keys.push(b);grid.append(b);
      }
      scroller.append(grid);
      const note=node('div','ra-caption',muted(t('按事件顺序排列，间距不代表时长。')),
        muted(t('并行回报表示同一事件中至少两个线程报告运行中。')));
      if(d.model.root)note.append(muted(t('* 根据已加载的委派关系推定主线程。')));
      diagram.append(scroller,note);
      const rail=node('div','ra-rail'),detail=node('section','ra-detail');
      for(const col of part){
        const {c,o}=col;
        const b=act('',()=>select(col,true),'ra-link');
        b.append(muted('#'+o.event),node('b','',col.title),
          node('span','ra-path',path(col)));
        if(c.attention)b.append(node('span','ra-alert','!'));
        b.title=b.textContent;links.push(b);rail.append(b);
      }
      bottom.append(rail,detail);select(chosen,true,true);
      if(d.replay){
        scroller.scrollLeft=scroller.scrollWidth;
        const row=rows.indexOf(chosen.links.at(-1)||chosen.c.caller);
        if(row>=0)scroller.scrollTop=Math.max(0,rowHeight*(row+2)-scroller.clientHeight);
      }
    }
    function inspect(d,{c,o}){
      const s=c.step,detail=bottom.querySelector('.ra-detail');
      const heading=node('div','ra-row',node('strong','',c.name),muted(c.tool),badge(t('调用')+' · '+state(s.status),bad(s.status)?'ra-fail':''));
      if(s.durationMs!=null)heading.append(muted(t('调用耗时')+' '+s.durationMs+' ms'));
      if(c.parallel)heading.append(badge(t('并行回报'),'ra-ok'));
      const actions=node('div','ra-row');
      if(d.replay){
        actions.append(muted(t('打开来源会切回完整快照')));
      }else{
        if(openTimeline&&window.RunDeskTimeline)actions.append(act(t('定位时间轴'),()=>openTimeline(s.id),'ra-timeline'));
        actions.append(act(t('检查步骤'),()=>openStep(s.id),'ra-step'));
        if(window.RunDeskPlayback)actions.append(act(t('从此处回放'),()=>startPlayback(d,o.event),'ra-from'));
      }
      for(const event of s.eventIds){
        const b=act('#'+event,()=>{player?.pause();return openEvidence(event);},'ra-evidence');b.title=t('来源事件')+' #'+event;
        actions.append(pressed(b,event===o.event));
      }
      const source=node('div','ra-person',muted(t('发起线程')),node('bdi','',full(d,c.caller)));
      if(c.contextual)source.append(badge(t('由上下文推定，虚线表示')));
      detail.replaceChildren(node('div','ra-detail-head',heading,actions),source,
        node('div','ra-person',muted(t('接收线程')),node('bdi','',c.targets.map(v=>full(d,v)).join('、')||'—')));
      const prompts=unique(c.obs.map(x=>x.prompt));
      for(const p of prompts)detail.append(node('div','ra-prompt',p));
      const notes=node('div','ra-row');
      if(s.awaiting)notes.append(badge(t('截至此处尚未见结束记录')));
      for(const note of c.notes)notes.append(badge(t(note),'ra-warn'));
      if(c.missing.length)notes.append(badge(t('本次等待未见回报')+' · '+c.missing.join('、'),'ra-warn'));
      if(notes.childNodes.length)detail.append(notes);
      for(const r of c.obs){
        const group=node('div','ra-report'+(o===r?' ra-active':''));
        const timestamp=r.phase==='start'?s.start:r.phase==='end'?s.end:'';
        group.append(node('div','ra-row',node('b','','#'+r.event),muted(t(r.phase==='start'?'开始记录':r.phase==='end'?'结束记录':'合并预览')),muted(timestamp||'')));
        if(r.targets.length)group.append(muted(t('接收线程')+' · '+r.targets.join('、')));
        if(!r.states.length)group.append(node('div','ra-muted',t('此事件没有线程状态回报。')));
        for(const q of r.states){
          const row=node('div','ra-row',node('bdi','',full(d,q.thread)),pill(q.status));
          if(!c.targets.includes(q.thread))row.append(badge(t('仅状态记录'),'ra-warn'));
          group.append(row);
          if(q.message)group.append(node('div','ra-message',q.message));
        }
        detail.append(group);
      }
    }
    return {setScope,reset,hide(){player?.pause();closeGraph?.();closeGraph=null;},destroy(){disposed=true;reset();host.replaceChildren();}};
  }
  return {mount,project,validate,playbackFrames,playbackAt};
})();
