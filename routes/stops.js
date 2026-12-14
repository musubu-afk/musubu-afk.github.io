export function busQuery(leg){
  return {line:leg.label?.split(/[（(]/)[0].trim(),board:leg.boardPoint,alight:leg.alightPoint,count:leg.stops,boardName:leg.board,alightName:leg.alight};
}

// TAGO evidence (stop orders matched by name near Google's stops) shows the boarding stop only after every alighting
// stop on each candidate route: Google's journey runs through a turnaround or loop end that TAGO's order cannot explain.
export function orderReversed(evidence){
  const rows=Array.isArray(evidence)?evidence.filter(e=>e?.board?.length&&e?.alight?.length):[];
  return rows.length>0&&rows.every(e=>Math.min(...e.board.map(b=>b.order))>Math.max(...e.alight.map(a=>a.order)));
}
export function stopDisclosure({leg,lookup,lang,t,onFocus}){
  const el=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
  const names=Array.isArray(leg.stopNames)?leg.stopNames.filter(name=>typeof name==='string'&&name.trim()):[];
  const count=Number.isFinite(leg.stops)?leg.stops:null;
  if(count===null&&!names.length&&!lookup)return null;
  const row=el('li');row.className='journey-stop-disclosure';
  const stopCount=n=>lang==='ko'?n+t('stopMove'):t('stopCount')+' '+n;
  // Google's count can differ from the verified TAGO boarding-to-alighting sequence.
  const listLabel=leg.mode==='rail'&&names.length?t('routeStations'):t('routeStops');
  // Rail with official station names: "경유역 n개 보기" (stations between boarding and alighting).
  const panel=el('details'),summary=el('summary',leg.mode==='rail'&&names.length?t('viaStationsN').replace('{n}',names.length):lookup||count===null?listLabel:stopCount(count));
  const status=el('small');status.setAttribute('role','status');
  const list=el('ol');list.className='journey-stop-list';panel.append(summary,status,list);row.append(panel);
  const knownStops=[leg.board,...names,leg.alight].filter(Boolean).map((name,order)=>({name,order}));
  let pending=false,loaded=false;
  function show(stops){
    list.replaceChildren();
    for(const [i,stop] of stops.entries()){
      const role=i===0?t('board'):i===stops.length-1?t('alight'):'';
      const text=(i?i+'. ':'')+[stop.name,role].filter(Boolean).join(' · ');
      const item=el('li');
      if(Number.isFinite(stop.lat)&&Number.isFinite(stop.lng)){
        const button=el('button',text);button.type='button';
        button.onclick=()=>onFocus({point:{lat:stop.lat,lng:stop.lng},name:stop.name,role:role||t('routeStops'),kind:'stop',lines:[text]});
        item.append(button);
      }else item.textContent=text;
      const scheduled=i===0?leg.departAt:i===stops.length-1?leg.arriveAt:null;
      const time=Date.parse(scheduled);
      const note=el('small',Number.isFinite(time)?
        ({ko:'예정 ',ja:'予定 ',en:'Scheduled '})[lang]+new Intl.DateTimeFormat(lang,{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time):
        ({ko:'도착시각 미확인',ja:'到着時刻未確認',en:'Arrival time unavailable'})[lang]);
      note.className='mobile-stop-time';item.append(note);
      list.append(item);
    }
  }
  panel.ontoggle=async()=>{
    if(!panel.open||pending||loaded)return;
    if(names.length){show(knownStops);loaded=true;return;}
    if(!lookup){status.textContent=t('stopUnknown');return;}
    pending=true;status.textContent=t('loading');
    try{
      const result=await lookup();
      if(!result?.ok||!result.stops?.length){status.textContent=t(result?.reason==='no_match'&&orderReversed(result.evidence)?'stopOrderReversed':({provider_auth:'stopAuth',quota:'stopQuota',upstream:'stopRetry',no_match:'stopNoMatch'})[result?.reason]||'stopUnknown');return;}
      show(result.stops);loaded=true;
      const tagoCount=result.stops.length-1;
      summary.textContent=stopCount(tagoCount);status.textContent='';
      const body=panel.closest('.travel-card')?.querySelector('.journey-source-body'),source=body?.querySelector('.journey-credit-line')||body;
      if(result.provider==='ts-bis'){
        if(source&&!source.querySelector('[data-ts-bis]')){
          const link=el('a','TS-BIS');link.href='https://www.tsbis.kr/';link.target='_blank';
          link.rel='noopener noreferrer';link.dataset.tsBis='';source.append(link);
        }
      }else if(source&&!source.querySelector('[data-tago]')){
        const link=el('a',t('tagoSource'));link.href='https://www.data.go.kr/data/15098529/openapi.do';link.target='_blank';link.rel='noopener noreferrer';link.dataset.tago='';source.append(link);
      }
    }catch{status.textContent=t('stopRetry');}
    finally{pending=false;}
  };
  return row;
}
