import {timeText,distanceText} from './summary.js';

export const routeOutline='#5FA674';
const routeFill='#7FBF90';

export function missingApproach(q,leg){
  return q.destination?.bridgeAccess && leg?.mode==='walk' && (leg.geometry?.length??0)<=2 && leg.distanceM>100;
}
export function routePaths(q,route){
  if(q.mode==='transit'){
    const segments=(route.legs||[]).filter((leg,i,legs)=>leg.geometry?.length>1 && !(i===legs.length-1 && missingApproach(q,leg)));
    return segments.map(leg=>({coordinates:leg.geometry,dotted:leg.mode==='walk',color:routeFill}));
  }
  const paths=route.geometry?.length>1?[route.geometry]:(route.legs||[]).map(leg=>leg.geometry).filter(path=>path?.length>1);
  return paths.map(coordinates=>({coordinates, color:routeFill,dotted:q.separateWalk===true}));
}

export function routePins(q,route,t){
  const pins=[
    {point:q.origin,role:t('depart'),name:q.origin.name,kind:'start',lines:[t('depart'),q.origin.address].filter(Boolean)},
    {point:q.destination,role:t('arrive'),name:q.destination.name,kind:'end',lines:[t('arrive'),q.destination.address,q.destination.accessNote].filter(Boolean)}
  ];
  for(const pin of pins){
    const id=pin.point.placeId||(pin.point.edited?null:pin.point.id);
    if(id && /^[a-f0-9-]{36}$/i.test(id)){
      const params=new URLSearchParams({region:q.region,lang:q.lang,place:id});
      pin.placeId=id;pin.detail={href:'?'+params,label:t('details')};
    }
  }
  const legs=route.legs||[];
  for(const [i,leg] of legs.entries()){
    const upcoming=legs.slice(i+1);
    const nextRide=upcoming.findIndex(l=>l.mode!=='walk');
    const walks=(nextRide<0?upcoming:upcoming.slice(0,nextRide)).filter(l=>l.mode==='walk');
    const remaining=nextRide<0&&walks.length&&walks.every(l=>Number.isFinite(l.distanceM)&&Number.isFinite(l.durationS))
      ? t('walk')+' '+distanceText(walks.reduce((a,l)=>a+l.distanceM,0),q.lang)+' · '+timeText(walks.reduce((a,l)=>a+l.durationS,0),t):'';
    for(const [coordinate,name,role,stamp,extra,position] of [[leg.boardPoint,leg.board,t('board'),leg.departAt,'','boarding'],[leg.alightPoint,leg.alight,t('alight'),leg.arriveAt,remaining,'alighting']]){
      if(!coordinate?.every(Number.isFinite)||coordinate.length!==2)continue;
      pins.push({point:{lat:coordinate[1],lng:coordinate[0]},role,legIndex:i,label:position==='boarding'&&leg.label?role+' · '+leg.label.split(/[（(]/)[0]:role,name,position,kind:'stop',lines:[leg.label&&leg.label.split(/[（(]/)[0]+' · '+role,stamp&&serviceTime(stamp,q),position==='boarding'&&Number.isFinite(leg.stops)&&t('stopCount')+' '+leg.stops,extra].filter(Boolean)});
    }
  }
  return pins;
}

// Move label boxes in screen pixels. The pins keep the provider's geographic coordinates.
export function arrangeLabels(canvas){
  const area=canvas.getBoundingClientRect(),used=[];
  for(const label of canvas.querySelectorAll('.journey-pin-label')){
    label.style.translate='none';
    const box=label.getBoundingClientRect();
    if(box.right<area.left||box.left>area.right||box.bottom<area.top||box.top>area.bottom)continue;
    const x=Math.max(area.left+4,Math.min(box.left,area.right-box.width-4));
    const candidates=[0,-1,1,-2,2].map(n=>Math.max(area.top+4,Math.min(box.top+n*(box.height+4),area.bottom-box.height-4)));
    const y=candidates.find(y=>used.every(b=>x>=b.right||x+box.width<=b.left||y>=b.bottom||y+box.height<=b.top))??candidates[0];
    label.style.translate=(x-box.left)+'px '+(y-box.top)+'px';
    used.push({left:x,right:x+box.width,top:y,bottom:y+box.height});
  }
}
const activeCards=new WeakMap();
export function placePopup(canvas,spec,t){
  const el=(tag,cls,text)=>{const item=document.createElement(tag);item.className=cls;if(text)item.textContent=text;return item;};
  activeCards.get(canvas)?.close();
  const box=el('section','m4-card journey-pin-popup journey-place-popup'),body=el('div','m4-copy');
  const close=el('button','journey-place-close','×');close.type='button';close.setAttribute('aria-label',t('close'));
  box.append(close);
  const place=spec.placeId&&window.MUSUBU_EXPLORE?.places?.find(p=>p.id===spec.placeId);
  const view=place&&window.MUSUBU_EXPLORE.view(place);
  const station=(spec.point.placeId||spec.point.id)==='Q623739';
  const src=station?'assets/map-thumbs/nonsan-station.jpg':place&&window.MUSUBU_MAP_UI_MODEL?.image(place,place.story_key&&document.getElementById('story-'+place.story_key)?.querySelector('.story-photo')?.getAttribute('src'));
  if(src){const cover=el('img','m4-cover');cover.alt='';cover.src=src;cover.onerror=()=>{cover.remove();box.classList.add('m4-no-photo');};box.append(cover);}else if(spec.kind==='parking'||spec.kind==='start'||spec.kind==='end'){
    const emblem=el('span','m4-cover journey-place-symbol',spec.kind==='parking'?'P':'');
    emblem.setAttribute('aria-hidden','true');box.append(emblem);
  }else box.classList.add('m4-no-photo');
  body.append(el('h3','',view?.name||spec.name||spec.role));
  const category=place&&window.MUSUBU_DISCOVERY?.listCategories().find(([id])=>id===window.MUSUBU_DISCOVERY.group(place));
  if(category)body.append(el('small','',window.MUSUBU_I18N.t(category[1])));
  const metric=place&&window.MUSUBU_DISCOVERY?.metrics(place);
  if(metric?.count)body.append(el('small','','★ '+metric.rating.toFixed(1)+' ('+metric.count+')'));
  let href=spec.detail?.href;
  if(station){
    body.append(el('small','',t('railwayStation')+' · KTX'),el('p','','충청남도 논산시 해월로 236-13'));
    href='https://www.nonsan.go.kr/kor/html/sub05/050707.html';
  }
  for(const line of spec.lines||[spec.role])if(line)body.append(el('div','',line));
  if(!href&&['start','end'].includes(spec.kind))href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(spec.point.lat+','+spec.point.lng);
  const live=spec.position==='boarding'&&canvas.closest('dialog')?.querySelector('.journey-detail-pane [data-leg="'+spec.legIndex+'"] .journey-live-status');
  const value=el('div','journey-live-status');const sync=()=>{value.textContent=live.textContent;value.dataset.live=live.dataset.live||'false';};
  if(live){body.append(value);sync();live.addEventListener('arrival-update',sync);}
  if(station){
    const credit=el('small','journey-photo-credit');
    const author=el('a','','Shinhee Kim');author.href='https://commons.wikimedia.org/wiki/File:%EB%85%BC%EC%82%B0%EC%97%AD_Nonsan_station.jpg';
    const license=el('a','','CC BY-SA 4.0');license.href='https://creativecommons.org/licenses/by-sa/4.0/';
    for(const a of [author,license]){a.target='_blank';a.rel='noopener noreferrer';}
    credit.append(author,' · ',license);body.append(credit);
  }
  box.append(body);
  if(href||spec.onDirections){const actions=el('div','m4-card-actions'),a=el('a','',t('details')+' ↗');if(href){a.href=href;a.target='_blank';a.rel='noopener noreferrer';actions.append(a);}
    if(spec.onDirections){const route=el('button','',t('to')+' · '+t('search'));route.type='button';route.onclick=spec.onDirections;actions.append(route);}
    box.append(actions);}
  function dismiss(){if(live)live.removeEventListener('arrival-update',sync);box.remove();}
  const card={close:dismiss};close.onclick=dismiss;canvas.append(box);activeCards.set(canvas,card);return card;
}
export function serviceTime(stamp,q){
  const date=new Date(stamp);if(!stamp||!Number.isFinite(+date))return '';
  const timeZone=q.country==='KR'?'Asia/Seoul':'Asia/Tokyo',day=new Intl.DateTimeFormat('en-CA',{dateStyle:'short',timeZone});
  const options={hour:'2-digit',minute:'2-digit',timeZone};
  if(day.format(date)!==day.format(new Date(q.departureTime||Date.now())))Object.assign(options,{year:'numeric',month:'short',day:'numeric'});
  return new Intl.DateTimeFormat(q.lang,options).format(date);
}

export function directionMarkers(path,zoom){
  const spacing=96,scale=256*2**zoom/360;
  let remaining=spacing;const arrows=[];
  for(let i=1;i<path.length&&arrows.length<90;i++){
    const [x,y]=path[i-1],[endX,endY]=path[i],dx=endX-x,dy=endY-y;
    const vertical=dy/Math.cos(y*Math.PI/180),length=Math.hypot(dx,vertical)*scale;
    if(!length)continue;
    while(remaining<=length&&arrows.length<90){
      const fraction=remaining/length;
      arrows.push({lat:y+dy*fraction,lng:x+dx*fraction,angle:Math.atan2(-vertical,dx)*180/Math.PI});
      remaining+=spacing;
    }
    remaining-=length;
  }
  return arrows;
}
