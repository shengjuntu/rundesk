'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const demo=require('./trace-files-demo.cjs'),shots=process.env.UI_SCREENSHOT_DIR;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1040}}),errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>errors.push('external request '+r.url()));
  const get=sel=>p.locator(sel),visible=sel=>get(sel).first().waitFor(),read=sel=>get(sel).first().innerText();
  const shot=async n=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,n+'.png')});}};
  const tab=key=>get('.debug-workbench-tabs [data-panel="'+key+'"]').click();
  const click=(sel,name)=>get(sel).getByRole('button',{name,exact:true}).click();
  const pickRun=key=>get('.debug-scope select').selectOption(key);
  const event=id=>get('.ra-column[data-event="'+id+'"]').click();
  const active=()=>get('.ra-column[aria-pressed=true]').getAttribute('data-event');
  await p.setContent(demo('agents'));await visible('.ra-column');
  assert.match(await read('.ra-count'),/4 个线程/);
  assert.equal(await get('.ra-column').count(),12);
  assert.equal(await get('.ra-lane').count(),4);
  assert.equal(await active(),'11');await shot('agents');
  await event(17);assert.match(await read('.ra-detail'),/research[\s\S]+sources/);
  await click('.ra-controls','并行回报 1');
  assert.equal(await active(),'26');assert.equal(await get('.ra-column').count(),1);
  assert.match(await read('.ra-detail'),/本次等待未见回报.*review/);
  await click('.ra-controls','需关注 2');
  await event(27);assert.doesNotMatch(await read('.ra-link[aria-pressed=true]'),/Agent 3/);
  await event(31);assert.match(await read('.ra-detail'),/缺少第三张图/);await shot('agents-report');
  await get('.ra-timeline').click();await visible('.tl-detail h4');
  assert.equal(await get('.tl-activity[aria-pressed=true]').getAttribute('data-activity-id'),'step-30');
  await click('.tl-detail','查看协作');assert.equal(await active(),'31');
  await get('.ra-step').click();await visible('.debug-step-detail h3');
  assert.match(await read('.debug-step-detail'),/step-30/);
  await click('.debug-step-detail','查看协作');assert.equal(await active(),'31');
  await click('.ra-detail','#31');await visible('.trace-raw-event pre');
  assert.match(await read('.trace-raw-event'),/errored/);
  await get('.trace-entry[data-entry-id="step-42"] .trace-agent-button').click();
  assert.equal(await active(),'42');await event(43);assert.match(await read('.ra-detail'),/复核通过/);
  await click('.ra-controls','上一页');assert.equal(await active(),'11');
  await get('.ra-lane').filter({hasText:'sources'}).click();assert.match(await read('.ra-controls'),/全部调用 2/);
  await get('.ra-controls select').selectOption('');await event(31);
  for(const width of [1024,390,320]){
    await p.setViewportSize({width,height:880});await event(31);
    assert(await p.evaluate(()=>['.rd-agents','#debug-inspector','.ra-bottom','.ra-detail'].every(sel=>{
      const n=document.querySelector(sel);return n.scrollWidth<=n.clientWidth+1;
    })),'overflow at '+width);
    await shot('agents-'+width);
  }
  await p.setViewportSize({width:1366,height:940});
  assert((await p.evaluate(()=>demoRequests)).every(r=>r.method==='GET'&&(!/kind=(steps|step&|activity|observations|event&|transcript)/.test(r.url)||r.url.includes('through=56'))));
  await pickRun('check');assert.match(await read('.ra-notice'),/没有记录/);assert.equal(await get('.ra-column').count(),0);
  await pickRun('');await get('.ra-notice button').last().click();await visible('.ra-column');
  await pickRun('check');
  await p.evaluate(()=>{
    const apiBefore=api;
    window.api=async(url,opt)=>{
      const result=await apiBefore(url,opt);
      if(url.includes('type=collabAgentToolCall')&&url.includes('runId=review')){
        window.api=apiBefore;
        await new Promise(resolve=>window.releaseAgents=resolve);
      }
      return result;
    };
  });
  await pickRun('review');await p.waitForFunction(()=>window.releaseAgents!==undefined);
  await pickRun('check');await p.evaluate(()=>releaseAgents());
  assert.equal(await get('.ra-column').count(),0);
  await p.evaluate(()=>{
    const first=example.steps[0];
    first.collaboration[0].prompt='<img src=x onerror=alert(1)>';
    first.collaboration[1].states[0].message='<a href="javascript:alert(1)">link</a>';
  });
  await pickRun('review');await visible('.ra-prompt');
  assert.match(await read('.ra-prompt'),/<img/);assert.match(await read('.ra-message'),/<a /);
  assert.equal(await get('.rd-agents img,.rd-agents a').count(),0);
  // Over one automatic batch, followed by a response for the wrong session.
  await p.evaluate(async()=>{
    const host=el('section',{id:'batch-test'});
    document.querySelector('#debug-inspector').prepend(host);
    const steps=Array.from({length:101},(_,i)=>{
      const s=structuredClone(example.steps[0]);
      s.id='c'+i;s.eventIds=[2*i+1,2*i+2];s.collaboration.forEach((o,j)=>o.eventId=s.eventIds[j]);return s;
    });
    const read=async q=>{
      const end=Math.min(101,q.offset+q.limit);
      return {data:{steps:steps.slice(q.offset,end),sessionId:q.through===300?'other':'s',snapshotThrough:q.through,total:101,nextOffset:end,hasMore:end<101}};
    };
    window.batch=RunDeskTraceAgents.mount({host,read,session:{id:'s'}});
    await batch.setScope({runId:'review',through:202},[],'c100');
  });
  assert.match(await read('#batch-test .ra-notice'),/100 \/ 101/);
  await get('#batch-test .ra-more').click();
  assert.equal(await get('#batch-test .ra-column[aria-pressed=true]').getAttribute('data-event'),'202');
  await p.evaluate(()=>batch.setScope({runId:'review',through:300}));
  assert.match(await read('#batch-test .ra-notice'),/不一致/);assert.equal(await get('#batch-test .ra-column').count(),0);
  await p.evaluate(()=>batch.destroy());
  await click('.debug-heading-actions','Kun 示例');await tab('agents');
  assert.match(await read('.ra-notice'),/Kun/);assert.equal(await get('.ra-column').count(),0);
  assert.deepEqual(await p.evaluate(()=>fixtureErrors),[]);assert.deepEqual(errors,[]);
  console.log('PASS collaboration graph, linked views, filtering, 320–1440 px, stale responses, pagination, raw text and Kun isolation');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
