'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../internal/web/trace-files.js');
const {diffLines,parallel,records,groupRows,expandStep}=window.RunDeskTraceFiles;
const step={id:'step-1',type:'fileChange',eventIds:[1,2],startObserved:true,endObserved:true,status:'completed',runId:'a',
  preview:{id:'item',changes:[
   {path:'src/lib.js',kind:{type:'update'},diff:'-a\n+b'},
   {path:'test/lib.js',kind:{type:'add'},patch:'+test'},
   {path:'src/old.js',kind:{type:'update',move_path:'src/new.js'}},
   {path:'src/foo.js',kind:{type:'delete'}}]}};
const rows=records(step);
assert.deepEqual(rows.map(r=>r.op),['update','add','move','delete']);
assert.equal(rows[2].destination,'src/new.js');
assert.equal(rows[3].mode,'none');
assert.equal(rows[1].content,'+test');
assert.equal(groupRows([...rows,...rows]).length,4);
assert.equal(groupRows([...rows,...rows])[0].items.length,2);
assert.equal(groupRows(records({...step,preview:{changes:[{},{path:'[preview truncated]'}]},previewTruncated:true})).length,2);
assert(records({...step,evidenceTruncated:true})[0].attention);
assert(!records({...step,issues:['ambiguous_pair']})[0].complete);
assert(!records({...step,endObserved:false})[0].complete);
assert(!records({...step,status:'failed'})[0].complete);
const tool=(name,args)=>({...step,type:'toolCall',preview:{call:{id:'q',function:{name,arguments:JSON.stringify(args)}}}});
const write=tool('write_file',{path:'a/1',content:'<img onerror=alert(1)>'});
assert.equal(records(write)[0].content,'<img onerror=alert(1)>');
assert.equal(records(tool('write_file',{path:'empty',content:''}))[0].mode,'write');
assert.equal(records(tool('edit_file',{path:'a/1',edits:[{oldText:'a',newText:''}]}))[0].edits.length,1);
for(const type of ['toolReplay','toolReuse','mcpToolCall','commandExecution'])assert.deepEqual(records({...write,type}),[]);
for(const name of ['bash','read_file','foo_write_file','mcp_write_file'])assert.deepEqual(records(tool(name,{path:'a'})),[]);
for(const status of ['replayed','reused'])assert.deepEqual(records({...write,status}),[]);
const sample=diffLines('--- a/f\r\n+++ b/f\r\n@@ -5,2 +6,3 @@ test\r\n alpha\r\n--- source\r\n+++ new source\r\n+c\r\n\\ No newline at end of file\r\n@@ -100 +102 @@\n-x\n+y');
assert.equal(sample.added,3);assert.equal(sample.removed,2);
assert.equal(sample.lines[4].before,6);assert.equal(sample.lines[5].after,7);
assert.equal(sample.lines.at(-1).after,102);
assert.equal(diffLines('-x\n+y').lines[0].before,undefined);
assert.equal(diffLines('--- a\n+++ b').added,0);
const parts=parallel(sample.lines);assert.equal(parts[4].right.text,'++ new source');assert.equal(parts[5].left,undefined);
const scope={runId:'a',through:2};
const source=async q=>{
  const event={id:q.eventId,sessionId:'s',method:q.eventId===1?'item/started':'item/completed',
    data:{runId:'a',params:{item:{type:'fileChange',id:'item',changes:[{path:'中文🙂.py',diff:'-🐟\n+🪴\n'}]}}}};
  const chars=[...JSON.stringify(event)],next=Math.min(chars.length,q.offset+9);
  return {data:{eventId:q.eventId,offset:q.offset,nextOffset:next,totalCharacters:chars.length,hasMore:next<chars.length,text:chars.slice(q.offset,next).join('')}};
};
(async()=>{
 const signal=new AbortController().signal;
 const full=await expandStep({...step,previewTruncated:true},'s',scope,source,signal);
 assert.equal(full.previewTruncated,false);assert.equal(records(full)[0].path,'中文🙂.py');assert.equal(records(full)[0].content,'-🐟\n+🪴\n');
 const bad=async q=>({data:{...((await source(q)).data),nextOffset:q.offset}});
 for(const args of [[step,'wrong',scope,source],[step,'s',{...scope,through:1},source],[step,'s',{...scope,runId:'b'},source],[step,'s',scope,bad],
   [{...step,evidenceTruncated:true},'s',scope,source],[{...step,preview:{id:'wrong'}},'s',scope,source]]){
   await assert.rejects(expandStep(...args,signal),/快照不一致/);
 }
 console.log('PASS exact paths, missing boundaries, Kun writes and replays, hunk numbers, Unicode chunks and evidence guards.');
})().catch(e=>{console.error(e);process.exitCode=1;});
