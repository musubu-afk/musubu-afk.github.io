import {rideName} from './transit-names.js?v=u1';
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
    {point:q.origin,role:t('depart'),name:q.origin.name,kind:'start',lines:[q.origin.address].filter(Boolean)},
    {point:q.destination,role:t('arrive'),name:q.destination.name,kind:'end',lines:[q.destination.address,q.destination.accessNote].filter(Boolean)}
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
    for(const [coordinate,name,role,position] of [[leg.boardPoint,leg.board,t('board'),'boarding'],[leg.alightPoint,leg.alight,t('alight'),'alighting']]){
      if(coordinate?.length!==2||!coordinate.every(Number.isFinite))continue;
      const named=leg.mode==='shuttle'||(leg.mode==='rail'&&leg.lines?.length&&route.provider==='fukuoka-subway');
      const label=position==='boarding'&&(named||leg.label)?role+' · '+(named?rideName(leg,q.lang,t):leg.label.split(/[（(]/)[0]):role;
      // Short bus number for the map label ("탑승 407"); full line names stay in label/title and the step list.
      const line=leg.mode==='bus'&&leg.label?leg.label.split(/[（(]/)[0].trim():'';
      pins.push({point:{lat:coordinate[1],lng:coordinate[0]},role,label,name,legIndex:i,position,kind:'stop',line:line.length<=6?line:''});
    }
  }
  return pins;
}

// Map markers for the route: pins in journey order (start, each boarding and alighting, arrival). Pins of different
// steps at practically the same place (the international terminal start and its shuttle stop; the last alighting
// station and an arrival at it) become one marker whose label names both steps. Each marker keeps the coordinate
// of its first pin, unchanged; the others are not moved, only drawn together. Transit markers get step numbers.
const CIRCLED='①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
function gap(a,b){const r=Math.PI/180,x=(b.lng-a.lng)*r*Math.cos((a.lat+b.lat)*r/2),y=(b.lat-a.lat)*r;return Math.hypot(x,y)*6371000;}
export function mapPins(q,pins,{within=40,t=null}={}){
  const ordered=[pins[0],...pins.slice(2),pins[1]].filter(Boolean),groups=[];
  for(const pin of ordered){
    // Only neighbouring steps merge, so the numbering stays in journey order.
    const last=groups.at(-1),ok=p=>Number.isFinite(p?.point?.lat)&&Number.isFinite(p?.point?.lng);
    if(last&&ok(pin)&&last.some(p=>ok(p)&&gap(p.point,pin.point)<=within))last.push(pin);else groups.push([pin]);
  }
  const numbered=q.mode==='transit'&&groups.length>2;
  // 9.1: the map label is one short word (출발 · 탑승 407 · 환승 · 하차 · 도착) so it does not cover the map; the line,
  // station and role of every merged step stay in `full` (marker title / screen readers) and in the step list.
  return groups.map((g,i)=>{
    const lead=g.find(p=>p.kind==='start')||g.find(p=>p.kind==='end')||g[0];
    const start=g.find(p=>p.kind==='start'),end=g.find(p=>p.kind==='end');
    const change=!start&&!end&&g.some(p=>p.position==='alighting')&&g.some(p=>p.position==='boarding');
    const one=p=>p.position==='boarding'&&p.line?p.role+' '+p.line:p.role;
    const text=start?start.role:end?end.role:change?(t?t('pin_transfer'):[...new Set(g.map(p=>p.role))].join(' · ')):one(g[0]);
    const full=g.map(p=>[p.label||p.role,p.kind==='stop'?p.name:''].filter(Boolean).join(' · ')).join(' / ')+(lead.kind!=='stop'&&lead.name?' · '+lead.name:'');
    return {...lead,label:(numbered?CIRCLED[i]+' ':'')+text,full,members:g.length>1?g:undefined,step:i+1};
  });
}
// Move label boxes in screen pixels. The pins keep the provider's geographic coordinates.
export function arrangeLabels(canvas){
  const area=canvas.getBoundingClientRect(),used=[];
  const all=[...canvas.querySelectorAll('.journey-pin-label')],main=l=>l.classList.contains('start')||l.classList.contains('end');
  for(const label of [...all.filter(main),...all.filter(l=>!main(l))]){
    label.style.translate='none';label.classList.remove('journey-pin-label-muted');
    const box=label.getBoundingClientRect();
    if(box.right<area.left||box.left>area.right||box.bottom<area.top||box.top>area.bottom)continue;
    const x=Math.max(area.left+4,Math.min(box.left,area.right-box.width-4));
    const candidates=[0,-1,1,-2,2].map(n=>Math.max(area.top+4,Math.min(box.top+n*(box.height+4),area.bottom-box.height-4)));
    const free=candidates.find(y=>used.every(b=>x>=b.right||x+box.width<=b.left||y>=b.bottom||y+box.height<=b.top));
    // Zoomed out, a stop label that cannot be placed without covering another is hidden until the map is zoomed in.
    if(free===undefined&&!main(label)){label.classList.add('journey-pin-label-muted');continue;}
    const y=free??candidates[0];
    label.style.translate=(x-box.left)+'px '+(y-box.top)+'px';
    used.push({left:x,right:x+box.width,top:y,bottom:y+box.height});
  }
}
export const bicycleParkingIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm13 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM5 17l4-7 3 7H5m7 0 4-6 2 6M8 10h3m5 1-1-2M17 9V3h3a2 2 0 0 1 0 4h-3"/></svg>';
export function parkingFactList(facts=[]){
  if(!facts.length)return null;
  const list=document.createElement('dl');list.className='journey-parking-facts';
  for(const {label,lines} of facts){
    const name=document.createElement('dt'),values=document.createElement('dd');
    name.textContent=label;
    for(const line of lines){const text=document.createElement('span');text.textContent=line;values.append(text);}
    list.append(name,values);
  }
  return list;
}
const activeCards=new WeakMap();
export function closePlacePopup(canvas){activeCards.get(canvas)?.close();}
export function placePopup(canvas,spec,t){
  const el=(tag,cls,text)=>{const item=document.createElement(tag);item.className=cls;if(text)item.textContent=text;return item;};
  closePlacePopup(canvas);
  if(spec.kind==='stop')return null;
  if(spec.kind==='poi'&&spec.place&&spec.detail?.href&&window.MUSUBU_MAP_PREVIEW){
    const pin=[...canvas.querySelectorAll('.journey-poi-marker')].find(n=>n.dataset.key===spec.key);
    pin?.setAttribute('aria-pressed','true');
    const dismiss=()=>{panel.remove();pin?.removeAttribute('aria-pressed');activeCards.delete(canvas);};
    const panel=window.MUSUBU_MAP_PREVIEW.routeCard(spec.place,spec.detail.href,dismiss);
    panel.classList.add('journey-rich-card');canvas.append(panel);
    const handle={close:dismiss};activeCards.set(canvas,handle);return handle;
  }
  const box=el('section','m4-card journey-pin-popup journey-place-popup'),body=el('div','m4-copy');
  const close=el('button','journey-place-close','×');close.type='button';close.setAttribute('aria-label',t('close'));
  close.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  box.append(close);
  const place=spec.place||(spec.placeId&&window.MUSUBU_EXPLORE?.places?.find(p=>p.id===spec.placeId));
  const view=place&&(place.shop_id?window.MUSUBU_I18N.shopView(place):window.MUSUBU_EXPLORE.view(place));
  const station=(spec.point.placeId||spec.point.id)==='Q623739';
  const src=station?'assets/map-thumbs/nonsan-station.jpg':place&&window.MUSUBU_MAP_UI_MODEL?.image(place,place.story_key&&document.getElementById('story-'+place.story_key)?.querySelector('.story-photo')?.getAttribute('src'));
  const media=el('div','journey-place-media');box.append(media);
  if(src){const cover=el('img','m4-cover');cover.alt='';cover.src=src;cover.onerror=()=>{cover.replaceWith(placeEmblem());};media.append(cover);}else media.append(placeEmblem());
  function placeEmblem(){
    const emblem=el('span','m4-cover journey-place-symbol',spec.kind==='parking'?'P':'');
    if(spec.kind==='bikeparking')emblem.innerHTML=bicycleParkingIcon;
    emblem.setAttribute('aria-hidden','true');return emblem;
  }
  body.append(el('h3','',view?.name||spec.name||spec.role));
  const category=place&&window.MUSUBU_DISCOVERY?.listCategories().find(([id])=>id===window.MUSUBU_DISCOVERY.group(place));
  const type=el('div','journey-place-type');
  const typeName=station?t('railwayStation')+' · KTX':category?window.MUSUBU_I18N.t(category[1]):spec.category;
  if(typeName){type.append(el('small','',typeName));body.append(type);}
  const metric=place&&window.MUSUBU_DISCOVERY?.metrics(place);
  if(metric?.count)body.append(el('small','','★ '+metric.rating.toFixed(1)+' ('+metric.count+')'));
  let href=spec.detail?.href;
  if(station){
    body.append(el('p','','충청남도 논산시 해월로 236-13'));
    href='https://www.nonsan.go.kr/kor/html/sub05/050707.html';
  }
  for(const line of spec.lines||[])if(line)body.append(el('p','',line));
  const parkingFacts=parkingFactList(spec.facts);if(parkingFacts)body.append(parkingFacts);
  if(!href&&['start','end'].includes(spec.kind))href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(spec.point.lat+','+spec.point.lng);
  if(station){
    const credit=el('details','journey-photo-credit');
    const trigger=el('summary','journey-photo-trigger');trigger.setAttribute('aria-label',t('photoCredit'));trigger.title=t('photoCredit');
    const icon=el('span','','i');icon.setAttribute('aria-hidden','true');trigger.append(icon);credit.append(trigger);
    const author=el('a','','Shinhee Kim');author.href='https://commons.wikimedia.org/wiki/File:%EB%85%BC%EC%82%B0%EC%97%AD_Nonsan_station.jpg';
    const license=el('a','','CC BY-SA 4.0');license.href='https://creativecommons.org/licenses/by-sa/4.0/';
    for(const a of [author,license]){a.target='_blank';a.rel='noopener noreferrer';}
    const notes=el('div','journey-photo-license');notes.append(author,' · ',license,' · '+t('photoThumbnail'));credit.append(notes);type.append(credit);
  }
  box.append(body);
  if(href||spec.onDirections){const actions=el('div','m4-card-actions'),a=el('a','',t('details')+' ↗');if(href){a.href=href;a.target='_blank';a.rel='noopener noreferrer';actions.append(a);}
    if(spec.onDirections){const route=el('button','',t('to')+' · '+t('search'));route.type='button';route.onclick=spec.onDirections;actions.append(route);}
    box.append(actions);}
  function dismiss(){if(activeCards.get(canvas)===card)activeCards.delete(canvas);box.remove();}
  const card={close:dismiss};close.onclick=dismiss;canvas.append(box);activeCards.set(canvas,card);return card;
}
export function serviceTime(stamp,q){
  const date=new Date(stamp);if(!stamp||!Number.isFinite(+date))return '';
  const timeZone=q.country==='KR'?'Asia/Seoul':'Asia/Tokyo',day=new Intl.DateTimeFormat('en-CA',{dateStyle:'short',timeZone});
  const options={hour:'2-digit',minute:'2-digit',timeZone};
  if(day.format(date)!==day.format(new Date(q.departureTime||Date.now())))Object.assign(options,{year:'numeric',month:'short',day:'numeric'});
  return new Intl.DateTimeFormat(q.lang,options).format(date);
}

export function directionMarkers(points,width,height){
  const spacing=96,margin=12,result=[];
  let distance=0,lastDrawn=-Infinity;
  for(let i=1;i<points.length&&result.length<110;i++){
    const {x,y}=points[i-1],dx=points[i].x-x,dy=points[i].y-y;
    const length=Math.hypot(dx,dy);
    if(!length)continue;
    let enter=0,exit=1;
    for(const [start,delta,limit] of [[x,dx,width],[y,dy,height]]){
      if(delta===0){if(start < -margin||start > limit+margin)exit=-1;continue;}
      const a=(-margin-start)/delta,b=(limit+margin-start)/delta;
      enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    }
    const visibleStart=distance+enter*length,visibleEnd=distance+exit*length;
    let next=Math.max(lastDrawn+spacing,spacing/2+Math.max(0,Math.ceil((visibleStart-spacing/2)/spacing))*spacing);
    while(enter<=exit&&next<=visibleEnd&&result.length<110){
      const ratio=(next-distance)/length;
      result.push({x:x+ratio*dx,y:y+ratio*dy,angle:Math.atan2(dy,dx)*180/Math.PI});
      lastDrawn=next;next+=spacing;
    }
    distance+=length;
  }
  return result;
}
export function directionIcon(angle){
  const icon=document.createElement('span');
  icon.className='journey-native-arrow';
  icon.style.transform='rotate('+angle+'deg)';
  icon.innerHTML='<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M3 2 L6 5 L3 8" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return icon;
}
// 1.1: MUSUBU green pin for a point being chosen or previewed (not a confirmed start/end, which keep their round
// labelled marks). The tip is the exact coordinate (anchor 15,39 of 30×40).
export const PICK_PIN={w:30,h:40,ax:15,ay:39,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 30 40"><path d="M15 39C15 39 28 24.6 28 14.5A13 13 0 0 0 2 14.5C2 24.6 15 39 15 39Z" fill="#2E7D4F" stroke="#ffffff" stroke-width="2"/><circle cx="15" cy="14.5" r="5.2" fill="#ffffff"/></svg>'};
export const pickPinUrl=()=>'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(PICK_PIN.svg);
