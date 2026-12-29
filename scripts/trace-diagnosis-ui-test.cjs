// Read-only diagnosis, snapshot boundaries and links in the offline demo.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const demo=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):require('./trace-diagnosis-demo.cjs')();
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900}}),errors=[],requests=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',req=>requests.push(req.url()));
  p.setDefaultTimeout(4500);
  const el=sel=>p.locator(sel),click=sel=>el(sel).first().click();
  const panel=name=>click('.debug-workbench-tabs [data-panel="'+name+'"]');
  const diagnosis=async()=>{await panel('diagnosis');await el('.rdx').waitFor();};
  const run=id=>el('select[aria-label="调试轮次"]').selectOption(id);
  const draft=()=>el('.debug-diagnosis textarea').inputValue();
  const text=()=>el('.rdx').innerText();
  await p.setContent(demo);
  await el('.rdx').waitFor();
  assert.deepEqual(await el('.rdx-metric strong').allTextContents(),['2','0','0','4']);
  assert.deepEqual(await el('.rdx-legend-item b').allTextContents(),['3.5 s','2.2 s','1.7 s']);
  assert.match(await text(),/命令报告配置缺失/);
  assert.match(await text(),/测试断言失败/);
  assert.match(await text(),/单独覆盖 2.7 s/);
  assert.equal(await el('.rdx-later .rdx-id').innerText(),'#9');
  await click('.rdx-item .rdx-links .rdx-id:nth-child(2)');
  assert.match(await el('.trace-raw-event').innerText(),/MODEL_ENDPOINT/);
  await diagnosis();await click('.rdx-command');
  assert.match(await el('.ct-output').innerText(),/MODEL_ENDPOINT/);
  await diagnosis();await click('.rdx-step');
  assert.match(await el('[data-debug-panel="steps"]').innerText(),/step-2/);
  await diagnosis();await click('.rdx-timeline');
  await el('.tl-detail').waitFor();
  assert.match(await el('.tl-detail').innerText(),/#4\s+#7/);
  await diagnosis();await click('.rdx-ask');
  assert.match(await draft(),/#2, #3, #9/);
  await diagnosis();await run('verify');
  await el('.rdx-ok').waitFor();
  assert.equal(await draft(),'');
  assert.equal(await el('.rdx-item').count(),0);
  await run('');assert.equal(await el('.rdx-run').count(),2);
  await el('.rdx-run').filter({hasText:'导出'}).first().click();
  await el('.rdx-error.rdx-summary').waitFor();
  await p.evaluate(()=>{
   const read=window.api;
   window.api=async(route,options)=>{
    if(route.includes('kind=diagnosis')&&route.includes('runId=verify')){
     const reply=await read(route,options);
     await new Promise(resolve=>window.releaseDiagnosis=resolve);
     return reply;
    }
    return read(route,options);
   };
  });
  await run('verify');
  await p.waitForFunction(()=>window.releaseDiagnosis!=null);
  await run('export');
  await el('.rdx-error.rdx-summary').waitFor();
  await p.evaluate(()=>window.releaseDiagnosis());
  assert.equal(await el('.rdx-item').count(),2);
  for(const width of [320,390,720,1280]){
   await p.setViewportSize({width,height:844});
   assert(await el('.rdx').evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=innerWidth+1),'width '+width);
  }
  await click('.rdx-earlier');
  await el('#debug-inspector[data-through="6"] .rdx').waitFor();
  assert.doesNotMatch(await text(),/#9|7\.4 s|后续退出码/);
  assert.match(await text(),/缺少可比较/);
  await click('.rdx-ask');
  assert.match(await draft(),/#2, #3/);assert.doesNotMatch(await draft(),/#9/);
  assert.deepEqual(await p.evaluate(()=>demoRequests.filter(x=>x.method!=='GET')),[]);
  assert.deepEqual(await p.evaluate(()=>fixtureErrors),[]);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS diagnosis, timings, evidence, terminal, steps, timeline, draft, scope, late replies, mobile layout and offline safety');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
