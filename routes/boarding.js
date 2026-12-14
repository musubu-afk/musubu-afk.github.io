import {loadSubway,boardedService,metres} from './fukuoka-subway.js?v=tf1';
const panels=new WeakMap();
const clock=ms=>new Date(ms+9*3600000).toISOString().slice(11,16);
export function ride(stops){
  const state={};
  function cancel(){Object.assign(state,{at:null,current:-1,arrived:false,exited:false,gap:false,suspect:false,estimate:null});lost();}
  function lost(){if(state.at!==null)state.gap=true;Object.assign(state,{candidate:-1,signal:false,last:null});}
  function board(at){cancel();state.at=at;state.confirmedAt=at;state.current=0;}
  function confirmStation(n,at=Date.now()){
    if(state.at===null||!Number.isInteger(n)||n<=state.current||n>=stops.length)return;
    state.current=n;state.confirmedAt=at;state.arrived=n===stops.length-1;
    state.suspect=false;state.gap=false;state.candidate=-1;state.signal=true;
  }
  function alight(){if(state.at!==null){confirmStation(stops.length-1);state.exited=true;}}
  function update(p){
    if(state.at===null||state.arrived)return;
    if(!p||![p.at,p.lat,p.lng,p.accuracy].every(Number.isFinite)||p.accuracy<=0||p.accuracy>45||p.at<state.confirmedAt)return lost();
    const last=state.last;
    if(last&&p.at<=last.at)return;
    if(p.at-(last?.at??state.confirmedAt)>15000)lost();
    if(last&&metres(last,p)>55*(p.at-last.at)/1000+p.accuracy+last.accuracy){lost();state.suspect=true;return;}
    state.last=p;
    const distances=stops.map(s=>metres(s,p)),d=Math.min(...distances);
    const n=distances.indexOf(d);
    if(d>85){state.candidate=-1;state.signal=false;return;}
    if(state.candidate!==n){state.candidate=n;state.since=p.at;state.samples=1;state.worst=p.accuracy;state.signal=false;return;}
    state.samples++;state.worst=Math.max(state.worst,p.accuracy);
    if(p.at-state.since<3000)return;
    const recovery=state.gap&&state.samples>=3&&p.at-state.since>=6000&&state.worst<=25&&
      p.at-state.confirmedAt>=30000*(n-state.current)&&
      metres(stops[state.current],p)<=40*(p.at-state.confirmedAt)/1000;
    if(n<state.current||(n>state.current+1&&!recovery)){state.suspect=true;state.signal=false;return;}
    if(n>state.current)confirmStation(n,p.at);
    state.gap=false;state.signal=true;state.suspect=false;
  }
  cancel();
  return {state,board,cancel,alight,update,lost,confirmStation};
}
export function notifyRide(route,p){
  const list=panels.get(route)||[];
  for(const panel of list)panel.update(p);
  return (list.find(panel=>panel.active())||list.findLast(panel=>panel.started()))?.summary();
}
export function clearRides(route){for(const panel of panels.get(route)||[])panel.cancel();}
export function boardingPanel(route,leg,lang,ticker){
  const t=(ko,ja,en)=>lang==='ja'?ja:lang==='en'?en:ko;
  const el=(tag,cls,text='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=text;if(tag==='button')x.type='button';return x;};
  const names=[leg.board,...leg.stopNames,leg.alight],end=names.length-1;
  const more=route.legs.slice(route.legs.indexOf(leg)+1).some(l=>l.mode!=='walk');
  const root=el('li','ride-progress'),head=el('div','ride-heading',leg.label+' · '+leg.headsign);
  const note=el('div','ride-notice'),actions=el('div','ride-actions');
  note.setAttribute('role','status');root.append(head);
  const model=ride(leg.checkpoints),s=model.state;
  const group=panels.get(route)||[];panels.set(route,group);
  const rows=names.map((name,i)=>{
    const row=el('div','ride-row'),dot=el('span','ride-dot'),label=el(i?'span':'button','ride-name',name);
    const tag=el(i?'span':'button','ride-tag');
    if(!i)label.onclick=tag.onclick=()=>{if(s.at===null)board();};
    row.append(dot,label,tag);root.append(row);return {row,tag,label};
  });
  const cancel=el('button','ride-cancel',t('탑승 취소','乗車取消','Cancel boarding'));
  const exit=el('button','ride-exit',t('하차 확인','降車確認','Confirm exit'));
  const pick=el('select','ride-recover');
  const prompt=t('현재 역 직접 확인','現在駅を確認','Confirm current station');
  pick.setAttribute('aria-label',prompt);pick.append(new Option(prompt,''));
  names.forEach((name,i)=>{if(i)pick.append(new Option(name,String(i)));});
  pick.onchange=()=>{
    const n=Number(pick.value);pick.value='';
    if(n>s.current&&window.confirm(prompt+' · '+names[n]+'?')){model.confirmStation(n);paint();}
  };
  actions.style.flexWrap='wrap';pick.style.maxWidth='100%';
  actions.append(pick,cancel,exit);root.append(note,actions);
  let generation=0,layer=null,lastCursor;
  function reset(){generation++;model.cancel();paint();}
  cancel.onclick=reset;
  exit.onclick=()=>{if(window.confirm(names[end]+t('에서 하차하셨나요?','で降りましたか？',' · Did you exit here?'))){model.alight();paint();}};
  async function board(){
    if(group.some(x=>x.active()))return;
    const id=++generation;model.board(Date.now());paint();
    try{
      const data=await loadSubway();
      if(id!==generation||s.arrived)return;
      s.estimate=boardedService(data,leg,s.at);paint();
    }catch{/* A missing timetable never erases a rider's confirmation. */}
  }
  function summary(now=Date.now()){
    if(s.at===null)return t('출발역 이름 또는 탑승을 누르세요','出発駅名か乗車を押してください','Tap the departure station or Board');
    if(s.arrived&&!s.exited)return names[end]+t(' 도착 · 하차 후 확인하세요',' 到着 · 降車後に確認',' reached · Confirm once off the train');
    if(s.exited)return t('하차 확인 · ','降車確認済み · ','Exited · ')+names[end]+' · '+(more?t('환승 경로를 확인하세요','乗換案内を確認','Check your transfer'):t('이후 도보 안내를 확인하세요','徒歩案内を確認','Continue with walking directions'));
    const at=clock(s.at),next=s.current+1;
    const parts=[t('탑승 확인 ','乗車確認 ','Boarded ')+at+' JST',t('다음 ','次 ','Next ')+names[next]];
    if(s.suspect)parts.push(t('진행 방향·위치 재확인','方向と位置を再確認','Check direction and location'));
    else if(!s.signal)parts.push(t('GPS 미확인','GPS 未確認','GPS unconfirmed'));
    const e=s.estimate;
    if(!s.suspect&&e&&e.times[next]>now)
      parts.push(t('시간표 추정 ','時刻表推定 ','Timetable estimate ')+clock(e.times[next])+(next===end?'':' → '+clock(e.times[end])));
    else parts.push(t('운행편·도착시각 미확인','列車・到着時刻未確認','Train and ETA unknown'));
    return parts.join(' · ');
  }
  function paint(){
    const started=s.at!==null;
    const cursor=s.current+'/'+s.arrived;
    if(lastCursor!==cursor){
      layer=stationLayer(leg,s.current,s.arrived);lastCursor=cursor;
      root.closest('.travel-viewer')?.dispatchEvent(new Event('musubu:ride-map'));
    }
    root.dataset.started=String(started);root.dataset.arrived=String(s.arrived);
    rows.forEach(({row,tag,label},i)=>{
      const done=i<s.current||s.arrived,here=!done&&i===s.current;
      row.dataset.status=done?'done':here?'current':i===end?'end':'pending';
      if(!i){label.disabled=tag.disabled=started;}
      tag.textContent=done?(i===end?t('도착 완료','到着済み','Arrived'):t('통과 완료','通過済み','Passed')):
        here?(i===0?t('탑승 완료','乗車済み','Boarded'):s.signal?t('현재 역','現在駅','Current'):t('최근 확인','最終確認','Last seen')):
        !i?t('탑승','乗車','Board'):i===end?t('하차 예정','降車予定','Exit'):t('경유 예정','途中駅','Upcoming');
    });
    actions.hidden=!started;exit.hidden=s.exited;pick.hidden=s.arrived;
    for(const option of pick.options)if(option.value)option.disabled=Number(option.value)<=s.current;
    note.textContent=summary();
    for(const other of group)other.lock();
    const container=root.closest('.travel-viewer')||root.closest('.travel-card');
    container?.classList.toggle('ride-active',group.some(x=>x.started()));
    const selected=group.find(x=>x.active())||group.findLast(x=>x.started());
    container?.dispatchEvent(new CustomEvent('musubu:ride-state',{detail:selected?.summary()}));
  }
  group.push({layer:()=>layer,active:()=>s.at!==null&&!s.exited,started:()=>s.at!==null,summary,cancel:reset,
    lock(){if(s.at===null)rows[0].tag.disabled=rows[0].label.disabled=group.some(x=>x.active());},
    update(p){if(s.at!==null&&!s.arrived){model.update(p);paint();}}});
  ticker.add(now=>{if(s.at!==null&&!s.arrived)note.textContent=summary(now);});
  paint();return root;
}

// Use the confirmed cursor for both maps and the timeline. Never draw straight
// shortcuts between stops when the provider's track cannot be matched.
export function stationLayer(leg,current,arrived){
  const stops=leg.checkpoints,shape=leg.geometry||[],segments=[];
  const blue='#1263cb',green='#118455',grey='#95a4a4';
  let previous=-1;
  const dots=stops.map(({lat,lng},i)=>{
    const done=arrived||i<current,here=!done&&i===current;
    const color=done?green:here?blue:i===stops.length-1?green:grey;
    let index=-1,min=150;
    for(let k=Math.max(previous,0);k<shape.length;k++){
      const d=metres({lat,lng},{lat:shape[k][1],lng:shape[k][0]});
      if(d<min){index=k;min=d;}
    }
    if(previous>=0&&index>previous&&(arrived||i<=current+1))
      segments.push({path:shape.slice(previous,index+1),color:arrived||i<=current?green:blue});
    previous=index;
    return {lat,lng,color,fill:done||here?color:'#ffffff'};
  });
  return {dots,segments};
}
export function mapProgress(route){
  return (panels.get(route)||[]).map(panel=>panel.layer());
}
