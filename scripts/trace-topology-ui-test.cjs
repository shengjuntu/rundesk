'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const demo=require('./trace-files-demo.cjs'),shots=process.env.UI_SCREENSHOT_DIR;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1366,height:850}}),errors=[];
  p.setDefaultTimeout(4500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url());});
  const get=sel=>p.locator(sel),click=sel=>get(sel).click(),read=sel=>get(sel).innerText();
  const shot=async n=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,n+'.png')});}};
  if(process.argv[2])await p.goto(require('node:url').pathToFileURL(path.resolve(process.argv[2])).href);
  else await p.setContent(demo('agents',true));
  await get('.rtg-node').first().waitFor();
  assert.equal(await get('.rtg-node').count(),7);
  assert.equal(await get('.rtg-critical').count(),5);
  assert.equal(await get('.rtg-edge').count(),8);
  assert.deepEqual(await get('.rtg-stats strong').allTextContents(),['12.6 s','11.8 s','2','67.9%']);
  assert.match(await read('.rtg-detail'),/#4 来源核对/);
  await shot('topology');
  await click('.rtg-node[data-index="3"]');assert.match(await read('.rtg-detail'),/失败/);
  assert.match(await read('.rtg-detail'),/时差\s*5 s/);
  await get('.rtg-rel button').last().click();assert.match(await read('.rtg-detail'),/#7 周报负责人/);
  assert.equal(await get('.rtg-rel button').count(),6);
  await click('.rtg-toggle');await get('.rtg-rank .rtg-jump').first().click();
  assert.match(await read('.rtg-detail'),/#6 图表复核/);
  await get('.rtg-switch button').last().click();await get('.rtg-order').selectOption('wait');
  assert.equal(await get('button.rtg-line').first().getAttribute('data-index'),'6');
  await get('.rtg-order').selectOption('cost');await get('button.rtg-line').first().click();
  assert.match(await read('.rtg-detail'),/#4 来源核对/);await shot('topology-time');
  for(const width of [390,320]){
   await p.setViewportSize({width,height:820});
   for(const i of [1,0]){
    await get('.rtg-switch button').nth(i).click();
    assert(await get('.rtg').evaluate(x=>x.scrollWidth<=x.clientWidth+1));
    if(!i){await get('.rtg-zoom button').last().click();await get('.rtg-zoom button').nth(1).click();}
   }
   await shot('topology-'+width);
  }
  await p.keyboard.press('Escape');await get('.rtg').waitFor({state:'detached'});
  await p.setViewportSize({width:1366,height:900});
  await click('.ra-controls .ra-topology');
  assert.equal(await get('.rtg-node').count(),4);assert.equal(await get('.rtg-edge').count(),3);
  assert.deepEqual(await get('.rtg-stats strong').allTextContents(),['4','2','690 ms','1']);
  assert.equal(await get('.rtg-critical').count(),0);
  await shot('thread-topology');
  await p.keyboard.press('Escape');
  await get('.rtg').waitFor({state:'detached'});
  await click('.ra-controls .ra-topology');
  await get('.rtg-rank .rtg-jump').nth(1).click();
  assert.equal(await get('.ra-column[aria-pressed=true]').getAttribute('data-event'),'26');
  await click('.ra-from');await click('.rp-first');
  await click('.ra-now .ra-topology');
  assert.equal(await get('.rtg-node').count(),1);
  assert.doesNotMatch(await read('.rtg'),/research|review|690 ms|已完成|160 ms/);
  await click('.rtg-close');await click('.rp-next');await click('.ra-now .ra-topology');
  assert.equal(await get('.rtg-node').count(),2);
  assert.match(await read('.rtg'),/160 ms/);
  await get('.rtg-calls .rtg-jump').first().click();assert.equal(await read('.rp-counter'),'1 / 20');
  await click('.rp-exit');await click('.demo-topology');await click('.rtg-close');
  await p.evaluate(()=>{
    const work=Array.from({length:64},(_,i)=>({id:i?'w'+i:'__proto__',status:'completed',agent:'<img src=x>',parent:i?'__proto__':null}));
    RunDeskTopology.open(RunDeskTopology.board({goal:'<svg onload="throw 1">',work}));
  });
  assert.equal(await get('.rtg img,.rtg-heading svg[onload]').count(),0);
  assert.equal(await get('.rtg-node').count(),64);
  await get('.rtg-node').last().click();assert.match(await read('.rtg-detail'),/w63/);
  assert.deepEqual(errors,[]);
  console.log('PASS offline graph and bars, zoom, ranking, session links, playback prefix, 64 tasks, text-only rendering and narrow screens');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
