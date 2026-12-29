// Exercise the actual embedded UI with deterministic, network-free data.
'use strict';
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const demo=require('./trace-files-demo.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900}});
  p.setDefaultTimeout(4500);
  const errors=[],network=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.url().startsWith('file:'))network.push(r.url());});
  const get=s=>p.locator(s),tab=name=>get('.debug-workbench-tabs [data-panel='+name+']').click();
  const cmd=id=>get('.ct-command[data-step=step-'+id+']');
  const hit=(s,name)=>get(s).getByRole('button',{name,exact:true}).click();
  if(process.argv[2])await p.goto(pathToFileURL(process.argv[2]).href);
  else await p.setContent(demo('activity'));
  await get('.rflo-group > summary').waitFor();
  assert.equal(await get('.rflo-count').textContent(),'×5');
  assert.match(await get('.rflo-result').innerText(),/变化/);
  assert.equal(await get('.rflo-members .trace-entry').count(),5);
  assert.equal(await get('.rflo-group[open]').count(),0);
  assert(await get('[data-entry-id=step-18] .trace-action[open]').isVisible());
  await get('.rflo-toggle').click();
  assert.equal(await get('.rflo-cluster').count(),0);
  assert.equal(await get('.trace-entry .rflo-cmd:visible').count(),10);
  await get('.rflo-toggle').click();
  await get('.rflo-filter[data-filter=alert]').click();
  assert.equal(await get('.trace-entry').count(),2);
  assert.equal(await get('.trace-entry.needs-attention').count(),2);
  await get('.rflo-filter[data-filter=command]').click();
  const find=get('.trace-reading-toolbar input[type=search]');
  await find.fill('96 / 120');
  assert.equal(await get('.trace-entry').count(),1);
  assert.equal(await get('.trace-entry').getAttribute('data-entry-id'),'step-10');
  await find.fill('');
  await get('.rflo-group > summary').click();
  await get('[data-entry-id=step-10] .rflo-cmd').click();
  await get('.ct-prompt').waitFor();
  assert.match(await get('.ct-output').innerText(),/80%/);
  assert.equal(await get('.ct-id').innerText(),'step-10');
  assert.equal(await get('.ct-command').count(),10);
  await get('.ct-back').click();
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),'step-10');
  assert(await get('.rflo-group[open] .rflo-target .trace-action[open]').isVisible());
  await get('.rflo-group > summary').click();
  await get('.rflo-help .rflo-cmd').click();
  assert.equal(await get('.ct-id').innerText(),'step-12');
  await get('.ct-tools input').fill('pytest');
  assert.equal(await get('.ct-command').count(),2);
  await get('.ct-filters button').last().click();
  assert.equal(await get('.ct-id').innerText(),'step-18');
  assert.match(await get('.ct-top').innerText(),/退出码 1/);
  assert.match(await get('.ct-output').innerText(),/USD/);
  const search=get('.ct-actions input');
  await search.fill('test');
  const count=await get('.ct-output mark').count();assert(count>1);
  await search.press('Enter');assert.equal(await get('.ct-count').innerText(),'2 / '+count);
  await search.press('Shift+Enter');assert.equal(await get('.ct-count').innerText(),'1 / '+count);
  await search.fill('[100%]');assert.equal(await get('.ct-output mark').count(),1);
  await hit('.ct-actions','自动换行');assert.equal(await get('.ct-output.ct-wrap').count(),0);
  await hit('.ct-actions','自动换行');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  await hit('.ct-actions','复制命令');assert.match(await p.evaluate(()=>window.copied),/^python -m pytest/);
  await hit('.ct-actions','复制输出');assert.match(await p.evaluate(()=>window.copied),/AssertionError/);
  await hit('.ct-links','检查步骤');
  await get('.debug-step-detail h3').waitFor();
  assert.match(await get('.debug-step-detail').innerText(),/step-18/);
  await tab('terminal');
  await get('.ct-source').last().click();
  await get('.trace-raw-event pre').waitFor();assert.match(await get('.trace-raw-event pre').innerText(),/AssertionError/);
  await tab('terminal');await get('.ct-back').click();
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),'step-18');
  assert(!(await get('.trace-evidence').isVisible()));
  await tab('terminal');await hit('.ct-links','定位时间轴');
  await get('.tl-detail h4').waitFor();
  assert.equal(await get('.tl-activity[aria-pressed=true]').getAttribute('data-activity-id'),'step-18');
  await hit('.tl-detail','在终端查看');
  assert.equal(await get('.ct-command').count(),10);
  await cmd(42).click();
  assert.doesNotMatch(await get('.ct-output').textContent(),/Validation complete/);
  await get('.ct-flags button').click();
  await get('.ct-line').filter({hasText:'Validation complete'}).waitFor();
  assert.equal(await get('.ct-line').count(),651);
  await search.fill('complete');assert(await get('.ct-output').evaluate(n=>n.scrollTop>0));
  for(const width of [320,390,768,1024,1366]){
    await p.setViewportSize({width,height:840});
    for(const sel of ['.ct-grid','.ct-panel','.ct-actions','.ct-prompt','.ct-links','.ct-ledger']){
     assert(await get(sel).evaluate(n=>n.scrollWidth<=n.clientWidth+1),sel+' at '+width);
    }
  }
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  await hit('.debug-heading-actions','Kun 示例');
  await get('.rflo-group').waitFor();
  await tab('terminal');
  await cmd(18).click();
  assert.match(await get('.ct-top').innerText(),/Kun · Bash/);
  assert.deepEqual(await get('.ct-stream').allTextContents(),['stdout','stderr']);
  assert.match(await get('.ct-output .ct-line .ct-err').allTextContents().then(x=>x.join(' ')),/AssertionError/);
  await cmd(42).click();await get('.ct-flags button').click();
  await get('.ct-line').filter({hasText:'Validation complete'}).waitFor();
  await get('.debug-scope select').selectOption('check');
  await get('.ct-empty').waitFor();
  assert.equal(await get('.ct-command').count(),0);
  assert.equal(await get('.ct-output').count(),0);
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  await hit('.debug-heading-actions','Codex 示例');
  await get('.rflo-group').waitFor();
  // Reuse a recorded command shape to force different activity/command page sizes.
  await p.evaluate(()=>{
   const seed=example.transcript.find(e=>e.command);
   example.transcript=Array.from({length:85},(_,i)=>{
    const row=structuredClone(seed);
    row.activity.id=row.id='test-'+i;
    if(i===2){row.outputs=[];delete row.command.exitCode;}
    if(i===3){row.outputs=[];row.command.outputKnown=false;}
    if(i===4)row.outputs=[{text:'<img src=x onerror=alert(1)>'}];
    return row;
   });
  });
  await tab('terminal');await get('.ct-command').first().waitFor();
  const pick=i=>get('.ct-command[data-step=test-'+i+']').click();
  await pick(2);assert.match(await get('.ct-output').innerText(),/命令没有输出/);
  assert.match(await get('.ct-top').innerText(),/退出码 —/);
  await pick(3);assert.match(await get('.ct-output').innerText(),/未记录输出/);
  await pick(4);assert.equal(await get('.ct-output img').count(),0);
  assert.match(await get('.ct-output').innerText(),/<img/);
  await hit('.ct-pages','下一页');await pick(41);
  await get('.ct-back').click();
  await get('.rflo-target[data-entry-id=test-41]').waitFor();
  assert.match(await get('.trace-page-status').innerText(),/41–80/);
  await get('.rflo-append').click();
  assert.equal(await get('.rflo-count').textContent(),'×45');
  await get('[data-entry-id=test-84] .rflo-cmd').click();
  await get('.ct-id').waitFor();
  assert.equal(await get('.ct-id').innerText(),'test-84');
  assert.equal(await get('.ct-page').innerText(),'76–85 / 85');
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  await tab('trace');
  await p.evaluate(()=>{
   const seed=example.transcript[5];
   example.transcript=Array.from({length:5},(_,i)=>{
    const row=structuredClone(seed);
    row.activity.id=row.id='poll-'+i;
    if(i===2){row.activity.status='failed';row.command.exitCode=2;row.repeatKey='';}
    return row;
   });
  });
  await hit('.debug-heading-actions','读取最新记录');
  await get('[data-entry-id=poll-2] .trace-action[open]').waitFor();
  assert.deepEqual(await get('.rflo-count').allTextContents(),['×2','×2']);
  assert.equal(await get('.trace-timeline > .trace-entry').count(),1);
  assert.match(await get('[data-entry-id=poll-2]').innerText(),/退出码 2/);
  assert.equal(await get('.rflo-result').first().innerText(),'结果一致');
  assert(await p.evaluate(()=>demoRequests.every(q=>q.method==='GET')));
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log('PASS activity filters, groups, exact two-way navigation, search, copy, sources, timeline, merged and split output, mobile, 85 entries, no network');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
