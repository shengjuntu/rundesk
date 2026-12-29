// A journal snapshot and a live directory are different sources. The former
// never silently opens the latter, even on a legacy session.
window.RunDeskArtifacts=(()=>{
 'use strict';
 const t=s=>typeof rdText==='function'?rdText(s):s;
 const node=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
 const box=(cls,...kids)=>node('div',cls,...kids);
 const span=(cls,value)=>node('span',cls,value);
 const act=(label,fn,cls='')=>button(t(label),fn,cls);
 const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 const validPath=(path,id)=>typeof path==='string'&&path.startsWith('outputs/'+id+'/')&&!/[\\\0]/.test(path)&&path.split('/').every(v=>v&&v!=='.'&&v!=='..');
 const size=n=>!Number.isSafeInteger(n)?'—':n>=1048576?+(n/1048576).toFixed(2)+' MiB':n>=1024?+(n/1024).toFixed(1)+' KiB':n+' B';
 const date=s=>Number.isFinite(Date.parse(s))?new Date(s).toLocaleString([],{hour12:false}):'—';
 const changes={created:'新增',updated:'覆盖',removed:'移除',recorded:'旧版记录',live:'当前文件'};
 const status=v=>v.change==='removed'?'已移除':v.source==='verified'?'已核对步骤':'来源未确认';
 const guard=ok=>{if(!ok)throw Error(t('制品与当前快照不一致。'));};
 function validate(p,id,scope,start,step){
  guard(p?.sessionId===id&&p.snapshotThrough===scope.through&&Array.isArray(p.entries)&&p.entries.length<=40&&
    Number.isSafeInteger(p.total)&&Number.isSafeInteger(p.offset)&&p.offset===Math.min(start,p.total)&&p.offset>=0&&
    p.nextOffset===p.offset+p.entries.length&&p.nextOffset<=p.total&&p.hasMore===(p.nextOffset<p.total)&&(!p.hasMore||p.entries.length>0));
  const seen=new Set();
  for(const v of p.entries){
   const key=JSON.stringify([v.eventId,v.path]);
   guard(validPath(v.path,id)&&!seen.has(key)&&v.runId&&(!scope.runId||scope.runId===v.runId)&&
    Number.isSafeInteger(v.eventId)&&v.eventId>0&&v.eventId<=scope.through&&['created','updated','removed','recorded'].includes(v.change)&&
    (v.change==='removed'?!v.sha256&&digest(v.previousSha256):digest(v.sha256))&&
    (!step||v.stepId===step||v.related?.includes(step)));
   seen.add(key);
   if(v.source==='verified')guard(v.change!=='removed'&&v.stepId&&Array.isArray(v.evidence)&&v.evidence.length===2&&
    v.evidence[0]<v.evidence[1]&&v.stepId==='step-'+v.evidence[0]&&v.evidence.every(n=>Number.isSafeInteger(n)&&n>0&&n<v.eventId));
   else guard(v.source==='unknown'&&!v.stepId);
  }
 }
 function mount({host,session,read,openStep,openEvidence,openFlow,openFiles,openTimeline}){
  let scope=null,controller=null,check=null,closed=false,step='',exact=false,live=false,offset=0,rows=[],page=null,chosen=null,timer;
  const sid=session.id,prefix='outputs/'+sid+'/',workspace=session.workspaceId;
  const root=box('art-view'),list=box('art-list'),detail=box('art-detail'),pager=box('art-pages');
  const message=el('div',{class:'art-note',role:'status'}),counts=box('art-counts'),filters=box('art-tags');
  const find=el('input',{type:'search',placeholder:t('按制品名称或路径搜索'),maxlength:1000,'aria-label':t('按制品名称或路径搜索')});
  const history=act('版本记录',()=>switchSource(false)),now=act('当前目录',()=>switchSource(true));
  const scopeText=span('art-scope','');
  const head=box('art-head',node('h3','',t('制品追踪')),box('art-switch',history,now),scopeText);
  root.append(head,box('art-toolbar',find,filters,counts),message,box('art-grid',box('art-browser',list,pager),detail));
  host.replaceChildren(root);
  const scopeLabel=()=>live?t('当前目录独立于历史快照和轮次，仅在切换时读取。'):t('固定快照')+' #'+scope.through;
  const clear=()=>{
   clearTimeout(timer);controller?.abort();check?.abort();chosen=null;page=null;rows=[];
   for(const n of [list,detail,pager,counts,filters,message])n.replaceChildren();
  };
  function reset(){clear();scope=null;step='';exact=false;offset=0;live=false;find.value='';scopeText.textContent='';}
  function setScope(value,extra={}){
   if(closed||value.through==null)return;
   const same=scope&&scope.through===value.through&&scope.runId===value.runId;
   if(same&&!extra.stepId&&!extra.artifactPath&&page&&!live)return;
   if(!same||extra.stepId||extra.artifactPath){
    reset();scope={...value};step=extra.stepId||'';find.value=(extra.artifactPath||'').slice(0,1000);exact=!!extra.artifactPath&&find.value===extra.artifactPath;
   }
   return load(0);
  }
  function switchSource(value){
   if(value===live&&page&&!step&&!find.value)return;
   live=value;exact=false;step='';find.value='';return load(0);
  }
  function versionPath(v,verify){
   const params=new URLSearchParams({path:v.path,sha256:v.sha256});
   if(verify)params.set('verify','1');
   return '/workspaces/'+encodeURIComponent(workspace)+'/file?'+params;
  }
  function tag(label,fn){
   const b=act(label+' ×',fn,'art-clear');b.setAttribute('aria-label',t('清除筛选')+' '+label);filters.append(b);
  }
  async function load(start){
   if(!scope||closed)return;
   clear();
   const ctrl=controller=new AbortController(),signal=ctrl.signal;
   const term=exact?find.value:find.value.trim();
   history.setAttribute('aria-pressed',String(!live));now.setAttribute('aria-pressed',String(live));
   scopeText.textContent=scopeLabel();
   if(step)tag(step,()=>{step='';load(0);});
   if(term)tag(t(exact?'同路径':'清除搜索'),()=>{find.value='';exact=false;load(0);});
   message.textContent=t('正在读取制品…');
   try{
    let p;
    if(live){
     const result=await api('/sessions/'+encodeURIComponent(sid)+'/files',{signal});
     if(signal.aborted)return;
     guard(Array.isArray(result)&&result.every(v=>validPath(v.path,sid)));
     const current=result.filter(v=>v.path.toLowerCase().includes(term.toLowerCase()));
     start=Math.min(start,current.length);
     p={total:current.length,offset:start,nextOffset:Math.min(start+40,current.length),
      entries:current.slice(start,start+40).map(v=>({path:v.path,size:v.size,time:v.modified,deleted:v.deleted,change:'live',source:'unknown'}))};
     p.hasMore=p.nextOffset<p.total;
     message.textContent=result.length>=1000?t('当前目录最多列出 1000 个文件。'):'';
    }else{
     const response=await read({kind:'artifacts',...scope,offset:start,limit:40,...(term?{query:term}:{}),...(exact?{type:'path'}:{}),...(step?{stepId:step}:{})},{signal});
     if(signal.aborted)return;
     p=response.data;validate(p,sid,scope,start,step);message.textContent='';
    }
    page=p;offset=p.offset;rows=p.entries;
    counts.append(span('',p.total+' '+t(live?'个文件':'条版本记录')));
    if(!live)counts.append(span('art-ok',p.confirmed+' '+t('已核对步骤')),span('',p.removed+' '+t('已移除')));
    const back=act('上一页',()=>load(Math.max(0,offset-40))),next=act('下一页',()=>load(p.nextOffset));
    back.disabled=!offset;next.disabled=!p.hasMore;
    pager.append(back,span('',(p.total?offset+1:0)+'–'+p.nextOffset+' / '+p.total),next);
    if(!rows.length){
     list.append(box('art-empty',t(live?'当前目录没有匹配的文件。':step?'此步骤没有关联的制品记录。':'当前范围没有匹配的制品记录。')));
     detail.append(box('art-empty',t(live?'当前文件不作为历史证据。':'旧记录可能缺少版本清单。可单独查看当前目录。')));
     return;
    }
    for(const v of rows){
     const name=v.path.slice(prefix.length),b=act('',()=>show(v),'art-row');
     b.title=v.path;b.dataset.path=v.path;
     const typ=(name.split('/').at(-1).match(/\.([a-z0-9]{1,6})$/i)?.[1]||'FILE').toUpperCase();
     b.append(span('art-ext',typ),box('art-meta',node('strong','',name),span('art-dim',t(changes[v.change])+(v.revisions>1?'  '+v.revision+'/'+v.revisions:'')+' · '+date(v.time))),
      span('art-byte',size(v.size)));
     list.append(b);
    }
    show(rows[0]);
   }catch(err){
    if(!signal.aborted)message.replaceChildren(span('',err.message),act('重试',()=>load(start)));
   }
  }
  find.oninput=()=>{exact=false;clearTimeout(timer);timer=setTimeout(()=>load(0),200);};
  find.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();load(0);}};
  function show(v){
   check?.abort();chosen=v;
   for(const [i,n] of [...list.children].entries())n.setAttribute('aria-pressed',String(rows[i]===v));
   const confirmed=v.source==='verified',removed=v.change==='removed';
   const header=box('art-title',node('h4','',v.path.split('/').at(-1)),span('art-badge '+(confirmed?'art-match':removed?'art-gone':''),t(status(v))));
   const source=box('art-block'),facts=box('art-facts'),buttons=box('art-actions'),controls=box('art-actions');
   const field=(label,value)=>facts.append(box('art-field',span('art-dim',t(label)),node('code','',value)));
   detail.replaceChildren(header,node('code','art-path',v.path),facts,source,controls);
   field(live?'文件修改时间':'记录时间',date(v.time));
   field('文件大小',size(v.size));
   if(live){
    source.append(node('p','',t('这里显示工作区当前的文件。文件名和修改时间无法证明生成步骤。')));
    controls.append(act('查找版本记录',()=>{live=false;find.value=v.path.slice(0,1000);exact=find.value===v.path;load(0);},'art-primary'));
    if(v.deleted)controls.append(span('',t('文件已删除')));
    return;
   }
   field('所属轮次',v.runId);
   field('变化',t(changes[v.change]));
   if(v.sha256)field('SHA-256',v.sha256);
   if(v.previousSha256)field('变更前 SHA-256',v.previousSha256);
   const audit=box('art-actions',act(t(v.legacy?'轮次结束记录':'清单记录')+' #'+v.eventId,()=>openEvidence(v.eventId),'art-event'));
   source.append(node('h5','',t(confirmed?'生成步骤':'来源依据')));
   if(confirmed){
    source.append(box('art-proof',node('strong','',v.stepType),node('code','',v.stepId)),
     node('p','',t('同轮次的写入路径和内容摘要均与此版本一致。')));
    buttons.append(act('查看活动',()=>openFlow(v.stepId),'art-primary'),act('检查步骤',()=>openStep(v.stepId)),
     act('查看文件变更',()=>openFiles(v.runId,v.stepId)),act('定位时间轴',()=>openTimeline(v.runId,v.stepId)));
    for(const id of v.evidence)audit.append(act('#'+id,()=>openEvidence(id),'art-event'));
   }else if(removed)source.append(node('p','',t('轮次开始时存在，结束时已不在产物清单中。保留变更前摘要。')));
   else{
    source.append(node('p','',t(v.related?.length?'同路径写入无法唯一核对内容。以下步骤仅供排查。':'清单确认了这一轮的内容变化，缺少能核对该版本的写入记录。')));
    for(const id of v.related||[])buttons.append(act(t('同路径')+' · '+id,()=>openStep(id)));
   }
   if(v.legacy)source.append(node('p','',t('旧版清单以轮次结束记录为界，未保存独立采集时间。')));
   source.append(buttons,audit);
   if(v.revisions>1&&!exact&&v.path.length<=1000)controls.append(act('查看同路径记录',()=>{step='';find.value=v.path;exact=true;load(0);},'art-versions'));
   if(!removed&&workspace){
    const statusLine=el('span',{role:'status',class:'art-result'});
    const verify=act('核对当前文件',async()=>{
     const ctrl=check=new AbortController();
     verify.disabled=true;statusLine.textContent=t('正在核对…');
     controls.querySelector('a')?.remove();
     try{
      const data=await api(versionPath(v,true),{signal:ctrl.signal});
      if(ctrl.signal.aborted||chosen!==v)return;
      guard(data.verified&&data.sha256===v.sha256);
      statusLine.textContent=t('当前内容与此版本一致。');statusLine.classList.add('art-ok');
      if(!data.simulated)controls.append(el('a',{href:'/api/v1'+versionPath(v,false),class:'art-primary',download:''},t('下载已核对版本')));
     }catch(err){
      if(ctrl.signal.aborted||chosen!==v)return;
      statusLine.classList.remove('art-ok');
      statusLine.textContent=t(err.status===409?'当前文件已被覆盖，此版本不可下载。':[403,404,410].includes(err.status)?'来源文件已移除或不可访问。':'核对失败，请重试。');
     }finally{if(!ctrl.signal.aborted)verify.disabled=false;}
    },'art-verify');
    controls.append(verify,statusLine);
   }
  }
  return {setScope,reset,destroy(){closed=true;reset();host.replaceChildren();}};
 }
 return {mount,validate,validPath};
})();
