'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../internal/web'),shots=process.env.UI_SCREENSHOT_DIR;
const c={id:'first',leader:'lead',goal:'核对周报数据与图表口径',rounds:1,maxRounds:8,mode:'hybrid',status:'running',board:{},entries:[],
 agents:[{id:'lead',name:'周报负责人'},{id:'data',name:'数据研究'},{id:'chart',name:'图表复核'},{id:'source',name:'来源核对'}],
 work:[
  {id:'root',agent:'lead',status:'completed',handled:true,result:'核对两项指标。',taskId:'local'},
  {id:'a',agent:'data',parent:'root',status:'completed',returned:true,handled:true,result:'需要进一步核对原表。',taskId:'local-a'},
  {id:'b',agent:'chart',parent:'root',status:'working',remoteId:'remote-chart'},
  {id:'check',agent:'source',parent:'a',status:'completed',handled:true,result:'<img src=x onerror=alert(1)>'},
  {id:'return',agent:'data',parent:'root',status:'working',prompt:'核对来源后继续计算。',taskId:'local-return'},
  {id:'other',agent:'source',parent:'root',status:'unconfirmed',error:'远程接收状态待核对。'}
 ],continuations:{return:'a'}};
const second={...c,id:'second',goal:'历史协作',status:'completed',work:[
 {id:'root',agent:'lead',status:'completed'},{id:'orphan',agent:'data',parent:'missing',status:'completed'},
 {id:'a',agent:'data',parent:'root',returned:true,status:'completed'},{id:'old',agent:'data',parent:'root',status:'completed'}
],continuations:undefined};
c.historyTruncated=true;
c.history=[
 {at:'t1',rounds:1,status:'running',changes:{root:{status:'working'}}},
 {at:'t2',rounds:1,status:'running',changes:{root:{status:'completed',handled:true},a:{status:'working'},b:{status:'working'}}},
 {at:'t3',rounds:1,status:'running',changes:{a:{status:'completed',handled:true},check:{status:'working'}}},
 {at:'t4',rounds:1,status:'running',changes:{a:{status:'completed',handled:true,returned:true},check:{status:'completed',handled:true},return:{status:'working'},other:{status:'unconfirmed'}}}
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:910}}),errors=[],requests=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url()),name=url.pathname.slice(1);
    requests.push(r.request().method()+' '+name);
    if(['collaboration.js','collaboration.html','collaboration.css','trace-playback.js','trace-playback.css','trace-topology.js','trace-topology.css','i18n.js'].includes(name))return r.fulfill({path:path.join(web,name)});
    if(name==='api/v1/collaborations')return r.fulfill({json:[c,second]});
    if(name==='api/v1/tasks/local-return')return r.fulfill({json:{sessionId:'local-session'}});
    if(!name)return r.fulfill({contentType:'text/html',body:'<p>Session</p>'});
    return r.abort();
  });
  const get=sel=>p.locator(sel),pick=id=>get('[data-work="'+id+'"]').click();
  const shot=async n=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,n+'.png')});}};
  await p.goto('http://rundesk.test/collaboration.html');
  await get('.cw-node').first().waitFor();
  assert.equal(await get('.cw-node').count(),6);
  assert.match(await get('.cw-top').innerText(),/执行中 2/);
  assert.equal(await get('.cw-node[aria-pressed=true]').getAttribute('data-work'),'other');
  await get('.cw-topology').click();
  assert.equal(await get('.rtg-node').count(),6);
  assert.match(await get('.rtg-note').innerText(),/旧记录/);
  await get('.rtg-node[data-index="2"]').click();
  await get('.rtg-locate').click();
  assert.equal(await get('.cw-node[aria-pressed=true]').getAttribute('data-work'),'a');
  await pick('a');
  assert.match(await get('.cw-detail').innerText(),/补查结果已交回请求方/);
  assert.equal(await get('[data-work=a] + ul > li > .cw-node').count(),2);
  assert.match(await get('[data-work=return]').innerText(),/补查返回/);
  assert.doesNotMatch(await get('.cw-rel').first().innerText(),/undefined/);
  assert.match(await get('.cw-rel').first().innerText(),/来源核对/);
  await shot('agent-board');
  const replay=sel=>get('.cw-replay '+sel);
  await get('.cw-launch').click();
  assert.equal(await replay('.cw-node').count(),1);
  assert.match(await get('.cw-replay').innerText(),/已合并到首帧/);
  await replay('.rp-next').click();
  assert.equal(await replay('.cw-node').count(),3);
  assert.match(await replay('.cw-top').innerText(),/执行中 2/);
  await replay('.rp-next').click();
  assert.doesNotMatch(await replay('.cw-panel').innerText(),/补查返回|已交回|remote-chart|查看会话/);
  await replay('.rp-last').click();await replay('[data-work=other]').click();
  assert.match(await replay('.cw-tree').innerText(),/补查返回/);
  assert.doesNotMatch(await replay('.cw-detail').innerText(),/核对远程任务|等待远程接收|查看会话/);
  await replay('[data-work=a]').click();await shot('board-history');
  await replay('.rp-previous').click();
  assert.equal(await replay('[data-work=return]').count(),0);
  assert.doesNotMatch(await replay('.cw-tree').innerText(),/补查返回/);
  await replay('.rp-exit').click();await get('.cw-replay').waitFor({state:'detached'});
  assert.equal(await get('.cw-node[aria-pressed=true]').getAttribute('data-work'),'a');
  await pick('check');assert.match(await get('.cw-detail pre').innerText(),/<img/);assert.equal(await get('img').count(),0);
  await pick('b');assert.match(await get('.cw-detail').innerText(),/remote-chart/);
  await get('.cw-issue').click();assert.match(await get('.cw-detail').innerText(),/核对远程任务/);
  await get('#runs button').last().click();await get('[data-work=old]').waitFor();
  assert.match(await get('[data-work=orphan]').innerText(),/关系未知/);
  assert.match(await get('[data-work=old]').innerText(),/同级任务/);
  await get('.cw-launch').click();
  assert.match(await get('.cw-replay').innerText(),/只按任务创建顺序/);
  await replay('.rp-last').click();
  assert.doesNotMatch(await replay('.cw-tree').innerText(),/已完成|补查返回/);
  assert.match(await replay('.cw-tree').innerText(),/状态未知/);
  await p.keyboard.press('Escape');await get('.cw-replay').waitFor({state:'detached'});
  await get('#runs button').first().click();await pick('return');
  await p.setViewportSize({width:320,height:820});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile overflow');
  await get('.cw-detail').getByRole('button',{name:'查看会话轨迹'}).click();
  await p.waitForURL('http://rundesk.test/?session=local-session#trace');
  assert(requests.every(x=>x.startsWith('GET ')));assert.deepEqual(errors,[]);
  console.log('PASS cross-session task tree, explicit returns, old records, remote states, mobile and session trace link');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
