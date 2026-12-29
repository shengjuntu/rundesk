// Read-only projections. A scheduling dependency, a spawn and a wait have
// different semantics. Only the scheduler projection has task execution costs.
window.RunDeskTopology=(()=>{
  'use strict';
  const t=x=>typeof rdText==='function'?rdText(x):x;
  const get=(obj,id)=>obj&&Object.hasOwn(obj,id)?obj[id]:undefined;
  const key=s=>String(s||'').toLowerCase().replace(/[-_]/g,'');
  const ms=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
  const duration=x=>!Number.isFinite(x)?'—':x<1000?x+' ms':+(x/1000).toFixed(3)+' s';
  const pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+'%':'—';
  const state=s=>t(get({completed:'已完成',working:'执行中',running:'运行中',queued:'排队中',failed:'失败',succeeded:'已完成',
    canceled:'已取消',cancelled:'已取消',errored:'出错',unconfirmed:'提交待核对',inputrequired:'等待远程输入',sending:'正在提交',
    pendinginit:'初始化',shutdown:'已关闭',interrupted:'中断'},key(s))||s||'状态未知');
  function clock(row,start,end,created){
    const a=ms(start),b=ms(end),q=ms(created);
    if(Number.isFinite(a)){
      row.start=a;
      if(q<=a){row.created=q;row.wait=a-q;}
      if(b>=a){row.end=b;row.duration=b-a;}
    }
    return row;
  }

  // Half-open time intervals. Process coincident boundaries as one change.
  function concurrency(rows){
    const delta=new Map();
    let sum=0,count=0;
    for(const r of rows){
      if(r.duration==null)continue;
      count++;sum+=r.duration;
      delta.set(r.start,(delta.get(r.start)||0)+1);
      delta.set(r.end,(delta.get(r.end)||0)-1);
    }
    const marks=[...delta.keys()].sort((a,b)=>a-b);
    const span=count?marks.at(-1)-marks[0]:null;
    let parallel=0,active=0,peak=0,prev;
    for(const mark of marks){
      if(active>1)parallel+=mark-prev;
      active+=delta.get(mark);peak=Math.max(peak,active);prev=mark;
    }
    return {count,span,sum,parallel,peak:span?peak:null,efficiency:span?sum/(peak*span):null};
  }

  // Kahn layering. Keep the full join in the inspector but draw its transitive
  // reduction to avoid implying a second, independent path across the graph.
  function layout(nodes,links){
    const byId=new Map(),edges=[];
    let invalid=false;
    for(const n of nodes){
      if(!n.id||byId.has(n.id))invalid=true;
      byId.set(n.id,n);
      Object.assign(n,{parents:[],children:[],level:0});
    }
    for(const [a,b,indirect] of links){
      const u=byId.get(a),v=byId.get(b);
      if(!u||!v||u===v){invalid=true;continue;}
      if(v.parents.includes(u))continue;
      u.children.push(v);v.parents.push(u);edges.push({u,v,indirect});
    }
    const order=nodes.filter(n=>!n.parents.length);
    for(const n of nodes)n.remaining=n.parents.length;
    for(const n of order)for(const child of n.children){
      child.level=Math.max(child.level,n.level+1);
      if(!--child.remaining)order.push(child);
    }
    const cycle=order.length!==nodes.length;
    if(cycle){
      for(const n of nodes)n.level=0;
    }else{
      const prior=new Map();
      for(const n of order){
        const all=new Set();
        for(const p of n.parents){all.add(p);for(const id of prior.get(p))all.add(id);}
        prior.set(n,all);
      }
      for(const e of edges)e.redundant=e.v.parents.some(p=>prior.get(p).has(e.u));
    }
    return {nodes,edges,order,byId,cycle,invalid:invalid||cycle};
  }

  function board(c){
    const agents=new Map((c.agents||[]).map(a=>[a.id,a]));
    const work=c.work||[],links=[],reasons=[];
    let legacy=false;
    const nodes=work.map((w,i)=>{
      const agent=agents.get(w.agent),timing=get(c.taskTimings,w.id);
      const n={id:w.id,index:i+1,name:agent?.name||w.agent||'—',status:w.status,
        remote:!!(agent?.endpoint||w.remoteId),kind:w.agent===c.leader?'负责人':get(c.continuations,w.id)?'补查返回':'委派'};
      const recorded=get(c.dependencies,w.id);
      if(Array.isArray(recorded)){
        for(const p of recorded)links.push([p,w.id,false]);
        if(!recorded.length&&(i>0||w.parent||w.agent!==c.leader))n.unknown=true;
      }else{
        // A pre-capture parent can establish a delegation but not a round
        // barrier. Never assign a sibling continuation to the wrong requester.
        legacy=true;
        const earlier=work.slice(0,i),old=get(c.continuations,w.id);
        if(old){
          const requester=earlier.find(x=>x.id===old&&x.agent===w.agent&&x.returned&&x.parent===w.parent);
          const children=earlier.filter(x=>x.parent===old);
          if(requester&&children.length)for(const x of children)links.push([x.id,w.id,true]);
          else n.unknown=true;
        }else if(w.parent&&!earlier.some(x=>x.agent===w.agent&&x.parent===w.parent&&x.returned)){
          links.push([w.parent,w.id,true]);
        }else if(i>0||w.agent!==c.leader)n.unknown=true;
      }
      if(!n.remote&&timing){
        const terminal=['completed','failed','canceled','cancelled'].includes(w.status);
        clock(n,timing.startedAt,terminal?timing.finishedAt:null,timing.created);
      }
      return n;
    });
    const g=layout(nodes,links),stats=concurrency(nodes);
    if(g.edges.some(e=>e.u.index>=e.v.index))g.invalid=true;
    if(g.invalid)reasons.push('依赖缺失、重复标识或循环，请检查原始记录。');
    if(legacy)reasons.push('旧记录缺少调度依赖，虚线仅表示可追溯的任务关系。');
    else if(nodes.some(n=>n.unknown))reasons.push('部分任务的前置关系未知。');
    if(stats.count!==nodes.length)reasons.push('部分任务缺少有效的本地起止时间。');
    if(g.edges.some(({u,v})=>u.end>v.start))reasons.push('前置任务结束晚于后续任务开始，请核对时钟。');
    // Longest weighted route in the recorded DAG, ignoring waiting time.
    // Forward + backward distances identify all ties, including zero-cost hops.
    if(!reasons.length&&nodes.length){
      let critical=0;
      for(const n of g.order){
        n.finish=n.duration+Math.max(0,...n.parents.map(p=>p.finish));
        critical=Math.max(critical,n.finish);
      }
      for(const n of [...g.order].reverse()){
        n.tail=n.duration+Math.max(0,...n.children.map(p=>p.tail));
        n.slack=critical-n.finish-n.tail+n.duration;
        n.critical=n.slack===0;
      }
      for(const e of g.edges)e.critical=e.u.finish+e.v.tail===critical;
      stats.critical=critical;
    }
    const longest=nodes.filter(n=>n.duration!=null).sort((a,b)=>b.duration-a.duration);
    return {...g,stats,reasons,rows:nodes,longest,scope:c.goal||c.id,kind:'board'};
  }

  function session(model,scope=''){
    const links=[],reasons=[],rows=[],nodes=[];
    const visible=new Map();
    for(const v of model.threads.values()){
      if(nodes.length===128)break;
      const n={id:v.id,index:v.number,name:v.id===model.root?t('主 Agent')+' *':'Agent '+v.number,
        status:v.last?.status,last:v.last?.event,calls:[]};
      visible.set(v.id,n);nodes.push(n);
    }
    let partial=false,unknown=false;
    for(const c of model.calls){
      const s=c.step,tool=key(c.tool);
      const row={id:s.id,index:rows.length+1,event:c.obs[0].event,name:c.name,
        caller:c.caller,status:s.status,isWait:['wait','waitagent'].includes(tool),participants:c.participants};
      if(s.startObserved&&s.endObserved&&!s.issues?.includes('ambiguous_pair'))clock(row,s.start,s.end);
      rows.push(row);
      for(const id of c.participants)visible.get(id)?.calls.push(row);
      if(tool==='spawnagent'){
        if(!c.caller||!c.targets.length)unknown=true;
        for(const target of c.targets){
          if(visible.has(c.caller)&&visible.has(target))links.push([c.caller,target,c.contextual]);
        }
      }
      if(c.obs.some(o=>o.partial)||s.evidenceTruncated)partial=true;
    }
    const g=layout(nodes,links),stats=concurrency(rows);
    if(visible.size<model.threads.size)reasons.push('仅绘制前 128 个线程。');
    if(g.invalid)reasons.push('线程关系存在冲突，无法计算委派深度。');
    if(unknown||partial)reasons.push('部分调用的线程信息不完整。');
    if(!g.invalid&&g.edges.length&&visible.size===model.threads.size)stats.depth=Math.max(...nodes.map(n=>n.level));
    const longest=rows.filter(r=>r.isWait&&r.duration!=null).sort((a,b)=>b.duration-a.duration);
    return {...g,stats,reasons,rows,longest,scope,root:model.root,kind:'session'};
  }


  const el=(tag,cls,...kids)=>{
    const x=document.createElement(tag);x.className=cls;
    for(const k of kids)if(k!=null)x.append(k);
    return x;
  };
  const div=(cls,...kids)=>el('div',cls,...kids);
  const btn=(label,fn,cls='')=>{
    const b=el('button',cls,label);b.type='button';b.onclick=fn;return b;
  };
  const txt=(label,cls='')=>el('span',cls,label);
  const bold=(s)=>el('strong','',s);
  const pressed=(b,active)=>b.setAttribute('aria-pressed',String(active));
  const svg=(tag,attrs)=>{
    const x=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);
    return x;
  };
  const mark=()=>{
    const s=svg('svg',{viewBox:'0 0 24 24',width:23,height:23,fill:'none',stroke:'currentColor','stroke-width':1.6,'aria-hidden':true});
    s.append(svg('path',{d:'M7 12h3q2 0 2-2V7q0-2 2-2h3M10 12q2 0 2 2v3q0 2 2 2h3'}));
    for(const [cx,cy] of [[4,12],[20,5],[20,19]])s.append(svg('circle',{cx,cy,r:2.7}));
    return s;
  };
  const status=n=>txt(state(n.status),'rtg-state '+(['errored','failed','canceled','unconfirmed','interrupted'].includes(n.status)?'rtg-bad':
    ['completed','succeeded'].includes(n.status)?'rtg-ok':''));
  const num=n=>'#'+n.index;
  const title=n=>num(n)+' '+n.name;
  const pair=(a,b)=>div('rtg-pair',txt(t(a)),bold(b));
  const px=n=>n+'px';

  function drawGraph(g,select){
    const layers=[];
    for(const n of g.nodes)(layers[n.level]??=[]).push(n);
    const W=138,H=90,dx=180,dy=122,margin=22;
    const height=Math.max(322,Math.max(1,...layers.map(x=>x.length))*dy+52);
    const width=Math.max(1,layers.length)*dx-(dx-W)+2*margin;
    const stage=div('rtg-stage'),paper=div('rtg-paper',stage),cards=new Map();
    const pos=new Map(),session=g.kind==='session';
    Object.assign(stage.style,{width:px(width),height:px(height)});
    for(const [i,layer] of layers.entries()){
      for(const [j,n] of layer.entries()){
        const x=margin+i*dx,y=(height-H)/2+(j-(layer.length-1)/2)*dy;
        const b=btn('',()=>select(n),'rtg-node'+(n.critical?' rtg-critical':''));
        b.title=title(n)+' · '+n.id;
        const detail=session?n.calls.length+' '+t('次调用'):duration(n.duration);
        const kind=session?(n.last?'#'+n.last:t('暂无回报')):n.unknown?t('关系未知'):t(n.kind);
        b.append(div('rtg-row',txt(num(n),'rtg-number'),status(n)),bold(n.name),
          div('rtg-row',txt(kind),txt(detail,'rtg-time')));
        Object.assign(b.style,{left:px(x),top:px(y),width:px(W),height:px(H)});
        b.dataset.index=n.index;
        pos.set(n,{x,y:y+H/2});cards.set(n,b);
      }
    }
    const art=svg('svg',{width,height,'aria-hidden':true});
    const links=g.cycle?[]:g.edges.filter(e=>session||!e.redundant).sort((a,b)=>Number(!!a.critical)-Number(!!b.critical));
    // Long edges use the outer gutters so they never pass through a card.
    for(const [i,e] of links.entries()){
      const a=pos.get(e.u),b=pos.get(e.v),x=a.x+W,X=b.x-7;
      const rail=12+(i%4)*5,r=a.y+b.y<=height?rail:height-rail;
      const via=e.v.level>e.u.level+1;
      const y=a.y+(via?0:Math.sign(b.y-a.y)*17);
      const Y=b.y+Math.sign((via?r:a.y)-b.y)*19;
      const d=e.v.level===e.u.level+1?'M'+x+' '+y+' C'+(x+24)+' '+y+' '+(X-24)+' '+Y+' '+X+' '+Y:
        'M'+x+' '+y+' H'+(x+16)+' V'+r+' H'+(X-11)+' V'+Y+' H'+X;
      const color=e.critical?'#c06219':'#849ba9';
      art.append(svg('path',{d,fill:'none',stroke:color,'stroke-width':e.critical?2.5:1.6,'stroke-linejoin':'round',
        'stroke-dasharray':e.indirect?'5 4':'none',class:'rtg-edge'}),svg('path',{d:'M'+X+' '+(Y-4)+'l7 4-7 4z',fill:color}));
    }
    stage.append(art,...cards.values());
    if(!cards.size)stage.append(div('rtg-empty',t('没有可显示的线程标识。')));
    return {stage,paper,width,height,cards};
  }

  function waterfall(g,sort,select){
    const rows=[...g.rows],session=g.kind==='session';
    const timed=rows.filter(n=>n.duration!=null);
    let lo=Infinity,hi=-Infinity;
    for(const n of timed){lo=Math.min(lo,n.created??n.start);hi=Math.max(hi,n.end);}
    const span=hi-lo;
    if(sort==='wait')rows.sort((a,b)=>(b.wait??-1)-(a.wait??-1));
    else if(sort==='cost')rows.sort((a,b)=>(b.duration??-1)-(a.duration??-1));
    else rows.sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
    const list=div('rtg-list');
    const bar=(start,end,cls)=>{
      const x=txt('',cls);
      x.style.left=100*(start-lo)/(span||1)+'%';x.style.width=100*(end-start)/(span||1)+'%';return x;
    };
    list.append(div('rtg-line rtg-axis',txt(t(session?'协作调用':'任务')),div('rtg-row',txt('0'),txt(duration(span))),txt(t('耗时'))));
    for(const n of rows){
      const b=btn('',()=>select(n),'rtg-line'),lane=div('rtg-track');
      if(n.duration!=null){
        if(n.wait)lane.append(bar(n.created,n.start,'rtg-queued'));
        lane.append(bar(n.start,n.end,n.critical?'rtg-path':'rtg-cost'));
        b.title=t('执行')+' '+duration(n.duration)+(n.wait!=null?' · '+t('排队')+' '+duration(n.wait):'');
      }
      const label=session?'#'+n.event+' '+n.name:title(n);
      b.append(txt(label),lane,bold(duration(n.duration)));
      b.dataset.index=n.index;list.append(b);
    }
    return list;
  }


  function open(g,{onSelect,sample=false}={}){
    const session=g.kind==='session',stats=g.stats;
    const dialog=el('dialog','rtg'),label=t(session?'线程拓扑':'执行拓扑');
    const close=()=>{if(dialog.open)dialog.close();dialog.remove();};
    const back=n=>{close();onSelect?.(n.id,n.event);};
    dialog.setAttribute('aria-label',label);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    const heading=div('rtg-heading',div('rtg-brand',mark()),div('rtg-titles',el('h2','',label),div('rtg-sub',g.scope||t('当前快照'))),
      txt(sample?t('模拟数据'):t('只读快照'),'rtg-tag'),btn('×',close,'rtg-close'));
    heading.lastChild.setAttribute('aria-label',t('关闭'));
    const strip=div('rtg-stats');
    const metric=(name,value,note,accent='')=>strip.append(div('rtg-metric '+accent,txt(t(name)),bold(value),txt(note)));
    const covered=stats.count+' / '+g.rows.length+' '+t(session?'次调用有计时':'项任务有计时');
    const best=g.longest[0];
    if(session){
      metric('可见线程',String(g.nodes.length),g.rows.length+' '+t('次调用'));
      metric('委派深度',stats.depth??'—',t('按委派边数计算'));
      metric('最长等待',duration(best?.duration),best?'#'+best.event+' '+best.name:t('未见完整等待'),'rtg-em');
      metric('调用并发峰值',stats.peak??'—',covered);
    }else{
      metric('执行跨度',duration(stats.span),covered);
      metric('关键路径',duration(stats.critical),stats.critical!=null?g.nodes.filter(n=>n.critical).length+' '+t('项关键任务'):t('记录不足'),'rtg-em');
      metric('峰值并发',stats.peak??'—',t('重叠时长')+' '+duration(stats.count?stats.parallel:null));
      metric('并行效率',pct(stats.efficiency),t('累计执行')+' '+duration(stats.count?stats.sum:null));
    }
    const graphBtn=btn(t(session?'委派图':'依赖图'),()=>mode(false)),timeBtn=btn(t('耗时分布'),()=>mode(true));
    const top=div('rtg-tools',div('rtg-switch',graphBtn,timeBtn)),zoom=div('rtg-zoom'),order=el('select','rtg-order');
    order.setAttribute('aria-label',t('排序'));
    for(const [k,v] of [['start','按开始时间'],['cost','执行最长'],['wait','排队最长']]){
      if(session&&k==='wait')continue;
      const option=el('option','',t(v));option.value=k;order.append(option);
    }
    const view=div('rtg-view'),legend=div('rtg-legend'),detail=div('rtg-detail'),list=div('rtg-rank');
    const body=div('rtg-body',div('rtg-work',top,view,legend),div('rtg-side',detail,list));
    const help=el('details','rtg-help',el('summary','',t('如何读图与计算耗时')));
    for(const s of session?[
      '实线来自明确的委派，虚线的发起方来自事件上下文。主 Agent * 由唯一委派根推定。',
      '等待和消息可在节点的关联调用中查看。调用耗时只覆盖有起止证据的调用，无法推断子线程运行时长或任务关键路径。'
    ]:[
      '关键路径是按任务执行耗时加权的最长依赖链。并列路径同时高亮，排队、调度间隔和人工停顿不计入路径。',
      '时差表示在依赖不变时，单个任务可以额外耗用而不延长最长路径的时间。图中省略可由其他路径传递的依赖，详情保留全部前置。',
      '执行跨度从最早开始到最晚结束。重叠时长统计至少两项任务同时执行的区间。并行效率为累计执行耗时除以执行跨度和峰值并发的乘积。',
      '仅统计有本地队列起止时间的已结束任务，包含失败任务。并行效率反映已测区间的峰值利用率，无法代表硬件利用率或加速比。'
    ])help.append(div('',t(s)));
    const note=session?t('仅统计调用耗时，无法推算子线程实际运行时间。'):stats.count<g.rows.length?t('并行指标仅覆盖有计时的任务。'):'';
    dialog.append(heading,strip);
    if(note||g.reasons.length)dialog.append(div('rtg-note'+(g.reasons.length?' rtg-alert':''),[...g.reasons.map(t),note].join(' ')));
    dialog.append(body,help);
    let current=null,table=false,scale=1,auto=true;
    const {paper,stage,width,height,cards}=drawGraph(g,n=>choose(n,false));
    function describe(n){
      detail.replaceChildren();
      if(!n){detail.append(txt(t('没有可显示的线程标识。')));return;}
      const id=div('rtg-id',n.id);id.title=n.id;
      detail.append(div('rtg-row',txt(t(session?'所选线程':'所选任务'),'rtg-caption'),status(n)),bold(title(n)),id);
      if(!session){
        const times=div('rtg-values',pair('执行耗时',duration(n.duration)),pair('排队耗时',duration(n.wait)),pair('时差',duration(n.slack)));
        detail.append(times);
        if(n.remote)detail.append(div('rtg-sub',t('远程任务没有本地执行计时。')));
        if(n.duration!=null){
          const crossDay=Math.floor(n.start/86400000)!==Math.floor(n.end/86400000);
          const stamp=ts=>new Date(ts).toISOString().slice(crossDay?0:11,23).replace('T',' ');
          const range=div('rtg-range',stamp(n.start)+' – '+stamp(n.end)+' UTC');
          range.title=new Date(n.start).toISOString()+' → '+new Date(n.end).toISOString();
          detail.append(range);
        }
      }
      for(const [label,neighbors] of [[session?'发起方':'前置任务',n.parents],[session?'委派给':'后续任务',n.children]]){
        if(!neighbors.length)continue;
        const rel=div('rtg-rel',txt(t(label)));
        for(const v of neighbors){
          const b=btn(num(v),()=>choose(v));b.title=title(v);rel.append(b);
        }
        detail.append(rel);
      }
      if(session){
        const calls=div('rtg-calls');
        for(const c of n.calls){
          const b=btn('',()=>back(c),'rtg-jump');
          b.append(txt('#'+c.event+' '+c.name),txt(duration(c.duration)+' ↗'));calls.append(b);
        }
        detail.append(div('rtg-caption',t('关联调用')+' · '+n.calls.length),calls);
      }else if(onSelect)detail.append(btn(t('定位到委派树')+' ↗',()=>back(n),'rtg-locate'));
    }
    function choose(n,scroll=true){
      current=n;
      for(const [v,b] of cards)pressed(b,n===v);
      for(const b of view.querySelectorAll('button.rtg-line'))pressed(b,!session&&+b.dataset.index===n?.index);
      describe(n);
      const target=table?(!session&&n?view.querySelector('[data-index="'+n.index+'"]'):null):cards.get(n);
      if(scroll&&target){
        const a=target.getBoundingClientRect(),v=view.getBoundingClientRect();
        view.scrollLeft+=a.left-v.left+(a.width-v.width)/2;
        view.scrollTop+=a.top-v.top+(a.height-v.height)/2;
      }
    }
    function ranking(queue=false){
      const ranked=queue?g.nodes.filter(n=>n.wait!=null).sort((a,b)=>b.wait-a.wait):g.longest;
      const h=div('rtg-row',bold(t(session?'等待最长':queue?'排队最长':'执行最长')));
      if(!session)h.append(btn(t(queue?'看执行':'看排队'),()=>ranking(!queue),'rtg-toggle'));
      list.replaceChildren(h);
      for(const n of ranked.slice(0,5)){
        const b=btn('',()=>session?back(n):choose(n),'rtg-jump');
        b.append(txt(session?'#'+n.event+' '+n.name:title(n)),bold(duration(queue?n.wait:n.duration)+(session?' ↗':'')));
        list.append(b);
      }
      if(!ranked.length)list.append(div('rtg-sub',t('暂无完整计时')));
    }
    function resize(){
      if(table||!dialog.open)return;
      if(auto)scale=Math.max(.78,Math.min(1,view.clientWidth/width,view.clientHeight/height));
      stage.style.transform='scale('+scale+')';
      paper.style.width=px(Math.ceil(width*scale));paper.style.height=px(Math.ceil(height*scale));
      zoom.children[1].textContent=Math.round(scale*100)+'%';
    }
    const adjust=by=>{auto=!by;scale=Math.max(.5,Math.min(1.6,scale+by));resize();choose(current);};
    for(const [label,by,desc] of [['−',-.12,'缩小'],['100%',0,'适应宽度'],['+',.12,'放大']]){
      const b=btn(label,()=>adjust(by));b.title=t(desc);b.setAttribute('aria-label',b.title);zoom.append(b);
    }
    function mode(timeline){
      table=timeline;pressed(graphBtn,!table);pressed(timeBtn,table);
      top.replaceChildren(top.firstChild,table?order:zoom);
      view.classList.toggle('rtg-bars',table);
      view.replaceChildren(table?waterfall(g,order.value,n=>session?back(n):choose(n,false)):paper);
      view.scrollTop=view.scrollLeft=0;
      const item=(s,cls)=>txt(t(s),'rtg-key '+cls);
      legend.replaceChildren(item(table?'执行':session?'委派':'依赖',''));
      if(!session&&stats.critical!=null)legend.append(item('关键路径','rtg-gold'));
      if(!session&&table)legend.append(item('排队','rtg-grey'));
      if(!table&&g.edges.some(e=>e.indirect))legend.append(item(session?'上下文推定':'历史关系','rtg-dash'));
      legend.append(txt(t(table&&session?'点选调用返回原记录':table?'共用时间轴，按实际起止绘制':'点选节点查看详情')));
      resize();choose(current,false);
    }
    order.onchange=()=>mode(true);
    document.body.append(dialog);dialog.showModal();
    let lastWidth=0;
    const observer=new ResizeObserver(()=>{
      resize();
      if(!table&&lastWidth!==view.clientWidth){
        lastWidth=view.clientWidth;choose(current);
      }
    });
    observer.observe(view);
    dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
    current=(session?g.byId.get(g.root):g.longest.find(n=>n.critical)||best)||g.nodes[0];
    ranking();mode(false);choose(current);
    return close;
  }
  return {board,session,open};
})();
