// Launch only a local --demo process with a private temporary data directory.
// Run with node scripts/trace-agents-host-test.cjs /path/to/packaged/rundesk
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {randomUUID}=require('node:crypto'),assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
(async()=>{
 const binary=path.resolve(process.argv[2]||'bin/rundesk');
 assert(fs.statSync(binary).isFile());
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rundesk-agent-test-'));
 const env={PATH:process.env.PATH,HOME:temp,TMPDIR:temp,RUNDESK_TOKEN:randomUUID()};
 const service=spawn(binary,['--data',temp,'--listen','127.0.0.1:0','--demo'],{cwd:path.dirname(binary),env,stdio:['ignore','pipe','pipe']});
 let output='',browser;
 for(const stream of [service.stdout,service.stderr])stream.on('data',v=>{output+=v;});
 try{
  for(let i=0;i<200&&!output.includes('demo=true')&&service.exitCode===null;i++)await delay(50);
  const base=output.match(/RunDesk (http:\/\/127\.0\.0\.1:\d+) · demo=true/)?.[1];
  assert(base,'Isolated demo did not start');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:960}}),errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.message));
  const call=async(route,data)=>{
    const r=await p.request.fetch(base+'/api/v1'+route,{method:data?'POST':'GET',data,headers:data?{'Idempotency-Key':randomUUID()}:{}});
    assert(r.ok(),route+' '+r.status()+' '+(r.ok()?'':(await r.text()).slice(0,200)));return r.json();
  };
  await call('/login',{token:env.RUNDESK_TOKEN});
  const workspace=(await call('/workspaces'))[0];
  const s=await call('/sessions',{workspaceId:workspace.id});
  const prefix='/sessions/'+s.id;
  const {runId}=await call(prefix+'/turns',{text:'协作轨迹',skills:[],files:[]});
  assert(runId);
  const query=prefix+'/debug/query?kind=steps&type=collabAgentToolCall&runId='+encodeURIComponent(runId);
  let page;
  for(let i=0;i<100;i++){
    page=(await call(query)).data;
    if(page.total===9&&page.steps.at(-1)?.endObserved)break;
    await delay(100);
  }
  assert.equal(page.total,9);
  const wait=page.steps[4],cutoff=wait.eventIds[0],early=(await call(query+'&through='+cutoff)).data;
  assert.equal(early.total,5);assert(!early.steps.at(-1).endObserved);
  assert.equal(early.steps.at(-1).collaboration.length,1);
  assert.equal(wait.collaboration[0].states.length,2);
  assert.equal(wait.collaboration[1].states.length,1);
  await p.goto(base+'/?session='+encodeURIComponent(s.id)+'#trace');
  await p.waitForFunction(id=>window.RunDeskTraceAgents&&window.RunDeskDebug&&state.booted&&state.session?.id===id&&!state.loadingSession,s.id);
  await p.locator('#debug-inspector .trace-agent-button').first().waitFor();
  await p.locator('.debug-workbench-tabs [data-panel=agents]').click();
  const get=sel=>p.locator(sel);
  await get('.ra-column').first().waitFor();
  assert.equal(await get('.ra-lane').count(),4);
  assert.match(await get('.ra-count').innerText(),/4 个线程/);
  await get('.ra-controls .ra-topology').click();
  assert.equal(await get('.rtg-node').count(),4);
  assert.equal(await get('.rtg-edge').count(),3);
  await get('.rtg-close').click();
  await get('.ra-filter[data-filter=parallel]').click();
  assert.equal(await get('.ra-column').count(),1);
  assert.match(await get('.ra-detail').innerText(),/本次等待未见回报.*demo-review/);
  if(process.env.UI_SCREENSHOT_DIR){
    fs.mkdirSync(process.env.UI_SCREENSHOT_DIR,{recursive:true});
    await p.screenshot({path:path.join(process.env.UI_SCREENSHOT_DIR,'agents-host.png')});
  }
  await get('.ra-from').click();
  assert.equal(await get('.rp-counter').innerText(),'9 / 18');
  assert.equal(await get('.ra-evidence').count(),1);
  assert.doesNotMatch(await get('.ra-detail').innerText(),/本次等待未见回报|已核对原表|正文为累计同比/);
  await get('.rp-next').click();assert.equal(await get('.ra-evidence').count(),2);
  assert.match(await get('.ra-detail').innerText(),/本次等待未见回报.*demo-review/);
  await get('.rp-previous').click();
  assert.equal(await get('.ra-evidence').count(),1);
  await get('.rp-exit').click();assert.equal(await get('.ra-column').count(),1);
  await get('.ra-timeline').click();
  await get('.tl-detail h4').waitFor();
  assert.equal(await get('.tl-activity[aria-pressed=true]').getAttribute('data-activity-id'),wait.id);
  await get('.tl-detail').getByRole('button',{name:'查看协作'}).click();
  await get('.ra-evidence').last().click();await get('.trace-raw-event pre').waitFor();
  assert.match(await get('.trace-raw-event').innerText(),/agentsStates/);
  // Independent session to verify that the packaged UI consumes the same
  // command snapshot as HTTP, including a cut in the middle of the poll loop.
  const second=await call('/sessions',{workspaceId:workspace.id}),route='/sessions/'+second.id;
  const turn=await call(route+'/turns',{text:'活动流',skills:[],files:[]});
  const commands=route+'/debug/query?kind=transcript&type=command&runId='+encodeURIComponent(turn.runId);
  let rows;
  for(let i=0;i<120;i++){
    rows=(await call(commands)).data.entries;
    if(rows.length===7&&rows[6].activity.endObserved)break;
    await delay(100);
  }
  assert.equal(rows.length,7);assert(rows[0].repeatKey);
  assert(rows.slice(0,5).every(e=>e.repeatKey===rows[0].repeatKey));
  assert.equal(rows[5].command.exitCode,1);assert(!rows[5].repeatKey);
  assert(rows[6].contentTruncated);
  const mid=(await call(commands+'&through='+rows[2].activity.evidence[0].eventId)).data;
  assert.equal(mid.total,3);assert.equal(mid.entries[2].command.exitCode,undefined);
  assert(!mid.entries[2].repeatKey);
  await p.goto(base+'/?session='+encodeURIComponent(second.id)+'#trace');
  const diagnosis=()=>get('.debug-workbench-tabs [data-panel=diagnosis]').click();
  await diagnosis();
  const cause=get('.rdx-item.rdx-error').filter({hasText:'命令报告配置缺失'}).first();
  await cause.waitFor();
  assert.match(await cause.innerText(),/退出码 1/);
  const eventIds=rows[5].activity.evidence.map(e=>e.eventId);
  assert.deepEqual(await cause.locator('.rdx-links .rdx-id').allTextContents(),eventIds.map(id=>'#'+id));
  await cause.locator('.rdx-command').click();
  await get('.ct-prompt').waitFor();
  assert.equal(await get('.ct-id').innerText(),rows[5].id);
  assert.match(await get('.ct-output').innerText(),/MODEL_ENDPOINT/);
  await diagnosis();
  await cause.locator('.rdx-ask').click();
  const draft=await get('.debug-diagnosis textarea').inputValue();
  for(const id of eventIds)assert(draft.includes('#'+id));
  await get('.debug-workbench-tabs [data-panel=trace]').click();
  await get('.rflo-group > summary').click();
  assert.equal(await get('.rflo-members .trace-entry').count(),5);
  const through=await get('#debug-inspector').getAttribute('data-through');
  const step=i=>'[data-entry-id="'+rows[i].id+'"]';
  await get(step(2)+' .rflo-cmd').click();
  await get('.ct-prompt').waitFor();
  assert.match(await get('.ct-output').innerText(),/60%/);
  assert.equal(await get('.ct-id').innerText(),rows[2].id);
  await get('.ct-back').click();
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),rows[2].id);
  assert(await get(step(5)+' .trace-action').evaluate(n=>n.open));
  await get(step(5)+' .rflo-cmd').click();
  assert.match(await get('.ct-prompt').innerText(),/python checks.py/);
  assert.match(await get('.ct-top').innerText(),/退出码 1/);
  assert.match(await get('.ct-output').innerText(),/MODEL_ENDPOINT/);
  await get('.ct-source').last().click();
  await get('.trace-raw-event pre').waitFor();
  assert.match(await get('.trace-raw-event').innerText(),/MODEL_ENDPOINT/);
  await get('.debug-workbench-tabs [data-panel=terminal]').click();
  await get('.ct-command').last().click();
  assert.doesNotMatch(await get('.ct-output').textContent(),/演示检查结束/);
  await get('.ct-flags button').click();
  await get('.ct-line').filter({hasText:'演示检查结束'}).waitFor();
  assert.equal(await get('#debug-inspector').getAttribute('data-through'),through);
  await get('.ct-back').click();
  assert(!(await get('.trace-evidence').isVisible()));
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),rows[6].id);
  console.log('PASS command snapshots, folded activity, exact return, failure, source, long output');
  // The manifest is frozen before the file UI is opened. One file has a
  // native change with matching bytes and one has no file-change event.
  const art=await call('/sessions',{workspaceId:workspace.id});
  const aroute='/sessions/'+art.id;
  const arun=await call(aroute+'/turns',{text:'制品追踪',skills:[],files:[]});
  const history=aroute+'/debug/query?kind=artifacts&runId='+arun.runId;
  let artifacts;
  for(let n=0;n<150;n++){
    artifacts=(await call(history)).data;
    if(artifacts.total===2)break;
    await delay(100);
  }
  assert.equal(artifacts.total,2);
  assert.equal(artifacts.confirmed,1,JSON.stringify(artifacts));
  const csv=artifacts.entries.find(v=>v.path.endsWith('/summary.csv'));
  assert.equal(csv.source,'verified');
  assert.equal(artifacts.entries.find(v=>v.path.endsWith('/demo-report.md')).source,'unknown');
  assert.equal((await call(history+'&through='+(csv.eventId-1))).data.total,0);
  await p.goto(base+'/?session='+encodeURIComponent(art.id)+'#trace');
  await get('.art-from-flow').first().waitFor();
  await get('.debug-workbench-tabs [data-panel=artifacts]').click();
  await get('.art-row').filter({hasText:'summary.csv'}).click();
  await get('.art-verify').click();
  const url=await get('.art-actions a').getAttribute('href');
  assert(url.includes('sha256='+csv.sha256));
  const downloaded=await p.request.get(base+url);
  assert.equal(downloaded.status(),200);
  assert.equal(await downloaded.text(),'region,total\nEU,120\n');
  await get('.art-detail').getByRole('button',{name:'查看活动'}).click();
  await get('.rflo-target').waitFor();
  assert.equal(await get('.rflo-target').getAttribute('data-entry-id'),csv.stepId);
  await get('.rflo-target .art-from-flow').click();
  await get('.art-row').waitFor();
  assert.equal(await get('.art-row').count(),1);
  assert.equal(await get('.art-proof code').innerText(),csv.stepId);
  await get('.art-switch button').last().click();
  await get('.art-row').filter({hasText:'demo-report.md'}).click();
  assert.equal(await get('.art-badge').innerText(),'来源未确认');
  await get('.art-detail').getByRole('button',{name:'查找版本记录'}).click();
  await get('.art-verify').waitFor();
  assert.equal(await get('.art-row').count(),1);
  assert.equal(await get('.art-proof').count(),0);
  // Alter only a generated file inside this test's private directory, after
  // a successful verification. A copied download URL must re-check the bytes.
  const source=fs.realpathSync(path.join(workspace.path,csv.path));
  assert(source.startsWith(fs.realpathSync(temp)+path.sep));
  assert.equal(fs.readFileSync(source,'utf8'),'region,total\nEU,120\n');
  fs.writeFileSync(source,'region,total\nEU,999\n');
  assert.equal((await p.request.get(base+url)).status(),409);
  await get('.art-switch button').first().click();
  await get('.art-row').filter({hasText:'summary.csv'}).click();
  await get('.art-verify').click();
  await get('.art-result').filter({hasText:'已被覆盖'}).waitFor();
  assert.equal(await get('.art-actions a').count(),0);
  fs.unlinkSync(source);
  assert.equal((await p.request.get(base+url)).status(),410);
  await get('.art-verify').click();
  await get('.art-result').filter({hasText:'已移除或不可访问'}).waitFor();
  const frozen=(await call(history+'&through='+artifacts.snapshotThrough)).data;
  assert.deepEqual(frozen.entries,artifacts.entries);
  console.log('PASS same-size replacement and removal after verification, old URL refused, history unchanged');
  console.log('PASS artifact history and fixed cutoff, exact reverse link, verified bytes and output without patch');
  // Real journal and EventSource, including a pause spanning the end of a run.
  const live=await call('/sessions',{workspaceId:workspace.id}),routeLive='/sessions/'+live.id;
  const post=()=>call(routeLive+'/turns',{text:'活动流',skills:[],files:[]});
  const journal=async(after=0)=>(await call(routeLive+'/debug/query?kind=checkpoints&limit=200&after='+after)).data;
  const tick=()=>get('#debug-inspector').getAttribute('data-through').then(Number);
  const waitCursor=async n=>p.waitForFunction(n=>Number(document.querySelector('#debug-inspector').dataset.through)>=n,n);
  const liveTurn=await post();
  await p.goto(base+'/?session='+encodeURIComponent(live.id)+'#trace');
  await get('.rl-toggle:enabled').waitFor();
  assert.equal(await get('#debug-inspector').getAttribute('data-follow'),'live');
  const start=await tick();
  await waitCursor(start+1);
  await get('.rl-toggle').click();
  const frozenAt=await tick();
  const seen=await get('.trace-timeline').innerText();
  let end;
  for(let n=0;n<110;n++){
    end=await journal(frozenAt);
    if(end.events.some(x=>x.method==='run/state'))break;
    await delay(100);
  }
  assert(end.pending>0);
  await get('.rl-pending[data-pending="'+end.pending+'"]').waitFor();
  assert.equal(await tick(),frozenAt);
  assert.equal(await get('.trace-timeline').innerText(),seen);
  await get('.rl-toggle').click();await waitCursor(end.through);
  await get('.rflo-group').first().waitFor();
  await get('.debug-workbench-tabs [data-panel=terminal]').click();
  await get('.ct-command').nth(6).waitFor();
  const allCommands=async()=>(await call(routeLive+'/debug/query?kind=transcript&type=command&sort=latest&limit=25')).data;
  const current=await allCommands();
  assert.equal(current.total,7);
  const ids=()=>get('.ct-command').evaluateAll(nodes=>nodes.map(n=>n.dataset.step));
  assert.deepEqual(await ids(),current.entries.map(x=>x.id));
  const openAt=current.entries[2].activity.evidence[0].eventId;
  await get('.rl-history').click();await get('.rl-options input').fill(String(openAt));await get('.rl-jump').click();
  await get('#debug-inspector[data-follow=history][data-through="'+openAt+'"]').waitFor();
  assert.equal((await ids()).length,3);
  assert.doesNotMatch(await get('.ct-panel').innerText(),/60%/);
  await get('.rl-toggle').click();await waitCursor(end.through);
  assert.deepEqual(await ids(),current.entries.map(x=>x.id));
  console.log('PASS live session, automatic advance, exact pause count, frozen data, partial output and catch-up');
  // Four turns exceed both the activity page and the command ledger page.
  for(let i=0;i<3;i++){
    const prior=(await journal()).through;
    await post();
    let closedTurn=false;
    for(let n=0;n<120;n++){
      if((await journal(prior)).events.some(x=>x.method==='run/state')){closedTurn=true;break;}
      await delay(100);
    }
    assert(closedTurn);
  }
  const last=await allCommands();
  assert.equal(last.total,28);assert.equal(last.offset,25);
  await waitCursor(last.snapshotThrough);
  assert.deepEqual(await ids(),last.entries.map(x=>x.id));
  assert.equal(await get('.ct-id').innerText(),last.entries.at(-1).id);
  await get('.debug-workbench-tabs [data-panel=trace]').click();
  const tail=(await call(routeLive+'/debug/query?kind=transcript&sort=latest&limit=40')).data;
  assert(tail.offset>=40);
  await get('.trace-page-status').filter({hasText:(tail.offset+1)+'–'+tail.nextOffset}).waitFor();
  await get('.trace-run[data-run-id="'+liveTurn.runId+'"]').click();
  await get('.debug-workbench-tabs [data-panel=terminal]').click();
  await get('.ct-command').nth(6).waitFor();
  assert.deepEqual(await ids(),current.entries.map(x=>x.id));
  console.log('PASS live tail pagination and run selection over four turns');
  assert.deepEqual(errors,[]);
  console.log('PASS isolated Go demo, SQLite, fixed HTTP snapshots, embedded UI, timeline, source event');
 }finally{
  await browser?.close();
  if(service.exitCode===null&&service.signalCode===null){
    const stopped=once(service,'exit');service.kill('SIGTERM');await stopped;
  }
  fs.rmSync(temp,{force:true,recursive:true});
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
