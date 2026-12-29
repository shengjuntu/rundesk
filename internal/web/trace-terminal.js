// Read-only command history. Do not mount a shell or interpret terminal controls.
window.RunDeskTerminal=(()=>{
  'use strict';
  const t=x=>typeof rdText==='function'?rdText(x):x;
  const make=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
  const div=(cls,...kids)=>make('div',cls,...kids);
  const txt=(s,cls='')=>make('span',cls,s);
  const act=(label,fn,cls='')=>button(t(label),fn,cls);
  const input=(label)=>el('input',{type:'search',placeholder:t(label),'aria-label':t(label),maxlength:500});
  const guard=ok=>{if(!ok)throw Error(t('命令与当前快照不一致。'));};
  const duration=x=>!Number.isFinite(x)?'—':x<1000?x+' ms':+(x/1000).toFixed(3)+' s';
  const formatTime=x=>{
    const d=new Date(x);
    return Number.isFinite(d.getTime())?d.toLocaleTimeString([],{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';
  };
  const clean=s=>String(s??'').replace(/\x1b\[[\d;]*m/g,'').replace(/\r\n/g,'\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0'));
  function state(e){
    const c=e.command,a=e.activity;
    if(c.timedOut)return ['bad','已超时'];
    if(c.cancelled||['cancelled','canceled','interrupted'].includes(a.status))return ['bad','已取消'];
    if(['rejected','declined'].includes(a.status))return ['bad','已拒绝'];
    if(c.exitCode||['failed','error','errored'].includes(a.status))return ['bad','失败'];
    if(!a.endObserved||!a.startObserved||a.issues?.length||a.missing?.length||e.contentUnavailable||e.contentPartial||c.outputKnown===false||a.evidenceTruncated)
      return ['warn','记录不完整'];
    return ['succeeded','completed'].includes(a.status)?['ok','已完成']:['warn','状态未知'];
  }
  function badge(e){
    const [cls,label]=state(e);
    return txt(t(label)+(e.command.exitCode!=null?' · '+e.command.exitCode:''),'ct-state ct-'+cls);
  }
  function validate(p,session,scope,offset,anchor,limit){
    guard(p?.sessionId===session.id&&p.snapshotThrough===scope.through&&Array.isArray(p.entries)&&p.entries.length<=limit&&
      Number.isSafeInteger(p.total)&&p.total>=0&&Number.isSafeInteger(p.offset)&&p.offset>=0&&
      (anchor?p.entries.some(e=>e.id===anchor):p.offset===offset)&&p.nextOffset===p.offset+p.entries.length&&
      p.nextOffset<=p.total&&p.hasMore===(p.nextOffset<p.total)&&(!p.hasMore||p.entries.length));
    const seen=new Set();
    for(const e of p.entries){
      const a=e?.activity;
      guard(e.id&&!seen.has(e.id)&&a?.id===e.id&&a.sessionId===session.id&&(!scope.runId||a.runId===scope.runId)&&
        (a.type==='commandExecution'||a.type==='toolCall'&&a.source==='kun_sdk')&&typeof e.command?.line==='string'&&
        Array.isArray(e.blocks)&&Array.isArray(a.evidence)&&a.evidence.every(v=>Number.isSafeInteger(v.eventId)&&v.eventId>0&&v.eventId<=scope.through));
      seen.add(e.id);
    }
  }

  // Read only the retained completion event on explicit request. If the
  // identity or boundaries cannot be verified, keep the marked preview.
  async function fullOutput(e,scope,read,signal){
    const a=e.activity,id=a.evidence.at(-1)?.eventId;
    guard(id&&id<=scope.through&&(!scope.runId||scope.runId===a.runId)&&a.endObserved&&!a.evidenceTruncated&&!a.issues?.includes('ambiguous_pair'));
    let offset=0,total=null;
    const chunks=[];
    do{
      const {data:v}=await read({kind:'event',through:scope.through,eventId:id,offset,limit:16000},{signal});
      signal.throwIfAborted();
      guard(v.eventId===id&&v.offset===offset&&Number.isSafeInteger(v.nextOffset)&&v.nextOffset>offset&&
        Number.isSafeInteger(v.totalCharacters)&&(total===null||total===v.totalCharacters)&&
        typeof v.text==='string'&&[...v.text].length===v.nextOffset-offset&&v.nextOffset<=v.totalCharacters&&v.hasMore===(v.nextOffset<v.totalCharacters));
      total=v.totalCharacters;
      if(total>524288)throw Error(t('输出过长，请分块查看来源事件。'));
      offset=v.nextOffset;chunks.push(v.text);
    }while(offset<total);
    const raw=JSON.parse(chunks.join(''));
    guard(raw.id===id&&raw.sessionId===a.sessionId&&(!raw.data?.runId||raw.data.runId===a.runId));
    let out;
    if(a.type==='commandExecution'){
      out=raw.data?.params?.item;
      guard(raw.method==='item/completed'&&out?.type==='commandExecution'&&out.id&&out.id===a.native?.itemId&&
        (!a.native?.turnId||raw.data.params.turnId===a.native.turnId));
    }else{
      const d=raw.data?.data;
      guard(raw.method==='kun/tool.completed'&&d?.call?.id&&d.call.id===a.native?.callId);
      out=d.output;
      if(typeof out==='string'){
        try{const parsed=JSON.parse(out);if(parsed&&typeof parsed==='object')out=parsed;}catch{}
      }
    }
    const blocks=[];
    if(typeof out==='string')blocks.push({text:out,label:'结果'});
    else if(typeof out?.aggregatedOutput==='string')blocks.push({text:out.aggregatedOutput,label:'结果'});
    else for(const label of ['stdout','stderr'])if(typeof out?.[label]==='string')blocks.push({text:out[label],label});
    guard(blocks.length&&blocks.every(b=>b.text.split('\n',10001).length<=10000));
    return blocks;
  }
  function mount({host,read,session,openEvidence,openStep,openTimeline,openFlow,openKun}){
    const root=div('rd-commands'),panel=div('ct-panel'),ledger=div('ct-ledger'),list=div('ct-list'),tools=div('ct-tools');
    const info=div('ct-sub'),note=el('div',{class:'ct-note',role:'status'}),page=txt('','ct-page');
    const search=input('搜索本页命令或目录'),filters=div('ct-filters'),pageSize=25;
    let data=null,controller=null,expansion=null,closed=false,selected=null,filter='all',wrap=true;
    const back=act('上一页',()=>load(Math.max(0,data.page.offset-pageSize)));
    const next=act('下一页',()=>load(data.page.nextOffset));
    tools.append(search,filters);
    ledger.append(tools,list,div('ct-pages',back,page,next));
    root.append(div('ct-heading',make('h3','','›_ '+t('命令终端')),txt(t('只读'),'ct-readonly'),info),note,div('ct-grid',ledger,panel));
    host.replaceChildren(root);

    function clear(){
      controller?.abort();expansion?.abort();
      selected=null;list.replaceChildren();filters.replaceChildren();panel.replaceChildren();
      back.disabled=next.disabled=true;page.textContent=info.textContent=note.textContent='';
    }
    function reset(){clear();data=null;search.value='';filter='all';}
    function setScope(scope,anchor='',opts={}){
      if(closed||scope.through==null)return;
      if(!data||scope.through!==data.scope.through||scope.runId!==data.scope.runId){
        if(opts.tail&&data?.scope.runId===scope.runId)clear();else reset();data={scope:{...scope}};
      }else if(!anchor&&data.page&&!opts.prepared)return;
      if(anchor){
        filter='all';search.value='';
        if(data.page?.entries.some(x=>x.id===anchor)){renderList(anchor);return;}
      }
      return load(0,anchor,opts);
    }
    async function load(offset,anchor='',opts={}){
      clear();const d=data,ctrl=controller=new AbortController();
      d.page=null;note.textContent=t('正在读取命令记录…');
      try{
        const {data:p}=opts.prepared||await read({kind:'transcript',type:'command',...d.scope,limit:pageSize,...(anchor?{stepId:anchor}:opts.tail?{sort:'latest'}:{offset})},{signal:ctrl.signal});
        if(closed||d!==data||ctrl.signal.aborted)return;
        validate(p,session,d.scope,opts.tail?p.offset:offset,anchor,pageSize);d.page=p;
        info.textContent=t('固定快照')+' #'+d.scope.through+' · '+p.total+' '+t('条命令');
        page.textContent=(p.total?p.offset+1:0)+'–'+p.nextOffset+' / '+p.total;
        back.disabled=p.offset===0;next.disabled=!p.hasMore;note.textContent='';
        renderList(anchor||(opts.tail?p.entries.at(-1)?.id:''));
      }catch(err){
        if(!closed&&data===d&&!ctrl.signal.aborted){
          note.replaceChildren(txt(err.message),act('重试',()=>load(offset,anchor)),act('查看全部命令',()=>load(0)));
        }
      }
    }
    function renderList(id=''){
      if(!data?.page)return;
      const needle=search.value.trim().toLowerCase();
      const p=data.page,matched=p.entries.filter(e=>[e.command.line,e.command.directory].join(' ').toLowerCase().includes(needle));
      const issue=e=>state(e)[0]!=='ok'||e.command.truncated||e.contentTruncated;
      filters.replaceChildren();
      for(const [key,label,rows] of [['all','全部',matched],['issues','需关注',matched.filter(issue)]]){
        const b=act(t(label)+' '+rows.length,()=>{filter=key;renderList();});
        b.setAttribute('aria-pressed',String(filter===key));filters.append(b);
      }
      const rows=filter==='all'?matched:matched.filter(issue);
      list.replaceChildren();
      if(!rows.length){
        expansion?.abort();selected=null;
        panel.replaceChildren(div('ct-empty',t(p.total?'本页没有匹配的命令。':'此范围没有命令执行记录。')));
        return;
      }
      for(const e of rows){
        const a=e.activity,b=act('',()=>show(e),'ct-command');
        b.dataset.step=e.id;b.title=clean(e.command.line);
        b.append(div('ct-meta',txt('#'+(p.offset+p.entries.indexOf(e)+1)),txt(formatTime(a.start||a.end)),badge(e)),
          make('code','',clean(e.command.line)||t('命令未记录')),div('ct-meta',txt(a.type==='toolCall'?'Kun · Bash':'Codex'),txt(duration(a.durationMs))));
        list.append(b);
      }
      show(rows.find(e=>e.id===(id||selected?.id))||rows.find(issue)||rows[0]);
    }
    search.oninput=()=>renderList();
    function show(e){
      expansion?.abort();selected=e;
      for(const b of list.children){
        const active=b.dataset.step===e.id;b.setAttribute('aria-pressed',String(active));
        if(active){
          if(b.offsetTop<list.scrollTop)list.scrollTop=b.offsetTop;
          else if(b.offsetTop+b.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=b.offsetTop+b.offsetHeight-list.clientHeight;
        }
      }
      const a=e.activity,c=e.command,scope=data.scope;
      const line=clean(c.line)||t('命令未记录'),pre=el('pre',{class:'ct-output',tabindex:'0','aria-label':t('命令输出')});
      const note=div('ct-flags'),tools=div('ct-actions'),links=div('ct-links'),find=input('查找输出'),matches=txt('','ct-count');
      const feedback=el('span',{class:'ct-feedback',role:'status'});
      let blocks=e.blocks,hit=-1,all=[],rawText='';
      const copy=async value=>{
        try{await navigator.clipboard.writeText(value);feedback.textContent=t('已复制');}
        catch{feedback.textContent=t('无法访问剪贴板，请手动选择文本。');}
      };
      const copyCmd=act('复制命令',()=>copy(clean(c.line)));copyCmd.disabled=!c.line;
      const copyOut=act('复制输出',()=>copy(rawText));
      const toggle=act('自动换行',()=>{wrap=!wrap;setWrap();});
      function setWrap(){toggle.setAttribute('aria-pressed',String(wrap));pre.classList.toggle('ct-wrap',wrap);}
      setWrap();
      const previousHit=act('↑',()=>move(-1)),nextHit=act('↓',()=>move(1));
      previousHit.setAttribute('aria-label',t('上一处'));nextHit.setAttribute('aria-label',t('下一处'));
      function move(delta){
        if(!all.length)return;
        all[hit]?.classList.remove('ct-hit');hit=(hit+delta+all.length)%all.length;
        const m=all[hit];m.classList.add('ct-hit');
        pre.scrollTop=m.offsetTop-pre.clientHeight/2;pre.scrollLeft=Math.max(0,m.offsetLeft-pre.clientWidth/2);
        matches.textContent=(hit+1)+' / '+all.length+(all.length===2000?'+':'');
      }
      function output(){
        const needle=find.value,frag=document.createDocumentFragment();
        const regex=needle?new RegExp(needle.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&'),'giu'):null;
        let lines=0;
        all=[];hit=-1;rawText=blocks.map(b=>clean(b.text)).join('\n');copyOut.disabled=!rawText;
        for(const block of blocks){
          if(!block.text)continue;
          const bad=block.label==='stderr'||block.label==='错误';
          if(bad||block.label==='stdout')frag.append(div(bad?'ct-stream ct-err':'ct-stream',t(block.label)));
          for(const s of clean(block.text).split('\n')){
            const body=txt('',bad?'ct-err':'');
            let at=0;
            if(regex&&all.length<2000)for(const m of s.matchAll(regex)){
              const mark=make('mark','',m[0]);body.append(s.slice(at,m.index),mark);all.push(mark);at=m.index+m[0].length;
              if(all.length>=2000)break;
            }
            body.append(s.slice(at)||(!s?' ':''));
            frag.append(div('ct-line',txt(String(++lines),'ct-no'),body));
          }
        }
        if(!lines)frag.append(div('ct-muted',t(c.outputKnown?'命令没有输出。':'未记录输出。')));
        pre.replaceChildren(frag);pre.scrollTop=pre.scrollLeft=0;
        matches.textContent=needle?'0 / 0':'';previousHit.disabled=nextHit.disabled=!all.length;
        if(all.length)move(1);
      }
      find.oninput=output;
      find.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();move(ev.shiftKey?-1:1);}};
      tools.append(find,matches,previousHit,nextHit,toggle,copyCmd,copyOut);
      const addFlag=msg=>note.append(txt(t(msg)));
      if(e.contentPartial)addFlag('仅显示当前快照内保留的部分输出。');
      if(c.truncated)addFlag('执行端已截断输出。');
      if(e.contentTruncated||e.contentUnavailable){
        addFlag('预览不完整，可分块查看来源事件。');
        if(a.endObserved&&!a.evidenceTruncated&&!e.contentPartial&&a.evidence?.length){
          const more=act('从来源补齐',async()=>{
            const ctrl=expansion=new AbortController();more.disabled=true;
            try{
              const full=await fullOutput(e,scope,read,ctrl.signal);
              if(ctrl.signal.aborted||selected!==e)return;
              blocks=full;more.remove();note.replaceChildren();addFlag('已读取来源中保留的输出。');
              if(c.truncated)addFlag('执行端已截断输出。');output();
            }catch(err){if(!ctrl.signal.aborted){feedback.textContent=err.message;more.disabled=false;}}
          });
          note.append(more);
        }
      }
      const header=div('ct-top',txt(a.type==='toolCall'?'Kun · Bash':'Codex','ct-engine'),badge(e),
        txt(t('退出码')+' '+(c.exitCode??'—')),txt(t('耗时')+' '+duration(a.durationMs)),txt(e.id,'ct-id'));
      const shell=div('ct-shell',div('ct-dir',txt(t('工作目录')),make('code','',clean(c.directory)||t('未记录'))),
        div('ct-prompt',txt('❯'),make('code','',line)),pre);
      links.append(act('返回活动流',()=>openFlow(e.id),'ct-back'),act('检查步骤',()=>openStep(e.id)));
      if(a.runId)links.append(act('定位时间轴',()=>openTimeline(a.runId,e.id)));
      if(openKun&&a.native?.workerSequence)links.append(act('Kun #'+a.native.workerSequence,()=>openKun(a.native.workerSequence)));
      for(const ref of a.evidence)links.append(act('#'+ref.eventId,()=>openEvidence(ref.eventId),'ct-source'));
      if(a.evidenceTruncated)links.append(txt(t('证据引用不完整')));
      panel.replaceChildren(header,tools,note,shell,links,feedback);
      output();
    }
    return {setScope,reset,destroy(){closed=true;reset();host.replaceChildren();}};
  }
  return {mount,state,validate,fullOutput,clean};
})();
