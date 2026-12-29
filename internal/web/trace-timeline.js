// Read-only, single-run time view. Keep the projector's pairing, clock and source identities.
// Only lightweight activity/observation pages are read until the user chooses evidence.
window.RunDeskTimeline = (() => {
  'use strict';
  const t = s => typeof rdText === 'function' ? rdText(s) : s;
  const clocks = {host_journal:'宿主日志',kun_worker:'Kun 执行',host_transport:'模型通信'};
  const lanes = {model:'模型',reasoning:'推理',message:'消息',tool:'工具',mcp:'MCP',approval:'审批',
    file:'文件',agent:'子 Agent',transport:'通信',run:'运行',context:'上下文',other:'其他',error:'异常',gap:'记录间隔'};
  const names = {modelCall:'模型调用',toolCall:'工具调用',commandExecution:'命令执行',mcpToolCall:'MCP 工具',
    mcpExchange:'MCP 交互',toolReplay:'工具回放',toolReuse:'工具复用',webSearch:'网页搜索',fileChange:'文件修改',
    collabAgentToolCall:'子 Agent 协作',dynamicToolCall:'动态工具',reasoning:'推理',agentMessage:'助手消息',
    userMessage:'用户消息',approval:'审批','run/input':'用户输入','run/steer':'补充指令','kun/run.finished':'Kun 运行结束',
    'kun/run.started':'Kun 运行开始','kun/context.built':'构建上下文','kun/mcp.ready':'MCP 已就绪','kun/mcp.failed':'MCP 失败',
    'kun/capability.ready':'能力已就绪','kun/run.paused':'Kun 已暂停','turn/completed':'轮次结束','approval/expired':'审批已失效',
    'run/state':'运行状态',error:'错误',warning:'告警',http:'HTTP',websocket:'WebSocket'};
  const states = {completed:'已完成',succeeded:'已完成',recorded:'已记录',failed:'失败',rejected:'已拒绝',
    declined:'已拒绝',unknown:'记录不完整',running:'进行中',paused:'暂停',waiting:'等待',pending:'等待审批',
    accepted:'已允许',canceled:'取消',cancelled:'取消',interrupted:'中断',warning:'告警',incomplete:'记录不完整',expired:'已失效'};
  const label = (map,k) => Object.hasOwn(map,k) ? t(map[k]) : String(k||'—');
  const attention = a => !!(a.issues?.length || a.missing?.length || a.evidenceTruncated ||
    ['failed','rejected','declined','unknown','interrupted','warning','pending','expired','incomplete','canceled','cancelled','waiting','paused'].includes(a.status) ||
    (a.transport && (!a.transport.complete || a.transport.truncated || a.transport.captureLoss)));
  const validID = (id,through) => Number.isSafeInteger(id) && id>0 && id<=through;
  const validMS = n => Number.isSafeInteger(n) && n>=0;
  const duration = n => !validMS(n) ? t('未知') : n<1000 ? n+' ms' : (n/1000).toFixed(3).replace(/\.?0+$/,'')+' s';
  function relative(ms) {
    const n=Math.max(0,Math.round(ms));
    return Math.floor(n/60000)+':'+String(Math.floor(n/1000)%60).padStart(2,'0')+'.'+String(n%1000).padStart(3,'0');
  }
  // RFC3339Nano. Subtract before truncation, just as time.Duration.Milliseconds() does.
  function nanos(s) {
    const m=typeof s==='string' && /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)$/.exec(s);
    if(!m)return null;
    const time=Date.parse(m[1]+m[3]);
    return Number.isFinite(time)?BigInt(time)*1000000n+BigInt((m[2]||'').padEnd(9,'0')):null;
  }
  function lane(a) {
    if(a.type==='fileChange')return 'file';
    if(a.type==='collabAgentToolCall')return 'agent';
    if(a.type==='warning'||a.kind==='error')return 'error';
    if(a.kind==='model' && a.type!=='modelCall' && a.point)return 'other';
    return Object.hasOwn(lanes,a.kind) && a.kind!=='gap'?a.kind:'other';
  }
  function name(a) {
    const n=a.native||{};
    const title=Object.hasOwn(names,a.type)?t(names[a.type]):a.type||a.title||t('其他');
    const suffix=[n.mcpServer,n.purpose,n.step?'#'+n.step:'',a.transport?.statusCode].filter(Boolean);
    return [title,...suffix].join(' · ');
  }
  function project(activities,observations,timing,through) {
    const groups=new Map();
    function group(clock) {
      if(!groups.has(clock))groups.set(clock,{clock,items:[],gaps:[],lo:null,hi:null,previous:null,unstable:false});
      return groups.get(clock);
    }
    function include(g,n) {
      if(n===null)return;
      if(g.lo===null||n<g.lo)g.lo=n;
      if(g.hi===null||n>g.hi)g.hi=n;
    }
    for(const a of activities){
      if(a.type==='run')continue; // a run envelope may mix clocks
      const g=group(a.clock||'unknown');
      const s=a.startObserved?nanos(a.start):null, e=a.endObserved?nanos(a.end):null;
      const span=!a.point && s!==null && e!==null && e>=s && validMS(a.durationMs) &&
        !(a.issues||[]).some(v=>['invalid_clock','ambiguous_pair','missing_identity','missing_start','missing_end'].includes(v));
      const start=s??e, end=span?e:start;
      include(g,start);include(g,end);
      const evidence=(a.evidence||[]).filter(v=>validID(v.eventId,through));
      const row={id:a.id,a,lane:lane(a),name:name(a),start,end,evidence,span,ms:span?a.durationMs:null,
        issue:attention(a)||(!a.point&&!span)||start===null,point:!!a.point};
      g.items.push(row);
      if(span&&(!g.slowest||row.ms>g.slowest.ms))g.slowest=row;
    }
    // A gap is bounded by adjacent retained events of the same run and clock.
    // HTTP timing uses its own clock, independent from the proxy journal event.
    for(const ev of observations){
      if(ev.kind==='transport'||ev.source==='observeproxy'||!ev.clock||!validID(ev.eventId,through))continue;
      const g=group(ev.clock), at=nanos(ev.time), prev=g.previous;
      if(at===null){g.previous=null;g.unstable=true;continue;}
      include(g,at);
      if(prev && at<prev.at)g.unstable=true;
      if(prev && prev.at<at && ev.eventId>prev.ev.eventId){
        const ms=Number((at-prev.at)/1000000n);
        if(ms>0)g.gaps.push({id:'gap-'+prev.ev.eventId+'-'+ev.eventId,lane:'gap',name:t('记录间隔'),start:prev.at,end:at,span:true,ms,
          evidence:[prev.ev,ev].map(v=>({eventId:v.eventId,readWith:'event',method:v.method,workerSequence:v.native?.workerSequence})),
          before:prev.ev,after:ev});
      }
      g.previous={at,ev};
    }
    for(const g of groups.values()){
      if(timing?.clock===g.clock){
        if(timing.startObserved)include(g,nanos(timing.start));
        if(timing.endObserved)include(g,nanos(timing.end));
      }
      g.gaps.sort((a,b)=>b.ms-a.ms);
      g.gaps=g.gaps.slice(0,5);
      g.longest=g.gaps[0];
      g.issues=g.items.filter(i=>i.issue);
      g.extent=g.lo===null?0:Number(g.hi-g.lo)/1e6;
      for(const row of [...g.items,...g.gaps]){
        row.from=row.start===null?null:Number(row.start-g.lo)/1e6;
        row.to=row.end===null?null:Number(row.end-g.lo)/1e6;
      }
    }
    return [...groups.values()].sort((a,b)=>order(a.clock)-order(b.clock));
  }
  const order = clock => ({kun_worker:1,host_journal:2,host_transport:3})[clock]||4;
  // Limit each read burst. Incomplete pages stay visibly partial until the user continues.
  const burst=4;
  function pager(kind) {
    return {kind,rows:[],next:0,more:true,seen:new Set(),error:''};
  }
  async function morePages(p,read,sid,scope,signal) {
    const activity=p.kind==='activity';
    p.error='';
    for(let i=0;i<burst && p.more&&!signal.aborted;i++){
      const query={kind:p.kind,...scope,limit:200,[activity?'offset':'after']:p.next};
      const {data:d}=await read(query,{signal});
      if(signal.aborted)return;
      const rows=d?.[p.kind];
      const fail=()=>{throw Error(t('时间轴数据与当前快照不一致'));};
      if(d?.sessionId!==sid||d.snapshotThrough!==scope.through||!Array.isArray(rows)||rows.length>200||typeof d.hasMore!=='boolean')fail();
      const next=activity?d.nextOffset:d.nextAfter;
      if(!validMS(next)||(d.hasMore&&next<=p.next))fail();
      if(activity&&(d.offset!==p.next||next!==p.next+rows.length||!validMS(d.total)||
        (p.total!==undefined&&p.total!==d.total)||next>d.total||d.hasMore!==(next<d.total)))fail();
      const ids=new Set();
      let last=p.next;
      for(const row of rows){
        if(row.sessionId!==sid||row.runId!==scope.runId)fail();
        const key=activity?row.id:row.eventId;
        if(!key||p.seen.has(key)||ids.has(key))fail();
        if(!activity){
          if(!validID(key,scope.through)||key<=last)fail();
          last=key;
        }
        ids.add(key);
      }
      if(!activity&&next!==last)fail();
      if(activity)p.total=d.total;
      for(const id of ids)p.seen.add(id);
      p.rows.push(...rows);p.next=next;p.more=d.hasMore;
    }
  }

  // Keep interval geometry independent of the canvas resolution. Overlapping spans
  // have separate tracks; dense marks remain selectable in the activity list.
  function pack(rows) {
    const tracks=[],ends=[];
    for(const row of rows.filter(r=>r.from!==null).sort((a,b)=>a.from-b.from||a.to-b.to)){
      let slot=ends.findIndex(n=>n<=row.from);
      if(slot===-1)slot=Math.min(5,tracks.length);
      (tracks[slot]??=[]).push(row);
      ends[slot]=Math.max(ends[slot]??0,row.to);
    }
    return tracks;
  }
  function mount({host,read,session,openEvidence,openTransport,openStep,openKun,openFiles,openAgents,openTerminal,chooseRun}) {
    const node=(tag,cls,...kids)=>el(tag,{class:cls},...kids);
    const action=(title,fn,cls='')=>button(t(title),fn,cls);
    const small=s=>node('span','tl-muted',s);
    const heading=node('div','tl-heading'), status=el('div',{class:'tl-status',role:'status'});
    const metrics=node('div','tl-metrics'), clockBar=node('div','tl-clockbar');
    const chart=node('div','tl-chart'),nav=node('div','tl-nav'),foot=node('div','tl-foot');
    const table=node('div','tl-table'),detail=node('div','tl-detail');
    const body=node('div','tl-main',heading,metrics,clockBar,chart,nav,foot,node('div','tl-inspection',table,detail));
    const root=node('div','rd-timeline',status,body);
    const tip=el('div',{class:'tl-tooltip',role:'tooltip',hidden:true});
    root.append(tip);host.replaceChildren(root);
    let target='',data=null,selected=null,group=null,groups=[],clock='',subset='all',page=0;
    let left=0,width=1,visible=false,disposed=false,renderTicket=0,paintFrame=0;
    const perPage=6;
    const active=d=>!disposed&&d===data&&!d.controller.signal.aborted;
    const partial=()=>data.activity.more||data.observations.more;
    function reset(){
      target='';data?.controller.abort();data=null;selected=group=null;groups=[];clock='';subset='all';page=0;left=0;width=1;
      renderTicket++;body.hidden=true;tip.hidden=true;status.replaceChildren();
      for(const x of [heading,metrics,clockBar,chart,nav,foot,table,detail])x.replaceChildren();
    }
    function focusTarget(){
      status.querySelector('.tl-target')?.remove();
      if(!target||!data||data.busy)return false;
      const match=groups.find(g=>g.items.some(r=>r.id===target));
      if(!match){
        status.append(node('span','tl-target tl-warning',t(data.activity.more?'目标步骤尚未载入，请继续加载。':'所选步骤没有可定位的时间记录。')));
        return false;
      }
      const id=target;target='';
      if(match===group)choose(match.items.find(row=>row.id===id),true);
      else useClock(match,id);
      return true;
    }
    async function setScope(scope,runs=[],focus=''){
      visible=true;
      if(disposed||scope.through==null)return;
      if(data&&scope.through===data.scope.through&&scope.runId===data.scope.runId){
        if(focus){target=focus;focusTarget();}
        schedulePaint();return;
      }
      reset();
      if(!scope.runId){
        status.append(small(t('请选择一轮查看时间轴。')));
        const list=node('div','tl-runs');
        for(const run of [...runs].reverse()){
          const b=action('',()=>chooseRun(run.id));
          b.append(node('span','',run.question||run.id),small(label(states,run.status)));list.append(b);
        }
        status.append(list);return;
      }
      target=focus;
      const d=data={scope:{through:scope.through,runId:scope.runId},controller:new AbortController(),
        activity:pager('activity'),observations:pager('observations'),timing:null,timingError:'',busy:false};
      await load(d);
    }
    async function load(d){
      if(!active(d)||d.busy)return;
      d.busy=true;
      status.replaceChildren(small(t('读取时间轴…')));
      const signal=d.controller.signal;
      const tasks=[d.activity,d.observations].filter(p=>p.more).map(async p=>{
        try{await morePages(p,read,session.id,d.scope,signal);}
        catch(err){p.error=err.message||t('读取失败');}
      });
      if(!d.timing)tasks.push((async()=>{
        try{
          const {data:v}=await read({kind:'statistics',...d.scope},{signal});
          if(v?.sessionId!==session.id||v.snapshotThrough!==d.scope.through)throw Error(t('时间轴数据与当前快照不一致'));
          d.timing=v.timing?.runs?.find(r=>r.runId===d.scope.runId)||null;d.timingError='';
        }catch(err){d.timingError=err.message||t('读取失败');}
      })());
      await Promise.all(tasks);d.busy=false;
      if(!active(d))return;
      status.replaceChildren();
      const p=d.activity,o=d.observations;
      const failures=[p.error,o.error,d.timingError].filter(Boolean);
      if(failures.length)status.append(el('span',{class:'error',role:'alert'},[...new Set(failures)].join(' · ')));
      if(partial())status.append(node('span','tl-warning',t('仅显示已加载部分')+' · '+t('活动')+' '+p.rows.length+' / '+(p.total??'—')+' · '+t('事件')+' '+o.rows.length));
      if(partial()||failures.length)status.append(action(failures.length?'重试':'继续加载',()=>load(d)));
      groups=project(p.rows,o.rows,d.timing,d.scope.through);
      if(!groups.length){body.hidden=true;status.append(small(t('当前快照没有可展示的活动。')));return;}
      body.hidden=false;
      if(focusTarget())return;
      const next=groups.find(g=>g.clock===clock)||groups.find(g=>g.clock!=='host_transport'&&g.items.length)||groups.find(g=>g.items.length)||groups[0];
      useClock(next,clock===next.clock?selected?.id:null);
    }
    function useClock(next,preserve){
      group=next;clock=group.clock;subset='all';page=0;
      left=0;width=Math.max(1,group.extent);
      const run=data.timing;
      const wall=run?.clock==='kun_worker'?'Kun 执行区间':run?.startMethod==='turn/started'?'原生执行区间':'本轮总耗时';
      const wallValue=run?.complete?duration(run.durationMs):t('未知');
      const badge=run?node('span','tl-state'+(run.status==='failed'?' tl-bad':''),label(states,run.status)):null;
      heading.replaceChildren(node('div','tl-row',node('h3','',t('轨迹总览')),badge,small(t('固定快照')+' #'+data.scope.through)),
        node('div','tl-row',small(t(wall)),node('strong','tl-total',wallValue)));
      const clockTabs=node('div','tl-clocks');
      for(const g of groups){
        const b=action(label(clocks,g.clock),()=>useClock(g));b.setAttribute('aria-pressed',String(g===group));clockTabs.append(b);
      }
      clockBar.replaceChildren(clockTabs,small(t('当前时钟跨度')+' '+duration(group.lo===null?null:Math.floor(group.extent))));
      foot.replaceChildren(...[['done','完整区间'],['dot','瞬时或短活动'],['warn','异常或边界缺失'],['gap','相邻事件间隔']].map(([key,title])=>
        node('span','tl-legend',node('i','tl-key tl-'+key),t(title))));
      if(group.unstable)foot.append(node('span','tl-warning',t('有时间缺失或逆序，相关间隔已跳过。')));
      if(clock==='host_transport')foot.append(small(t('通信记录单独计时，不与运行步骤相加。')));
      if(groups.length>1)foot.append(small(t('各时钟独立显示。')));
      const byLane=new Map();
      for(const row of [...group.items,...group.gaps]){
        if(!byLane.has(row.lane))byLane.set(row.lane,[]);
        byLane.get(row.lane).push(row);
      }
      group.tracks=new Map([...byLane].map(([key,rows])=>[key,{tracks:pack(rows),count:rows.length}]));
      const byId=[...group.items,...group.gaps].find(r=>r.id===preserve);
      const missing=group.items.find(r=>!r.point&&!r.span);
      const preferred=byId||missing||group.issues[0]||group.slowest||group.items[0]||group.longest;
      if(preferred)choose(preferred,true);
      else{selected=null;render();}
    }
    function filtered(){
      if(subset==='issues')return group.issues;
      if(subset==='gaps')return group.gaps;
      if(subset==='slow')return group.items.filter(i=>i.span).sort((a,b)=>b.ms-a.ms);
      return group.items;
    }
    function choose(row,reveal=false){
      if(!row)return;
      if(reveal)subset=row.lane==='gap'?'gaps':'all';
      selected=row;tip.hidden=true;
      page=Math.max(0,Math.floor(filtered().indexOf(row)/perPage));
      if(row.from!==null&&(row.to<left||row.from>left+width))
        left=clamp((row.from+row.to-width)/2,0,Math.max(0,group.extent-width));
      render();
    }
    function metric(title,value,target,filter,mode){
      const b=action('',()=>{
        subset=filter;
        if(target)choose(target);
      },'tl-metric '+mode);
      b.disabled=!target;
      b.setAttribute('aria-pressed',String(subset===filter&&!!target));
      b.append(node('span','',t(title)),node('strong','',value),node('span','tl-arrow','↗'));
      return b;
    }
    function render(){
      const g=group;
      metrics.replaceChildren(
        metric(partial()?'已载最慢区间':'最慢完整区间',g.slowest?duration(g.slowest.ms):'—',g.slowest,'slow','tl-slow'),
        metric(partial()?'已载最长间隔':'最长记录间隔',g.longest?duration(g.longest.ms):'—',g.longest,'gaps','tl-wait'),
        metric('需关注',String(g.issues.length)+' / '+g.items.length,g.issues[0],'issues','tl-issues'));
      paint();renderTable();renderDetail();
    }
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    function focusRange(position,span){
      const maximum=Math.max(1,group.extent);
      width=clamp(span,1,maximum);
      left=clamp(position-width/2,0,maximum-width);
      paint();
    }
    function controls(){
      const full=Math.max(1,group.extent);
      const center=()=>selected?.from!=null && selected.from>=left && selected.from<=left+width?(selected.from+selected.to)/2:left+width/2;
      const minus=action('缩小',()=>focusRange(center(),width*2)), plus=action('放大',()=>focusRange(center(),width/2));
      const resetView=action('全程',()=>focusRange(full/2,full));
      resetView.disabled=minus.disabled=width>=full;plus.disabled=width<=1;
      const range=el('input',{type:'range','aria-label':t('移动时间窗口'),min:0,max:10000,step:1});
      range.value=width>=full?0:Math.round(10000*left/(full-width));range.disabled=width>=full;
      const position=node('span','tl-position',relative(left)+' – '+relative(left+width));
      range.oninput=()=>{left=(full-width)*Number(range.value)/10000;position.textContent=relative(left)+' – '+relative(left+width);draw();};
      nav.replaceChildren(position,range,minus,plus,resetView);
    }
    function paint(){if(!group||!visible||disposed)return;controls();draw();}
    function schedulePaint(){
      if(!visible||!group||paintFrame||disposed)return;
      paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint();});
    }
    const resize=new ResizeObserver(schedulePaint);
    resize.observe(root);
    function showTip(e,row){
      tip.textContent=row.name+' · '+(row.point?t('瞬时记录'):duration(row.ms))+' · '+relative(row.from);
      tip.hidden=false;
      const box=root.getBoundingClientRect();
      tip.style.left=clamp(e.clientX-box.left+12,0,Math.max(0,box.width-tip.offsetWidth-5))+'px';
      tip.style.top=Math.max(0,e.clientY-box.top-tip.offsetHeight-9)+'px';
    }
    function draw(){
      if(!visible||disposed||!group||!group.tracks)return;
      tip.hidden=true;
      const g=group, end=left+width;
      const ticks=root.clientWidth<540?2:root.clientWidth<820?4:6;
      const axis=node('div','tl-axis');
      for(let i=0;i<=ticks;i++){
        const s=node('span','',relative(left+width*i/ticks));s.style.left=i*100/ticks+'%';axis.append(s);
      }
      chart.replaceChildren(node('div','tl-track-row',small(t('相对时间')),axis));
      for(const key of Object.keys(lanes)){
        const grouped=g.tracks.get(key);
        if(!grouped)continue;
        const tracks=grouped.tracks,laneTitle=label(lanes,key);
        const count=key==='gap'?'':String(grouped.count);
        const strip=node('div','tl-strip');
        const line=node('div','tl-track-row',node('div','tl-keyname',laneTitle,small(count)),strip);
        chart.append(line);
        strip.style.setProperty('--tick',100/ticks+'%');
        if(!tracks.length){strip.append(small(t('时间未知')));continue;}
        for(const entries of tracks){
          const track=el('button',{type:'button',class:'tl-track tl-lane-'+key,'aria-label':laneTitle+' · '+t('选择活动')});
          strip.append(track);
          const pixels=track.clientWidth || 1;
          const marks=entries.filter(r=>r.to>=left&&r.from<=end);
          // Collapse identical pixel ranges only in the chart. The list keeps every ID.
          const plotted=new Map();
          for(const row of marks){
            const x=clamp((row.from-left)/width,0,1),y=clamp((row.to-left)/width,0,1);
            const thin=(y-x)*pixels<4;
            const pixel=Math.round(x*pixels)+':'+(thin?'point':Math.round(y*pixels));
            if(plotted.has(pixel)){
              const previous=plotted.get(pixel);
              if(previous.row===selected||row!==selected&&(!row.issue||previous.row.issue))continue;
              previous.mark.remove();
            }
            const mark=node('i','tl-mark'+(row.issue?' is-issue':'')+(thin?' is-thin':'')+(selected===row?' is-picked':''));
            plotted.set(pixel,{row,mark});
            mark.style.left=thin?'clamp(4px, calc('+x*100+'% - '+(row.issue?4:2)+'px), calc(100% - '+(row.issue?13:8)+'px))':x*100+'%';
            if(!thin)mark.style.width=(y-x)*100+'%';
            if((y-x)*pixels>80)mark.append(node('span','',duration(row.ms)));
            mark.setAttribute('aria-hidden','true');
            mark.onpointermove=e=>showTip(e,row);
            mark.onpointerleave=()=>{tip.hidden=true;};
            mark.onclick=e=>{e.stopPropagation();choose(row,true);};
            track.append(mark);
          }
          if(!marks.length)track.disabled=true;
          track.onclick=e=>{
            if(!marks.length)return;
            if(!e.detail){choose(marks[(marks.indexOf(selected)+1)%marks.length],true);return;}
            const rect=track.getBoundingClientRect(),at=left+(e.clientX-rect.left)*width/rect.width;
            const distance=r=>Math.max(0,r.from-at,at-r.to);
            const row=marks.reduce((a,b)=>distance(a)<distance(b)?a:b);
            if(distance(row)<=width*10/rect.width)choose(row,true);
          };
        }
      }
      if(!g.items.length&&!g.gaps.length)chart.append(small(t('当前快照没有可展示的活动。')));
    }

    function renderTable(){
      const items=filtered(),offset=page*perPage;
      const title=node('div','tl-row');
      for(const [key,text] of [['all','全部活动'],['issues','需关注'],['slow','按耗时'],['gaps','最长间隔']]){
        const b=action(text,()=>{
          subset=key;page=0;selected=filtered()[0]||null;
          if(selected)choose(selected);else render();
        });
        b.setAttribute('aria-pressed',String(subset===key));title.append(b);
      }
      table.replaceChildren(title);
      if(!items.length){table.append(small(t('当前范围没有匹配项。')));return;}
      for(const row of items.slice(offset,offset+perPage)){
        const b=action('',()=>choose(row),'tl-activity');
        b.dataset.activityId=row.id;b.setAttribute('aria-pressed',String(row===selected));
        const stamp=row.from===null?'—':relative(row.from);
        const info=row.point?t('瞬时记录'):duration(row.ms);
        const text=row.lane==='gap'?'#'+row.before.eventId+' → #'+row.after.eventId:row.name;
        b.append(node('span','tl-time',stamp),node('span','tl-title',text),
          node('span',row.issue?'tl-bad':'tl-muted',row.a?label(states,row.a.status):t('间隔')),node('span','tl-ms',info));
        table.append(b);
      }
      const prev=action('上一页',()=>{page--;renderTable();}),next=action('下一页',()=>{page++;renderTable();});
      prev.disabled=page<=0;next.disabled=offset+perPage>=items.length;
      table.append(node('div','tl-pages',prev,small((offset+1)+'–'+Math.min(offset+perPage,items.length)+' / '+items.length),next));
    }
    function renderDetail(){
      const row=selected,d=data,ticket=++renderTicket;
      detail.replaceChildren();
      if(!row){detail.append(small(t('选择活动查看来源事件。')));return;}
      const a=row.a;
      const title=node('div','tl-row',node('h4','',row.name),node('strong','tl-amount',row.point?t('瞬时记录'):duration(row.ms)));
      detail.append(title);
      if(a){
        const identifiers=[a.native?.itemId,a.native?.callId,a.native?.mcpExchangeId,a.native?.transportId].filter(Boolean);
        detail.append(node('div','tl-meta',label(states,a.status)+' · '+a.type+(identifiers.length?' · '+identifiers.join(' · '):'')));
        const facts=node('dl','tl-facts');
        const pair=(k,v)=>facts.append(node('dt','',t(k)),node('dd','',v));
        if(a.point)pair('时间',a.start||a.end||t('未知'));
        else{
          pair('开始',a.startObserved&&a.start?a.start:t('未记录'));
          pair('结束',a.endObserved&&a.end?a.end:t('未记录'));
        }
        if(validMS(a.reportedDurationMs))pair('后端报告',duration(a.reportedDurationMs));
        if(a.transport)pair('通信',[(a.transport.method||a.type),a.transport.statusCode,a.transport.complete?t('完整采集'):t('记录不完整')].filter(Boolean).join(' · '));
        detail.append(facts);
        const flags=new Set([...(a.missing||[]),...(a.issues||[])]);
        if(!a.point&&!a.endObserved)flags.add('end');
        if(!a.point&&!a.startObserved)flags.add('start');
        if(a.evidenceTruncated)flags.add('truncated');
        const reasons={missing_start:'缺少开始记录',start:'缺少开始记录',missing_end:'缺少结束记录',end:'缺少结束记录',
          ambiguous_pair:'无法唯一配对',invalid_clock:'时间记录不完整或逆序',truncated:'来源引用已截断',status_unknown:'状态未知',...states};
        if(flags.size)detail.append(node('div','tl-warning',[...new Set([...flags].map(s=>label(reasons,s)))].join(' · ')));
      }else{
        detail.append(node('div','tl-meta',label(clocks,group.clock)+' · '+t('相邻事件间隔')),
          node('div','tl-blurb',t('这段时间未见同轮、同一时钟的新记录。期间可能仍在执行，间隔不计为调用耗时。')));
        for(const v of [row.before,row.after])detail.append(node('div','tl-gap-event','#'+v.eventId+'  '+v.method+' · '+v.time));
      }
      const buttons=node('div','tl-row tl-links');
      if(row.from!==null&&group.extent>1)buttons.append(action('放大此处',()=>focusRange((row.from+row.to)/2,Math.max(1,(row.to-row.from)*1.3,group.extent/10000))));
      if(a&&a.kind!=='transport'){
        if(openTerminal&&a.type==='commandExecution')buttons.append(action('在终端查看',()=>openTerminal(a.id)));
        if(openAgents&&a.type==='collabAgentToolCall')buttons.append(action('查看协作',()=>openAgents(a.id)));
        if(openFiles&&a.type==='fileChange')buttons.append(action('查看文件变更',()=>openFiles(a.id)));
        buttons.append(action('检查步骤',()=>openStep(a.id)));
        const preview=node('div','tl-preview');
        const show=action('参数与结果',async()=>{
          if(preview.childElementCount){preview.replaceChildren();show.textContent=t('参数与结果');return;}
          show.disabled=true;
          try{
            const {data:s}=await read({kind:'step',...d.scope,stepId:a.id},{signal:d.controller.signal});
            if(!active(d)||ticket!==renderTicket)return;
            if(s?.runId!==d.scope.runId||s.id!==a.id)throw Error(t('时间轴数据与当前快照不一致'));
            preview.append(small((s.title||s.type)+' · '+t(s.previewTruncated?'预览已截断':'步骤预览')),node('pre','',JSON.stringify(s.preview??{},null,2)));
            if(openTerminal&&s.type==='toolCall'&&(s.preview?.call?.function?.name||s.title)==='bash')preview.append(action('在终端查看',()=>openTerminal(a.id)));
            if(openFiles&&s.type==='toolCall'&&window.RunDeskTraceFiles?.fileTool(s.preview?.call?.function?.name||s.title))
              preview.prepend(action('查看文件变更',()=>openFiles(a.id)));
            show.textContent=t('收起预览');
          }catch(err){if(active(d)&&ticket===renderTicket)preview.append(node('span','error',err.message));}
          finally{show.disabled=false;}
        });
        buttons.append(show);
        detail.append(buttons,preview);
      }else detail.append(buttons);
      const refs=node('div','tl-row tl-links',small(t('来源事件')));
      for(const ref of row.evidence){
        if(!validID(ref.eventId,d.scope.through))continue;
        const http=ref.readWith==='llm_request';
        const go=action((http?t('通信')+' ':'')+'#'+ref.eventId,()=>http?openTransport(ref.eventId):openEvidence(ref.eventId));
        go.dataset.eventId=ref.eventId;refs.append(go);
        if(openKun&&Number.isSafeInteger(ref.workerSequence)&&ref.workerSequence>0){
          refs.append(action('Kun #'+ref.workerSequence,()=>openKun(ref.workerSequence)));
        }
      }
      if(refs.childElementCount===1)refs.append(small(t('未记录')));
      detail.append(refs);
    }
    return {
      setScope,
      reset,
      hide(){visible=false;tip.hidden=true;},
      destroy(){disposed=true;resize.disconnect();if(paintFrame)cancelAnimationFrame(paintFrame);reset();host.replaceChildren();}
    };
  }
  return {mount,project,pack};
})();
