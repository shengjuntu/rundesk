// EventSource is only a wake-up signal. The server journal owns ordering,
// counts and the cutoff shared by every projection in the inspector.
window.RunDeskTraceLive=(()=>{
  const t=s=>rdText(s);
  const number=n=>Number.isSafeInteger(n)&&n>=0;
  const time=s=>{
    const d=new Date(s);
    return Number.isNaN(+d)?'':d.toLocaleString(undefined,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  };
  function mount({dialog,session,read,getCursor,move,selection}){
    const pinned=s=>s.through!=null||s.eventId!=null||s.stepId||s.sequence!=null||s.panel==='kun';
    let mode=selection.through!=null?'history':!pinned(selection)&&['running','starting','waiting','stopping'].includes(session.status)?'live':'paused';
    let ready=false,closed=false,job=null,timer=null,due=0,failures=0,hint=0;
    let pending=0,head=null,stamp='',listing=null,pages=[],page=null;
    const mark=el('strong',{class:'rl-mode'}),cursor=el('span',{class:'rl-cursor'});
    const count=el('span',{class:'rl-pending',role:'status'});
    const message=el('span',{class:'rl-error',role:'status'});
    const toggle=button('',()=>mode==='live'?pause():resume(),'rl-toggle');
    const history=button(t('历史快照'),()=>drawer.hidden?openHistory():dismiss(),'rl-history');
    const rail=el('div',{class:'rl-bar'},mark,cursor,count,message,history,toggle);
    const results=el('div',{class:'rl-results'}),note=el('span',{class:'rl-note',role:'status'});
    const input=el('input',{type:'text',inputmode:'numeric',pattern:'[0-9]+',maxlength:16,placeholder:t('事件编号'),'aria-label':t('事件编号')});
    const jump=button(t('切换快照'),()=>choose(input.value.trim()),'rl-jump');
    const prev=button(t('更近'),()=>list(pages.pop()),'rl-prev');
    const next=button(t('更早'),()=>{pages.push(page.through);return list(page.nextThrough);},'rl-next');
    const recent=button(t('最新一页'),()=>{pages=[];return list();},'rl-newest');
    const drawer=el('section',{class:'rl-drawer',hidden:true,'aria-label':t('历史快照')},
      el('div',{class:'rl-options'},el('strong',{},t('按宿主事件回看')),input,jump,button(t('从头查看'),()=>choose('0'),'rl-zero'),button(t('收起'),dismiss,'rl-close')),
      el('p',{class:'help'},t('选择事件后，仅显示截至该事件的记录。回看不会改变任务执行。')),
      results,el('div',{class:'rl-options'},note,recent,prev,next));
    const host=el('div',{class:'rl-live'},rail,drawer);
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump.click();}};
    function paint(){
      const id=getCursor(),live=mode==='live';
      dialog.dataset.follow=mode;
      mark.textContent=t(live?'实时跟随':mode==='history'?'历史快照':'已暂停');
      cursor.textContent=(id==null?'…':'#'+id)+(stamp?' · '+stamp:'');
      toggle.textContent=t(live?'暂停跟随':mode==='history'?'回到实时':'恢复跟随');
      toggle.disabled=history.disabled=!ready||closed;
      history.setAttribute('aria-expanded',String(!drawer.hidden));
      const text=pending==null?'…':t('会话新增')+' '+pending+' '+t('条');
      if(text!==count.textContent)count.textContent=text;
      count.hidden=live&&!pending;
      count.dataset.pending=String(pending??'');
      count.title=t('按整个会话统计，包括增量事件，不受轮次筛选影响。')+(head!=null?' #'+head:'');
    }
    function stop(){
      clearTimeout(timer);timer=null;
      job?.abort();job=null;
    }
    function schedule(delay){
      if(!ready||closed||job||document.hidden)return;
      const at=Date.now()+delay;
      if(timer&&due<=at)return;
      clearTimeout(timer);due=at;
      timer=setTimeout(()=>{timer=null;poll();},delay);
    }
    function notify(sid,id){
      if(closed||session.id!==sid||!number(id)||id<=Math.max(hint,head??0))return;
      hint=id;
      if(!failures)schedule(400);
    }
    function pause(){
      if(mode==='live'){
        stop();mode='paused';paint();schedule(0);
      }
    }
    function resume(){
      hide();stop();mode='live';failures=0;paint();return poll(true);
    }
    function hide(){listing?.abort();listing=null;drawer.hidden=true;history.setAttribute('aria-expanded','false');}
    function dismiss(){stop();hide();schedule(0);history.focus();}
    function validate(r,after,bound){
      const p=r.data;
      if((r.sessionId&&r.sessionId!==session.id)||!number(p?.through)||p.through<after||p.after!==after||
        (bound!=null&&p.through!==bound)||!number(p.pending)||!Array.isArray(p.events)||
        p.events.length>p.pending||(!p.events.length&&p.pending)||
        p.events.some((e,i)=>!number(e.id)||e.id<=after||e.id>p.through||(i>0&&e.id>=p.events[i-1].id))||
        p.hasMore&&(!number(p.nextThrough)||p.nextThrough>=p.through))throw Error(t('快照与当前会话不一致。'));
      return p;
    }
    async function checkpoints(after,through,limit,signal){
      const r=await read({kind:'checkpoints',after,limit,...(through==null?{}:{through})},{signal});
      return validate(r,after,through);
    }
    async function poll(force=false){
      if(closed||!ready||job||document.hidden)return;
      const c=job=new AbortController(),base=getCursor(),live=mode==='live',wake=hint;
      const valid=()=>job===c&&!closed&&!c.signal.aborted;
      try{
        const p=await checkpoints(base,null,1,c.signal);
        if(!valid()||base!==getCursor())return;
        head=p.through;pending=p.pending;
        if(hint===wake)hint=0;
        if(force||live&&head>base){
          const applied=await move(head,c.signal);
          if(!valid())return;
          if(applied){
            pending=0;
            if(head!==base)stamp=time(p.events[0]?.time);
            if(!live)mode='paused';
          }
        }
        failures=0;message.textContent='';paint();
      }catch(err){
        if(!valid())return;
        failures++;
        message.textContent=t('刷新失败，正在重试');message.title=err.message;paint();
      }finally{
        if(valid()){
          job=null;
          schedule(failures?Math.min(30000,1000*2**Math.min(failures,5)):hint>(head??0)?450:mode==='live'?2000:5000);
        }
      }
    }
    async function list(bound){
      if(job){stop();schedule(0);}
      listing?.abort();const c=listing=new AbortController();
      results.replaceChildren();prev.disabled=next.disabled=true;note.textContent=t('读取快照…');
      try{
        const p=await checkpoints(0,bound,20,c.signal);
        if(c.signal.aborted||closed)return;
        page=p;
        for(const row of p.events){
          const b=button('',()=>choose(String(row.id)),'rl-point');
          b.dataset.eventId=row.id;b.setAttribute('aria-current',String(row.id===getCursor()));
          b.append(el('strong',{},'#'+row.id),el('time',{},time(row.time)),el('code',{},row.method));
          results.append(b);
        }
        prev.disabled=!pages.length;next.disabled=!p.hasMore;
        note.textContent=p.events.length?t('页')+' '+(pages.length+1):t('暂无记录');
      }catch(e){if(!c.signal.aborted)note.textContent=e.message;}
    }
    function openHistory(){
      pause();drawer.hidden=false;pages=[];input.value='';
      paint();return list();
    }
    async function choose(raw){
      if(!/^\d+$/.test(raw)||!number(Number(raw))){note.textContent=t('请输入有效的事件编号。');return;}
      const id=Number(raw);
      stop();listing?.abort();
      const c=job=new AbortController();
      note.textContent=t('读取快照…');
      try{
        const p=await checkpoints(Math.max(id-1,0),id,1,c.signal);
        if(c.signal.aborted)return;
        if(id&&p.events[0]?.id!==id)throw Error(t('本会话没有这条事件。'));
        if(!await move(id,c.signal)||c.signal.aborted){if(!c.signal.aborted)note.textContent=t('视图已切换，请重试。');return;}
        mode='history';stamp=time(p.events[0]?.time);pending=null;hide();paint();
      }catch(e){if(!c.signal.aborted)note.textContent=e.message;}
      finally{if(job===c){job=null;schedule(0);}}
    }
    function visibility(){
      if(document.hidden){stop();return;}
      schedule(0);
    }
    // Paging, reading evidence or opening a debugger must not be interrupted by
    // an automatic redraw. Run filters and ordinary tab changes are safe.
    function interact(e){
      if(host.contains(e.target))return;
      if(!drawer.hidden)dismiss();
      if(e.target.closest('.debug-heading-actions,.debug-scope,.trace-run,.debug-workbench-tabs [data-panel]:not([data-panel=kun]),.rflo-filter,.rflo-toggle'))return;
      if(e.target.closest('button,input,textarea,select,summary,a,pre,[role=button]'))pause();
    }
    function scroll(e){
      if(e.deltaY<0&&e.target.closest('.trace-timeline,.ct-list'))pause();
    }
    function escape(e){
      if(e.key==='Escape'&&!drawer.hidden){e.preventDefault();e.stopPropagation();dismiss();}
      if(['PageUp','Home','ArrowUp'].includes(e.key)&&e.target.closest('.trace-timeline,.ct-list'))pause();
    }
    dialog.addEventListener('keydown',escape,true);
    dialog.addEventListener('click',interact,true);
    dialog.addEventListener('input',interact,true);
    dialog.addEventListener('wheel',scroll,{passive:true});
    document.addEventListener('visibilitychange',visibility);
    paint();
    return {host,notify,pause,following:()=>mode==='live',
      start(point){
        if(point?.id===getCursor())stamp=time(point.time);
        ready=true;paint();schedule(0);
      },
      reset(historical){stop();hide();ready=false;pending=0;stamp='';head=null;hint=0;failures=0;message.textContent='';if(historical)mode='history';else if(mode==='history')mode='paused';paint();},
      latest(){stop();hide();return poll(true);},
      destroy(){
        closed=true;stop();hide();
        document.removeEventListener('visibilitychange',visibility);
        dialog.removeEventListener('keydown',escape,true);
        dialog.removeEventListener('click',interact,true);
        dialog.removeEventListener('input',interact,true);
        dialog.removeEventListener('wheel',scroll);
      }};
  }
  return {mount};
})();
