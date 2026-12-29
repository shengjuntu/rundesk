"use strict";
(()=>{
 const $=s=>document.querySelector(s),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;},button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=()=>run(fn);return b;};
 let selected='',cfg=null,busy=false,signature='';const labels={running:rdText('进行中'),paused:rdText('已暂停调度'),waiting:rdText('需要你处理'),canceling:rdText('正在取消'),canceled:rdText('已取消'),completed:rdText('已完成'),working:rdText('执行中'),queued:rdText('排队中'),sending:rdText('正在提交'),unconfirmed:rdText('提交待核对'),failed:rdText('失败'),'input-required':rdText('等待远程输入')};
 async function api(path,method='GET',body){const h={'Content-Type':'application/json'};if(method==='POST'&&path==='/collaborations')h['Idempotency-Key']=crypto.randomUUID();const r=await fetch('/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});let v;try{v=await r.json()}catch{throw Error(rdText('服务响应不可读'))};if(!r.ok)throw Error(v.error||rdText('请求失败'));return v}
 async function run(fn){try{$('#error').textContent='';await fn()}catch(e){$('#error').textContent=e.message}}
 function field(host,label,value='',type='input'){host.append(el('label',label));const n=el(type);n.value=value;n.setAttribute('aria-label',label);host.append(n);return n}
 function select(host,label,rows,value){const n=field(host,label,'','select');for(const [id,name]of rows){const o=el('option',name);o.value=id;n.append(o)}n.value=value||rows[0]?.[0]||'';return n}
 function modal(title,build,save){$('#title').textContent=title;$('#fields').replaceChildren();$('#form-error').textContent='';const read=build($('#fields'));$('#form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await save(read());$('#dialog').close();await refresh()}catch(e){$('#form-error').textContent=e.message}finally{b.disabled=false}};$('#dialog').showModal()}
 async function settings(){const [c,instances,spaces]=await Promise.all([api('/collaboration/config'),api('/instances'),api('/workspaces')]);cfg=c;modal(rdText('连接与能力'),host=>{host.append(el('p',rdText('协作管理目前仅向管理员开放。密钥使用服务端环境变量，不写入页面。'),'small'));const board=el('div');host.append(board);board.append(el('h3',rdText('Gitea 黑板（使用已存在的仓库）')));const url=field(board,rdText('Gitea 地址'),c.blackboard.url),owner=field(board,rdText('仓库所有者'),c.blackboard.owner),repo=field(board,rdText('仓库名'),c.blackboard.repo),token=field(board,rdText('Gitea Token 环境变量名'),c.blackboard.tokenEnv);host.append(el('h3',rdText('Agent 能力目录')));const editors=[],list=el('div');host.append(list);
 function add(a={}){const box=el('div',undefined,'agent-editor'),id=field(box,'Agent ID',a.id),name=field(box,rdText('名称'),a.name),description=field(box,rdText('能力说明'),a.description,'textarea'),kind=select(box,rdText('执行方式'),[['local',rdText('已有本地 / Docker 应用')],['remote',rdText('远程 A2A 0.3 服务')]],a.endpoint?'remote':'local'),local=el('div'),remote=el('div');box.append(local,remote);const instance=select(local,rdText('应用配置'),instances.map(x=>[x.id,x.id==='default'?rdText('通用助手'):x.name]),a.instanceId),space=select(local,rdText('项目'),spaces.map(x=>[x.id,x.name]),a.workspaceId),card=field(remote,'Agent Card URL',a.cardUrl),endpoint=field(remote,rdText('A2A JSON-RPC 地址'),a.endpoint),env=field(remote,rdText('Token 环境变量名'),a.tokenEnv);remote.append(button(rdText('读取能力卡'),async()=>{const v=await api('/collaboration/discover','POST',{url:card.value,tokenEnv:env.value});if(v.preferredTransport&&v.preferredTransport!=='JSONRPC')throw Error(rdText('请选择 JSONRPC 接口'));name.value=v.name||name.value;description.value=[v.description,...(v.skills||[]).map(s=>s.name+': '+s.description)].filter(Boolean).join('\n');endpoint.value=v.url||endpoint.value}));const change=()=>{local.hidden=kind.value!=='local';remote.hidden=kind.value!=='remote'};kind.onchange=change;change();const row={box,read:()=>({id:id.value.trim(),name:name.value.trim(),description:description.value,...(kind.value==='local'?{instanceId:instance.value,workspaceId:space.value}:{endpoint:endpoint.value.trim(),tokenEnv:env.value.trim(),cardUrl:card.value.trim()})})};editors.push(row);box.append(button(rdText('移除此登记'),()=>box.remove()));list.append(box)}
 for(const a of c.agents){if(a.automatic){list.append(el("p",a.name+rdText(" · 自动来自应用管理"),"small"));}else add(a);}host.append(button(rdText('增加 Agent'),()=>add()));return()=>({revision:c.revision,blackboard:{url:url.value.trim(),owner:owner.value.trim(),repo:repo.value.trim(),tokenEnv:token.value.trim()},agents:editors.filter(x=>x.box.isConnected).map(x=>x.read())})},v=>api('/collaboration/config','PUT',v))}
 async function create(){cfg=await api('/collaboration/config');if(!cfg.agents.length){await settings();return}modal(rdText('新建协作'),host=>{const goal=field(host,rdText('希望完成什么？'),'','textarea');host.append(el('p',rdText('通用助手负责协调，已连接的应用按能力参与。'),'small'));const advanced=el('details');advanced.append(el('summary',rdText('高级设置')));host.append(advanced);const leader=select(advanced,rdText('负责人'),cfg.agents.map(x=>[x.id,x.name]),cfg.agents.some(a=>a.id==='rundesk-assistant')?'rundesk-assistant':cfg.agents[0].id),mode=select(advanced,rdText('交互方式'),[['p2p',rdText('直接协作')],['hybrid',rdText('黑板 + P2P')],['blackboard',rdText('黑板')]],cfg.blackboard.url?'hybrid':'p2p');const checks=cfg.agents.map(a=>{const l=el('label'),n=el('input');n.type='checkbox';n.checked=true;l.append(n,document.createTextNode(a.name));advanced.append(l);return{n,a}});const rounds=field(advanced,rdText('协调轮次上限'),'8');rounds.type='number';rounds.min=1;rounds.max=32;return()=>({goal:goal.value,leader:leader.value,mode:mode.value,maxRounds:Number(rounds.value),agents:checks.filter(x=>x.n.checked).map(x=>x.a.id)})},async v=>{const c=await api('/collaborations','POST',v);selected=c.id;signature=''})}
 async function action(kind,text=''){await api('/collaborations/'+selected+'/actions','POST',{action:kind,text});signature='';await refresh()}
 // A collaboration spans independent sessions. Draw only stored work links.
 // The scheduling parent and a P2P continuation are different relationships.
 let treeSelection=null;
 // A replay freezes one response. No live task actions, shared messages,
 // results or mutable prompts are passed into the historical tree.
 let replayDialog=null;
 function openReplay(c){
  if(replayDialog||!window.RunDeskPlayback)return;
  const work=c.work||[],history=Array.isArray(c.history)?c.history:[];
  const structural=history.length===0;
  const count=structural?work.length:history.length;
  if(!count)return;
  const dialog=el('dialog',undefined,'cw-replay');
  replayDialog=dialog;
  const title=el('h2',rdText('协作轨迹回放'));
  dialog.setAttribute('aria-label',title.textContent);
  const info=el('p',rdText(structural?
    '旧记录只按任务创建顺序展示关系，没有可回放的调度状态。':
    '按保存顺序回放调度状态，同一次保存中的多项变化一起显示。'));
  if(c.historyTruncated)info.append(' ',rdText('更早的变化已合并到首帧。'));
  const playerHost=el('div'),frame=el('div',undefined,'cw-frame');
  dialog.append(title,info,playerHost,frame);document.body.append(dialog);dialog.showModal();
  const controller=window.RunDeskPlayback.mount({host:playerHost,count,onExit:()=>dialog.close(),
   onFrame:i=>{
    const current=history[i],state=new Map();
    if(!structural){
     for(const f of history.slice(0,i+1)){
      for(const [id,value] of Object.entries(f.changes||{}))state.set(id,value);
     }
    }
    const visible=structural?work.slice(0,i+1):work.filter(w=>state.has(w.id));
    const links=Object.create(null),known=new Set(visible.map(w=>w.id));
    const view=visible.map(w=>{
     const prior=c.continuations?.[w.id];
     if(prior&&known.has(prior))links[w.id]=prior;
     const progress=state.get(w.id);
     return {id:w.id,agent:w.agent,parent:w.parent,status:progress?.status||rdText('状态未知'),
      handled:!!progress?.handled,returned:!!progress?.returned};
    });
    const changed=new Set(structural?[view.at(-1)?.id]:Object.keys(current.changes||{}));
    frame.replaceChildren();
    if(!structural){
     const bar=el('div',undefined,'cw-stamp');
     bar.append(el('strong',labels[current.status]||current.status),el('span',rdText('轮次')+' '+current.rounds),
      el('time',current.at),el('span',rdText('变化任务')+' '+changed.size));
     frame.append(bar);
    }
    renderWork(frame,{id:c.id,leader:c.leader,agents:c.agents,work:view,continuations:links},
      {structural,changed,pause:()=>controller.pause()});
   }});
  dialog.addEventListener('close',()=>{
   controller.destroy();dialog.remove();replayDialog=null;
  },{once:true});
  controller.start();
 }

 function renderWork(host,c,replay=null){
  let selectedWork=replay?null:treeSelection;
  const work=c.work||[],names=new Map(c.agents.map(a=>[a.id,a.name||a.id]));
  const agent=w=>names.get(w.agent)||w.agent;
  const trouble=w=>!!w.error||['failed','unconfirmed','input-required','canceled'].includes(w.status);
  const items=work.map((w,i)=>({w,num:i+1,children:[],link:'',problem:false}));
  const index=new Map(),roots=[],returned=new Set(Object.values(c.continuations||{}));
  let round=0;
  for(const item of items){
   const w=item.w,prior=c.continuations?.[w.id];
   const parent=index.get(prior||w.parent);
   // Valid references always point backwards. Preserve orphans without cycles.
   if(prior&&parent&&parent.w.agent===w.agent&&(replay?.structural||parent.w.returned)&&parent.w.parent===w.parent){
    item.link=rdText('补查返回');item.parent=parent;
   }else if(!prior&&w.parent&&parent){
    // Older continuations kept the scheduling parent only.
    const ambiguous=parent.children.some(x=>x.w.returned&&x.w.agent===w.agent&&!returned.has(x.w.id));
    item.link=rdText(replay?.structural?'父子任务':ambiguous?'同级任务':'委派');item.parent=parent;
    if(ambiguous)item.problem=true;
   }else if(!prior&&!w.parent&&w.agent===c.leader){
    item.link=rdText('负责人')+' '+(++round);
   }else{
    item.link=rdText('关系未知');item.problem=true;
   }
   (item.parent?item.parent.children:roots).push(item);
   index.set(w.id,item);
  }
  const alert=items.filter(x=>x.problem||trouble(x.w));
  const live=items.filter(x=>x.w.status==='working');
  const top=el('div',undefined,'cw-top');
  top.append(el('h3',rdText('协作轨迹')),el('span',rdText('任务')+' '+items.length,'badge'),
   el('span',rdText('执行中')+' '+live.length,'badge'));
  if(replay?.structural)top.lastChild.remove();
  if(!replay&&window.RunDeskPlayback&&(items.length||c.history?.length)){
   const launch=button(rdText('动态回放'),()=>openReplay(c),'cw-launch');
   launch.prepend(window.RunDeskPlayback.icon('play'));
   top.append(launch);
  }
  if(!replay&&items.length&&window.RunDeskTopology){
   top.append(button(rdText('执行拓扑'),()=>window.RunDeskTopology.open(window.RunDeskTopology.board(c),{
    onSelect:id=>{const item=index.get(id);if(item)selectWork(item);}
   }),'cw-topology'));
  }
  host.append(top);
  if(!items.length){host.append(el('p',rdText('尚无任务记录。')));return;}
  const panel=el('div',undefined,'cw-panel'),tree=el('div',undefined,'cw-tree'),detail=el('div',undefined,'cw-detail');
  panel.append(tree,detail);host.append(panel);
  const links=new Map();
  function draw(rows){
   const list=el('ul');
   for(const item of rows){
    const w=item.w,li=el('li');
    const b=button('',()=>selectWork(item),'cw-node');
    b.dataset.work=w.id;b.title=w.id;
    if(replay?.changed.has(w.id))b.classList.add('cw-changed');
    b.append(el('span','#'+item.num,'cw-number'),el('span',item.link,'cw-edge'),el('strong',agent(w)),
     el('span',labels[w.status]||w.status,item.problem||trouble(w)?'cw-state warning':'cw-state'));
    li.append(b);links.set(item,b);
    if(item.children.length)li.append(draw(item.children));
    list.append(li);
   }
   return list;
  }
  function selectWork(item,initial=false){
   if(!initial&&replay)replay.pause();
   const w=item.w;
   selectedWork={id:c.id,work:w.id};
   if(!replay)treeSelection=selectedWork;
   for(const [x,b] of links)b.setAttribute('aria-pressed',String(x===item));
   const b=links.get(item),bounds=tree.getBoundingClientRect(),pos=b.getBoundingClientRect();
   if(pos.top<bounds.top||pos.bottom>bounds.bottom)tree.scrollTop+=pos.top-bounds.top-8;
   if(pos.left<bounds.left||pos.right>bounds.right)tree.scrollLeft+=pos.left-bounds.left-8;
   const card=el('div',undefined,'card');
   detail.replaceChildren(card);
   const name=agent(w)+' · '+(labels[w.status]||w.status);
   card.append(el('strong','#'+item.num+' '+name),el('div',w.id,'meta'));
   const rel=el('div',undefined,'cw-rel');
   if(item.parent)rel.append(button(item.link+' · '+rdText('来源任务')+' #'+item.parent.num+' '+agent(item.parent.w),()=>selectWork(item.parent)));
   for(const child of item.children)rel.append(button(child.link+' → #'+child.num+' '+agent(child.w),()=>selectWork(child)));
   if(rel.childElementCount)card.append(rel);
   if(item.problem)card.append(el('div',rdText('记录不足，无法确认任务交接关系。'),'warning'));
   if(w.handled)card.append(el('div',rdText('调度器已处理结果'),'meta'));
   if(w.returned)card.append(el('div',rdText('补查结果已交回请求方'),'meta'));
   if(replay)return;
   if(w.remoteId)card.append(el('div','A2A · '+w.remoteId,'meta'));
   if(w.taskId){
    async function openSession(trace){
     const result=await api('/tasks/'+encodeURIComponent(w.taskId));
     if(!card.isConnected||treeSelection.id!==c.id||treeSelection.work!==w.id)return;
     if(!result.sessionId)throw Error(rdText('尚无关联会话。'));
     location.href='/?session='+encodeURIComponent(result.sessionId)+(trace?'#trace':'');
    }
    const nav=el('div',undefined,'cw-rel');
    nav.append(button(rdText('查看会话轨迹'),()=>openSession(true)),button(rdText('查看会话与审批'),()=>openSession(false)));
    card.append(nav);
   }
   if(w.status==='unconfirmed')card.append(button(rdText('核对远程任务'),()=>modal(rdText('绑定已接收的远程任务'),h=>{
    h.append(el('p',rdText('在远程服务确认该请求的任务 ID，避免重复提交。')));
    const id=field(h,rdText('远程任务 ID'));return()=>({remoteId:id.value.trim()});
   },v=>api('/collaborations/'+c.id+'/work/'+w.id+'/reconcile','POST',v))));
   if(w.error)card.append(el('p',w.error,'warning'));
   for(const [key,title] of [['result','查看结果'],['prompt','查看任务指令']]){
    if(!w[key])continue;
    const d=el('details');d.dataset.kind=key;d.open=key==='result';
    d.append(el('summary',rdText(title)),el('pre',w[key]));card.append(d);
   }
  }
  tree.append(draw(roots));
  if(alert.length)top.append(button(rdText('需关注')+' '+alert.length,()=>{
   const at=alert.findIndex(x=>x.w.id===selectedWork.work);
   selectWork(alert[(at+1)%alert.length]);
  },'cw-issue'));
  selectWork((selectedWork?.id===c.id&&index.get(selectedWork.work))||items.findLast(x=>replay?.changed.has(x.w.id))||alert[0]||live[0]||items.at(-1),true);
 }

 function render(c){const host=$('#detail');host.replaceChildren();host.append(el('span',labels[c.status]||c.status,'badge'),el('h2',c.goal),el('p',rdFormat("负责人：${0} · ${1} · 轮次 ${2}/${3}",c.agents.find(a=>a.id===c.leader)?.name||c.leader,c.mode,c.rounds,c.maxRounds)));const bar=el('div',undefined,'toolbar');host.append(bar);if(['running','waiting'].includes(c.status))bar.append(button(rdText('暂停调度'),()=>action('pause')));if(['paused','waiting'].includes(c.status))bar.append(button(rdText('继续'),()=>action('resume'),'primary'));if(!['completed','canceled'].includes(c.status))bar.append(button(rdText('取消协作'),()=>action('cancel')));if(c.boardUrl){try{const u=new URL(c.boardUrl);if(['http:','https:'].includes(u.protocol)){const a=el('a',rdText('打开 Gitea 黑板'));a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';bar.append(a)}}catch{}}
 if(c.error)host.append(el('p',c.error,'warning'));if(c.boardError)host.append(el('p',rdText('黑板同步：')+c.boardError,'warning'));if(c.board.url&&!c.issue&&c.boardAttempted)bar.append(button(rdText('绑定已创建的 Issue'),()=>modal(rdText('核对黑板 Issue'),h=>{h.append(el('p',rdText('请确认 Issue 正文中包含此任务标记：')+c.id));const n=field(h,rdText('Issue 编号'));return()=>({issue:Number(n.value)})},v=>api('/collaborations/'+c.id+'/board','POST',v))));if(!['completed','canceled'].includes(c.status)){const f=el('form'),input=el('textarea');input.placeholder=rdText('补充要求或回答负责人。等待输入时会自动继续；暂停时请点击“继续”。');input.setAttribute('aria-label',rdText('补充要求'));const b=el('button',rdText('提交补充'));b.type='submit';f.append(input,b);f.onsubmit=async e=>{e.preventDefault();b.disabled=true;await run(()=>action('message',input.value));b.disabled=false};host.append(f)}renderWork(host,c);host.append(el('h3',rdText('共享记录')));for(const e of [...(c.entries||[])].reverse()){const box=el('div',undefined,'card');box.append(el('div',`${e.author} · ${e.kind} · ${new Date(e.created).toLocaleString()}`,'meta'),el('pre',e.text));host.append(box)}}
 async function refresh(){
  if(busy)return;
  busy=true;
  try{
   const rows=await api('/collaborations');
   if($('dialog.rtg[open]'))return;
   if(!selected&&rows.length)selected=rows[0].id;
   $('#runs').replaceChildren();
   for(const c of rows)$('#runs').append(button(c.goal+' · '+(labels[c.status]||c.status),async()=>{
    selected=c.id;signature='';await refresh();
   },selected===c.id?'selected':''));
   const c=rows.find(x=>x.id===selected);
   if(!c)return;
   const sig=JSON.stringify([c.status,c.work,c.dependencies,c.taskTimings,c.continuations,c.history?.at(-1)?.at,c.entries,c.error,c.boardError,c.boardUrl,c.rounds]);
   if(sig===signature)return;
   const active=document.activeElement;
   if(signature&&$('#detail').contains(active)&&!active.closest('.cw-panel,.cw-top'))return;
   const draft=signature&&$('#detail > form textarea')?.value;
   const open=new Map([...document.querySelectorAll('.cw-detail details')].map(n=>[n.dataset.kind,n.open]));
   const prev=treeSelection;
   signature=sig;
   render(c);
   if(prev?.id===c.id){
    const input=$('#detail > form textarea');
    if(draft&&input)input.value=draft;
    if(prev.work===treeSelection?.work){
     for(const d of document.querySelectorAll('.cw-detail details')){
      if(open.has(d.dataset.kind))d.open=open.get(d.dataset.kind);
     }
     if(active.matches('.cw-node'))$('.cw-node[aria-pressed=true]')?.focus({preventScroll:true});
    }
   }
  }finally{busy=false}
 }
 // The standalone demo mounts only the read-only player with fixture data.
 window.RunDeskBoardReplay=openReplay;
 if(!$('#runs'))return;
 $('#settings').onclick=()=>run(settings);$('#create').onclick=()=>run(create);$('#close').onclick=()=>$('#dialog').close();setInterval(()=>{if(!replayDialog&&!$('dialog.rtg[open]')&&!$('#dialog').open)run(refresh)},3000);run(refresh);
})();
