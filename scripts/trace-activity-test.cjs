// Pure projection invariants, independent of the mock HTML and browser.
'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-reader.js');
require('../internal/web/trace-terminal.js');
const {groups}=window.RunDeskTraceReader,{state,clean,validate,fullOutput}=window.RunDeskTerminal;
function entry(id){
 return {id,role:'tool',repeatKey:'same-request',command:{line:'python progress.py',outputKnown:true,exitCode:0},
  blocks:[{text:'result '+id}],activity:{id,sessionId:'s',runId:'r',type:'commandExecution',source:'codex_app_server',
   status:'completed',startObserved:true,endObserved:true,evidence:[{eventId:3},{eventId:5}],native:{threadId:'T',turnId:'t',itemId:id}}};
}
const calls=['a','b','c','d','e'].map(entry);
assert.deepEqual(groups(calls).map(g=>g.length),[5]);
assert.deepEqual(groups(calls,false).map(g=>g.length),[1,1,1,1,1]);
assert.deepEqual(groups(calls).flat(),calls);
for(const patch of [
 {activity:{runId:'r2'}},{activity:{native:{turnId:'other'}}},{activity:{native:{threadId:'other'}}},
 {activity:{source:'kun_sdk'}},{activity:{status:'pending'}},{activity:{status:'failed'}},{activity:{status:'cancelled'}},
 {activity:{endObserved:false}},{activity:{issues:['ambiguous_pair']}},{activity:{missing:['start']}},{activity:{evidenceTruncated:true}},
 {role:'system',activity:{kind:'transport'}},{role:'assistant'},{role:'reasoning'},{repeatKey:''},{repeatKey:'different'},
 {command:{exitCode:2}},{command:{outputKnown:false}},{command:{timedOut:true}},{command:{truncated:true}},
 {contentTruncated:true},{contentUnavailable:true},{contentPartial:true}
]){
 const rows=structuredClone(calls);
 if(patch.role)rows[2].role=patch.role;
 if(patch.activity)Object.assign(rows[2].activity,patch.activity);
 else if(patch.command)Object.assign(rows[2].command,patch.command);
 else Object.assign(rows[2],patch);
 assert.deepEqual(groups(rows).map(g=>g.length),[2,1,2],JSON.stringify(patch));
}
assert.deepEqual(state(entry('id')),['ok','已完成']);
for(const [key,val,expected] of [['timedOut',true,'bad'],['cancelled',true,'bad'],['exitCode',127,'bad'],['outputKnown',false,'warn']]){
 const row=entry('id'); row.command[key]=val;assert.equal(state(row)[0],expected);
}
assert.equal(clean('\x1b[31mred\x1b[0m\r\n\x1b]8\u202e'),'red\n\\u001b]8\\u202e');
const scope={through:6,runId:'r'},session={id:'s'};
const page={sessionId:'s',snapshotThrough:6,total:6,offset:0,nextOffset:5,entries:calls,hasMore:true};
validate(page,session,scope,0,'b',5);
for(const bad of [{entries:[...calls.slice(1),calls[1]]},{snapshotThrough:7},{sessionId:'other'},{nextOffset:0},{total:4},{hasMore:false}]){
 assert.throws(()=>validate({...page,...bad},session,scope,0,'b',5));
}
assert.throws(()=>validate(page,session,scope,0,'missing',5));
const event={sessionId:'s',id:5,method:'item/completed',data:{runId:'r',params:{turnId:'t',item:{id:'a',type:'commandExecution',aggregatedOutput:'汉字😃\nline 2'}}}};
function chunks(raw){
 const text=Array.from(JSON.stringify(raw));
 return async q=>{
  assert.equal(q.through,scope.through);assert.equal(q.kind,'event');assert.equal(q.eventId,5);
  const end=Math.min(text.length,q.offset+9);
  return {data:{eventId:5,text:text.slice(q.offset,end).join(''),totalCharacters:text.length,offset:q.offset,nextOffset:end,hasMore:end<text.length}};
 };
}
(async()=>{
 const ctrl=new AbortController();
 const expand=raw=>fullOutput(calls[0],scope,chunks(raw),ctrl.signal);
 assert.equal((await expand(event))[0].text,'汉字😃\nline 2');
 for(const patch of [{id:9},{sessionId:'foreign'},{method:'item/started'},{data:{runId:'other',params:event.data.params}}])
  await assert.rejects(expand({...event,...patch}));
 await assert.rejects(fullOutput(calls[0],{...scope,through:3},chunks(event),ctrl.signal));
 ctrl.abort();await assert.rejects(expand(event));
 console.log('PASS activity grouping barriers, output controls, snapshot and Unicode source checks');
})().catch(err=>{console.error(err);process.exitCode=1;});
