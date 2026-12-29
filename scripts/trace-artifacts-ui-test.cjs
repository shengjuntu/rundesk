// Deterministic local controls and fixture responses, no server or network.
'use strict';
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const demo=require('./trace-files-demo.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900}});
  p.setDefaultTimeout(5000);
  const errors=[],network=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',r=>{if(!r.url().startsWith('file:'))network.push(r.url());});
  const get=sel=>p.locator(sel),tab=name=>get('.debug-workbench-tabs [data-panel='+name+']').click();
  const hit=(name,parent='.art-view')=>get(parent).getByRole('button',{name,exact:true}).click();
  const pick=(name,last=false)=>get('.art-row').filter({hasText:name})[last?'last':'first']().click();
  if(process.argv[2])await p.goto(pathToFileURL(process.argv[2]).href);
  else await p.setContent(demo('artifacts'));
  await get('.art-proof').waitFor();
  assert.equal(await get('.art-row').count(),7);
  assert.match(await get('.art-counts').innerText(),/2 已核对步骤/);
  assert.equal(await get('.art-proof code').innerText(),'step-12');
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET'&&!q.url.includes('/file'))));
  await hit('核对当前文件');
  assert.match(await get('.art-result').innerText(),/一致/);
  assert.equal(await get('.art-actions a').count(),0);
  await hit('查看活动');
  await get('.rflo-target').waitFor();
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),'step-12');
  await get('.rflo-target .art-from-flow').click();
  assert.equal(await get('.art-row').count(),1);
  await hit('检查步骤');
  await get('.art-from-step').waitFor();
  assert.match(await get('.debug-step-detail').innerText(),/step-12/);
  await get('.art-from-step').click();
  await hit('查看文件变更');
  await get('.art-from-files').waitFor();
  await get('.art-from-files').click();
  await get('.art-proof').waitFor();
  assert.equal(await get('.art-proof code').innerText(),'step-12');
  await hit('定位时间轴');
  await get('.tl-detail h4').waitFor();
  assert.equal(await get('.tl-activity[aria-pressed=true]').getAttribute('data-activity-id'),'step-12');
  await tab('artifacts');
  await get('.art-event').first().click();
  await get('.trace-raw-event pre').waitFor();
  assert.match(await get('.trace-raw-event').innerText(),/artifact\/manifest/);
  await tab('artifacts');
  await get('.debug-scope select').selectOption({value:''});
  await hit('版本记录');
  await pick('sales-report.pdf');
  assert.equal(await get('.art-badge').innerText(),'来源未确认');
  assert.equal(await get('.art-proof').count(),0);
  await hit('查看同路径记录');
  assert.equal(await get('.art-row').count(),2);
  await pick('sales-report.pdf',true);
  await hit('核对当前文件');
  assert.match(await get('.art-result').innerText(),/覆盖/);
  assert.equal(await get('.art-actions a').count(),0);
  await hit('版本记录');await pick('draft.txt');
  assert.equal(await get('.art-badge').innerText(),'已移除');
  assert.equal(await get('.art-verify').count(),0);
  await pick('draft.txt',true);await hit('核对当前文件');
  assert.match(await get('.art-result').innerText(),/移除或不可访问/);
  await hit('当前目录');
  assert.equal(await get('.art-row').count(),4);
  assert.equal(await get('.art-proof').count(),0);
  await pick('overview.png');await hit('查找版本记录');
  assert.equal(await get('.art-row').count(),1);
  await hit('版本记录');
  const search=get('.art-toolbar input');
  await search.fill('CHECKLIST');await search.press('Enter');
  assert.equal(await get('.art-proof code').innerText(),'step-24');
  for(const width of [320,390,768,1024,1366]){
   await p.setViewportSize({width,height:840});
   for(const selector of ['.art-view','.art-head','.art-grid','.art-list','.art-detail','.art-facts','.art-actions']){
    assert(await get(selector).evaluateAll(ns=>ns.length&&ns.every(n=>n.scrollWidth<=n.clientWidth+1)),selector+' at '+width);
   }
  }
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  await hit('Kun 示例','.debug-heading-actions');
  await get('.art-proof').waitFor();assert.match(await get('.art-proof').innerText(),/write_file/);
  await get('.debug-scope select').selectOption('check');
  assert.equal(await get('.art-row').count(),2);
  assert.equal(await get('.art-proof').count(),0);
  await get('.debug-scope select').selectOption('review');
  assert.equal(await get('.art-row').count(),5);
  await hit('查看文件变更');await get('.art-from-files').click();
  await get('.art-proof').waitFor();assert.match(await get('.art-proof').innerText(),/write_file/);
  await p.evaluate(()=>{
   const seed=example.versions[0];
   example.versions=Array.from({length:84},(_,i)=>({...seed,path:'outputs/example-kun/'+(i===0?'<img src=bad>':i)+'.csv'}));
  });
  await hit('版本记录');
  assert.equal(await get('.art-row').count(),40);assert.equal(await get('.art-view img').count(),0);
  await hit('下一页');await hit('下一页');
  assert.equal(await get('.art-row').count(),4);
  assert.match(await get('.art-pages').innerText(),/81–84/);
  await hit('上一页');assert.match(await get('.art-pages').innerText(),/41–80/);
  // A completion arriving after a scope switch must not repopulate the old page.
  await p.evaluate(()=>{
   const original=window.api;
   window.api=async(url,opt)=>{
    const data=await original(url,opt);
    if(url.includes('query=slow'))await new Promise(resolve=>{window.allowOldResponse=resolve;});
    return data;
   };
  });
  await search.fill('slow');await search.press('Enter');
  await p.waitForFunction(()=>window.allowOldResponse!==undefined);
  await get('.debug-scope select').selectOption('check');
  await get('.art-empty').first().waitFor();
  await p.evaluate(()=>window.allowOldResponse());
  assert.equal(await get('.art-proof').count(),0);
  assert(await p.evaluate(()=>{
   const {validate,validPath}=RunDeskArtifacts;
   const bad=['outputs/example-kun/..','outputs/example-kun//p','outputs/x/a','outputs/example-kun/a\\b'];
   if(bad.some(x=>validPath(x,'example-kun')))return false;
   const base={total:1,offset:0,nextOffset:1,hasMore:false,sessionId:'example-kun',snapshotThrough:56,entries:[example.versions[0]]};
   for(const change of [{sessionId:'other'},{snapshotThrough:57},{entries:[{...base.entries[0],eventId:66}]},{entries:[{...base.entries[0],evidence:[12,58]}]}]){
    let rejected=false;try{validate({...base,...change},'example-kun',{through:56},0,'');}catch{rejected=true;}
    if(!rejected)return false;
   }
   return demoRequests.every(q=>q.method==='GET');
  }));
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log('PASS artifact sources, both directions, cutoffs, verified and unknown, overwrite, removal, Kun, 84 records, mobile, stale response, no network');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
