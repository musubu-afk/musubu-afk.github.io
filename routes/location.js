export const geoOptions={enableHighAccuracy:true,timeout:12000,maximumAge:0};
export const words=(lang,ko,ja,en)=>lang==='ja'?ja:lang==='en'?en:ko;
export const locating=l=>words(l,'위치 확인 중…','現在地を確認中…','Locating…');
export const retry=l=>words(l,'위치 미확인 · 다시 시도하거나 직접 입력하세요','位置不明 · 再試行または手入力','Location unknown · retry or enter manually');
export function fix({coords:c,timestamp:at},now=Date.now()){
  if(!c||![at,c.latitude,c.longitude,c.accuracy].every(Number.isFinite)||
    Math.abs(c.latitude)>90||Math.abs(c.longitude)>180||c.accuracy<=0||c.accuracy>100||
    now-at>15000||at>now+2000)return null;
  return {lat:c.latitude,lng:c.longitude,accuracy:c.accuracy,at,
    heading:c.speed>0.8&&Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360?Math.floor(c.heading):null};
}

const scale=p=>111195*Math.cos(p.lat*Math.PI/180);
const distance=(a,b)=>Math.hypot((a.lat-b.lat)*111195,(a.lng-b.lng)*scale(a));
// Snap only to real geometry. Never use an origin-destination chord for progress.
export function projection(line,p){
  if(!Array.isArray(line)||line.length<2)return null;
  let total=0,best=Infinity,along=0;
  const k=scale(p);
  for(let i=1;i<line.length;i++){
    const [ax,ay]=line[i-1], [bx,by]=line[i];
    const x=(ax-p.lng)*k,y=(ay-p.lat)*111195,dx=(bx-ax)*k,dy=(by-ay)*111195;
    const length=Math.hypot(dx,dy);
    if(!length)continue;
    const u=Math.max(0,Math.min(1,-(x*dx+y*dy)/(length*length)));
    const d=Math.hypot(x+dx*u,y+dy*u);
    if(d<best){best=d;along=total+length*u;}
    total+=length;
  }
  return total>0?{gap:best,remaining:total-along,ratio:1-along/total}:null;
}
export function orderedStops(legs=[]){
  const rail=legs.filter(l=>l.mode==='rail'&&l.checkpoints?.length);
  // Two lines can share a station. GPS cannot distinguish platforms there.
  const sequence=[];
  rail.forEach((l,i)=>l.checkpoints.forEach((s,j)=>{
    if(i&&j===0&&l.boardStation!=null&&rail[i-1].alightStation===l.boardStation){
      const shared=sequence.at(-1);
      if(shared.name!==l.board)shared.name+=' / '+l.board;
      return;
    }
    sequence.push({...s,
    name:[l.board,...l.stopNames,l.alight][j],
    transfer:(i>0&&j===0)||(i+1<rail.length&&j===l.checkpoints.length-1)});
  }));
  return sequence;
}
// Consecutive fixes confirm a station. A timetable never advances this cursor.
export function progress(route,mode){
  const stops=orderedStops(route?.legs);
  let last=null,confirmed=-1,candidate=-1,since=0,away=0;
  function uncertain(){candidate=-1;away=0;return {confirmed,here:-1,unknown:true};}
  function sample(p){
    if(!p)return uncertain();
    const dt=last?(p.at-last.at)/1000:Infinity;
    if(dt<1)return null;
    if(dt>15)uncertain();
    if(last&&distance(last,p)>dt*65+last.accuracy+p.accuracy)return uncertain();
    last=p;
    if(stops.length){
      if(p.accuracy>45)return uncertain();
      // Only confirm the current or immediately following stop, even after loss of signal.
      let n=confirmed+1;
      if(confirmed>=0&&distance(stops[confirmed],p)<=85)n=confirmed;
      if(!stops[n]||distance(stops[n],p)>85)return {...uncertain(),accepted:true};
      if(n!==candidate){candidate=n;since=p.at;}
      if(p.at-since<3000)return {confirmed,here:-1,unknown:true,accepted:true};
      confirmed=n;
      return {confirmed,here:n};
    }
    const snap=mode!=='transit'&&projection(route?.geometry,p);
    if(!snap)return {};
    if(snap.gap>Math.max(70,p.accuracy*2)){
      if(!away)away=p.at;
      return {off:p.at-away>=12000};
    }
    away=0;
    return {meters:Math.round(snap.remaining),minutes:route.durationS>0?Math.ceil(snap.ratio*route.durationS/60):null};
  }
  return {sample,stops,uncertain};
}

export function followMap({dlg,canvas,locate,route,mode,lang,draw,enabled}){
  const t=(...args)=>words(lang,...args);
  const box=document.createElement('section'),stopButton=document.createElement('button');
  const status=document.createElement('div'),rail=document.createElement('div');
  box.className='location-progress';box.hidden=true;
  box.style.cssText='position:absolute;z-index:1500;max-width:min(65%,340px);background:white;color:#15384c;padding:8px;border-radius:12px;box-shadow:0 2px 10px #1233;font-size:13px;line-height:1.45';
  stopButton.type='button';stopButton.textContent=t('종료','終了','Stop');
  stopButton.style.cssText='float:right;padding:5px 9px;border-radius:12px;background:#184c61;color:white';
  rail.style.cssText='max-height:15dvh;overflow:auto;clear:both';
  box.append(stopButton,status,rail);dlg.append(box);
  const geo=navigator.geolocation,original=locate.title;
  let watch=null,epoch=0,following=false,last=null,timer,state;
  function label(s){locate.title=s;locate.setAttribute('aria-label',s);}
  function anchor(){
    const a=canvas.getBoundingClientRect(),b=dlg.getBoundingClientRect();
    box.style.left=Math.max(8,a.left-b.left+10)+'px';
    box.style.top=Math.max(8,a.top-b.top+10)+'px';
  }
  const observer=new ResizeObserver(anchor);observer.observe(canvas);
  function stop(){
    epoch++;clearTimeout(timer);
    if(watch!==null)geo.clearWatch(watch);
    watch=null;last=null;state=null;label(original);box.hidden=true;
    rail.replaceChildren();status.textContent='';draw(null,false);
  }
  function stations(info){
    if(!state.stops.length)return;
    rail.replaceChildren();
    const next=info.confirmed+1;
    const expected=state.stops.find(s=>s.scheduled>=Date.now());
    const note=document.createElement('small');
    note.textContent=t('열차 위치 정보 없음','列車位置情報なし','No live train data')+
      (expected?' · '+t('시간표상 다음 역 ','時刻表の次駅 ','Scheduled next ')+expected.name:'');
    rail.append(note);
    state.stops.forEach((s,i)=>{
      const row=document.createElement('div'),here=i===info.here,done=i<info.confirmed;
      const role=i===0?t('출발','出発','Start'):i===state.stops.length-1?t('하차','下車','Exit'):s.transfer?t('환승','乗換','Transfer'):'';
      const mark=here?'GPS':done?'✓':i===next?t('다음','次','Next'):i===info.confirmed?t('최근 확인','最終確認','Last GPS'):'';
      row.style.cssText='padding-left:5px;border-left:3px solid '+(i<=info.confirmed?'#008568':'#ced8db')+';color:'+(here?'#0057aa':done?'#007056':'#5b6972');
      if(here){row.style.fontWeight='bold';row.style.background='#dbefff';row.setAttribute('aria-current','step');}
      row.textContent=[i<=info.confirmed?'●':'○',mark,s.name,role].filter(Boolean).join(' ');
      rail.append(row);
    });
    if(info.confirmed>0)rail.scrollTop=Math.max(0,rail.children[info.confirmed+1].offsetTop-rail.offsetTop-36);
  }
  function unknown(){
    last=null;draw(null,false);status.textContent=t('위치 미확인','位置未確認','Location unknown');
    stations(state.uncertain());
  }
  function pause(e){
    if(watch===null||locate.contains(e.target))return;
    following=false;label(t('내 위치로','現在地へ','Recenter'));
  }
  function hidden(){if(document.hidden)stop();}
  canvas.addEventListener('pointerdown',pause,true);canvas.addEventListener('wheel',pause,true);
  document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',stop);
  dlg.addEventListener('close',()=>{
    stop();observer.disconnect();document.removeEventListener('visibilitychange',hidden);
    window.removeEventListener('pagehide',stop);
    canvas.removeEventListener('pointerdown',pause,true);canvas.removeEventListener('wheel',pause,true);
  },{once:true});
  stopButton.onclick=stop;
  locate.onclick=()=>{
    if(!enabled())return;
    if(watch!==null){following=true;label(original);if(last)draw(last,true);return;}
    if(!geo){window.alert(retry(lang));return;}
    if(!window.confirm(t('이 지도를 보는 동안 위치를 계속 확인할까요? 화면을 벗어나면 종료됩니다.','この地図の表示中に現在地を追跡しますか？画面を離れると終了します。','Follow your location while this map is visible? Leaving stops tracking.')))return;
    state=progress(route,mode);following=true;box.hidden=false;anchor();status.textContent=locating(lang);
    const id=++epoch;
    function error(e){
      if(epoch!==id)return;
      if(e?.code===1){stop();window.alert(retry(lang));}else unknown();
    }
    try{
      watch=geo.watchPosition(pos=>{
        if(epoch!==id||!enabled())return;
        const p=fix(pos);
        if(!p)return unknown();
        const info=state.sample(p);
        if(!info)return;
        clearTimeout(timer);timer=setTimeout(()=>{if(epoch===id)unknown();},15000);
        if(info.unknown&&!info.accepted)return unknown();
        last=p;draw(p,following);
        const parts=['GPS ±'+Math.ceil(p.accuracy)+' m'];
        if(p.heading!=null)parts.push('↑ '+p.heading+'°');
        if(info.unknown)parts.push(t('역 미확인','駅未確認','Station unconfirmed'));
        if(info.off)parts.push(t('경로 이탈 가능 · 다시 검색하세요','経路外の可能性 · 再検索してください','Possibly off route · search again'));
        if(info.meters!=null)parts.push(t('남은 거리 약 ','残り約 ','Est. remaining ')+info.meters+' m'+(info.minutes==null?'':' · '+info.minutes+t('분','分',' min')));
        status.textContent=parts.join(' · ');stations(info);
      },error,geoOptions);
    }catch{stop();window.alert(retry(lang));}
  };
  return stop;
}
