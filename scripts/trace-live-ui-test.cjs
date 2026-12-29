// Read-only interaction test. Also accepts the distributed offline HTML file.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const demo=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):require('./trace-files-demo.cjs')('live');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900}}),errors=[],requests=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',req=>requests.push(req.url()));
  p.setDefaultTimeout(5500);
  const el=sel=>p.locator(sel),click=sel=>el(sel).click();
  const live=mode=>el('#debug-inspector[data-follow="'+mode+'"]').waitFor();
  const through=n=>el('#debug-inspector[data-through="'+n+'"]').waitFor();
  const pending=n=>el('.rl-pending[data-pending="'+n+'"]').waitFor({state:'attached'});
  const feed=n=>p.evaluate(n=>{for(let i=0;i<n;i++)document.querySelector('.demo-next').click();},n);
  const jump=async n=>{await click('.rl-history');await el('.rl-options input').fill(String(n));await click('.rl-jump');};
  const seen=()=>el('.trace-timeline').innerText();
  const panel=name=>click('.debug-workbench-tabs [data-panel="'+name+'"]');
  const same=async n=>assert.equal(await el('#debug-inspector').getAttribute('data-through'),String(n));
  await p.setContent(demo);
  await click('.demo-play');await live('live');await through(7);
  await feed(3);await through(10);
  await click('.rl-toggle');await live('paused');
  const text=await seen();
  await feed(5);await pending(5);
  await same(10);assert.equal(await seen(),text);
  assert(!text.includes('FAIL'));
  await click('.rl-toggle');await live('live');await through(19);await pending(0);
  assert.match(await seen(),/FAIL/);
  const unique=()=>el('.trace-entry').evaluateAll(nodes=>{const ids=nodes.map(n=>n.dataset.entryId);return ids.length===new Set(ids).size;});
  assert(await unique());
  await jump(18);await live('history');await through(18);await pending(1);
  assert.doesNotMatch(await seen(),/FAIL/);
  await click('.trace-run[data-run-id="review"]');
  await panel('timeline');
  assert.match(await el('[data-debug-panel="timeline"]').innerText(),/固定快照 #18/);
  await panel('steps');
  assert.match(await el('.debug-timing-metrics').innerText(),/6 个步骤具有完整耗时.*1 个缺少完整耗时/);
  assert.doesNotMatch(await el('.debug-timing-metrics').innerText(),/缺少开始记录/);
  await panel('trace');await click('.trace-run:not([data-run-id])');
  await panel('terminal');
  await el('.ct-command').last().click();
  assert.doesNotMatch(await el('.ct-panel').innerText(),/FAIL/);
  await feed(40);await pending(16);await same(18);
  await click('.rl-history');await el('.rl-point[data-event-id="56"]').waitFor();
  assert.equal(await el('.rl-point').count(),20);
  await click('.rl-next');await el('.rl-point[data-event-id="1"]').waitFor();
  assert.equal(await el('.rl-point').count(),10);
  await click('.rl-prev');await el('.rl-point[data-event-id="56"]').waitFor();
  await el('.rl-options input').fill('24');await click('.rl-jump');
  await el('.rl-note').filter({hasText:'本会话没有'}).waitFor();await same(18);
  await click('.rl-zero');await through(0);await pending(30);
  assert.equal(await el('.ct-command').count(),0);
  await panel('trace');assert.equal(await el('.trace-entry').count(),0);
  await click('.rl-toggle');await through(56);await live('live');await pending(0);
  assert(await unique());assert.equal(await el('.trace-entry').count(),13);
  assert.match(await seen(),/120 条记录/);
  await click('.trace-run[data-run-id="check"]');await live('live');
  assert.equal(await el('.trace-entry').count(),5);
  await jump(5);await through(5);assert.equal(await el('.trace-entry').count(),0);
  await click('.rl-toggle');await through(56);
  assert.equal(await el('.trace-entry').count(),5);
  assert.equal(await el('#debug-inspector').getAttribute('data-run-id'),'check');
  await el('.trace-evidence-button').first().click();await live('paused');
  await el('.trace-evidence').waitFor();
  console.log('PASS sparse events, atomic freeze, resume, command cutoff, history pages, invalid ID, zero and per-run scope');
  await click('.demo-play');await through(7);await click('.demo-play');
  await p.evaluate(()=>{
    const real=api;
    window.api=async(url,opt)=>{
      const value=await real(url,opt);
      if(url.includes('kind=transcript')&&url.includes('through=8'))await new Promise(r=>window.releasePage=r);
      return value;
    };
  });
  await feed(1);await p.waitForFunction(()=>window.releasePage!=null);
  await click('.rl-toggle');await live('paused');await p.evaluate(()=>releasePage());
  await pending(1);await same(7);
  await el('.debug-heading-actions button').filter({hasText:'读取最新记录'}).click();
  await p.evaluate(()=>releasePage());await through(8);await live('paused');
  await feed(2);await pending(2);await same(8);
  await click('.rl-toggle');await through(10);
  await p.evaluate(()=>{
    const real=api;
    let once=true;
    window.api=async (url,opt)=>{
      if(once&&url.includes('kind=transcript')){once=false;throw Error('offline');}
      return real(url,opt);
    };
  });
  await feed(1);await el('.rl-error').filter({hasText:'刷新失败'}).waitFor();await same(10);
  await through(11);assert.equal(await el('.rl-error').innerText(),'');
  await p.evaluate(()=>{
    window.savedNotify=RunDeskDebug.notify;
    RunDeskDebug.notify=()=>{};
  });
  await feed(1);await through(12);
  await p.evaluate(()=>{
    RunDeskDebug.notify=savedNotify;
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await feed(2);await p.waitForTimeout(650);await same(12);
  await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await through(18);
  await p.evaluate(()=>RunDeskDebug.open(state.session,{through:0,panel:'trace'}).id);
  await through(0);await live('history');await pending(14);await feed(1);await pending(15);await same(0);
  console.log('PASS late page rejected, one-shot refresh, retry, polling without signals, visibility wake-up and pinned origin');
  for(const width of [320,390,720,1280]){
    await p.setViewportSize({width,height:820});
    await click('.rl-history');await el('.rl-point').first().waitFor();
    for(const sel of ['.rl-bar','.rl-drawer','.rl-results','#debug-inspector']){
      assert(await el(sel).evaluate(n=>n.scrollWidth<=n.clientWidth+2),width+' '+sel);
    }
    await p.keyboard.press('Escape');await el('.rl-drawer').waitFor({state:'hidden'});
    await same(0);
  }
  await p.evaluate(()=>RunDeskDebug.close());
  const before=await p.evaluate(()=>demoRequests.length);
  await p.evaluate(()=>{RunDeskDebug.notify('example-codex',555);document.dispatchEvent(new Event('visibilitychange'));});
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(()=>demoRequests.length),before);
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  assert.deepEqual(await p.evaluate(()=>fixtureErrors),[]);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS 320–1280 px, keyboard, teardown, offline, GET only');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
