// Real browser, RunDesk and bundled Kun. Requests stay on loopback, with a
// scripted model and disposable data. No Codex installation or Docker needed.
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const http=require('node:http'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {randomUUID}=require('node:crypto'),{setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');

(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rundesk-engines-'));
 const env={PATH:process.env.PATH,HOME:dir,TMPDIR:dir,RUNDESK_TOKEN:randomUUID()};
 const models=[],errors=[];
 const fixture=http.createServer(async(req,res)=>{
  let data='';for await(const chunk of req)data+=chunk;
  if(req.url!=='/v1/chat/completions'){res.writeHead(404);res.end();return;}
  models.push(JSON.parse(data).model);
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'kun-reply-'+models.length},finish_reason:'stop'}]}));
 });
 let service,browser,page;
 try{
  fixture.listen(0,'127.0.0.1');await once(fixture,'listening');
  const endpoint='http://127.0.0.1:'+fixture.address().port+'/v1';
  service=spawn(path.resolve(process.argv[2]||'bin/rundesk'),['--listen','127.0.0.1:0','--data',path.join(dir,'state')],{cwd:dir,env,stdio:['ignore','pipe','pipe']});
  let output='';
  for(const s of [service.stdout,service.stderr])s.on('data',d=>output+=d);
  for(let n=0;n<200&&!output.includes('demo=false')&&service.exitCode===null;n++)await delay(50);
  const base=output.match(/RunDesk (http:\/\/127\.0\.0\.1:\d+) · demo=false/)?.[1];assert(base);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
  const p=page=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900}});
  p.setDefaultTimeout(9000);
  p.on('pageerror',err=>errors.push(err.message));
  const el=sel=>p.locator(sel);
  const call=async(route,data)=>{
   const r=await p.request.fetch(base+'/api/v1'+route,{method:data?'POST':'GET',data,headers:data?{'Idempotency-Key':randomUUID()}:{}});
   assert(r.ok(),route+' '+r.status());return r.json();
  };
  await call('/login',{token:env.RUNDESK_TOKEN});
  const w=await call('/workspaces',{name:'研发记录'});
  await p.addInitScript(()=>{localStorage.setItem('rundesk-language','zh');sessionStorage.setItem('rundesk-setup-dismissed','1');});
  await p.route('**/setup/discovery*',r=>r.fulfill({json:{services:[],tools:[],warnings:[]}}));
  await p.goto(base+'/#workspace/'+w.id);
  const picker=el('#conversation-engine-choice');
  await picker.waitFor();assert.equal(await picker.inputValue(),'default');
  const fillKun=async(name,model)=>{
   await el('#kun-instance-name').fill(name);
   await el('#kun-endpoint').fill(endpoint);
   await el('#kun-model').fill(model);
   assert(!(await el('#kun-write').isChecked()));
   assert(await el('#kun-bounded-history').isChecked());
   assert.equal(await el('#kun-context-bytes').inputValue(),'256');
   assert.equal(await el('#kun-repeated-reads').inputValue(),'4');
   await el('#kun-instance-save').click();
   await el('#kun-instance-save').waitFor({state:'detached'});
  };
  const snap=async name=>{
   if(process.env.RUNDESK_BROWSER_OUTPUT) {
    fs.mkdirSync(process.env.RUNDESK_BROWSER_OUTPUT,{recursive:true});
    await p.screenshot({path:path.join(process.env.RUNDESK_BROWSER_OUTPUT,name+'.png')});
   }
  };
  await el('#prompt').fill('Review the plan');
  await picker.selectOption('+kun');await fillKun('个人研究','daily-test');
  await p.waitForFunction(()=>!state.loadingSession&&instance()?.agentRuntime?.kind==='kun');
  const iid=await picker.inputValue();
  const active=await p.evaluate(()=>instance().agentRuntime);
  assert.equal(active.harness.memory,'bounded-history-v1');
  assert.equal(active.budget.maxContextBytes,262144);
  assert.equal(active.budget.maxRepeatedReads,4);
  assert.equal(await el('#prompt').inputValue(),'Review the plan');
  await picker.selectOption('default');await picker.selectOption(iid);
  await snap('kun-new-chat');
  await el('#settings-button').click();
  await el('#settings-content').getByText('配置 Kun 引擎',{exact:true}).click();
  assert.equal(await el('#kun-model').inputValue(),'daily-test');
  await el('.kun-engine-fields summary').click();
  await el('#kun-bounded-history').uncheck();
  assert(await el('#kun-context-bytes').isDisabled());
  await el('#kun-bounded-history').check();
  await el('#kun-context-bytes').fill('128');
  await el('#kun-repeated-reads').fill('1');
  assert(!(await el('#kun-repeated-reads').evaluate(n=>n.checkValidity())));
  await el('#kun-repeated-reads').fill('5');
  await el('#kun-instance-save').click();await el('#kun-instance-save').waitFor({state:'detached'});
  assert.equal(await p.evaluate(()=>instance().agentRuntime.budget.maxContextBytes),131072);
  assert.equal(await p.evaluate(()=>instance().agentRuntime.budget.maxRepeatedReads),5);
  await el('#close-settings').click();
  await el('#send').click();
  await p.waitForFunction(()=>state.session?.status==='completed');
  assert(await picker.isHidden());assert.match(await el('#session-engine').innerText(),/Kun/);
  const first=await p.evaluate(()=>state.session.id);
  assert.equal((await call('/sessions/'+first)).instanceId,iid);
  await snap('after-first');await el('#messages').getByText('kun-reply-1',{exact:true}).filter({visible:true}).first().waitFor();
  await el('#prompt').fill('Continue');await el('#send').click();
  await el('#messages').getByText('kun-reply-2',{exact:true}).filter({visible:true}).first().waitFor();
  await snap('kun-result');
  await el('#new-session').click();await picker.waitFor();
  await p.waitForFunction(()=>!state.loadingSession&&!state.session&&!state.sending);
  assert.equal(await picker.inputValue(),'default');
  await p.setViewportSize({width:390,height:844});await picker.selectOption(iid);
  assert(await picker.evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1&&n.getBoundingClientRect().width>55));
  assert.equal(await el('#prompt').inputValue(),'');
  await snap('kun-mobile');
  await p.setViewportSize({width:1366,height:900});
  await el('#nav-applications').click();await el('.register-app').click();
  await el('#register-app-id').fill('studio');await el('#register-app-name').fill('视频工作室');
  await el('#register-runtime').selectOption('local');
  await el('dialog.application-register button[type=submit]').click();
  await el('.application-section-tab').last().click();
  await el('.runtime-add-preset').click();await el('.preset-create-kun').click();
  await fillKun('studio-kun','application-test');
  const target=await el('#preset-name').inputValue();assert(target&&target!==iid);
  await el('#preset-submit').click();await el('.runtime-preset-card').waitFor();
  await snap('kun-preset');
  await el('#nav-tasks').click();await el('#new-task').click();
  await el('#task-app').selectOption('studio');
  const initial=await el('#task-instance').inputValue();
  assert.match(await el('#task-instance option:checked').innerText(),/Codex/);
  await el('#task-preset').selectOption('studio-kun');
  assert.equal(await el('#task-instance').inputValue(),target);assert.notEqual(initial,target);
  assert(await el('#task-workspace').isDisabled());
  await el('#task-title').fill('视频初稿');await el('#task-text').fill('Prepare a draft');
  await snap('kun-task');
  const reply=p.waitForResponse(r=>r.url().endsWith('/api/v1/tasks')&&r.request().method()==='POST');
  await el('dialog.task-dialog button[type=submit]').click();
  const response=await reply;assert.equal(response.status(),202);
  const task=await response.json();assert.equal(task.spec.runtimeKind,'kun');
  assert.equal(task.spec.source.appId,'studio');assert.equal(task.spec.source.presetId,'studio-kun');
  for(let i=0;i<100;i++){if((await call('/sessions/'+task.sessionId)).status==='completed')break;await delay(100);}
  assert.equal((await call('/sessions/'+task.sessionId)).status,'completed');
  assert.deepEqual(models,['daily-test','daily-test','application-test']);
  await el('#nav-applications').click();await el('.register-app').click();
  await el('#register-app-id').fill('kun-default');await el('#register-app-name').fill('研究');
  await el('#register-runtime').selectOption('kun');
  await el('#kun-endpoint').fill(endpoint);await el('#kun-model').fill('app-default');
  assert(await el('#kun-bounded-history').isChecked());
  assert.equal(await el('#kun-repeated-reads').inputValue(),'4');
  await el('dialog.application-register button[type=submit]').click();
  await el('dialog.application-register').waitFor({state:'detached'});
  const runtime=await call('/applications/kun-default/runtime');
  assert.equal(runtime.runtimeKind,'kun');assert.equal(runtime.executionMode,'local');
  assert.deepEqual(errors,[]);
  console.log('PASS daily Kun creation, switching, two turns, mobile layout, Codex default, Kun app preset and queued task');
 }catch(e){
  if(page)console.error(errors,await page.locator('#toast,.error:visible').allTextContents().catch(()=>[]));
  throw e;
 }finally{
  if(browser)await browser.close();
  if(service?.exitCode===null){const done=once(service,'exit');service.kill();await Promise.race([done,delay(2500)]);if(service.exitCode===null){service.kill('SIGKILL');await done;}}
  fixture.close();fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
