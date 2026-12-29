// Real Codex app-server and Kun worker, with isolated state and scripted loopback
// Responses and Chat Completions providers. No user credentials or paid models.
"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http");
const assert=require("node:assert/strict"),{spawn}=require("node:child_process"),{once}=require("node:events");
const {randomUUID}=require("node:crypto"),{setTimeout:delay}=require("node:timers/promises");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");

(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"rundesk-pair-"));
 const home=path.join(root,"codex");
 fs.mkdirSync(home);
 const env={PATH:process.env.PATH,HOME:root,CODEX_HOME:home,TMPDIR:root,RUNDESK_TOKEN:randomUUID()};
 const counts={kun:0,codex:0},errors=[];
 let browser,service,page,base,report;
 const fixture=http.createServer(async(req,res)=>{
  let raw=""; for await(const part of req)raw+=part;
  if(req.url==="/v1/chat/completions"){
   const input=JSON.parse(raw);
   const n=++counts.kun;
   const planning=n===1||n===3;
   assert.equal(input.tool_choice==="none",planning);
   const message={role:"assistant",content:"READY"};
   if(planning)message.content=JSON.stringify({steps:[n===1?"Review inputs":"Use the requested exact text"],verify:"Match the requested uppercase text"});
   if(n===2)Object.assign(message,{content:"",tool_calls:[{id:"read-missing",type:"function",function:{name:"read_file",arguments:'{"path":"absent.txt"}'}}]});
   res.setHeader("content-type","application/json");
   res.end(JSON.stringify({choices:[{message,finish_reason:message.tool_calls?"tool_calls":"stop"}],usage:{total_tokens:12}}));
   return;
  }
  if(req.url==="/v1/responses"){
   counts.codex++;
   res.writeHead(200,{"content-type":"text/event-stream","cache-control":"no-cache"});
   function send(type,value){res.write("event: "+type+"\ndata: "+JSON.stringify({type,...value})+"\n\n");}
   const item={type:"message",id:"msg_fixture",role:"assistant",phase:"final_answer",status:"completed",content:[{type:"output_text",text:"READY",annotations:[]}]};
   send("response.created",{response:{id:"resp_fixture",object:"response",status:"in_progress",output:[]}});
   send("response.output_item.added",{output_index:0,item:{...item,content:[],status:"in_progress"}});
   send("response.output_text.delta",{item_id:item.id,output_index:0,content_index:0,delta:"READY"});
   send("response.output_item.done",{output_index:0,item});
   send("response.completed",{response:{id:"resp_fixture",object:"response",status:"completed",output:[item],usage:{input_tokens:10,output_tokens:2,total_tokens:12,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}}});
   res.end();return;
  }
  res.writeHead(404);res.end();
 });
 try{
  fixture.listen(0,"127.0.0.1");await once(fixture,"listening");
  const url="http://127.0.0.1:"+fixture.address().port+"/v1";
  fs.writeFileSync(path.join(home,"config.toml"),[
   'model="gpt-5.2"','model_provider="fixture"','project_doc_max_bytes=0','check_for_update_on_startup=false','[model_providers.fixture]','name="Local fixture"','base_url="'+url+'"','wire_api="responses"','request_max_retries=0','stream_max_retries=0',''
  ].join("\n"));
  service=spawn(path.resolve(process.argv[2]||"bin/rundesk"),["--listen","127.0.0.1:0","--data",path.join(root,"state"),"--codex",process.env.RUNDESK_TEST_CODEX||"codex"],{cwd:root,env,stdio:["ignore","pipe","pipe"]});
  let output="";
  for(const s of [service.stdout,service.stderr])s.on("data",d=>output+=d);
  for(let n=0;n<200&&!output.includes("demo=false")&&service.exitCode===null;n++)await delay(50);
  base=output.match(/RunDesk (http:\/\/127\.0\.0\.1:\d+) · demo=false/)?.[1];assert(base);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:["--no-sandbox"]});
  const p=page=await browser.newPage({locale:"zh-CN",viewport:{width:1366,height:900}});
  p.setDefaultTimeout(9000);
  p.on("pageerror",err=>errors.push(err.message));
  const el=sel=>p.locator(sel);
  const call=async(route,data)=>{
   const response=await p.request.fetch(base+"/api/v1"+route,{method:data?"POST":"GET",data,headers:data?{"Idempotency-Key":randomUUID()}:{}});
   assert(response.ok(),route+" "+response.status());return response.json();
  };
  await call("/login",{token:env.RUNDESK_TOKEN});
  const w=await call("/workspaces",{name:"fixture"});
  await p.addInitScript(()=>{localStorage.setItem("rundesk-language","zh");sessionStorage.setItem("rundesk-setup-dismissed","1");});
  await p.route("**/setup/discovery*",r=>r.fulfill({json:{services:[],tools:[],warnings:[]}}));
  await p.goto(base+"/#workspace/"+w.id);
  await el("#conversation-engine-choice").selectOption("+kun");
  await el("#kun-instance-name").fill("Kun fixture");
  await el("#kun-model").fill("fixture");
  await el("#kun-endpoint").fill(url);
  await el("#kun-strategy").selectOption("adaptive");
  await el("#kun-replans").fill("1");
  await el("#kun-instance-save").click();
  await p.waitForFunction(()=>instance()?.agentRuntime?.budget?.maxReplans===1);
  await el("#nav-tasks").click();
  await el("#engine-evaluations").click();
  const work=el("#kun-task-sets-workbench");
  await work.getByText("载入双引擎示例",{exact:true}).click();
  await work.getByText("保存固定任务集",{exact:true}).click();
  await el(".engine-pair select[aria-label='选择案例']").selectOption("text");
  const start=work.getByText("开始对比",{exact:true});
  assert(await start.isDisabled());
  await el(".pair-confirm input").check();
  const response=p.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/engine-comparisons"));
  await start.click();
  const accepted=await response;assert.equal(accepted.status(),200);
  report=await accepted.json();
  for(let i=0;i<120&&report.status==="running";i++){
   await delay(200);report=await call("/engine-comparisons/"+report.id);
  }
  assert.equal(report.status,"completed");
  const [a,b]=report.samples;
  if(b.status!=="completed")console.error("Codex session", (await call("/sessions/"+b.sessionId)).error);
  assert.deepEqual(report.samples.map(a=>a.outcome),["pass","pass"]);
  assert.equal(report.summary.bothPass,1);assert.equal(a.replans,1);assert.equal(a.toolCalls,1);assert.equal(a.tokens,48);
  assert.equal(b.modelCalls,null);assert.equal(b.tokens,12);
  assert.deepEqual(counts,{kun:4,codex:1});
  await el(".pair-results [data-outcome=pass]").nth(1).waitFor();
  await el(".pair-results button").first().click();await el("#debug-inspector").waitFor();
  await p.keyboard.press("Escape");
  await p.setViewportSize({width:390,height:844});
  assert(await el(".engine-pair").evaluate(n=>n.scrollWidth<=n.clientWidth+2));
  assert.deepEqual(errors,[]);
  console.log("PASS real app-server and Kun on loopback fixtures, adaptive repair, engine evaluation UI, host scores, trace link and mobile");
 } catch(e) {
  console.error(errors,counts,report?.samples,await page?.locator("#toast,.error:visible,.engine-pair [role=status]").allTextContents().catch(()=>[]));
  throw e;
 } finally {
  if(browser)await browser.close();
  if(service?.exitCode===null){const done=once(service,"exit");service.kill();await Promise.race([done,delay(2500)]);if(service.exitCode===null){service.kill("SIGKILL");await done;}}
  fixture.close();fs.rmSync(root,{recursive:true,force:true});
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
