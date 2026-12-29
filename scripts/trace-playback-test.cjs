'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-agents.js');
const {playbackAt,playbackFrames}=window.RunDeskTraceAgents;
const task=(start,end,tool,from,targets,reports=[])=>({
  id:'step-'+start,type:'collabAgentToolCall',runId:'one',status:'completed',durationMs:742,
  start:'2026-12-29T04:05:06Z',end:'2026-12-29T04:05:07Z',eventIds:[start,end],
  startObserved:true,endObserved:true,preview:{prompt:'do not use merged content'},
  collaboration:[
    {phase:'start',eventId:start,tool,senderThreadId:from,receiverThreadIds:targets},
    {phase:'end',eventId:end,tool,senderThreadId:from,receiverThreadIds:targets,states:reports}
  ]
});
const spawn=task(5,9,'spawnAgent','root',['alice'],[{threadId:'alice',status:'running'}]);
spawn.collaboration[0].receiverThreadIds=[];
const wait=task(11,60,'wait','root',['alice','bob'],[{threadId:'alice',status:'errored',message:'late failure'}]);
wait.status='failed';wait.issues=['failed'];wait.collaboration[0].states=['alice','bob'].map(threadId=>({threadId,status:'running'}));
const input=task(19,24,'sendInput','alice',['review']);
input.collaboration[0].prompt='check';input.collaboration[1].prompt='later instruction';
const steps=[input,spawn,wait],original=JSON.stringify(steps);
assert.deepEqual(playbackFrames(steps),[5,9,11,19,24,60]);
assert.equal(playbackAt(steps,4).threads.size,0);
const first=playbackAt(steps,5);
assert.equal(first.root,'');assert.equal(first.threads.size,1);
assert.deepEqual(first.calls[0].targets,[]);assert(!first.calls[0].attention);
assert(!JSON.stringify(first.calls).includes('alice'));
const partial=playbackAt(steps,11),active=partial.calls.at(-1);
assert.equal(partial.root,'root');assert(active.parallel&&!active.attention&&!active.failed&&active.step.awaiting);
assert.deepEqual(active.step.eventIds,[11]);assert(!active.step.durationMs&&!active.step.end);
assert.deepEqual(active.missing,[]);assert.equal(partial.threads.get('alice').last.status,'running');
assert(!/late failure|merged content|review|errored/.test(JSON.stringify(partial.calls)));
const middle=playbackAt(steps,19);
assert(!JSON.stringify(middle.calls).includes('later instruction'));
const finish=playbackAt(steps,60);
assert.equal(finish.threads.get('alice').last.status,'errored');assert(finish.calls[1].failed);
assert.deepEqual(finish.calls[1].missing,['bob']);
assert.deepEqual(finish.columns.map(c=>c.o.event),playbackFrames(steps));
assert.deepEqual(playbackAt(steps,11),partial);assert.equal(JSON.stringify(steps),original);
const old=task(4,8,'wait','p',['b']);
delete old.collaboration;old.preview={tool:'wait',senderThreadId:'p',receiverThreadIds:['b'],agentsStates:{b:{status:'completed'}}};
assert.deepEqual(playbackFrames([old]),[8]);assert.equal(playbackAt([old],4).calls.length,0);
assert.equal(playbackAt([old],8).calls[0].obs[0].phase,'preview');
const unfinished=task(12,13,'wait','p',['b']);unfinished.collaboration.pop();unfinished.endObserved=false;
assert(playbackAt([unfinished],12).calls[0].step.awaiting);
const many=Array.from({length:250},(_,i)=>task(i+1,1000+i,'wait','p',['t'+i]));
assert.equal(playbackAt(many,1008).calls.filter(c=>c.step.awaiting).length,241);
console.log('PASS ordinal playback, interleaved calls, withheld outcomes, rewind, legacy previews and partial evidence');
