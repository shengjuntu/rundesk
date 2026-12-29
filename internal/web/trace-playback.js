// Both the session journal and scheduler snapshots use an ordinal cursor.
// This player owns no network capability. Seeking always selects a full frame.
window.RunDeskPlayback=(()=>{
  'use strict';
  const t=x=>typeof rdText==='function'?rdText(x):x;
  const paths={
    previous:'M5 5h2v14H5zm14 0v14L8 12z',
    next:'M17 5h2v14h-2zM5 5l11 7-11 7z',play:'M6 4l13 8-13 8z',
    pause:'M5 4h5v16H5zm9 0h5v16h-5z',first:'M3 5h2v14H3zm10 0v14l-7-7zm8 0v14l-7-7z',
    last:'M19 5h2v14h-2zM11 5l7 7-7 7zM3 5l7 7-7 7z'
  };
  function icon(key){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','17');svg.setAttribute('height','17');
    svg.setAttribute('aria-hidden','true');path.setAttribute('fill','currentColor');path.setAttribute('d',paths[key]);
    svg.append(path);return svg;
  }
  function mount({host,count,initial=0,onFrame,onExit,autoplay=false}){
    if(!Number.isSafeInteger(count)||count<1)throw Error('Missing playback frames');
    let index=0,playing=false,timer=null,disposed=false,version=0;
    const node=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
    const root=node('div','rp-player'),row=node('div','rp-row');
    root.setAttribute('role','group');root.setAttribute('aria-label',t('轨迹回放'));
    const control=(name,label,fn)=>{
      const b=node('button','rp-'+name);b.type='button';b.title=t(label);
      b.setAttribute('aria-label',b.title);b.addEventListener('click',fn);
      b.append(paths[name]?icon(name):document.createTextNode(t(label)));return b;
    };
    const first=control('first','第一步',()=>seek(0)),prev=control('previous','上一步',()=>seek(index-1));
    const next=control('next','下一步',()=>seek(index+1)),last=control('last','最后一步',()=>seek(count-1));
    const play=control('play','播放',toggle);
    const speed=node('select','rp-speed');
    speed.setAttribute('aria-label',t('播放速度'));
    for(const n of [0.5,1,2,4])speed.append(new Option(n+'×',String(n),n===1,n===1));
    const exit=control('exit','退出回放',()=>{destroy();onExit();});
    const range=node('input','rp-range');
    range.type='range';range.min='0';range.max=String(count-1);range.step='1';
    range.setAttribute('aria-label',t('回放进度'));range.disabled=count===1;
    const counter=node('output','rp-counter'),buttons=node('div','rp-buttons');
    buttons.append(first,prev,play,next,last);
    row.append(buttons,range,counter,speed,exit);
    root.append(row);host.replaceChildren(root);

    function sync(){
      const title=t(playing?'暂停':index===count-1?'重新播放':'播放');
      play.title=title;play.setAttribute('aria-label',title);
      play.replaceChildren(icon(playing?'pause':'play'),document.createTextNode(title));
      play.disabled=count===1;
      root.dataset.playing=String(playing);
      first.disabled=prev.disabled=index===0;
      next.disabled=last.disabled=index===count-1;
      counter.textContent=(index+1)+' / '+count;
      range.value=String(index);range.setAttribute('aria-valuetext',counter.textContent);
      range.style.setProperty('--pos',(count===1?100:index*100/(count-1))+'%');
    }
    function clear(){
      version++;clearTimeout(timer);timer=null;
    }
    function pause(){
      if(disposed||!playing)return;
      clear();playing=false;sync();
    }
    function schedule(){
      clear();
      if(!playing||disposed)return;
      const ticket=version;
      timer=setTimeout(()=>{
        if(disposed||ticket!==version||!playing)return;
        if(!root.isConnected||document.hidden){pause();return;}
        move(index+1,true);
      },1400/Number(speed.value));
    }
    function move(i,run){
      if(disposed||!Number.isFinite(i))return;
      clear();index=Math.max(0,Math.min(count-1,Math.trunc(i)));
      playing=!!run&&index<count-1&&!document.hidden;
      sync();onFrame(index);schedule();
    }
    function seek(i){move(i,false);}
    function toggle(){
      if(disposed||count===1)return;
      if(playing){pause();return;}
      if(index===count-1){move(0,true);return;}
      playing=true;sync();schedule();
    }
    speed.onchange=schedule;
    range.onpointerdown=pause;
    range.oninput=()=>seek(range.valueAsNumber);
    root.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.target===speed)return;
      const k=e.key;
      if(k==='ArrowLeft'||k==='ArrowRight'||k==='Home'||k==='End'){
        e.preventDefault();seek(k==='Home'?0:k==='End'?count-1:index+(k==='ArrowRight'?1:-1));
      }else if(k===' '&&e.target===range){
        e.preventDefault();if(!e.repeat)toggle();
      }
    };
    function visibility(){if(document.hidden)pause();}
    function destroy(){
      if(disposed)return;
      disposed=true;playing=false;clear();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',pause);root.remove();
    }
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',pause);
    // Defer first paint until the owner has a handle for seek and teardown.
    const start=()=>{move(initial,autoplay);if(!disposed)(play.disabled?exit:play).focus({preventScroll:true});};
    return {start,pause,seek,destroy};
  }
  return {mount,icon};
})();
