// Pass two Linux release executables, first 0.83.0, 0.84.0, 0.85.0, 0.86.0, 0.87.0, 0.88.0 or 0.89.0 then 0.90.0.
// Both run in --demo mode over one empty, private, disposable data directory.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {randomUUID}=require('node:crypto'),assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {request}=require(process.env.PLAYWRIGHT_PATH||'playwright');
async function withHost(binary,temp,fn){
 const file=path.resolve(binary);
 assert(fs.statSync(file).isFile());
 const env={PATH:process.env.PATH,HOME:temp,TMPDIR:temp,RUNDESK_TOKEN:randomUUID()};
 const service=spawn(file,['--data',temp,'--listen','127.0.0.1:0','--demo'],{cwd:path.dirname(file),env,stdio:['ignore','pipe','pipe']});
 let output='',client;
 for(const stream of [service.stdout,service.stderr])stream.on('data',v=>{output+=v;});
 try{
  for(let i=0;i<200&&!output.includes('demo=true')&&service.exitCode===null;i++)await delay(50);
  const base=output.match(/RunDesk (http:\/\/127\.0\.0\.1:\d+) · demo=true/)?.[1];
  assert(base,'Isolated demo did not start');
  client=await request.newContext({baseURL:base});
  async function call(route,data){
   const res=await client.fetch('/api/v1'+route,{method:data?'POST':'GET',data,headers:data?{'Idempotency-Key':randomUUID()}:{}});
   assert(res.ok(),route+' '+res.status());return res.json();
  }
  await call('/login',{token:env.RUNDESK_TOKEN});
  await fn(call);
 }finally{
  await client?.dispose();
  if(service.exitCode===null&&service.signalCode===null){
   const stopped=once(service,'exit');service.kill('SIGTERM');await stopped;
  }
 }
}
(async()=>{
 assert(process.argv[2]&&process.argv[3],'Pass the v0.83.0, v0.84.0, v0.85.0, v0.86.0, v0.87.0, v0.88.0 or v0.89.0 and v0.90.0 release executables');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rundesk-artifact-upgrade-'));
 let session,runId,through,old,ids;
 try{
  await withHost(process.argv[2],temp,async call=>{
   old=(await call('/meta')).version;assert(['0.83.0','0.84.0','0.85.0','0.86.0','0.87.0','0.88.0','0.89.0'].includes(old));
   const ws=(await call('/workspaces'))[0];
   session=await call('/sessions',{workspaceId:ws.id});
   const route='/sessions/'+session.id;
   runId=(await call(route+'/turns',{text:'生成历史报告',skills:[],files:[]})).runId;
   for(let i=0;i<160;i++){
    const snapshot=(await call(route+'/debug/query?kind=events&limit=200')).data;
    if(snapshot.events.some(e=>e.method==='run/state')&&(old==='0.83.0'||snapshot.events.some(e=>e.method==='artifact/manifest'))){through=snapshot.through;ids=snapshot.events.map(e=>e.id);break;}
    await delay(80);
   }
   assert(through>0);
   assert((await call(route+'/files')).some(x=>x.name==='demo-report.md'));
  });
  await withHost(process.argv[3],temp,async call=>{
   assert.equal((await call('/meta')).version,'0.90.0');
   const base='/sessions/'+session.id+'/debug/query?kind=artifacts&runId='+runId;
   const page=(await call(base+'&through='+through)).data;
   assert.equal(page.total,1);
   const v=page.entries[0];
   const cp=(await call('/sessions/'+session.id+'/debug/query?kind=checkpoints&through='+through+'&limit=200')).data;
   assert.equal(cp.pending,ids.length);
   assert.deepEqual(cp.events.map(x=>x.id),ids.reverse());
   assert.equal(!!v.legacy,old==='0.83.0');
   assert(v.source==='unknown'&&v.path.endsWith('/demo-report.md')&&!v.stepId);
   assert.equal((await call(base+'&through='+(v.eventId-1))).data.total,0);
   const verify=await call('/workspaces/'+session.workspaceId+'/file?'+new URLSearchParams({path:v.path,sha256:v.sha256,verify:'1'}));
   assert(verify.verified&&verify.size>0);
   console.log('PASS '+old+' to 0.90.0, isolated --demo, checkpoint IDs preserved, artifact cutoff, file matches');
  });
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
