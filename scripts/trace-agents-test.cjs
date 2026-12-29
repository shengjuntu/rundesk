'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-agents.js');
const {project,validate}=window.RunDeskTraceAgents;
const states=(...ids)=>ids.map(threadId=>({threadId,status:'running'}));
function step(n,tool,from,to,reports=[],before=[]){
  const senderThreadId=from,receiverThreadIds=to;
  return {id:'step-'+n,runId:'r',type:'collabAgentToolCall',status:'completed',startObserved:true,endObserved:true,eventIds:[n,n+1],
    collaboration:[{eventId:n,phase:'start',tool,senderThreadId,receiverThreadIds,states:before},
      {eventId:n+1,phase:'end',tool,senderThreadId,receiverThreadIds,states:reports}]};
}
const a=step(10,'spawn_agent','p',['r','r'],states('r'));
a.collaboration[0].receiverThreadIds=[];
const b=step(12,'spawnAgent','p',['b'],states('b'));
const c=step(14,'spawnAgent','r',['nested']);
const wait=step(16,'waitAgent','p',['r','b'],[{threadId:'b',status:'errored',message:'failed'}],states('r','b'));
const model=project([b,wait,c,a]);
assert.equal(model.root,'p');assert.equal(model.threads.size,4);
assert.deepEqual(model.columns.map(col=>col.o.event),[11,12,13,14,16,17]);
assert.equal(model.threads.get('r').last.status,'running');
assert.equal(model.threads.get('b').last.status,'errored');
const last=model.calls.at(-1);
assert.deepEqual(last.missing,['r']);assert(last.parallel&&last.failed&&last.attention);
assert.deepEqual(model.columns.at(-1).links,['b']);assert(model.columns.at(-1).inbound);
assert(!model.calls[0].parallel&&!model.calls[1].parallel);
assert.equal(project([a,step(20,'spawnAgent','r',['p'])]).root,'');
assert.equal(project([a,step(22,'spawnAgent','x',['y'])]).root,'');
const partial=structuredClone(wait);
partial.collaboration.shift();partial.startObserved=false;partial.eventIds.shift();
const lost=project([partial]);
assert(lost.columns[0].inbound&&lost.calls[0].attention&&!lost.calls[0].parallel);
assert.deepEqual(lost.columns[0].links,['b']);
const orphan=step(24,'wait',undefined,[],states('z'));
const unlinked=project([orphan]);
assert.equal(unlinked.threads.size,1);assert(!unlinked.columns.some(x=>x.links.length));
const conflict=step(26,'sendInput','from',['to']);conflict.collaboration[0].senderThreadId='another';
assert(!project([conflict]).columns.some(x=>x.links.length));
const context=step(30,'resumeAgent','',['z']);context.collaboration[0].threadId='root';
assert(project([context]).calls[0].contextual);
const preview=step(32,'wait','p',['x']);
delete preview.collaboration;
preview.preview={tool:'wait',senderThreadId:'p',receiverThreadIds:['x'],agentsStates:{x:{status:'completed'}}};
const old=project([preview]);assert(old.calls[0].attention&&old.columns[0].inbound);
assert.equal(old.threads.get('x').last.status,'completed');
const unknown=step(34,'constructor','__proto__',['constructor'],states('constructor'));
assert.equal(project([unknown]).threads.size,2);
const d={scope:{runId:'r',through:11},steps:new Map(),events:new Set(),offset:0,total:null};
const page={sessionId:'s',steps:[a],snapshotThrough:11,total:1,nextOffset:1,hasMore:false};
for(const patch of [{sessionId:'other'},{steps:[b]},{steps:[{...a,runId:'later'}]},{steps:[{...a,collaboration:[{eventId:11},{eventId:999}]}]},
 {steps:[{...a,type:'toolCall'}]},{snapshotThrough:12},{hasMore:true},{nextOffset:0},{steps:[],nextOffset:0,hasMore:true}]){
 assert.throws(()=>validate(d,{...page,...patch},'s'));assert.equal(d.steps.size,0);
}
validate(d,page,'s');assert.equal(d.steps.size,1);
assert.throws(()=>validate(d,page,'s'));
assert.throws(()=>validate({...d,steps:new Map(),events:new Set(),offset:0,scope:{runId:'r',through:0}},page,'s'));
console.log('PASS collaboration projection, partial waits, missing identities, old previews, snapshot and page guards');
