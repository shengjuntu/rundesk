// Real browser, local assets, deterministic DebugService responses. No service or worker.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const web=path.resolve(__dirname,'../internal/web');
const shots=process.env.UI_SCREENSHOT_DIR;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1040}}),errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',err=>errors.push(err.message));
  await p.route('http://rd.test/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><body></body></html>'}));
  await p.goto('http://rd.test/');
  for(const name of ['style','product','kun','debug-trace','trace-reader','trace-timeline','trace-files'])
    await p.addStyleTag({content:fs.readFileSync(path.join(web,name+'.css'),'utf8')});
  await p.evaluate(()=>{
   window.rdText=x=>x;window.errors=[];window.requests=[];window.toast=s=>errors.push(s);
   window.safe=async fn=>{try{return await fn();}catch(e){errors.push(e.message);}};
   window.el=(tag,attrs={},...children)=>{
    const node=document.createElement(tag);
    for(const [k,v] of Object.entries(attrs)){
     if(k.startsWith('on'))node.addEventListener(k.slice(2),v);
     else if(v!=null&&v!==false)node.setAttribute(k,v===true?'':v);
    }
    for(const v of children.flat())if(v!=null)node.append(v instanceof Node?v:document.createTextNode(String(v)));
    return node;
   };
   window.button=(text,fn,cls='')=>el('button',{class:cls,type:'button',onclick:()=>safe(fn)},text);
   window.state={session:{id:'s',title:'执行诊断 · 示例任务',runtimeKind:'kun',observeHTTP:false},sessions:[]};
   const stamp=ms=>new Date(1794120000000+ms).toISOString();
   const base={schemaVersion:1,sessionId:'s',snapshotThrough:1000};
   const setup=(kind,id,method,start,end,step,extra={})=>{
    const point=start===end;
    const i={id:'step-'+id,sessionId:'s',runId:'alpha',kind,type:method,clock:'kun_worker',source:'kun_sdk',status:'completed',
     start:stamp(start),end:end==null?undefined:stamp(end),point,startObserved:true,endObserved:end!=null,
     durationMs:end==null||point?undefined:end-start,native:{step,purpose:kind==='model'?'act':''},
     evidence:[{eventId:id,workerSequence:id+5,readWith:'event'}],...extra};
    if(!point&&end!=null)i.evidence.push({eventId:id+1,workerSequence:id+6,readWith:'event'});
    return i;
   };
   const rows=[
    setup('model',10,'modelCall',0,5010,1),
    setup('tool',20,'toolCall',5012,13100,1),
    setup('tool',25,'toolCall',6400,12100,1),
    setup('mcp',30,'mcpExchange',8020,12100,1),
    setup('model',40,'modelCall',13110,27096,2),
    setup('tool',50,'toolCall',27100,30500,2,{status:'failed',issues:['failed']}),
    setup('model',60,'modelCall',31000,60000,3),
    setup('model',70,'modelCall',60900,null,4,{issues:['missing_end'],missing:['end'],status:'unknown'}),
    setup('run',80,'kun/run.finished',120900,120900,4,{status:'failed'}),
    setup('transport',90,'http',900,5080,0,{native:{},source:'observeproxy',clock:'host_transport',
     transport:{complete:true,statusCode:200,method:'POST'},evidence:[{eventId:90,readWith:'llm_request'}]}),
   ];
   const obs=[...[10,11,20,21,30,31,40,41,50,51,60,61,70,80]].map((id,i)=>({
    eventId:id,runId:'alpha',clock:'kun_worker',sessionId:'s',kind:'event',native:{workerSequence:id+5},
    method:id===80?'kun/run.finished':id===70?'kun/model.started':'kun/tool.completed',
    time:stamp([0,5010,5012,6000,8020,12100,13110,27096,27100,30500,31000,60000,60900,120900][i])
   }));
   window.dataset={rows,obs,through:1000,wall:121072,allowMany:false};
   window.api=async(url,opt={})=>{
    const u=new URL(url,location.origin),q=u.searchParams,k=q.get('kind'),id=q.get('runId'),after=Number(q.get('after')||0),off=Number(q.get('offset')||0);
    requests.push({url,method:opt.method||'GET'});
    if(u.pathname==='/sessions/s')return state.session;
    if(u.pathname.endsWith('/capabilities'))return {backend:state.session.runtimeKind,queries:{}};
    if(u.pathname.endsWith('/kun/state'))return {runId:'beta',status:'paused',revision:7,phase:'before_model',step:1,actions:{},modules:{},budget:{}};
    if(u.pathname.includes('/kun/snapshots/'))return {state:{runId:'alpha',revision:6,status:'failed',messages:[],modules:{}}};
    if(u.pathname.endsWith('/events'))return [{id:70,method:'kun/model.started',data:{runId:'alpha',sequence:75,revision:6,data:{step:4,purpose:'act'}}}];
    const limit=Number(q.get('limit'));
    const snapshotThrough=dataset.through;
    const meta={...base,snapshotThrough};
    if(k==='events')return {data:{through:snapshotThrough}};
    if(k==='runs')return {data:{runs:[{id:'alpha',status:'failed',question:'检查构建日志并定位失败步骤'},{id:'beta',status:'running',question:'继续检查'}],total:2,nextOffset:2,hasMore:false}};
    if(k==='transcript')return {data:{...meta,entries:[],offset:0,nextOffset:0,total:0,hasMore:false}};
    if(k==='statistics')return {data:{...meta,steps:9,attentionSteps:3,withoutCompleteDuration:1,timing:{runs:[{clock:'host_journal',runId:'alpha',status:'failed',complete:true,durationMs:dataset.wall,startMethod:'run/input'}]}}};
    if(k==='activity'){
     if(window.hold&&id==='beta')await new Promise(r=>window.release=r);
     let all=id==='alpha'&&snapshotThrough?dataset.rows:[];
     if(dataset.allowMany)all=Array.from({length:801},(_,i)=>({...dataset.rows[0],id:'batch-'+i}));
     const stop=Math.min(all.length,off+(dataset.allowMany?limit:Math.min(4,limit)));
     return {data:{...meta,snapshotThrough:window.mismatch?123:snapshotThrough,activity:all.slice(off,stop),offset:off,nextOffset:stop,total:all.length,hasMore:stop<all.length}};
    }
    if(k==='observations'){
     const all=id==='alpha'&&snapshotThrough?dataset.obs.filter(o=>o.eventId>after):[];
     const part=all.slice(0,Math.min(6,limit));
     return {data:{...meta,observations:part,hasMore:part.length<all.length,nextAfter:part.at(-1)?.eventId??after}};
    }
    const step={id:q.get('stepId')||'step-60',runId:'alpha',type:'modelCall',status:'completed',title:'请求及响应',eventIds:[60,61],issues:[],durationMs:29000,preview:{value:'<img src=x onerror=alert(1)>'}};
    if(k==='steps')return {data:{steps:[step],hasMore:false,total:1,nextOffset:1}};
    if(k==='step')return {data:step};
    if(k==='event')return {data:{text:'evidence-'+q.get('eventId'),nextOffset:12,totalCharacters:12,hasMore:false}};
    if(k==='llm_requests')return {data:{requests:[],hasMore:false,total:0,nextOffset:0}};
    if(k==='llm_request')return {data:{eventId:90,method:'POST',url:'https://test.invalid/',request:{headers:{}},response:{headers:{}},section:'metadata',complete:true,text:'{}',bodyBase64:'e30=',totalBytes:2,nextOffset:2}};
    throw Error('unexpected '+url);
   };
  });
  const html=fs.readFileSync(path.join(web,'index.html'),'utf8');
  for(const file of ['kun-debug.js','kun-inspect.js','kun-panels.js','kun.js','trace-reader.js','trace-timeline.js','trace-files.js','debug-trace.js']){
   assert(html.includes('src="/'+file+'"'));
   await p.addScriptTag({content:fs.readFileSync(path.join(web,file),'utf8')});
  }
  const tab=key=>p.locator('.debug-workbench-tabs [data-panel="'+key+'"]').click();
  const shot=async name=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.locator('#debug-inspector').screenshot({path:path.join(shots,name+'.png')});}};
  const open=()=>p.evaluate(()=>{RunDeskDebug.open(state.session,{runId:'alpha'});});
  const read=selector=>p.locator(selector).innerText();
  const exists=selector=>p.locator(selector).first().waitFor();
  const pickRun=key=>p.locator('.debug-scope select').selectOption(key);
  await open();await exists('#debug-inspector[data-through="1000"]');await p.locator('.debug-scope option[value="alpha"]').waitFor({state:'attached'});
  assert.equal(await p.evaluate(()=>requests.some(r=>r.url.includes('kind=activity'))),false);
  await tab('timeline');await exists('.tl-amount');
  assert.equal(await read('.tl-amount'),'未知');
  assert((await read('.tl-total')).includes('121.072'));
  assert.equal(await p.locator('.tl-lane-tool').count(),2);
  assert((await read('.tl-wait')).includes('60 s'));
  assert.equal(await p.evaluate(()=>requests.some(r=>r.url.includes('kind=event&')||r.url.includes('kind=step&'))),false);
  await shot('timeline');
  await p.locator('.tl-wait').click();
  assert((await read('.tl-detail')).includes('kun/run.finished'));
  await p.locator('.tl-links [data-event-id="80"]').click();
  await exists('.trace-raw-event pre');assert((await read('.trace-raw-event')).includes('evidence-80'));
  await tab('timeline');await p.locator('.tl-slow').click();
  assert.equal(await read('.tl-amount'),'29 s');
  await p.getByRole('button',{name:'参数与结果',exact:true}).click();
  assert((await read('.tl-preview')).includes('<img'));assert.equal(await p.locator('.tl-preview img').count(),0);
  await p.getByRole('button',{name:'检查步骤',exact:true}).click();
  await exists('.debug-step-detail h3');assert((await read('.debug-step-detail')).includes('step-60'));
  await tab('timeline');await p.getByRole('button',{name:'放大此处',exact:true}).click();
  assert(await p.locator('.tl-nav input').isEnabled());await p.getByRole('button',{name:'全程',exact:true}).click();
  await p.locator('.tl-lane-tool .tl-mark').first().click();assert((await read('.tl-name,.tl-detail h4')).includes('工具'));
  await p.locator('.tl-clocks button').last().click();await p.locator('.tl-links [data-event-id="90"]').click();
  await exists('.debug-http-detail');assert(await p.evaluate(()=>requests.some(r=>r.url.includes('kind=llm_request&')&&r.url.includes('eventId=90'))));
  await tab('timeline');await p.locator('.tl-clocks button').first().click();await p.locator('.tl-wait').click();
  await p.getByRole('button',{name:'Kun #75',exact:true}).click();
  await exists('.kun-call-evidence');assert((await read('#kun-devtools')).includes('固定快照 #75'));
  const kunTab=async key=>{
   await p.locator('#kun-devtools .tabs [data-panel="'+key+'"]').click();
   await exists('#kun-devtools[data-panel="'+key+'"]');
  };
  for(const key of ['elements','performance','application','layers','console','sources'])await kunTab(key);
  const resume=p.locator('#kun-devtools').getByRole('button',{name:'继续',exact:true});
  assert(await resume.isDisabled(),'historical run must be read only');
  await pickRun('');await exists('.kun-call-evidence');await kunTab('sources');
  assert(await resume.isDisabled(),'a snapshot of a different run must be read only even in the all-runs view');
  await pickRun('beta');await exists('#kun-devtools .tabs');await kunTab('sources');
  assert(await resume.isEnabled(),'current paused run can resume');
  await pickRun('alpha');await exists('.kun-call-evidence');
  await p.setViewportSize({width:390,height:900});await kunTab('network');
  if(shots)await shot('kun-mobile');
  assert(await p.locator('#debug-inspector').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'mobile Kun overflow');
  await p.setViewportSize({width:1440,height:1040});

  assert.equal(await p.locator('dialog[open]').count(),1);
  await tab('timeline');
  for(const width of [1024,390,320]){
   await p.setViewportSize({width,height:900});await p.locator('.tl-wait').click();
   assert(await p.locator('#debug-inspector').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'width '+width);
   if(width===390)await shot('timeline-mobile');
  }
  await p.evaluate(()=>window.hold=true);await pickRun('beta');await p.waitForFunction(()=>window.release!==undefined);
  await pickRun('alpha');await exists('.tl-amount');await p.evaluate(()=>window.release());
  assert((await read('.tl-issues')).includes('3 / 9'));
  const check=await p.evaluate(()=>requests);
  assert(check.every(r=>r.method==='GET'));
  assert(check.filter(r=>/kind=(activity|observations|step|event&|statistics)/.test(r.url)).every(r=>r.url.includes('through=1000')));
  await p.evaluate(()=>{window.mismatch=true;window.hold=false;});await pickRun('beta');
  await exists('.tl-status .error');assert.equal(await p.locator('.tl-mark').count(),0);
  await p.evaluate(()=>{window.mismatch=false;dataset.allowMany=true;});await pickRun('alpha');
  await exists('.tl-status .tl-warning');assert((await read('.tl-status')).includes('800 / 801'));
  await p.locator('.tl-status button').click();await p.waitForFunction(()=>document.querySelector('.tl-issues')?.innerText.includes('801'));
  await p.evaluate(()=>{dataset.allowMany=false;dataset.through=0;});
  await p.getByRole('button',{name:'读取最新记录',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.tl-status')?.textContent.includes('没有可展示'));
  assert(await p.evaluate(()=>requests.some(r=>r.url.includes('kind=activity')&&r.url.includes('through=0'))));
  await p.evaluate(()=>RunDeskDebug.close());await p.locator('#debug-inspector').waitFor({state:'detached'});
  await p.setViewportSize({width:1240,height:1000});
  await p.evaluate(()=>{
   dataset.through=111;
   dataset.rows=[{...dataset.rows[0],source:'codex_app_server',clock:'host_journal',type:'commandExecution',kind:'tool',
    native:{itemId:'cmd-99'},evidence:[{eventId:10,readWith:'event'},{eventId:11,readWith:'event'}]}];
   dataset.obs=dataset.obs.slice(0,2).map(o=>({...o,clock:'host_journal',native:{},method:'item/completed'}));
   state.session.runtimeKind='codex';
   RunDeskDebug.open(state.session);
  });
  await exists('#debug-inspector[data-through="111"]');await tab('timeline');await exists('.tl-runs button');
  assert.equal(await p.locator('.tl-runs button').count(),2);
  await p.locator('.tl-runs button').filter({hasText:'检查构建'}).click();await exists('.tl-amount');
  assert.equal(await p.locator('.debug-scope select').inputValue(),'alpha');
  assert((await read('.tl-detail')).includes('cmd-99'));assert((await read('.tl-clocks')).includes('宿主日志'));
  assert.equal(await p.locator('.debug-workbench-tabs [data-panel=kun]').count(),0);
  assert.equal(await p.locator('.tl-links [data-event-id]').count(),2);
  await tab('trace');await p.locator('.trace-run').first().click();await tab('timeline');await exists('.tl-runs button');
  assert.equal(await p.locator('.tl-mark').count(),0);
  await p.evaluate(()=>RunDeskDebug.close());await p.locator('#debug-inspector').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);assert.deepEqual(await p.evaluate(()=>window.errors),[]);
  console.log('PASS timeline browser: lazy paging, separate clocks, evidence, preview, Kun, HTTP, zoom, overlap, mobile, stale pages, mismatch, partial coverage, cutoff zero, Codex and multi-run selection.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
