// Real packaged host + worker. Only local disposable data, no model service.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const {randomUUID}=require('node:crypto'),assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
(async()=>{
 const binary=path.resolve(process.argv[2]||'bin/rundesk');
 const worker=path.join(path.dirname(binary),process.platform==='win32'?'kun.exe':'kun');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rundesk kun qa-'));
 const env={PATH:process.env.PATH,HOME:temp,TMPDIR:temp,RUNDESK_TOKEN:randomUUID()};
 const missing=path.join(temp,'missing kun');
 let browser,service;
 const stop=async()=>{
  if(service&&service.exitCode===null&&service.signalCode===null){
   const done=once(service,'exit');service.kill();
   await Promise.race([done,delay(3000)]);
   if(service.exitCode===null&&service.signalCode===null){service.kill('SIGKILL');await done;}
  }
 };
 try{
  const args=['--data',path.join(temp,'state'),'--listen','127.0.0.1:0'];
  const cli=(extra=[])=>JSON.parse(execFileSync(binary,[...args,'--check-kun',...extra],{cwd:temp,env,stdio:['ignore','pipe','pipe'],timeout:18000}));
  const checked=cli();
  assert.equal(checked.runtime.source,'bundled');assert.equal(checked.runtime.path,worker);
  assert.equal(checked.protocolVersion,16);assert.equal(checked.engineVersion,'0.18.0');
  assert.equal(cli(['--kun',worker]).runtime.source,'cli');
  assert.throws(()=>cli(['--kun',missing]),/missing or not executable/);
  assert(!fs.existsSync(path.join(temp,'state')));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:930}}),errors=[],model=[],writes=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
  // Do not probe surrounding services or Docker while testing the setup page.
  await p.route('**/setup/discovery*',r=>r.fulfill({json:{services:[],tools:[],warnings:[]}}));
  p.on('request',req=>{
   if(req.url().includes('model-test'))model.push(req.url());
   if(req.url().endsWith('/setup/kun')&&req.method()==='POST')writes.push(req.url());
  });
  const el=sel=>p.locator(sel);
  let base;
  const call=async(route,data)=>{
   const r=await p.request.fetch(base+'/api/v1'+route,{method:data?'POST':'GET',data,headers:data?{'Idempotency-Key':randomUUID()}:{}});
   assert(r.ok(),route+' '+r.status());return r.json();
  };
  const start=async(extra=[])=>{
   let output='';
   service=spawn(binary,[...args,...extra],{env,cwd:temp,stdio:['ignore','pipe','pipe']});
   for(const stream of [service.stdout,service.stderr])stream.on('data',v=>{output+=v;});
   for(let i=0;i<200&&!output.includes('demo=false')&&service.exitCode===null;i++)await delay(50);
   base=output.match(/RunDesk (http:\/\/127\.0\.0\.1:\d+) · demo=false/)?.[1];
   assert(base,'local server startup failed');
   await call('/login',{token:env.RUNDESK_TOKEN});
   await p.goto(base+'/#setup/llm');
   await el('#onboarding-worker-check').waitFor();
  };
  await start();
  const status=await call('/setup/kun');
  assert.equal(status.runtime.source,'bundled');assert(status.runtime.installed);
  assert(!status.configured&&!status.ready&&!status.available);
  assert.equal(await el('#onboarding-worker-path').innerText(),worker);
  await el('#onboarding-worker-check').click();
  await el('#onboarding-worker-result').getByText(/JSONL 16/).waitFor();
  assert.match(await el('#onboarding-worker-result').innerText(),/0\.18\.0/);
  for(const width of [390,1280]){
   await p.setViewportSize({width,height:840});
   assert(await el('#onboarding-worker-path').evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1));
  }
  assert.equal((await call('/setup/kun')).revision,0);assert.equal(writes.length,0);
  await el('#onboarding-endpoint').fill('http://127.0.0.1:1/v1');
  await el('#onboarding-model').fill('worker-only');
  const save=p.getByRole('button',{name:/保存配置草稿|Save configuration draft/});
  await save.click();
  await el('#setup-onboarding').getByText(/上次保存时已验证|Verified at last save/).waitFor();
  const stored=await call('/setup/kun');
  assert(stored.configured&&stored.available&&!stored.ready);
  assert.equal(stored.runtime.source,'bundled');
  await p.goto('about:blank');await stop();
  await start(['--kun',missing]);
  const changed=await call('/setup/kun');
  assert.equal(changed.runtime.source,'cli');assert.equal(changed.runtime.path,missing);
  assert.equal(changed.kunPath,stored.kunPath);assert(!changed.available&&!changed.ready);
  assert(await el('#onboarding-kun-path').evaluate(n=>n.readOnly));
  assert.equal(await el('#onboarding-kun-path').inputValue(),missing);
  await el('#onboarding-worker-check').click();
  await el('#onboarding-worker-result .ob-error').waitFor();
  assert.equal(writes.length,1);assert.deepEqual(errors,[]);assert.deepEqual(model,[]);
  console.log('PASS real bundled Kun, check-only CLI and UI, model separation, saved configuration, mobile layout and no fallback for missing override');
 }finally{
  await browser?.close();await stop();fs.rmSync(temp,{recursive:true,force:true});
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
