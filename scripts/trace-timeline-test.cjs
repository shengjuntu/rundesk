// No runtime, browser or network dependencies. Only recorded pairs may count as work.
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-timeline.js');
const {project,pack}=window.RunDeskTimeline;
const at=s=>'2026-03-01T00:00:'+s+'Z';
const item={kind:'model',type:'modelCall',clock:'kun_worker',status:'completed',startObserved:true,endObserved:true,
  start:at('01.999900'),end:at('03.000100'),durationMs:1000,evidence:[{eventId:1},{eventId:200}]};
const rows=[
  {...item,id:'mixed',type:'run',clock:'mixed_host_and_worker'},
  {...item,id:'a'}, {...item,id:'b',end:at('02.9999')},
  {...item,id:'zero',start:at('03.000100'),durationMs:0},
  {...item,id:'incomplete',endObserved:false,end:undefined,durationMs:undefined,reportedDurationMs:50000},
  {...item,id:'ambiguous',issues:['ambiguous_pair'],durationMs:600000},
  {...item,id:'bad',start:'invalid',end:'invalid'},
  {...item,id:'inverted',end:at('00')},
  {...item,id:'point',point:true,type:'run/input',kind:'run',clock:'host_journal'},
  {...item,id:'transport',kind:'transport',type:'http',durationMs:5000,clock:'host_transport',end:at('06.9999')}
];
const ev=(eventId,time,clock='kun_worker')=>({eventId,time:at(time),clock});
const groups=project(rows,[ev(1,'01.999900'),ev(2,'02','host_journal'),ev(3,'03.000100'),ev(4,'02.999900'),ev(5,'04'),ev(50,'50')],null,10);
assert.deepEqual(groups.map(g=>g.clock),['kun_worker','host_journal','host_transport']);
const [kun,host,proxy]=groups;
assert.equal(kun.slowest.id,'a');
assert.equal(kun.longest.ms,1000);
assert(kun.unstable);
assert.equal(kun.gaps.length,2);
assert.equal(kun.items[0].evidence.length,1);
assert.equal(kun.items[2].ms,0);
for(const row of kun.items.slice(3)){assert(row.issue);assert.equal(row.ms,null);}
assert.equal(host.items[0].span,false);
assert.equal(host.gaps.length,0);
assert.equal(proxy.slowest.ms,5000);
assert.equal(pack(kun.items.slice(0,3)).length,2);
assert.deepEqual(project([],[],null,0),[]);
assert.equal(project([],[ev(1,'01'),ev(2,'05')],null,0).length,0);
const large=Array.from({length:20000},(_,i)=>({...item,id:'n'+i}));
const dense=project(large,[],null,5)[0];
assert.equal(dense.items.length,20000);
assert.equal(pack(dense.items).length,6);
assert.equal(pack(dense.items).flat().length,20000);
console.log('PASS timeline model: clocks, precision, bounds, intervals, points, overlapping and dense activity.');
