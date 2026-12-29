// node scripts/trace-diagnosis-demo.cjs > diagnosis.html
// Generate every snapshot from the Go journal reader. No client-side mirror of the diagnosis rules.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
function setup(fixture){
 window.rdText=x=>x;
 window.fixtureErrors=[];
 window.el=(tag,attrs={},...children)=>{
  const n=document.createElement(tag);
  for(const [key,value] of Object.entries(attrs)){
   if(key.startsWith('on'))n.addEventListener(key.slice(2),value);
   else if(value!=null&&value!==false)n.setAttribute(key,value===true?'':String(value));
  }
  for(const v of children.flat())if(v!=null)n.append(v instanceof Node?v:document.createTextNode(String(v)));
  return n;
 };
 window.toast=e=>fixtureErrors.push(String(e));
 window.safe=async fn=>{try{return await fn();}catch(e){toast(e);}};
 window.button=(txt,fn,cls='')=>el('button',{class:cls,type:'button',onclick:()=>safe(fn)},txt);
 const session={id:fixture.id,title:'RunDesk v0.87.0 · 周报导出与复验 · 离线模拟数据',runtimeKind:'codex',status:'completed',workspaceId:'demo'};
 window.state={sessions:[session],session};
 window.demoRequests=[];
 window.api=async(route,options={})=>{
  const u=new URL(route,'https://example.invalid'),q=u.searchParams,kind=q.get('kind');
  demoRequests.push({kind,method:options.method||'GET'});
  if(options.method&&options.method!=='GET')throw Error('离线演示不可发送请求');
  if(u.pathname.endsWith('/'+session.id))return session;
  if(u.pathname.endsWith('/capabilities'))return {backend:'codex',queries:['diagnosis','runs','step','steps','transcript','statistics','activity','observations','checkpoints']};
  const through=Number(q.get('through')??fixture.events.length),run=q.get('runId')||'',view=fixture.snapshots[through];
  if(!view)throw Error('事件编号超出了示例范围');
  const scope=view[run],answer=data=>({sessionId:session.id,through,data});
  if(kind==='checkpoints'){
   const after=Number(q.get('after')||0),limit=Number(q.get('limit')||20);
   const all=fixture.events.filter(e=>e.id>after&&e.id<=through).reverse();
   const events=all.slice(0,limit).map(({id,method,time})=>({id,method,time}));
   return answer({through,after,pending:all.length,events,hasMore:all.length>limit,nextThrough:events.at(-1)?.id-1||0});
  }
  if(kind==='runs')return answer(view.runs);
  if(kind==='event'){
   const eventId=Number(q.get('eventId'));
   if(eventId<=0||eventId>through)throw Error('事件不在快照内');
   const chars=[...JSON.stringify(fixture.events[eventId-1],null,2)],offset=Number(q.get('offset')||0),nextOffset=Math.min(chars.length,offset+Number(q.get('limit')||4000));
   return answer({eventId,text:chars.slice(offset,nextOffset).join(''),offset,nextOffset,totalCharacters:chars.length,hasMore:nextOffset<chars.length});
  }
  if(!scope)throw Error('所选轮次在此快照中尚未开始。');
  if(kind==='step')return answer(scope.steps.steps.find(x=>x.id===q.get('stepId')));
  if(kind==='transcript'&&q.get('type')==='command')return answer(scope.command);
  if(kind==='issues'||kind==='steps'){
   const steps=scope.steps.steps.filter(x=>(kind!=='issues'||x.issues.length)&&(!q.get('type')||q.get('type')===x.type)&&(!q.get('query')||JSON.stringify(x.preview).toLowerCase().includes(q.get('query').toLowerCase())));
   if(q.get('sort'))steps.sort((a,b)=>a.durationMs==null?1:b.durationMs==null?-1:(a.durationMs-b.durationMs)*(q.get('sort')==='duration_desc'?-1:1));
   return answer({...scope.steps,steps,total:steps.length,nextOffset:steps.length});
  }
  if(Object.hasOwn(scope,kind))return answer(scope[kind]);
  throw Error('演示中没有该查询');
 };
 function open(){
  const d=RunDeskDebug.open(session,{panel:'diagnosis',runId:'export'});
  d.querySelector('[data-panel="http"]').hidden=true;
  const submit=d.querySelector('.debug-diagnosis button');
  submit.hidden=true;
  submit.after(el('p',{class:'help'},'离线演示仅预览追问内容，不提交给模型。'));
  d.querySelector('.debug-heading-actions').prepend(button('查看修正前',()=>RunDeskDebug.open(session,{panel:'diagnosis',runId:'export',through:6}),'rdx-earlier'));
 }
 document.getElementById('again').onclick=open;open();
}
function html(){
 const root=path.resolve(__dirname,'..'),web=path.join(root,'internal/web');
 const files=(keys,extension)=>keys.split(' ').map(key=>fs.readFileSync(path.join(web,key+'.'+extension),'utf8')).join('\n');
 const styles=files('style product debug-trace trace-reader trace-terminal trace-timeline trace-live trace-diagnosis','css');
 const scripts=files('trace-reader trace-terminal trace-timeline trace-live trace-diagnosis debug-trace','js');
 const json=execFileSync('go',['run','./scripts/diagnosis-fixture'],{cwd:root,encoding:'utf8',maxBuffer:4<<20});
 const program=scripts+'\n;('+setup.toString()+')('+json+');';
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'">'+
 '<title>RunDesk 0.87.0 · 智能诊断</title><style>'+styles+
 '\n.debug-workbench [hidden],.debug-run-execution{display:none!important}.debug-workbench .dialog-head,.debug-heading-actions{flex-wrap:wrap}#welcome{max-width:640px;margin:12vh auto;padding:24px}</style></head>'+
 '<body><main id="welcome"><h1>运行轨迹 · 智能诊断</h1><p>离线示例使用两轮模拟记录。诊断结果由 RunDesk 的只读查询生成。</p><button id="again">打开诊断</button></main><script>'+
 program.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
}
module.exports=html;
if(require.main===module)process.stdout.write(html());
