'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-topology.js');
require('../internal/web/trace-agents.js');
const {board,session}=window.RunDeskTopology;
const stamp=ms=>new Date(1700000000000+ms).toISOString();
function fixture(rows){
  const c={leader:'lead',work:[],dependencies:{},taskTimings:{}};
  for(const [id,preds,start,end,q] of rows){
    c.work.push({id,agent:preds.length?'worker':'lead',status:'completed'});
    c.dependencies[id]=preds;
    c.taskTimings[id]={created:stamp(q??start),startedAt:stamp(start),finishedAt:stamp(end)};
  }
  return c;
}
const diamond=()=>fixture([['a',[],0,100],['b',['a'],120,520,105],['c',['a'],100,300],['d',['a','b','c'],550,650]]);
const full=diamond();
full.work[2].status='failed';
const result=board(full);
assert.deepEqual(result.stats,{count:4,sum:800,span:650,peak:2,parallel:180,efficiency:800/1300,critical:600});
assert.deepEqual(result.nodes.map(n=>n.slack),[0,0,200,0]);
assert.equal(result.byId.get('b').wait,15);
assert.deepEqual(result.edges.filter(e=>e.critical).map(e=>e.u.id+e.v.id),['ab','bd']);
assert.equal(result.edges.filter(e=>e.redundant).length,1);
assert.deepEqual(result.byId.get('d').parents.map(n=>n.id),['a','b','c']);
const tie=diamond();
tie.taskTimings.c.finishedAt=stamp(500);
assert(board(tie).nodes.every(n=>n.critical));
assert.equal(board(tie).edges.filter(e=>e.critical).length,4);
const zero=board(fixture([['a',[],0,0]]));
assert.equal(zero.stats.critical,0);assert.equal(zero.stats.efficiency,null);
assert.equal(zero.stats.peak,null);
const consecutive=board(fixture([['a',[],0,1],['b',['a'],1,5],['c',['b'],5,9]]));
assert.equal(consecutive.stats.peak,1);assert.equal(consecutive.stats.parallel,0);
assert.equal(consecutive.stats.efficiency,1);
for(const corrupt of [
 c=>delete c.taskTimings.b.finishedAt,
 c=>c.taskTimings.b.startedAt='2026-01-01',
 c=>c.taskTimings.b.finishedAt=stamp(99),
 c=>c.taskTimings.b.startedAt=stamp(90),
 c=>c.work[1].status='working',
 c=>c.work[1].remoteId='outside',
 c=>c.dependencies.a=['d'],
 c=>c.dependencies.b=['b'],
 c=>c.dependencies.d=['unknown'],
 c=>c.dependencies.d=[],
 c=>c.work[2].id='a',
 c=>delete c.dependencies.c
]){
  const c=diamond();corrupt(c);
  const g=board(c);
  assert(g.reasons.length);assert.equal(g.stats.critical,undefined);
  assert(!g.nodes.some(n=>n.critical));
}
const old=diamond();
delete old.dependencies;
old.history=[{at:stamp(0)},{at:stamp(650)}];delete old.taskTimings;
Object.assign(old.work[1],{parent:'a',returned:true});
Object.assign(old.work[2],{parent:'b',agent:'checker'});
Object.assign(old.work[3],{parent:'a'});
assert.equal(board(old).stats.count,0);
assert.equal(board(old).byId.get('d').parents.length,0);
old.continuations={d:'b'};
assert.equal(board(old).byId.get('d').parents[0].id,'c');
assert(board(old).edges.every(e=>e.indirect));
// Independent oracle: enumerate paths and count occupied millisecond bins.
let seed=39274;
const random=n=>((seed=(seed*1664525+1013904223)>>>0)%n);
for(let sample=0;sample<160;sample++){
  const rows=[],routes=new Map(),timeline=[];
  for(let i=0;i<9;i++){
    const id=String(i),parents=rows.filter(()=>random(3)===0);
    if(i&&!parents.length)parents.push(rows[random(i)]);
    const begin=Math.max(0,...parents.map(x=>x[3]))+random(7),cost=random(19);
    rows.push([id,parents.map(x=>x[0]),begin,begin+cost]);
    routes.set(id,i?parents.flatMap(x=>routes.get(x[0]).map(r=>({value:r.value+cost,nodes:r.nodes+id}))):[{value:cost,nodes:id}]);
    for(let j=begin;j<begin+cost;j++)timeline[j]=(timeline[j]||0)+1;
  }
  const g=board(fixture(rows)),paths=[...routes.values()].flat(),max=Math.max(...paths.map(r=>r.value));
  assert.equal(g.stats.critical,max);
  assert.equal(g.stats.peak,Math.max(...timeline.filter(Boolean)));
  assert.equal(g.stats.parallel,timeline.filter(x=>x>1).length);
  for(const n of g.nodes)assert.equal(n.critical,paths.some(r=>r.value===max&&r.nodes.includes(n.id)));
}
const steps=['spawnAgent','wait_agent','sendInput'].map((tool,i)=>({
  id:'s'+i,start:stamp(i*100),end:stamp(i*100+80),startObserved:true,endObserved:true,status:'completed',eventIds:[i*2+1,i*2+2],
  collaboration:['start','end'].map((phase,j)=>({tool,phase,eventId:i*2+j+1,threadId:i===2?'worker':'root',
    receiverThreadIds:!i&&!j?[]:[i===2?'root':'worker']}))
}));
const g=session(window.RunDeskTraceAgents.project(steps));
assert.equal(g.edges.length,1);assert(g.edges[0].indirect);
assert.equal(g.stats.depth,1);assert.equal(g.stats.critical,undefined);assert.equal(g.longest[0].duration,80);
const early=session(window.RunDeskTraceAgents.playbackAt(steps,3));
assert.equal(early.longest.length,0);assert.equal(early.stats.count,1);
assert.equal(session(window.RunDeskTraceAgents.playbackAt(steps,1)).nodes.length,1);
console.log('PASS scheduler dependencies, 160 independent DAG checks, interval sweep, ties, legacy, missing and contradictory evidence, session prefixes');
