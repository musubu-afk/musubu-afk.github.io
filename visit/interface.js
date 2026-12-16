import {visitProfile,community} from './catalog.js?v=p11';
import {parkingSummary,parkingFacts} from './parking.js?v=u23';
import {forecast, sky, validCoordinates} from './weather.js';
import {localTime, scheduleDay, operatingState, recommend} from './planning.js?v=journey-poi1';
import {translator} from './labels.js?v=p11';
import {mapLinks} from './access.js';
import {mountRoutes} from '../routes/interface.js?v=p11';
import {openViewer} from '../routes/viewer.js?v=p11';
import {labels as routeLabels} from '../routes/labels.js?v=tf1';
import {charichari,bikeParking,cityBicycleParking,metresText} from '../routes/bike.js?v=u23';
import {verifiedPortNear,loadBikePorts,loadedPorts,usablePort} from '../routes/bike-ports.js?v=u13';
import {infoTip} from '../routes/info-tip.js?v=u1';
import {bikeVisitStatus} from '../routes/bike-status.js?v=u22';
const cleanupRoutes=new WeakMap();
// Route planner state handed from the old detail to the new one during a language change (same place only).
// Other listeners may redraw the detail in the same change, so every redraw in that window carries it on.
let carry=null,carrying=false;
function keepRoute(){
  const access=active?.root.querySelector('.visit-access'),planner=access?.querySelector('.visit-route-launch');
  const snap=access&&cleanupRoutes.get(access)?.snapshot?.();
  if(snap)carry={...snap,accessOpen:!!access.open,plannerOpen:!!planner?.open};
}

const dialog=document.getElementById('placeDialog');
const mobile=matchMedia('(max-width:600px)');
let active, timer;
function el(tag, text, cls) {
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function link(label,url) {
  const a=el('a',label);
  a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
  return a;
}
const paths={
  pin:'M12 22s8-7 8-13a8 8 0 1 0-16 0c0 6 8 13 8 13zm0-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  check:'m5 12 4 4 10-10',
  accessible:'M11 1a2 2 0 1 0 0 4 2 2 0 1 0 0-4zm0 6 1 8h7l3 5M12 10h6M8 8a7 7 0 1 0 10 9',
  parking:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm5 14V7h4a3 3 0 0 1 0 6h-4',
  bike:'M2 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0m13 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M5.5 17.5 9 10l2.3 7.5H5.5M9 10h7l2.5 7.5M16 10l-4.7 7.5M7.5 7.5h3M14 6h2.3l-.3 4',
  external:'M13 5h6v6m0-6-9 9m8 0v5H5V6h5',
  copy:'M8 8h12v12H8zM16 4H4v12',
  hours:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 5v5l4 2',
  tip:'M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3Z',
  access:'M5 16V6q0-3 7-3t7 3v10H5zm0-6h14M8 16l-2 4m10-4 2 4M8 13h1m6 0h1',
  sun:'M12 7a5 5 0 1 0 .01 0ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2m0-16-2 2M6 18l-2 2',
  moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  cloud:'M6 18a4 4 0 0 1-1-8 6 6 0 0 1 11-2 5 5 0 1 1 2 10Z',
  partly:'M4 12a4 4 0 1 1 6-5M3 3l1 1M1 8h2M8 1v2M8 18a3 3 0 0 1-1-6 5 5 0 0 1 9-2 4 4 0 1 1 2 8Z',
  nightCloud:'M11 4A5 5 0 0 0 17 9a6 6 0 0 1-9-6M6 19a3 3 0 0 1 0-6 5 5 0 0 1 9-2 4 4 0 1 1 3 8Z',
  rain:'M6 14a3 3 0 0 1-1-6 5 5 0 0 1 10-1 4 4 0 1 1 3 7M8 16l-2 4m7-4-2 4m7-4-2 4',
  snow:'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3m-6 16 3-3 3 3',
  fog:'M4 10a4 4 0 0 1 4-5 5 5 0 0 1 9 2 3 3 0 0 1 3 3M3 13h18M5 17h14M7 21h10',
  storm:'M5 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 4 4 0 0 1 3 7m-7-4-4 7h5l-2 5 7-9h-5l2-3'
};
function icon(key) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const p=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  p.setAttribute('d',paths[key]); svg.append(p); return svg;
}
function disclosure(label, symbol) {
  const box=el('details'), summary=el('summary');
  if(symbol) summary.append(icon(symbol));
  summary.append(el('strong',label)); box.append(summary);
  return {box,summary};
}
function row(list, label, value) {
  if(value==null || value==='') return;
  const line=el('div',null,'visit-row');
  line.append(el('dt',label),el('dd',value));list.append(line);
}
function accessPanel(place,p,t,lang){
  const view=window.MUSUBU_EXPLORE.view(place),access=disclosure(t('access'),'access');
  access.box.classList.add('visit-access');access.box.open=true;
  const body=el('div',null,'visit-access-body'),list=el('dl',null,'visit-access-list');
  const address=p.address||view.address;
  function entry(key,glyph,fill,before=null){
    const row=el('div',null,'visit-access-row'),symbol=el('div',null,'visit-access-icon'),text=el('div',null,'visit-access-text'),value=el('dd');
    symbol.append(icon(glyph));symbol.setAttribute('aria-hidden','true');text.append(el('dt',t(key)),value);
    fill(value);row.append(symbol,text);list.insertBefore(row,before);return row;
  }
  const rt=routeLabels(lang),point={lat:place.latitude,lng:place.longitude,name:view.name||place.name};
  const available=Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&!!window.L;
  const openParking=lot=>openViewer({point, t:rt,lang,region:place.region,parkingSearch:{region:place.region,lang},registeredLot:lot});
  const lotText=lot=>lot.name?.[lang]||lot.name?.en||'';
  const mappedLot=(lot,kind='parking',detailsUrl=lot.detailsUrl)=>({name:lotText(lot),kind,
    address:lot.address||lot.location?.[lang],lat:lot.lat,lng:lot.lng,carAccess:lot.carAccess===true,
    facts:parkingFacts(lot,t,lang),detailsUrl});
  const mappedLots=(p.parkingLots||[]).filter(lot=>lot.address).map(lot=>mappedLot(lot));
  if(address)entry('address','pin',value=>{
    value.append(el('span',address,'visit-access-address'));
    if(navigator.clipboard?.writeText){const copy=el('button',null,'visit-copy-address');copy.type='button';copy.setAttribute('aria-label',t('copyAddress'));copy.title=t('copyAddress');copy.append(icon('copy'));copy.onclick=async()=>{try{await navigator.clipboard.writeText(address);copy.title=t('copied');copy.setAttribute('aria-label',t('copied'));copy.classList.add('is-copied');}catch{copy.title=t('copyAddress');}};value.append(copy);}
  });
  if(p.transitStops?.length||p.transit?.[lang])entry('transit','access',value=>{
    if(!p.transitStops?.length){value.append(el('p',p.transit[lang]));return;}
    const stops=el('div',null,'visit-stop-list');
    for(const stop of p.transitStops){
      const item=el('div',null,'visit-stop');
      const name=stop.name[lang];
      const walk=Number.isFinite(stop.walkMinutes)&&stop.walkMinutes>0;
      item.append(el('strong',stop.line[lang],'visit-bus-number'),' · ',
        walk?t('stopWalk').replace('{stop}',name).replace('{n}',stop.walkMinutes):name);
      stops.append(item);
    }
    value.append(stops);
    const estimates=p.transitStops.filter(stop=>stop.walk?.provider==='ors');
    if(estimates.length){
      const details=infoTip({label:t('walkBasis'),fill:panel=>{
        panel.append(el('p',t('walkEstimate')));
        for(const {line,walk} of estimates)panel.append(el('p',line[lang]+' · '+metresText(walk.distanceM)));
        panel.append(link('© openrouteservice by HeiGIT','https://openrouteservice.org/'),' · ',link('© OpenStreetMap','https://www.openstreetmap.org/copyright'));
        panel.append(' · ',link('TAGO','https://www.data.go.kr/data/15098529/openapi.do'));
      }});
      value.append(details.button,details.panel);
      if(estimates.some(stop=>stop.walk.bridge))value.append(el('p',t('bridgeWalk'),'visit-access-note'));
    }
  });
  const parking=p.parkingInfo;
  if(parking||p.parking?.[lang])entry('parking','parking',value=>{
    if(parking){
      const status=el('div',null,'visit-parking-summary');
      for(const key of parkingSummary(parking)){const item=el('span',null,'visit-parking-status');if(['parkingFreeExists','parkingPaidExists','parkingNearbyPaid','parkingAvailable','parkingAccessible','parkingMobility'].includes(key))item.append(icon(key==='parkingAccessible'||key==='parkingMobility'?'accessible':'check'));item.append(el('span',t(key)));status.append(item);}
      value.append(status);
    }else value.append(el('p',p.parking[lang]));
    const detail=el('details',null,'visit-parking-detail'),summary=el('summary',rt('parkingDetails'));detail.append(summary);
    if(p.parkingLots?.length){
      const lots=el('div',null,'visit-lots');
      for(const lot of p.parkingLots){
        const card=el('div',null,'visit-lot'),data=mappedLot(lot);
        card.append(el('strong',data.name));
        if(data.address)card.append(el('small',data.address));
        for(const fact of data.facts)card.append(el('small',fact.label+' · '+fact.lines.join(' · ')));
        if(lot.address){const location=available?el('button',t('viewLot')):link(t('viewLot'),'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lot.address));
          if(available){location.type='button';location.onclick=()=>openParking(data);}card.append(location);}
        lots.append(card);
      }detail.append(lots);
    }
    // Preserve source notes in the dataset; show only scope information for nearby private lots.
    if(parking?.nearby&&parking.note?.[lang])detail.append(el('p',parking.note[lang],'visit-access-note'));
    if(!p.parkingLots?.length&&available){const button=el('button',rt('nearParking'));button.type='button';button.onclick=()=>openParking(null);detail.append(button);}
    if(detail.childElementCount>1)value.append(detail);
  });
  const durationRow=p.duration?entry('duration','hours',showDuration):null;
  if(place.region==='fukuoka'){
    const here={lat:place.latitude,lng:place.longitude};
    const known=bikeParking[place.id];
    function showBike(){
      const port=verifiedPortNear(here,lang,500,loadedPorts().filter(usablePort));
      const {share,park}=bikeVisitStatus(known,port);
      if(!share&&!park)return;
      if(bikeRow?.dataset.share===String(share))return;
      bikeRow?.remove();
      bikeRow=entry('bikeInfo','bike',value=>{
        const row=(text,label,fill)=>{
          const line=el('div',null,'visit-bike-line'),tip=infoTip({label,text:text?'':label,fill});
          if(text)line.append(el('strong',t(text)));
          line.append(tip.button);value.append(line,tip.panel);
        };
        if(share==='shareNo')value.append(el('strong',t(share),'visit-bike-line'));
        if(share==='shareYes')row(share,rt('bikeShareInfo'),panel=>{
          if(port)panel.append(el('p',port.name+' · '+rt('straightLine')+' '+metresText(port.metres)));
          panel.append(el('p',rt('bikeAvailability')));
          panel.append(link(rt('showOnMap')+' ↗',charichari.map),' · ',link(rt('chariOpenApp')+' ↗',charichari.site));
        });
        if(park==='bicycleParkingNo')value.append(el('strong',t(park),'visit-bike-line'));
        if(park==='bicycleParkingYes')row(park,rt('bikeParkInfo'),panel=>{
          for(const lot of known.lots||[]){
            const item=mappedLot(lot,'bikeparking',lot.detailsUrl||known.source);
            item.areaNote=t('bikeParkingArea');
            panel.append(el('p',item.name));
            if(available){
              const viewLot=el('button',t('bikeParkingDetails'));viewLot.type='button';viewLot.onclick=()=>openParking(item);panel.append(viewLot);
            }
            else if(item.detailsUrl)panel.append(link(t('bikeParkingDetails')+' ↗',item.detailsUrl));
          }
          if(known.source)panel.append(link(new URL(known.source).hostname+' · '+known.checked,known.source));
          if(known.city)panel.append(link(rt('cityParking')+' ↗',cityBicycleParking.url));
        });
      },durationRow);
      bikeRow.dataset.share=String(share);
    }
    let bikeRow=null;
    // Reuse the static port request already used by the route planner.
    loadBikePorts().then(()=>{if(access.box.isConnected)showBike();}).catch(()=>{});
    showBike();
  }
  function showDuration(value){
    value.append(el('strong',p.duration.minutes+t('minutes'),'visit-duration-value'));
    if(p.duration.activity)value.append(el('p',p.duration.activity[lang],'visit-access-note'));
    if(p.duration.scope){
      const basis=infoTip({label:t('visitBasis'),fill:box=>box.append(el('p',p.duration.scope[lang]))});
      value.firstChild.after(basis.button);value.append(basis.panel);
    }
  }
  if(list.childElementCount)body.append(list);
  const maps=mapLinks({region:place.region,name:p.name||view.name||place.name,address,lat:place.latitude,lng:place.longitude});
  const planner=disclosure(t('planner'),'access');planner.box.classList.add('visit-route-launch');
  const restore=carry?.placeId===place.id?carry:null;
  const dispose=mountRoutes(planner.box,place,lang,list,{summary:parking?parkingSummary(parking).map(t).join(' · '):p.parking?.[lang],lots:mappedLots},restore);
  if(restore&&dispose){access.box.open=restore.accessOpen;planner.box.open=restore.plannerOpen;}
  if(dispose){body.append(planner.box);cleanupRoutes.set(access.box,dispose);}else if(maps.length){
    const directions=el('section',null,'visit-external'),buttons=el('div',null,'visit-external-buttons');
    directions.append(el('h4',t('directions')),el('p',t('externalNote'),'visit-access-note'));
    for(const item of maps){
      const a=link(t(item.kind),item.url);a.className='visit-map-link visit-map-'+item.kind;
      if(item.kind==='naverApp')a.removeAttribute('target');
      a.append(icon('external'));buttons.append(a);
    }
    directions.append(buttons);if(place.region==='nonsan')directions.append(el('p',t('naverNote'),'visit-access-note visit-naver-note'));
    body.append(directions);
  }
  if(p.sources?.length){
    const refs=disclosure(t('evidence'));refs.box.classList.add('visit-access-sources');
    for(const ref of p.sources)refs.box.append(link(new URL(ref.url).hostname+' · '+ref.checked,ref.url));
    body.append(refs.box);
  }
  access.box.append(body);return access.box;
}

function skyLabel(t,h) {
  const key=sky(h.code,h.day);
  return {key,label:t(key==='unknown'?'skyUnknown':key)};
}
function drawHours(state,now) {
  const {p,t,lang,info,heading,tip}=state, date=now.slice(0,10);
  // PHASE 07-A: 'varies' = each facility keeps its own hours (e.g. a station building); restricted / unidentified
  // entries show their note instead of hours or fees.
  const day=p.restricted||p.unidentified?{state:p.restricted?'restricted':'unidentified',periods:[]}:
    p.schedule?.mode==='varies'?{state:'varies',periods:[]}:scheduleDay(p.schedule,date,state.data?.days.find(d=>d.date===date));
  const status=operatingState(day,now.slice(11));
  heading.textContent=t(status);
  heading.dataset.open=String(status==='open'||status==='always');
  const list=el('dl');
  if(p.restricted||p.unidentified){
    if(info.firstElementChild) info.firstElementChild.replaceWith(list);
    else{info.append(list);if(p.note)info.append(el('p',p.note[lang],'visit-note'));}
    if(p.unidentified&&p.fee?.kind)row(list,t('cost'),t('fee_'+p.fee.kind));
    tip.hidden=true;return;
  }
  // A railway station: first and last departures and what it costs to enter or ride, instead of opening hours.
  if(p.station){
    heading.textContent=t('firstLast');heading.dataset.open='false';
    for(const r of p.station.times)row(list,r.label[lang],r.text[lang]);
    if(!info.firstElementChild){
      info.append(list);
      const costs=el('dl');for(const r of p.station.costs)row(costs,r.label[lang],r.text[lang]);
      info.append(el('h4',t('stationCost'),'visit-subhead'),costs);
      if(p.note)info.append(el('p',p.note[lang],'visit-note'));
    }
    tip.hidden=true;return;
  }
  const intervals=day.periods.map(r=>r.open+'–'+r.close).join(' / ');
  const daylight=p.schedule?.mode==='daylight';
  row(list,t('today'),daylight?[t('daylight'),intervals].filter(Boolean).join(' · '):day.state==='scheduled'?intervals:t(day.state));
  if(p.closureNote) row(list,t('closure'),p.closureNote[lang]);
  else if(p.schedule?.closedWeekdays) {
    const weekdays=p.schedule.closedWeekdays.map(i=>new Intl.DateTimeFormat(lang,{weekday:'long',timeZone:'UTC'}).format(Date.UTC(2023,0,1+i)));
    row(list,t('closure'),weekdays.join(' · ')||t('noClosure'));
  }
  const entries=day.periods.map(r=>r.lastEntry).filter(Boolean);
  row(list,t('entry'),entries.join(' / '));
  const money=amount=>new Intl.NumberFormat(lang,{style:'currency',currency:p.fee.currency,maximumFractionDigits:0}).format(amount);
  // An admission amount only when one is published; cafés, shops and stations state what the cost depends on.
  if(p.fee?.kind) row(list,t('cost'),t('fee_'+p.fee.kind));
  else row(list,t('fee'),p.fee&&Number.isFinite(p.fee.amount) ? (p.fee.amount===0?t('free'):money(p.fee.amount))+(p.fee.note?' ('+p.fee.note[lang]+')':'') : t('confirm'));
  if(info.firstElementChild) info.firstElementChild.replaceWith(list);
  else {
    info.append(list);
    if(p.fee?.extras?.length) {
      const extra=disclosure(t('feeDetails')),fees=el('dl');
      for(const f of p.fee.extras) row(fees,f.label[lang],money(f.amount));
      extra.box.append(fees);info.append(extra.box);
    }
    if(p.facilities?.length) {
      const inside=disclosure(t('facilities')),items=el('ul',null,'visit-facilities');
      for(const f of p.facilities) items.append(el('li',f[lang]));
      inside.box.append(items);info.append(inside.box);
    }
    if(p.note)info.append(el('p',p.note[lang],'visit-note'));
  }
  const result=recommend(p,state.data,now);
  tip.replaceChildren(icon('tip'),el('strong',t('tip')));
  if(result.date) tip.append(el('b',result.start+'–'+result.end));
  tip.append(el('span',t(result.reason)));
}

function drawPage(s) {
  const size=mobile.matches?4:6, pages=Math.ceil(s.upcoming.length/size);
  s.page=Math.max(0,Math.min(s.page,pages-1));
  s.track.style.setProperty('--visit-columns',size);
  s.track.replaceChildren();
  for(const h of s.upcoming.slice(s.page*size,(s.page+1)*size)) {
    const cell=el('div',null,'visit-hour'), condition=skyLabel(s.t,h);
    cell.append(el('small',h.time.slice(5,10).replace('-','/')),el('time',h.time.slice(11)));
    if(paths[condition.key]) {
      const glyph=icon(condition.key);
      const label=el('span',null,'visit-condition');
      label.setAttribute('role','img');label.setAttribute('aria-label',condition.label);label.title=condition.label;
      label.append(glyph);cell.append(label);
    }
    cell.append(el('strong',Number.isFinite(h.temp)?Math.round(h.temp)+'°':'—'));s.track.append(cell);
  }
  // Keep the focused dot when changing page by keyboard.
  if(s.dots.childElementCount!==(pages>1?pages:0)) {
    s.dots.replaceChildren();
    for(let i=0;pages>1 && i<pages;i++) {
      const dot=el('button'); dot.type='button';dot.setAttribute('aria-label',s.t('page')+' '+(i+1)+' / '+pages);
      dot.onclick=()=>{s.page=i;drawPage(s);};s.dots.append(dot);
    }
  }
  Array.from(s.dots.children).forEach((b,i)=>b.setAttribute('aria-current',String(i===s.page)));
}

async function refresh(s) {
  const now=localTime(new Date(),s.p.timezone);
  drawHours(s,now);
  if(!validCoordinates(s.p.latitude,s.p.longitude)) {s.badge.textContent=s.t('noCoords');return;}
  try {
    const data=await forecast(s.p);
    if(s!==active || !dialog.open)return;
    s.data=data;
    const time=localTime(new Date(),s.p.timezone);
    drawHours(s,time);
    const current=skyLabel(s.t,data.current);
    s.badge.replaceChildren();
    if(paths[current.key])s.badge.append(icon(current.key));
    s.badge.append(el('b',Math.round(data.current.temp)+'°C'));
    s.caption.textContent=current.label+' · '+s.t('updated')+' '+data.current.time.replace('T',' ');
    s.upcoming=data.hours.filter(h=>h.time>=time).slice(0,24);
    drawPage(s);
  } catch {
    if(s!==active || !dialog.open)return;
    s.data=null;s.badge.textContent=s.t('failed');s.caption.textContent='';
    s.track.replaceChildren();s.dots.replaceChildren();s.upcoming=[];
    drawHours(s,localTime(new Date(),s.p.timezone));
  }
}

function unmount() {clearInterval(timer);const access=active?.root.querySelector('.visit-access');if(access)cleanupRoutes.get(access)?.();active?.root.remove();active=null;}
function show(place) {
  if(!dialog.open || !place)return;
  const selectedLang=window.MUSUBU_I18N.lang;
  const lang=['ko','ja'].includes(selectedLang)?selectedLang:'en';
  if(carrying)keepRoute();
  unmount();
  if(place.is_example || place.is_demo)return;
  if(window.MUSUBU_PHASE_THREE_MODEL.business(place)&&!community[place.id]){
    const model=window.MUSUBU_PHASE_THREE_MODEL;
    if(!model.publicPlace(place)||model.testPlace(place))return;
    const root=el('section',null,'visit-info');
    root.append(accessPanel(place,{name:window.MUSUBU_EXPLORE.view(place).name},translator(lang),lang));
    dialog.querySelector('.detail-audio').after(root);active={root,lang,placeId:place.id};return;
  }
  const p=visitProfile(place);
  if(!p.timezone)return;
  const t=translator(lang), root=el('section',null,'visit-info');
  const hours=el('section',null,'visit-hours'), header=el('div',null,'visit-head');
  const title=el('h3');title.append(icon('hours'),document.createTextNode(t(p.station?'stationHours':p.restricted||p.unidentified?'visitInfo':p.fee?.kind?'hoursCost':'hours')));
  const heading=el('span',null,'visit-state');
  header.append(title,heading);hours.append(header);
  if(p.scope)hours.append(el('small',p.scope[lang],'visit-scope'));
  const info=el('div'), tip=el('div',null,'visit-tip');hours.append(info,tip);
  const access=accessPanel(place,p,t,lang);
  const weather=disclosure(t('weather')), badge=el('span',t('loading'),'visit-weather-now');
  weather.summary.append(badge);
  const caption=el('p',null,'visit-note'),track=el('div',null,'visit-track'),dots=el('div',null,'visit-dots');
  const credit=el('small',null,'visit-credit');
  credit.append(link('Open-Meteo','https://open-meteo.com/'),document.createTextNode(' · '),link('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'));
  weather.box.append(caption,track,dots,credit);
  root.append(hours,access,weather.box);
  dialog.querySelector('.detail-audio').after(root);
  const s={root,p,t,lang,placeId:place.id,info,heading,tip,badge,caption,track,dots,data:null,page:0,upcoming:[]};
  active=s;
  window.MUSUBU_SWIPE.bind(track,delta=>{s.page+=delta;drawPage(s);},{enabled:()=>s.dots.childElementCount>1});
  refresh(s);
  timer=setInterval(()=>{if(!document.hidden && dialog.open)refresh(s);},60000);
}
document.addEventListener('musubu:place-detail',e=>queueMicrotask(()=>show(e.detail.place)));
document.addEventListener('musubu:languagechange',()=>{
  // Keep the searched route, mode and open panels; the new language redraws them without a new route request.
  carrying=true;keepRoute();
  queueMicrotask(()=>{
    const place=window.MUSUBU_EXPLORE.selected,selectedLang=window.MUSUBU_I18N.lang,lang=['ko','ja'].includes(selectedLang)?selectedLang:'en';
    if(!(active&&active.lang===lang&&active.placeId===place?.id))show(place);
  });
  setTimeout(()=>{carrying=false;carry=null;},0);
});
window.MUSUBU_OPEN_INTERNAL_DIRECTIONS=place=>{
  const X=window.MUSUBU_EXPLORE;if(!place||!X||place.is_example||place.is_demo)return false;
  if(place.shop_id){
    if(!window.MUSUBU_PHASE_THREE_MODEL.recommendable(place))return false;
    const sheet=document.createElement('dialog'),close=document.createElement('button'),title=document.createElement('h3');
    sheet.className='shop-directions';close.type='button';close.textContent=window.MUSUBU_I18N.t('mapClose');
    close.onclick=()=>sheet.close();title.textContent=window.MUSUBU_I18N.shopView(place).name;
    sheet.append(close,title);document.body.append(sheet);
    const dispose=mountRoutes(sheet,place,window.MUSUBU_I18N.lang);
    if(!dispose){sheet.remove();return false;}
    sheet.addEventListener('close',()=>{dispose();sheet.remove();},{once:true});sheet.showModal();return true;
  }
  if(!dialog.open||X.selected?.id!==place.id){X.choose(place);X.openDetail();}
  queueMicrotask(()=>{
    if(!dialog.open||X.selected?.id!==place.id)return;
    const access=active?.root.querySelector('.visit-access');
    const planner=access?.querySelector('.visit-route-launch');
    const target=planner||access?.querySelector('.visit-external');
    if(!target)return;
    access.open=true;
    if(planner)planner.open=true;
    // Reuse the mounted form and preserve all input, mode and result state.
    requestAnimationFrame(()=>{
      if(!dialog.open||X.selected?.id!==place.id||!target.isConnected)return;
      const summary=target.querySelector(':scope > summary');
      summary?.focus({preventScroll:true});
      target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
  });return true;
};
dialog.addEventListener('close',()=>{if(!dialog.open)unmount();});
mobile.addEventListener('change',()=>{if(active?.data)drawPage(active);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden && active?.p && dialog.open)refresh(active);});
if(dialog.open)show(window.MUSUBU_EXPLORE.selected);
