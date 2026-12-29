// Build the read-only UI fixture with "node scripts/trace-files-demo.cjs > demo.html".
// Synthetic data only. There are no filesystem, network or live control adapters.
'use strict';
const fs=require('node:fs'),path=require('node:path');
function setupExample(initial,graph){
  const live=initial==='live';
  window.rdText=x=>x;
  window.el=(tag,attrs={},...children)=>{
    const node=document.createElement(tag);
    for(const [k,v] of Object.entries(attrs)){
      if(k.startsWith('on'))node.addEventListener(k.slice(2),v);
      else if(v!=null&&v!==false)node.setAttribute(k,v===true?'':v);
    }
    for(const c of children.flat())if(c!=null)node.append(c instanceof Node?c:document.createTextNode(String(c)));
    return node;
  };
  window.fixtureErrors=[];
  window.toast=x=>{fixtureErrors.push(String(x));document.querySelector('#demo-note').textContent=String(x);};
  window.safe=async fn=>{try{return await fn();}catch(e){toast(e);}};
  window.button=(txt,fn,cls='')=>el('button',{class:cls,type:'button',onclick:()=>safe(fn)},txt);
  window.state={sessions:[],session:null};
  const stamp=ms=>new Date(Date.UTC(2026,11,29,6,30,0)+ms).toISOString();
  const file='web/trace/timeline.js';
  const diff=[
    '--- a/web/trace/timeline.js','+++ b/web/trace/timeline.js',
    '@@ -38,7 +38,11 @@ export function measure(call) {',
    '   const start = call.startedAt;','   const end = call.finishedAt;',
    '-  const elapsed = (end || start) - start;','+  const sameClock = call.startClock === call.endClock;',
    '+  const complete = start != null && end != null;','+  if (!complete || !sameClock || end < start) {',
    '+    return { duration: null, status: "unknown" };','+  }',
    '   return {','-    duration: Math.max(0, elapsed),','+    duration: end - start,','     status: call.status','   };'
  ].join('\n');
  const longText=Array.from({length:320},(_,i)=>'+check('+i+', "边界记录缺失时，耗时应显示未知");').join('\n');
  const change=(path,diff,kind='update')=>({path,diff,kind:{type:kind}});
  function boardExample(topology=false){
    document.querySelector('.ra-playback [data-playing=true] .rp-play')?.click();
    const agents=[['editor','周报负责人'],['research','数据研究'],['review','图表复核'],['sources','来源核对']].map(([id,name])=>({id,name}));
    const work=[['lead','editor'],['numbers','research','lead'],['charts','review','lead'],
      ['check','sources','numbers'],['resume','research','lead'],['retry','review','lead'],['summary','editor']]
      .map(([id,agent,parent])=>({id,agent,parent}));
    const queued={status:'queued'},working={status:'working'},done={status:'completed',handled:true};
    const history=[
      {lead:working},
      {lead:done,numbers:queued,charts:queued,retry:queued},
      {numbers:working,charts:working},
      {numbers:done,check:queued},
      {check:working,charts:{status:'failed',handled:true}},
      {check:done,numbers:{...done,returned:true},resume:queued},
      {resume:working,retry:working},
      {resume:done,retry:done,summary:queued},
      {summary:working},
      {summary:done}
    ].map((changes,i)=>({changes,rounds:i>=7?2:1,at:stamp([0,1250,1450,3850,5500,8900,9100,10900,11100,12700][i]),status:i===9?'completed':'running'}));
    const c={id:'demo-board',goal:'外贸周报 · 核对数据来源与图表口径',leader:'editor',agents,work,history,continuations:{resume:'numbers'}};
    if(!topology)return window.RunDeskBoardReplay(c);
    // Synthetic local queue timestamps are independent of polling snapshots.
    c.dependencies={lead:[],numbers:['lead'],charts:['lead'],check:['numbers'],resume:['check'],retry:['lead'],
      summary:['lead','numbers','charts','check','resume','retry']};
    const times=[[0,0,1200],[1300,1400,3800],[1250,1400,5400],[3900,4000,8800],
      [8900,9000,10800],[1300,9000,10300],[10900,11000,12600]];
    c.taskTimings={};
    work.forEach((w,i)=>{
      const [q,a,b]=times[i];
      c.taskTimings[w.id]={created:stamp(q),startedAt:stamp(a),finishedAt:stamp(b)};
      for(const f of history)Object.assign(w,f.changes[w.id]);
    });
    window.RunDeskTopology.open(window.RunDeskTopology.board(c),{sample:true});
  }
  function demo(kind){
    const kun=kind==='kun',sid='example-'+kind;
    const steps=[],events=[],runs=[{id:'review',status:'completed',question:kun?'调整运行配置并写入测试结果':'修复缺少结束事件时的耗时展示'},
      {id:'check',question:'只读检查现有记录',status:'completed'}];
    function add(id,ms,elapsed,type,value,status='completed'){
      const preview=kun?value:{...value,type,id:'item-'+id,status};
      const step={id:'step-'+id,type,sessionId:sid,runId:'review',status,start:stamp(ms),end:stamp(ms+elapsed),durationMs:elapsed,
        eventIds:[id,id+1],startObserved:true,endObserved:true,association:'observed',issues:status==='failed'?['failed']:[],missing:[],
        title:kun?value.call.function.name:type==='fileChange'?'文件变更':type==='commandExecution'?value.command:'助手消息',
        clock:kun?'Kun worker event time retained by host':'host journal receive time',
        preview,previewOnly:true,previewTruncated:false};
      if(kun)step.workerSequences=[id+40,id+41];
      for(const i of [0,1]){
        const data=kun?{runId:'review',sequence:id+40+i,revision:id+i,sessionId:sid,data:preview}:
          {params:{turnId:'review',item:preview}};
        events.push({sessionId:sid,id:id+i,time:i?step.end:step.start,method:(kun?'kun/tool.':'item/')+(i?'completed':'started'),data});
      }
      if(id===45){
        step.previewTruncated=true;
        step.preview={...preview,changes:[change('tests/clock-boundaries.txt',longText.slice(0,410)+' [preview truncated]','add')]};
      }
      steps.push(step);
    }
    const versions=[];
    if(initial==='artifacts'){
      runs[0].question='导出季度销售明细与复核报告';
      runs[1].question='生成销售报告初稿';
      const root='outputs/'+sid+'/',data='region,total\nEU,120\n';
      function write(id,ms,name,body){
        const path=root+name;
        if(kun)add(id,ms,390,'toolCall',{step:id,call:{id:'write-'+id,function:{name:'write_file',arguments:JSON.stringify({path,content:body})}},status:'succeeded',output:'ok'},'succeeded');
        else add(id,ms,390,'fileChange',{changes:[change(path,'@@ -0,0 +1,'+body.trimEnd().split('\n').length+' @@\n'+body.trimEnd().split('\n').map(l=>'+'+l).join('\n')+'\n','add')]});
      }
      write(12,2000,'tables/summary.csv',data);
      write(24,4800,'notes/checklist.md','# Review\n\n- Currency: USD\n');
      const file=(name,change,sha256,size,step,prev,old=false)=>{
        const runId=old?'check':'review',eventId=old?7:53;
        versions.push({path:root+name,change,sha256,size,previousSha256:prev,eventId,runId,time:stamp(old?800:9000),
          ...(step?{source:'verified',stepId:'step-'+step,stepType:kun?'write_file':'fileChange',evidence:[step,step+1]}:{source:'unknown'})});
      };
      file('tables/summary.csv','created','3f2cd5b949eebe4628520db9d26288d041b9a74dd8cfbd9251f64f8db2849022',20,12);
      file('notes/checklist.md','created','8e9779805ae6485bc8ca8d1a3323612ae2c801a483880b0403ece1313acc2b23',26,24);
      file('sales-report.pdf','updated','594fb1595c1d9d204130c1fa19f33c08bda06a4c47b0950616ba3523471682a2',285120,null,'d9e150b6557df68d5f97204bd9c5a5826e9bde585dccd51d26e2c3132f2e21ee');
      file('charts/overview.png','created','d4658a707bafe87d1dee654ab6866050832a9b3ff6e16decb30decf69c36f7c2',78420);
      file('draft.txt','removed',null,null,null,'303b0e6e6793ed8b37ec9f61647cd711e72fe7b4aeee9b05ff6684bf48b3706a');
      file('sales-report.pdf','created','d9e150b6557df68d5f97204bd9c5a5826e9bde585dccd51d26e2c3132f2e21ee',198144,null,null,true);
      file('draft.txt','created','303b0e6e6793ed8b37ec9f61647cd711e72fe7b4aeee9b05ff6684bf48b3706a',118,null,null,true);
      for(const [id,runId] of [[7,'check'],[53,'review']]){
        events.push({id,sessionId:sid,method:'artifact/manifest',time:stamp(id===7?800:9000),data:{runId,basis:'changed_outputs_at_completion',count:id===7?2:5}});
      }
      events.sort((a,b)=>a.id-b.id);
    }else if(initial==='activity'||live){
      runs[0].question='定位导出失败，修复后重新验证';
      const cwd='/work/weekly-report';
      const cmd=(id,start,len,line,stdout,exitCode=0,stderr='')=>{
        const status=exitCode?'failed':'completed';
        if(kun){
          const call={id:'bash-'+id,function:{name:'bash',arguments:JSON.stringify({command:line,cwd})}};
          add(id,start,len,'toolCall',{step:id,call,status,isError:!!exitCode,output:JSON.stringify({stdout,stderr,exitCode})},status);
        }else add(id,start,len,'commandExecution',{command:line,cwd,exitCode,aggregatedOutput:stdout+(stderr?'\n'+stderr:'')},status);
      };
      if(!kun)add(2,0,180,'agentMessage',{text:'先核对数据同步进度，再运行周报导出测试。'});
      for(let i=0;i<5;i++)cmd(4+2*i,300+i*675,140+i*18,'python tools/progress.py','Sync  '+(20+i*20)+'%  ·  '+(24+i*24)+' / 120 records');
      cmd(18,3830,1460,'python -m pytest tests/test_export.py -q',
        'F.                                                        [100%]\n2 tests collected',
        1,'FAIL  test_export_preserves_currency\n\n  expected   USD\n  received   CNY\n\n  tests/test_export.py:37  AssertionError\n1 failed, 1 passed in 1.46s');
      cmd(21,5420,90,'cat config/report.json','{ "currency": "CNY", "format": "csv" }');
      if(!kun)add(28,5910,410,'fileChange',{changes:[change('config/report.json','@@ -1 +1 @@\n-{ "currency": "CNY", "format": "csv" }\n+{ "currency": "USD", "format": "csv" }')]});
      else add(28,5910,410,'toolCall',{step:28,call:{id:'edit-28',function:{name:'edit_file',arguments:JSON.stringify({path:'config/report.json',edits:[{oldText:'CNY',newText:'USD'}]})}},output:'ok'});
      cmd(32,6600,1080,'python -m pytest tests/test_export.py -q','..                                                        [100%]\n2 passed in 1.08s');
      cmd(36,7900,1660,'python tools/export.py --format csv','120 rows · USD\nSaved reports/weekly.csv');
      cmd(42,9900,310,'python tools/verify.py --verbose',Array.from({length:650},(_,i)=>'Row '+(i+1)+'   checksum verified').join('\n')+'\nValidation complete');
      if(!kun)add(50,10800,450,'agentMessage',{text:'计价单位已改为 USD，两项测试通过。已导出 **120 条记录**。'});
    }else if(!kun&&initial==='agents'){
      runs[0].question='核对一份贸易周报的数据来源与图表口径';
      const root='editor',a='research',b='review',c='sources';
      const running={status:'running'};
      const done=message=>({status:'completed',message});
      function call(id,tool,sender,targets,prompt,after={},before={}){
        const name={spawnAgent:'委派',sendInput:'补充说明',wait:'等待回报',resumeAgent:'恢复线程'}[tool];
        const item={tool,senderThreadId:sender,receiverThreadIds:targets,prompt,agentsStates:after};
        add(id,(id-10)*300,tool==='wait'?690:160,'collabAgentToolCall',item);
        const step=steps.at(-1);
        step.title=name+' · '+targets.join('、');
        step.collaboration=[before,after].map((states,i)=>{
          const e=events[events.length-2+i],params=e.data.params;
          params.threadId=sender;e.data.runId='review';
          const ids=i||tool!=='spawnAgent'?targets:[];
          params.item={...params.item,receiverThreadIds:ids,agentsStates:states,status:i?'completed':'inProgress'};
          return {eventId:e.id,phase:i?'end':'start',senderThreadId:sender,threadId:sender,tool,
            receiverThreadIds:ids,prompt,states:Object.entries(states).map(([threadId,r])=>({threadId,...r}))};
        });
      }
      call(10,'spawnAgent',root,[a],'核对周报中的出口增速，确认统计区间、原始来源和单位。',{[a]:running});
      call(13,'spawnAgent',root,[b],'独立复核图表中的同比和环比，标出需要修改的图注。',{[b]:running});
      call(16,'spawnAgent',a,[c],'核对原表里的币种和计量单位。',{[c]:running});
      call(19,'sendInput',root,[b],'请优先核对第三张图。');
      call(22,'wait',a,[c],'',{[c]:done('原表按美元计价，单位为百万美元。')});
      call(26,'wait',root,[a,b],'',{[a]:done('已核对原表。正文采用累计同比，第三张图采用单月同比。')},{[a]:running,[b]:running});
      call(30,'wait',root,[b],'',{[b]:{status:'errored',message:'缺少第三张图的原始数据，无法复算。'}});
      call(34,'resumeAgent',root,[b],'',{[b]:running});
      call(38,'sendInput',root,[b],'已补充第三张图的原表，请再次核对。');
      call(42,'wait',root,[b],'',{[b]:done('复核通过。建议将图注改成“当月出口额同比变化”。')});
      add(49,12000,500,'agentMessage',{text:'来源核对完成，图表复核在补充原表后通过。'});
    }else if(!kun){
      add(10,100,1500,'commandExecution',{command:'node --test tests/clock.test.js',aggregatedOutput:'1 failing test'},'failed');
      add(16,1900,900,'fileChange',{changes:[change(file,'@@ -1,2 +1,3 @@\n export function measure(call) {\n+  // Use only timestamps retained for this call.\n   const start = call.startedAt;')]});
      add(23,3200,2100,'fileChange',{changes:[change(file,diff),change('tests/clock.test.js','@@ -0,0 +1,5 @@\n+import { measure } from "../web/trace/timeline.js";\n+test("missing end", () => {\n+  const call = { startedAt: 0 };\n+  assert.equal(measure(call).duration, null);\n+});','add')]});
      add(29,5500,700,'fileChange',{changes:[change('docs/trace.md','@@ -3 +3 @@\n-未完成的记录显示为 0 毫秒。\n+没有结束记录时，耗时显示为未知。')]});
      add(36,7000,250,'fileChange',{changes:[change('web/legacy/timeline.js','@@ -12 +11,0 @@\n-export const fallback = 0;','delete')]},'failed');
      add(45,7800,520,'fileChange',{changes:[change('tests/clock-boundaries.txt',longText,'add')]});
      add(51,8500,2190,'commandExecution',{command:'node --test tests/clock.test.js',aggregatedOutput:'All tests passed'});
      add(54,10800,1250,'agentMessage',{text:'已修复缺失时间边界的展示，旧版辅助文件的删除步骤失败。'});
    }else{
      const call=(i,name,args,failed=false)=>({step:i,call:{id:'tool-'+i,function:{name,arguments:JSON.stringify(args)}},status:failed?'rejected':'succeeded',isError:failed,output:failed?'denied':'ok'});
      add(12,0,410,'toolCall',call(1,'read_file',{path:'settings.json'}));
      add(20,1000,220,'toolCall',call(2,'write_file',{path:'settings.json',content:'{\n  "timeout": 30,\n  "retry": 1\n}'}));
      add(30,1700,180,'toolCall',call(3,'edit_file',{path:'settings.json',edits:[{oldText:'"timeout": 30',newText:'"timeout": 90'},{oldText:'"retry": 1',newText:'"retry": 2'}]}));
      add(40,2750,52,'toolCall',call(4,'write_file',{path:'output/results.csv',content:'run,status\n1,passed\n'},true),'failed');
    }
    const meta={sessionId:sid,snapshotThrough:56,schemaVersion:1},clock=kun?'kun_worker':'host_journal';
    const activities=steps.map(s=>({id:s.id,sessionId:sid,runId:s.runId,kind:s.type==='agentMessage'?'message':'tool',type:s.type,
      source:kun?'kun_sdk':'codex_app_server',clock,status:s.status,startObserved:true,endObserved:true,start:s.start,end:s.end,
      durationMs:s.durationMs,issues:s.issues,missing:[],native:kun?{step:s.preview.step,workerSequence:s.workerSequences[0]}:{itemId:s.preview.id},
      evidence:s.eventIds.map((eventId,i)=>({eventId,workerSequence:s.workerSequences?.[i],readWith:'event'}))}));
    const transcript=steps.map((s,i)=>({id:s.id,activity:activities[i],role:s.type==='agentMessage'?'assistant':'tool',title:s.title,
      contentTruncated:s.previewTruncated,blocks:s.type==='fileChange'?s.preview.changes.map(c=>({kind:'diff',path:c.path,text:c.diff})):
      [{kind:s.type==='agentMessage'?'text':'code',text:s.preview.text||s.preview.prompt||s.preview.tool||s.preview.aggregatedOutput||s.preview.call?.function.arguments}]}));
    for(const entry of transcript){
      const step=steps.find(s=>s.id===entry.id),p=step.preview;
      if(step.type!=='commandExecution'&&p.call?.function?.name!=='bash')continue;
      const args=kun?JSON.parse(p.call.function.arguments):p,out=kun?JSON.parse(p.output):p;
      const blocks=kun?['stdout','stderr'].map(label=>({kind:'code',label,text:out[label]})):[{kind:'code',label:'结果',text:out.aggregatedOutput||''}];
      entry.command={line:args.command,directory:args.cwd,exitCode:out.exitCode,outputKnown:true};
      if(kun)entry.activity.native.callId=p.call.id;
      entry.title=args.command;
      entry.outputs=blocks.filter(b=>b.text).map(b=>({...b,text:b.text.slice(0,12000)}));
      entry.contentTruncated=blocks.some(b=>b.text.length>12000);
      entry.blocks=[{kind:'code',label:'命令',text:args.command},...entry.outputs];
      if(!out.exitCode&&!entry.contentTruncated)entry.repeatKey=args.command;
    }
    const observations=events.map(e=>({eventId:e.id,runId:'review',sessionId:sid,method:e.method,time:e.time,clock,kind:'event',native:{workerSequence:e.data.sequence}}));
    const session={id:sid,workspaceId:'demo-workspace',runtimeKind:kind,title:'RunDesk v0.89.0 · 离线演示 · 模拟数据',observeHTTP:false};
    if(live){
      runs[0].question='核对同步进度，定位导出测试失败';
      runs[1].question='修正币种，重新导出并验证周报';
      session.status='running';
      for(const e of events){
        const item=e.data.params.item;
        if(e.id>=28)e.data.params.turnId='check';
        if(e.method==='item/started')e.data.params.item={id:item.id,type:item.type,command:item.command,cwd:item.cwd,status:'running'};
      }
      for(const [id,ms,runId,method] of [[1,-100,'review','run/input'],[23,5550,'review','run/state'],[25,5800,'check','run/input'],[56,11300,'check','run/state']]){
        events.push({id,sessionId:sid,time:stamp(ms),method,data:{runId,...(method==='run/input'?{text:runs[runId==='check'?1:0].question}:{status:'completed'})}});
      }
      events.sort((a,b)=>a.id-b.id);
      for(const [i,s] of steps.entries())if(s.eventIds[0]>=28)s.runId=activities[i].runId='check';
      observations.splice(0,observations.length,...events.map(e=>({eventId:e.id,runId:e.id>=25?'check':'review',sessionId:sid,method:e.method,time:e.time,clock,kind:'event'})));
    }
    return {steps,events,runs,session,meta,activities,observations,transcript,versions};
  }
  // Only project facts already visible at this host boundary, including the
  // raw start event of an in-progress command. Never reuse its final output.
  function snapshot(source,cut){
    const events=source.events.filter(e=>e.id<=cut),steps=[],activities=[],transcript=[];
    for(const [i,s] of source.steps.entries()){
      if(s.eventIds[0]>cut)continue;
      const a=source.activities[i],entry=source.transcript[i];
      if(s.eventIds[1]<=cut){steps.push(s);activities.push(a);transcript.push(entry);continue;}
      const preview=events.find(e=>e.id===s.eventIds[0]).data.params.item;
      const open={end:undefined,durationMs:undefined,status:'running',endObserved:false,issues:[]};
      steps.push({...s,...open,preview,eventIds:[s.eventIds[0]]});
      const activity={...a,...open,evidence:a.evidence.slice(0,1)};
      activities.push(activity);
      const cmd=entry.command?{command:{line:preview.command,directory:preview.cwd,outputKnown:false},outputs:[]}: {};
      transcript.push({id:s.id,role:entry.role,activity,title:s.title,...cmd,blocks:[{kind:'text',text:preview.command||'处理中…'}]});
    }
    const runs=source.runs.filter((_,i)=>cut>=(i?25:1)).map((r,i)=>({...r,status:cut>=(i?56:23)?'completed':'running'}));
    return {...source,meta:{...source.meta,snapshotThrough:cut},events,steps,runs,activities,transcript,observations:source.observations.filter(e=>e.eventId<=cut)};
  }
  window.chooseExample=(kind='codex',panel=initial==='artifacts'?'artifacts':initial==='activity'||live?'trace':kind==='kun'?'files':initial)=>{
    const source=window.example=demo(kind);
    let at=source.events.findIndex(e=>e.id===7);
    state.session=source.session;state.sessions=[state.session];
    window.demoRequests=[];
    window.api=async(url,opt={})=>{
      const u=new URL(url,'https://example.invalid'),q=u.searchParams,k=q.get('kind');
      const run=q.get('runId'),id=q.get('stepId');let offset=Number(q.get('offset')||0),limit=Number(q.get('limit')||50);
      const eventId=Number(q.get('eventId')),after=Number(q.get('after')||0);
      demoRequests.push({url,method:opt.method||'GET'});
      if(opt.method&&opt.method!=='GET')throw Error('仅支持离线检查');
      const cut=live?Number(q.get('through')??source.events[at].id):56;
      if(live&&cut>source.events[at].id)throw Error('尚未收到该事件，请检查编号。');
      const f=live?snapshot(source,cut):source;
      if(k==='checkpoints'){
        const all=f.events.filter(e=>e.id>after).reverse();
        const events=all.slice(0,limit).map(({id,method,time})=>({id,method,time}));
        return {sessionId:f.session.id,data:{through:cut,after,pending:all.length,events,hasMore:all.length>limit,nextThrough:all.length>limit?events.at(-1).id-1:0}};
      }
      const filter=rows=>rows.filter(r=>!run||r.runId===run);
      const page=(name,rows)=>{
        const nextOffset=Math.min(rows.length,offset+limit);
        return {data:{...f.meta,[name]:rows.slice(offset,nextOffset),total:rows.length,offset,nextOffset,hasMore:nextOffset<rows.length}};
      };
      if(u.pathname.endsWith('/'+f.session.id))return f.session;
      if(u.pathname.endsWith('/capabilities'))return {backend:kind,queries:['steps','activity','observations','artifacts','transcript','event']};
      if(u.pathname.endsWith('/events'))return f.events.filter(e=>e.id>after);
      const stateSnapshot={runId:'review',status:'completed',revision:70,phase:'finished',step:4,actions:{},modules:{},budget:{},messages:[]};
      if(u.pathname.endsWith('/kun/state'))return stateSnapshot;
      if(u.pathname.includes('/kun/snapshots/'))return {sequence:Number(u.pathname.split('/').at(-1)),state:stateSnapshot};
      if(k==='events')return {data:{through:f.meta.snapshotThrough}};
      if(k==='runs')return page('runs',f.runs);
      const selectedSteps=()=>filter(f.steps).filter(x=>(!q.get('type')||q.get('type')===x.type)&&
        (!q.get('query')||JSON.stringify(x.preview).toLowerCase().includes(q.get('query').toLowerCase()))&&(k!=='issues'||x.issues.length));
      if(k==='steps'||k==='issues'){
        const rows=selectedSteps(),order=q.get('sort');
        if(order==='duration_asc'||order==='duration_desc')rows.sort((a,b)=>a.durationMs==null?Number(b.durationMs!=null):b.durationMs==null?-1:(a.durationMs-b.durationMs)*(order==='duration_asc'?1:-1));
        return page('steps',rows);
      }
      if(k==='step')return {data:filter(f.steps).find(x=>x.id===id)};
      if(k==='artifacts'){
        const term=(q.get('query')||'').toLowerCase();
        const all=filter(f.versions);
        const matches=all.filter(v=>(!id||id===v.stepId)&&(q.get('type')==='path'?v.path===q.get('query'):v.path.toLowerCase().includes(term)))
          .map(v=>{const group=all.filter(r=>r.path===v.path);return {...v,revision:group.length-group.indexOf(v),revisions:group.length};});
        const result=page('entries',matches);
        result.data.confirmed=matches.filter(v=>v.source==='verified').length;
        result.data.removed=matches.filter(v=>v.change==='removed').length;
        return result;
      }
      if(u.pathname.endsWith('/files'))return f.versions.filter(v=>v.runId==='review'&&v.sha256).map(v=>({path:v.path,name:v.path.split('/').at(-1),size:v.size,modified:v.time}));
      if(u.pathname.endsWith('/file')&&q.get('verify')==='1'){
        const current=f.versions.find(v=>v.runId==='review'&&v.path===q.get('path'));
        if(!current?.sha256||current.sha256!==q.get('sha256'))throw Object.assign(Error('模拟版本变化'),{status:current?.sha256?409:410});
        return {verified:true,simulated:true,sha256:current.sha256,size:current.size};
      }
      if(k==='transcript'){
        const commands=q.get('type')==='command';
        const rows=f.transcript.filter(e=>(!run||e.activity.runId===run)&&(!commands||e.command))
          .map(({outputs,...e})=>commands?{...e,blocks:outputs}:e);
        if(q.get('sort')==='latest'&&rows.length)offset=Math.floor((rows.length-1)/limit)*limit;
        if(id){
          const i=rows.findIndex(e=>e.id===id);
          if(i<0)throw Error('所选范围内无此步骤');
          offset=Math.floor(i/limit)*limit;
        }
        return page('entries',rows);
      }
      if(k==='activity')return page('activity',filter(f.activities));
      if(k==='observations'){
        const all=filter(f.observations).filter(e=>e.eventId>after),part=all.slice(0,limit);
        return {data:{...f.meta,observations:part,hasMore:all.length>limit,nextAfter:part.at(-1)?.eventId||after}};
      }
      if(k==='statistics'){
        const found=selectedSteps(),complete=found.filter(s=>s.endObserved);
        const timingRuns=live?f.runs.filter(x=>!run||x.id===run).map(r=>{
          const events=f.events.filter(e=>e.data?.runId===r.id),start=events[0]?.time,end=events.find(e=>e.method==='run/state')?.time;
          return {runId:r.id,status:r.status,startMethod:'run/input',endMethod:end?'run/state':undefined,start,end,
            startObserved:!!start,endObserved:!!end,complete:!!end,clock:'host_journal',
            durationMs:end?Date.parse(end)-Date.parse(start):undefined,observedElapsedMs:Date.parse(end||f.events.at(-1).time)-Date.parse(start)};
        }):found.length?[{runId:'review',startMethod:'run/input',complete:true,status:'completed',clock:'host_journal',durationMs:kind==='kun'?3060:12200}]:[];
        const byType=[...new Set(found.map(s=>s.type))].map(type=>{
          const group=found.filter(s=>s.type===type),known=group.filter(s=>s.endObserved);
          return {type,stepCount:group.length,completeDurationSteps:known.length,withoutCompleteDuration:group.length-known.length,workDurationMs:known.reduce((n,s)=>n+s.durationMs,0)};
        });
        return {data:{...f.meta,steps:found.length,attentionSteps:found.filter(s=>s.issues.length).length,withoutCompleteDuration:found.length-complete.length,
          timing:{runs:timingRuns,byType,completeDurationSteps:complete.length,withoutCompleteDuration:found.length-complete.length,
          knownWorkDurationMs:complete.reduce((n,s)=>n+s.durationMs,0),slowestSteps:complete.sort((a,b)=>b.durationMs-a.durationMs).slice(0,10)}}};
      }
      if(k==='event'){
        const item=f.events.find(e=>e.id===eventId);
        if(!item)throw Error('未找到演示事件');
        const text=[...JSON.stringify(item,null,2)],nextOffset=Math.min(text.length,offset+limit);
        return {data:{offset,nextOffset,eventId,text:text.slice(offset,nextOffset).join(''),totalCharacters:text.length,hasMore:nextOffset<text.length}};
      }
      if(k==='llm_requests')return page('requests',[]);
      throw Error('演示仅提供轨迹和文件记录');
    };
    const dialog=RunDeskDebug.open(source.session,{runId:initial==='artifacts'||live?'':'review',panel});
    const other=kind==='codex'?'kun':'codex';
    if(live){
      const progress=el('span',{id:'demo-note',style:'color:#496383;font-size:12px'});
      const control=button('停止模拟',()=>timer?stop():play(),'demo-play');
      const trigger=button('下一事件',()=>{stop();advance();},'demo-next');
      let timer=null;
      function update(){
        const done=at===source.events.length-1;
        progress.textContent='模拟事件 '+(at+1)+' / '+source.events.length;
        control.textContent=done?'重新演示':timer?'停止模拟':'继续模拟';
        trigger.disabled=done;
      }
      function stop(){clearInterval(timer);timer=null;update();}
      function advance(){
        if(!dialog.open){stop();return;}
        if(at<source.events.length-1)RunDeskDebug.notify(source.session.id,source.events[++at].id);
        if(at===source.events.length-1)stop();else update();
      }
      function play(){
        if(at===source.events.length-1){RunDeskDebug.close();chooseExample();return;}
        timer=setInterval(advance,2100);update();
      }
      dialog.addEventListener('close',stop,{once:true});
      dialog.querySelector('.debug-heading-actions').prepend(progress,control,trigger);
      dialog.querySelectorAll('[data-panel="analysis"],[data-panel="http"],[data-panel="agents"],[data-panel="artifacts"]').forEach(n=>n.hidden=true);
      play();return;
    }
    dialog.querySelector('.debug-heading-actions').prepend(button(kind==='codex'?'Kun 示例':'Codex 示例',()=>chooseExample(other)));
    if(initial==='agents'&&kind==='codex'){
      const launch=button('委派树回放',()=>boardExample(),'demo-tree');
      dialog.querySelector('.debug-heading-actions').prepend(button('执行拓扑',()=>boardExample(true),'demo-topology'),launch);
    }
    const note=el('span',{id:'demo-note',role:'status'});
    dialog.querySelector('.dialog-head').after(note);
    dialog.querySelectorAll('[data-panel="analysis"],[data-panel="http"],[data-debug-panel="analysis"],[data-debug-panel="http"]').forEach(n=>n.hidden=true);
  };
  document.querySelector('#codex').onclick=()=>chooseExample();
  if(live){document.querySelector('#kun').hidden=true;document.querySelector('#codex').textContent='重新演示';document.querySelector('#demo-welcome p').textContent='离线演示包含两轮模拟记录。暂停跟随后，模拟任务会继续运行。';}
  document.querySelector('#kun').onclick=()=>chooseExample('kun');
  // Opening two modal dialogs during the same navigation puts them in
  // one Escape group. Defer the workbench until the initial graph closes.
  if(graph){
    boardExample(true);
    document.querySelector('dialog.rtg').addEventListener('close',()=>chooseExample(),{once:true});
  }else chooseExample();
}
function html(initial='files',graph=false){
  const label=initial==='live'?'实时跟随与历史快照':initial==='artifacts'?'制品追踪':initial==='activity'?'活动流与命令终端':graph?'多 Agent 执行拓扑':initial==='agents'?'多 Agent 协作回放':'文件变更';
  const root=path.resolve(__dirname,'../internal/web');
  const files=(names,ext)=>names.map(name=>fs.readFileSync(path.join(root,name+'.'+ext),'utf8')).join('\n');
  const css=files(['style','product','kun','debug-trace','trace-reader','trace-terminal','trace-artifacts','trace-timeline','trace-files','trace-playback','trace-topology','trace-agents',...(initial==='live'?['trace-live']:[])],'css');
  const js=files(['kun-debug','kun-inspect','kun-panels','kun','trace-reader','trace-terminal','trace-artifacts','trace-timeline','trace-files','trace-playback','trace-topology','trace-agents',...(initial==='live'?['trace-live']:[]),'debug-trace'],'js');
  const boardCSS=initial==='agents'?'@scope (.cw-replay){'+files(['collaboration'],'css').replaceAll('.cw-replay',':scope')+'} .cw-replay{font:15px/1.6 system-ui,sans-serif;color:#24332e;width:min(1120px,96vw);padding:18px;border:1px solid #d3ded6;border-radius:16px;max-height:92vh}':'';
  const addon=initial==='agents'?'window.rdText=x=>x;\n'+files(['collaboration'],'js')+'\n':'';
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'">'+
    '<title>RunDesk 0.89.0 · ' +label+'演示</title><style>'+css+boardCSS+
    '\n#demo-welcome{margin:10vh auto;max-width:560px;padding:24px}#demo-note{color:#ae3d42}.debug-workbench [hidden]{display:none!important}.debug-workbench .dialog-head{flex-wrap:wrap}#debug-inspector .debug-heading-actions{flex-wrap:wrap}.kun-embedded .kun-controls,.kun-embedded .kun-console,.kun-embedded .kun-diff,.kun-embedded [data-panel=console],.kun-embedded [data-panel=sources],.kun-embedded [data-panel=layers],.debug-run-execution{display:none!important}</style></head>'+
    '<body><main id="demo-welcome"><h1>RunDesk · '+label+'</h1><p>离线演示使用两组模拟记录。可检查制品追踪、活动流、命令终端、协作记录、文件变更、执行时间轴和来源事件。</p><button id="codex">Codex 示例</button> <button id="kun">Kun 示例</button></main>'+
    '<script>'+(js+'\n;'+addon).replace(/<\/script/gi,'<\\/script')+'\n;('+setupExample.toString()+')('+JSON.stringify(initial)+','+JSON.stringify(graph)+');</script></body></html>';
}
module.exports=html;
if(require.main===module)process.stdout.write(html(process.argv.includes('--live')?'live':process.argv.includes('--artifacts')?'artifacts':process.argv.includes('--activity')?'activity':process.argv.includes('--agents')||process.argv.includes('--topology')?'agents':'files',process.argv.includes('--topology')));
