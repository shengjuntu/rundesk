// Read the host's immutable step projection. Never access a live workspace path.
window.RunDeskTraceFiles = (() => {
  'use strict';
  const t = s => typeof rdText==='function' ? rdText(s) : s;
  const string = s => typeof s==='string' ? s : '';
  const label = (map,key) => Object.hasOwn(map,key)?t(map[key]):string(key)||t('未知');
  const ops={add:'新增',delete:'删除',update:'修改',move:'移动',change:'变更',write_file:'写入',edit_file:'替换'};
  const states={completed:'已完成',succeeded:'已完成',failed:'失败',rejected:'已拒绝',declined:'已拒绝',running:'进行中',inProgress:'进行中',pending:'等待审批',cancelled:'已取消',canceled:'已取消',interrupted:'中断',unknown:'结果未知'};
  const validEvent=(i,max)=>Number.isSafeInteger(i)&&i>0&&i<=max;
  const fileTool=name=>name==='write_file'||name==='edit_file';
  const inconsistent=()=>{throw Error(t('文件记录与所选快照不一致。'));};
  const guard=ok=>{if(!ok)inconsistent();};
  function argumentObject(raw){
    if(raw&&typeof raw==='object')return raw;
    try{return JSON.parse(raw)||{};}catch{return {};}
  }
  function filePath(value,partial){
    const path=string(value);
    return partial&&path.endsWith('[preview truncated]')?'':path;
  }
  function records(s){
    const p=s.preview||{},partial=!!s.previewTruncated;
    const complete=s.endObserved===true&&['completed','succeeded'].includes(s.status)&&
      !s.issues?.some(v=>['missing_identity','ambiguous_pair','run_unassigned'].includes(v));
    const build=(index,row)=>{
      const attention=!!(!complete||partial||s.evidenceTruncated||s.missing?.length||s.issues?.length||!row.path||row.incomplete);
      return {id:JSON.stringify([s.id,index]),index,step:s,partial,complete,attention,...row};
    };
    if(s.type==='fileChange'){
      const items=Array.isArray(p.changes)&&p.changes.length?p.changes:[{}];
      return items.map((entry,i)=>{
        const c=entry||{},kind=string(c.kind)||string(c.kind?.type);
        const destination=filePath(c.kind?.move_path||c.kind?.movePath||c.move_path||c.movePath,partial);
        const op=destination?'move':['add','delete','update'].includes(kind)?kind:'change';
        const content=string(c.diff)||string(c.patch);
        return build(i,{path:filePath(c.path,partial),destination,op,mode:content?'patch':'none',content});
      });
    }
    const fn=p.call?.function||{},name=string(fn.name)||s.title;
    // Recorded replays and reused results do not describe a new write.
    if(s.type!=='toolCall'||!fileTool(name)||p.replay||p.reusedFrom||['replayed','reused'].includes(s.status))return [];
    const a=argumentObject(fn.arguments),path=filePath(a.path,partial);
    if(name==='write_file'){
      const known=typeof a.content==='string';
      return [build(0,{path,op:name,mode:known?'write':'none',content:string(a.content),incomplete:!known})];
    }
    const list=Array.isArray(a.edits)?a.edits:[];
    const edits=list.filter(v=>typeof v?.oldText==='string'&&typeof v.newText==='string');
    return [build(0,{path,op:name,mode:edits.length?'edit':'none',edits,incomplete:!edits.length||edits.length!==list.length})];
  }
  function groupRows(rows){
    const groups=new Map();
    for(const row of rows){
      // No basename merges, path normalization, or synthetic rename chains.
      const key=row.path?'path:'+row.path:'missing:'+row.id;
      if(!groups.has(key))groups.set(key,{key,path:row.path,items:[],attention:false,hasPatch:false});
      const g=groups.get(key);
      g.items.push(row);g.attention||=row.attention;g.hasPatch||=row.mode==='patch'||row.mode==='edit';
    }
    return [...groups.values()];
  }
  function linesOf(text){
    const lines=text.split(/\r?\n/);
    if(lines.at(-1)==='')lines.pop();
    return lines;
  }
  // Patch headers and the "no newline" marker are not changed lines.
  // Only unified hunks provide source line numbers. Bare fragments keep blank gutters.
  function diffLines(text){
    const raw=linesOf(text),out=[];
    let a=null,b=null,added=0,removed=0;
    const hunk=/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
    const hasHeader=raw.some(line=>hunk.test(line));
    for(let i=0;i<raw.length;i++){
      const line=raw[i],match=line.match(hunk);
      if(match){
        a=Number(match[1]);b=Number(match[2]);out.push({kind:'hunk',text:line});continue;
      }
      if(/^diff --git /.test(line)){a=b=null;}
      if(a===null&&line.startsWith('--- ')&&raw[i+1]?.startsWith('+++ ')){
        out.push({kind:'meta',text:line},{kind:'meta',text:raw[++i]});continue;
      }
      if(line.startsWith('\\')||(a===null&&hasHeader)){out.push({kind:'meta',text:line});continue;}
      let kind=line[0]==='+'?'add':line[0]==='-'?'del':line[0]===' '?'same':'meta';
      if(kind==='add')added++;
      if(kind==='del')removed++;
      const row={kind,text:kind==='meta'?line:line.slice(1)};
      if(a!==null&&kind!=='meta'){
        if(kind!=='add')row.before=a++;
        if(kind!=='del')row.after=b++;
      }
      out.push(row);
    }
    return {lines:out,added,removed};
  }
  function materialize(row){
    if(row.mode==='patch')return diffLines(row.content);
    const lines=[];
    if(row.mode==='write'){
      linesOf(row.content).forEach((text,i)=>lines.push({kind:'same',text,after:i+1}));
    }else if(row.mode==='edit'){
      row.edits.forEach(({oldText,newText},i)=>{
        lines.push({kind:'hunk',text:t('替换')+' '+(i+1)});
        for(const text of linesOf(oldText))lines.push({kind:'del',text});
        for(const text of linesOf(newText))lines.push({kind:'add',text});
      });
    }
    return {lines};
  }
  function parallel(lines){
    const paired=[];
    for(let i=0;i<lines.length;){
      const row=lines[i];
      if(row.kind==='add'||row.kind==='del'){
        const left=[],right=[];
        while(lines[i]?.kind==='del')left.push(lines[i++]);
        while(lines[i]?.kind==='add')right.push(lines[i++]);
        for(let j=0;j<Math.max(left.length,right.length);j++)paired.push({left:left[j],right:right[j]});
      }else{
        paired.push(row.kind==='same'?{left:row,right:row}:row);
        i++;
      }
    }
    return paired;
  }
  const maxSource=2*1024*1024;
  async function expandStep(step,sessionId,scope,read,signal){
    // Reconstruct only fields used in the file view. The evidence drawer retains
    // the original JSON representation for exact integers and non-file fields.
    guard(step.eventIds?.length&&!step.evidenceTruncated);
    const preview={};let remaining=maxSource;
    let nativeId='',seenStart=false,seenEnd=false;
    for(const id of step.eventIds){
      guard(validEvent(id,scope.through));
      let offset=0,total=null,pieces=[];
      do{
        const {data:v}=await read({kind:'event',through:scope.through,eventId:id,offset,limit:16000},{signal});
        signal.throwIfAborted();
        guard(v?.eventId===id&&v.offset===offset&&typeof v.text==='string'&&Number.isSafeInteger(v.totalCharacters)&&
          (total===null||total===v.totalCharacters)&&Number.isSafeInteger(v.nextOffset)&&v.nextOffset>offset&&
          v.nextOffset-offset===[...v.text].length&&v.nextOffset<=v.totalCharacters&&v.hasMore===(v.nextOffset<v.totalCharacters));
        total=v.totalCharacters;
        if(total>remaining)throw Error(t('记录超过本页读取上限，请分块查看来源事件。'));
        pieces.push(v.text);offset=v.nextOffset;
      }while(offset<total);
      remaining-=total;
      const event=JSON.parse(pieces.join(''));
      guard(event?.id===id&&event.sessionId===sessionId&&(!event.data?.runId||event.data.runId===scope.runId));
      const codex=step.type==='fileChange';
      const start=event.method===(codex?'item/started':'kun/tool.started');
      const end=event.method===(codex?'item/completed':'kun/tool.completed');
      guard((start&&!seenStart&&!seenEnd)||(end&&!seenEnd));
      seenStart||=start;seenEnd||=end;
      const payload=codex?event.data?.params?.item:event.data?.data;
      guard(codex?payload?.type==='fileChange':fileTool(payload?.call?.function?.name));
      const key=codex?payload.id:payload.call?.id;
      const expected=codex?step.preview?.id:step.preview?.call?.id;
      guard(typeof key==='string'&&key&&(!nativeId||nativeId===key)&&(!expected||expected.endsWith?.('[preview truncated]')||expected===key));
      nativeId=key;
      Object.assign(preview,payload);
    }
    guard(!!step.startObserved===seenStart&&!!step.endObserved===seenEnd);
    if((preview.changes?.length||0)>4096||(preview.call&&argumentObject(preview.call.function?.arguments).edits?.length>4096))
      throw Error(t('记录超过本页读取上限，请分块查看来源事件。'));
    return {...step,preview,previewTruncated:false,expanded:true};
  }
  function mount({host,read,session,chooseRun,openStep,openEvidence,openTimeline,openKun,openArtifacts}){
    const node=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
    const act=(title,fn,cls='')=>button(t(title),fn,cls);
    const small=s=>node('span','rf-muted',s);
    const flag=(title,cls='')=>node('span','rf-flag '+cls,title);
    const root=node('div','rd-files'),notice=el('div',{class:'rf-notice',role:'status'});
    const summary=node('div','rf-summary'),rail=node('aside','rf-rail'),list=node('div','rf-list');
    const detail=node('section','rf-detail'),body=node('div','rf-body',rail,detail);
    const search=el('input',{type:'search',placeholder:t('搜索文件路径'),'aria-label':t('搜索文件路径'),maxlength:512});
    const filters=node('div','rf-filters');
    rail.append(search,filters,list);root.append(notice,summary,body);host.replaceChildren(root);
    let data=null,selected=null,filter='all',mode='unified',onlyChanges=false,page=0,filePage=0;
    let target='',version=0,expansion=null,disposed=false;
    const valid=d=>!!d&&!disposed&&d===data&&!d.controller.signal.aborted;
    const kun=session.runtimeKind==='kun',perPage=12;
    const stopExpand=()=>{expansion?.abort();expansion=null;version++;};
    function reset(){
      data?.controller.abort();data=null;stopExpand();target='';filter='all';selected=null;
      search.value='';onlyChanges=false;filePage=page=0;notice.replaceChildren();summary.replaceChildren();
      detail.replaceChildren();list.replaceChildren();filters.replaceChildren();body.hidden=true;
    }
    function setScope(scope,runs=[],focus=''){
      if(disposed||scope.through==null)return;
      if(data&&scope.runId===data.scope.runId&&scope.through===data.scope.through){
        if(focus){target=focus;search.value='';filter='all';filePage=0;render(data);}
        return;
      }
      reset();
      if(!scope.runId){
        const choices=node('div','rf-runs');
        for(const run of [...runs].reverse())choices.append(act(run.question||run.id,()=>chooseRun(run.id)));
        notice.append(small(t('请选择一轮查看文件变更。')),choices);return;
      }
      target=focus;
      const d=data={scope:{runId:scope.runId,through:scope.through},controller:new AbortController(),
        steps:new Map(),seen:new Set(),more:true,total:null,offset:0,busy:false,error:'',groups:[]};
      return load(d);
    }
    async function load(d){
      if(!valid(d)||d.busy)return;
      d.busy=true;d.error='';renderStatus(d);
      try{
        const type=kun?'toolCall':'fileChange';
        for(let i=0;i<4&&d.more;i++){
          const {data:p}=await read({kind:'steps',...d.scope,type,offset:d.offset,limit:50},{signal:d.controller.signal});
          if(!valid(d))return;
          guard(p?.sessionId===session.id&&p.snapshotThrough===d.scope.through&&Array.isArray(p.steps)&&p.steps.length<=50&&
            Number.isSafeInteger(p.total)&&p.total>=0&&(d.total===null||p.total===d.total)&&
            p.nextOffset===d.offset+p.steps.length&&p.nextOffset<=p.total&&p.hasMore===(p.nextOffset<p.total)&&(!p.hasMore||p.steps.length));
          const ids=new Set();
          for(const s of p.steps){
            guard(s?.runId===d.scope.runId&&s.type===type&&typeof s.id==='string'&&s.id&&
              !d.seen.has(s.id)&&!ids.has(s.id)&&Array.isArray(s.eventIds)&&s.eventIds.every(id=>validEvent(id,d.scope.through)));
            ids.add(s.id);
          }
          for(const s of p.steps){
            d.seen.add(s.id);
            if(!kun||records(s).length)d.steps.set(s.id,s);
          }
          d.total=p.total;d.offset=p.nextOffset;d.more=p.hasMore;
        }
      }catch(err){if(valid(d))d.error=err.message||t('读取失败');}
      if(valid(d)){d.busy=false;render(d);}
    }
    function renderStatus(d){
      notice.replaceChildren();
      if(d.error)notice.append(el('span',{class:'error',role:'alert'},d.error));
      if(d.busy)notice.append(small(t('读取文件记录…')));
      if(d.more&&d.total!==null)notice.append(flag(t('仅显示已加载部分')+' · '+t(kun?'工具步骤':'文件步骤')+' '+d.offset+' / '+d.total,'warn'));
      if(!d.busy&&target)notice.append(small(t(d.more?'目标步骤尚未载入，请继续加载。':'所选步骤没有可识别的文件记录。')));
      if(!d.busy&&d.more)notice.append(act(d.error?'重试':'继续加载',()=>load(d)));
    }
    function filtered(d){
      const needle=search.value.toLowerCase();
      return d.groups.filter(g=>(filter==='all'||(filter==='issue'?g.attention:g.hasPatch))&&
        (!needle||g.path.toLowerCase().includes(needle)||g.items.some(i=>i.destination?.toLowerCase().includes(needle))));
    }
    function render(d,preferred=''){
      if(!valid(d))return;
      const rows=Array.from(d.steps.values()).flatMap(records);
      d.groups=groupRows(rows);
      const focus=target||preferred;
      let pick=focus&&rows.find(r=>r.step.id===focus&&r.index===(selected?.step.id===focus?selected.index:0));
      if(focus&&!pick)pick=rows.find(r=>r.step.id===focus);
      if(pick)target='';
      renderStatus(d);summary.replaceChildren();
      body.hidden=!rows.length;
      if(!rows.length){
        if(!d.more&&!d.error)summary.append(node('p','rf-empty',t('未找到结构化文件变更记录。命令和外部工具仍可能修改文件。')));
        return;
      }
      const paths=d.groups.filter(g=>g.path).length,attention=d.groups.filter(g=>g.attention).length;
      const title=node('div','rf-line',node('h3','',t('文件变更')),small(t('固定快照')+' #'+d.scope.through));
      summary.append(title,node('div','rf-line',flag(paths+' '+t('个路径')),flag(d.steps.size+' '+t('个步骤')),flag(attention+' '+t('组需关注'),attention?'warn':'')));
      if(rows.some(r=>r.partial||r.step.evidenceTruncated))summary.append(node('div','rf-warning',t('部分记录已截断，文件清单可能不完整。')));
      const found=filtered(d);
      const g=found.find(g=>g.items.some(r=>r.id===(pick||selected)?.id))||found[0];
      if(g)filePage=Math.floor(found.indexOf(g)/perPage);
      const row=g?.items.find(i=>i.id===(pick||selected)?.id)||g?.items.at(-1);
      choose(target?null:row,false);
    }
    function choose(row,manual=true){
      if(manual){target='';renderStatus(data);}
      stopExpand();selected=row;page=0;renderList();renderDetail();
    }
    function renderList(){
      const groups=filtered(data);
      filters.replaceChildren();
      for(const [key,title] of [['all','全部'],['patch','有差异'],['issue','需关注']]){
        const b=act(title,()=>{filter=key;refilter();});b.setAttribute('aria-pressed',String(filter===key));filters.append(b);
      }
      list.replaceChildren();
      if(!groups.length){list.append(node('p','rf-empty',t('没有匹配的文件。')));return;}
      for(const g of groups.slice(filePage*perPage,(filePage+1)*perPage)){
        const active=g.items.some(i=>i.id===selected?.id);
        const last=g.items.at(-1),b=act('',()=>choose(last),'rf-file');
        b.setAttribute('aria-pressed',String(active));b.title=g.path||t('路径未记录');
        const index=Math.max(g.path.lastIndexOf('/'),g.path.lastIndexOf('\\'))+1;
        const filename=node('bdi','rf-name',g.path.slice(index)||g.path||t('路径未记录'));
        const line=node('div','rf-filename',filename);
        if(g.attention)line.append(flag(t('需关注'),'warn'));
        else line.append(flag(label(ops,last.op)));
        const folder=node('bdi','rf-folder',g.path.slice(0,index)||(!g.path?last.step.id:'./'));
        b.append(line,node('div','rf-filemeta',folder,small('×'+g.items.length)));list.append(b);
      }
      if(groups.length>perPage){
        const prev=act('上一页',()=>{filePage--;renderList();}),next=act('下一页',()=>{filePage++;renderList();});
        prev.disabled=!filePage;next.disabled=(filePage+1)*perPage>=groups.length;
        list.append(node('div','rf-line',prev,small((filePage+1)+' / '+Math.ceil(groups.length/perPage)),next));
      }
    }
    function refilter(){
      target='';filePage=0;choose(filtered(data)[0]?.items.at(-1));
    }
    search.oninput=refilter;
    async function expand(row,feedback,b){
      const d=data,v=version;
      const c=expansion=new AbortController();
      b.disabled=true;feedback.textContent=t('正在读取来源事件…');
      try{
        const full=await expandStep(row.step,session.id,d.scope,read,c.signal);
        if(!valid(d)||v!==version||c.signal.aborted)return;
        guard(records(full).length);
        d.steps.set(full.id,full);
        filter='all';search.value='';render(d,full.id);
      }catch(e){if(valid(d)&&v===version){feedback.textContent=e.message;b.disabled=false;}}
    }
    function renderDetail(){
      detail.replaceChildren();delete detail.dataset.stepId;
      if(!selected){
        detail.append(small(t('选择文件查看变更。')));return;
      }
      const row=selected,s=row.step,g=data.groups.find(g=>g.items.includes(row));
      detail.dataset.stepId=s.id;
      const head=node('div','rf-line',node('bdi','rf-path',row.path||t('路径未记录')));
      if(row.destination)head.append(node('bdi','rf-path','→ '+row.destination));
      detail.append(head);
      if(g.items.length>1){
        const history=el('div',{class:'rf-history','aria-label':t('变更历史')});
        history.append(small(t('变更历史')));
        for(const [i,item] of g.items.entries()){
          const b=act('',()=>choose(item),'rf-occurrence');
          b.setAttribute('aria-pressed',String(item===row));
          b.append(node('span','',String(i+1)+' · '+label(ops,item.op)),small(item.step.eventIds[0]?'#'+item.step.eventIds[0]:item.step.id));
          if(item.attention)b.append(node('span','rf-alert','!'));
          history.append(b);
        }
        detail.append(history);
        const choice=history.querySelector('[aria-pressed=true]');
        if(choice)history.scrollLeft=Math.max(0,choice.offsetLeft-history.offsetLeft-history.clientWidth/2);
      }
      const status=label(states,s.preview?.status==='rejected'?'rejected':s.status);
      const badges=node('div','rf-line rf-info',flag(label(ops,row.op)),flag(status,row.complete?'ok':'warn'),
        small(s.id),small(s.start||s.end||t('时间未知')));
      if(s.expanded)badges.append(flag(t('已从来源补齐')));
      if(s.association==='inferred')badges.append(flag(t('按事件顺序推定轮次'),'warn'));
      detail.append(badges);
      if(!row.complete)detail.append(node('p','rf-warning',t('仅展示记录的操作内容，无法确认文件已改动。')));
      if(s.evidenceTruncated||s.missing?.length||s.issues?.includes('ambiguous_pair'))
        detail.append(node('p','rf-warning',t('来源事件或步骤边界不完整。')));
      if(row.partial){
        const feedback=node('span','rf-warning',t('步骤预览已截断。'));
        const bar=node('div','rf-line',feedback);
        if(!s.evidenceTruncated&&s.eventIds.length){
          const b=act('从来源补齐',()=>expand(row,feedback,b));bar.append(b);
        }
        detail.append(bar);
      }
      const controls=node('div','rf-line rf-links',act('定位时间轴',()=>openTimeline(s.id)),act('检查步骤',()=>openStep(s.id)));
      if(openArtifacts)controls.append(act('查看关联制品',()=>openArtifacts(s.id),'art-from-files'));
      for(const id of s.eventIds){
        const b=act('#'+id,()=>openEvidence(id));b.dataset.eventId=id;b.title=t('来源事件')+' #'+id;controls.append(b);
      }
      if(openKun)for(const seq of s.workerSequences||[]){
        if(Number.isSafeInteger(seq)&&seq>0)controls.append(act('Kun #'+seq,()=>openKun(seq)));
      }
      detail.append(controls);
      if(row.mode==='none'){
        detail.append(node('p','rf-empty',t('没有可显示的补丁或写入内容。请查看来源事件。')));return;
      }
      // A tiny source by byte count can still have millions of blank lines.
      const content=row.mode==='edit'?row.edits.map(e=>e.oldText+'\n'+e.newText).join('\n'):row.content;
      let breaks=0;
      for(let i=0;i<content.length&&breaks<=50000;i++)if(content[i]==='\n')breaks++;
      if(breaks>50000){detail.append(node('p','rf-warning',t('行数超过显示上限，请分块查看来源事件。')));return;}
      const view=materialize(row);
      const bar=node('div','rf-toolbar'),frame=node('div','rf-frame'),pane=node('div','rf-scroll'),pager=node('div','rf-line rf-pages');
      frame.append(bar,pane,pager);detail.append(frame);
      const draw=()=>{
        bar.replaceChildren();pager.replaceChildren();pane.replaceChildren();
        const code=row.mode==='write',split=!code&&mode==='split';
        const title=node('div','rf-line',node('strong','',t(code?'写入参数':row.mode==='edit'?'替换参数':'记录的补丁')));
        if(row.mode==='patch'&&!row.partial){
          title.append(node('span','rf-count-add','+'+view.added),node('span','rf-count-del','−'+view.removed));
        }
        const buttons=node('div','rf-line');
        if(!code){
          const change=act('仅看变化',()=>{onlyChanges=!onlyChanges;page=0;draw();});
          change.setAttribute('aria-pressed',String(onlyChanges));buttons.append(change);
          for(const [key,name] of [['unified','合并'],['split','并排']]){
            const b=act(name,()=>{mode=key;page=0;draw();});b.setAttribute('aria-pressed',String(mode===key));buttons.append(b);
          }
        }
        bar.append(title,buttons);
        // Match adjacent changes before filtering so a hidden unchanged line
        // cannot make unrelated deletions and insertions appear as one edit.
        const raw=split?parallel(view.lines):view.lines;
        const lines=!code&&onlyChanges?raw.filter(l=>(l.left||l).kind!=='same'):raw;
        const grid=node('div','rf-code'+(split?' split':''));
        if(split)grid.append(node('div','rf-pair rf-columns',node('span','',t('原内容')),node('span','',t('新内容'))));
        const cell=(l,side)=>{
          const c=node('div','rf-code-line '+(l?.kind||'blank'));
          if(!l)return c;
          if(side!=='right')c.append(node('span','rf-no',l.before??''));
          if(side!=='left')c.append(node('span','rf-no',l.after??''));
          c.append(node('span','rf-sign',l.kind==='add'?'+':l.kind==='del'?'−':' '),node('span','rf-source',l.text));
          return c;
        };
        const chunk=240;
        for(const line of lines.slice(page*chunk,(page+1)*chunk)){
          if(split&&(line.left||line.right))grid.append(node('div','rf-pair',cell(line.left,'left'),cell(line.right,'right')));
          else grid.append(cell(line));
        }
        pane.append(lines.length?grid:node('p','rf-empty',t('内容为空。')));
        pane.scrollTop=0;pane.scrollLeft=0;
        if(lines.length>chunk){
          const prev=act('上一页',()=>{page--;draw();}),next=act('下一页',()=>{page++;draw();});
          prev.disabled=!page;next.disabled=(page+1)*chunk>=lines.length;
          pager.append(prev,small((page+1)+' / '+Math.ceil(lines.length/chunk)),next);
        }
      };
      draw();
    }
    return {setScope,reset,destroy(){disposed=true;reset();host.replaceChildren();}};
  }
  return {mount,records,groupRows,diffLines,parallel,expandStep,fileTool};
})();
