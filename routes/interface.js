import {calculateRoute,stations} from './service.js';
import {openViewer} from './viewer.js';
import {makeMap} from './map.js';
import {labels} from './labels.js';
import {stepArrow,turnKind} from './directions.js';
import {routeInfo,routeBadges} from './summary.js';

function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function button(text){const b=node('button',text);b.type='button';return b;}
function link(text,url){const a=node('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function coordinate(p){return Number.isFinite(p.latitude)&&Number.isFinite(p.longitude);}
function places(region,lang){
  const explorer=window.MUSUBU_EXPLORE,model=window.MUSUBU_PHASE_THREE_MODEL;
  return [...stations.filter(s=>s.region===region).map(s=>({...s,name:s.names[{ko:0,ja:1,en:2}[lang]]})),
    ...explorer.places.filter(p=>p.region===region&&model.publicPlace(p)&&!model.testPlace(p)&&coordinate(p)).map(p=>{
      const v=explorer.view(p);return {id:p.id,lat:p.latitude,lng:p.longitude,name:v.name,address:v.address};})];
}
export function mountRoutes(box,place,lang){
  if(!coordinate(place)||!window.MUSUBU_PHASE_THREE_MODEL.publicPlace(place)||window.MUSUBU_PHASE_THREE_MODEL.testPlace(place))return;
  const t=labels(lang), region=place.region, destination={id:place.id,name:window.MUSUBU_EXPLORE.view(place).name,lat:place.latitude,lng:place.longitude};
  const choices=places(region,lang).filter(p=>p.id!==place.id);
  const root=node('section',null,'route-planner'),from=node('label'),input=node('input');
  input.autocomplete='off';input.maxLength=180;input.placeholder=t('hint');from.append(node('small',t('from')),input);
  const to=node('div',null,'travel-to');to.append(node('small',t('to')),node('strong',destination.name));
  const endpoints=node('div',null,'travel-endpoints');endpoints.append(from,to);
  const panel=node('div',null,'travel-search-panel'),actions=node('div',null,'route-actions'),gps=button(t('location')),pick=button(t('map')),addressSearch=button(t('addressSearch')),picker=node('div'),matchesBox=node('div',null,'travel-matches');
  actions.append(gps,pick,addressSearch);panel.append(actions,picker,matchesBox,node('small',t('privacy')));panel.hidden=true;
  const mode=node('div',null,'travel-modes');mode.value='transit';mode.setAttribute('role','group');mode.setAttribute('aria-label',t('mode'));
  const shapes={transit:'M4 16V5q0-2 8-2t8 2v11H4zm0-6h16M7 17v3m10-3v3M7 13h1m8 0h1',car:'M3 16v-5l3-6h12l3 6v5H3zm1-5h16M6 16v3m12-3v3',walk:'M8 3c-4 0-4 9 0 9s4-9 0-9zm0 12v3m8-11c-4 0-4 9 0 9s4-9 0-9zm0 12v3'};
  for(const value of Object.keys(shapes)){const b=button(t(value)),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',shapes[value]);svg.append(path);b.prepend(svg);b.dataset.mode=value;b.setAttribute('aria-pressed',String(value===mode.value));b.onclick=()=>{mode.value=value;for(const other of mode.children)other.setAttribute('aria-pressed',String(other===b));hidePanel();clear();};mode.append(b);}
  const go=button(t('search')),status=node('p',null,'route-status'),output=node('div',null,'route-result'),external=node('div',null,'route-links');
  const parking=node('details');parking.append(node('summary',t('parking')),...Array.from(box.children).slice(1).filter(n=>!n.matches('.visit-note')));
  box.querySelector(':scope > .visit-note')?.remove();
  go.className='route-search';status.setAttribute('role','status');go.disabled=true;
  root.append(endpoints,panel,mode,go,status,output,parking,external);box.append(root);
  let editedDestination=null,reopen=false,origin=null,controller=null,version=0,geoVersion=0,pickMap=null,viewer=null;
  function clear(){version++;controller?.abort();controller=null;viewer?.close();output.replaceChildren();external.replaceChildren();status.textContent='';go.disabled=!input.value.trim();addressSearch.disabled=input.value.trim().length<2;}
  function recalculate(field,value){
    if(field==='origin')choose(value);else if(field==='destination'){editedDestination={...value,id:place.id,kind:'pin'};to.querySelector('strong').textContent=value.name;}
    else mode.querySelector('[data-mode='+value+']').click();
    parking.hidden=!!editedDestination;reopen=true;go.click();
  }
  function closePicker(){pickMap?.remove();pickMap=null;picker.replaceChildren();pick.setAttribute('aria-expanded','false');}
  function hidePanel(){panel.hidden=true;closePicker();}
  function choose(p){geoVersion++;origin=p;input.value=p.name;clear();hidePanel();}
  async function resolvePoint(p,signal){try{return await window.MUSUBU_JOURNEY_LOOKUP('reverse',p,region,lang,signal)||p.name;}catch{return p.name;}}
  function preview(p,row){closePicker();row.after(picker);const c=node('div',null,'route-map'),expand=button(t('preview')+' ↗');picker.append(c,expand);pickMap=makeMap(c,p);window.L.circleMarker([p.lat,p.lng],{color:'#335743'}).addTo(pickMap);expand.onclick=()=>{viewer=openViewer({point:p,t,onClose:()=>{viewer=null;}});};}
  function showMatches(matches){closePicker();panel.insertBefore(picker,matchesBox);matchesBox.replaceChildren();for(const p of matches){const row=node('div',null,'travel-match'),select=button(p.name),peek=button(t('preview'));select.append(node('small',[t(p.names?'station':p.id?'place':'addressType'),p.address].filter(Boolean).join(' · ')));select.onclick=()=>choose(p);peek.onclick=()=>preview(p,row);row.append(select,peek);matchesBox.append(row);}}
  const localMatches=query=>choices.filter(p=>[p.name,p.address,...(p.names||[])].some(v=>v?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  input.onfocus=input.onclick=()=>{panel.hidden=false;showMatches(localMatches(input.value));addressSearch.disabled=input.value.trim().length<2;};
  input.oninput=e=>{geoVersion++;origin=null;clear();panel.hidden=false;if(!e.isComposing)showMatches(localMatches(input.value));};
  input.oncompositionend=()=>showMatches(localMatches(input.value));
  input.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing&&!panel.hidden){e.preventDefault();e.stopPropagation();hidePanel();}};
  addressSearch.onclick=async()=>{
    const query=input.value.trim();
    if(query.length<2||addressSearch.disabled)return;
    clear();const ticket=version;controller=new AbortController();const {signal}=controller;
    addressSearch.disabled=true;status.textContent=t('loading');
    try{
      const local=choices.filter(p=>[p.name,p.address,...(p.names||[])].some(v=>v?.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
      let matches=local;
      if(!matches.length){
        const account=window.MUSUBU_ACCOUNT;await account.ensure();
        if(signal.aborted)return;
        const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'address-permit',region},signal});
        if(signal.aborted)return;
        if(!data?.ok){status.textContent=t(data?.reason==='quota'?'quota':'unavailable');return;}
        matches=await window.MUSUBU_GEOCODE_SEARCH(query,region,lang,signal);
      }
      if(signal.aborted)return;
      status.textContent=matches.length?'':t('noAddresses');
      showMatches(matches);
      if(!local.length)matchesBox.append(link('Powered by Geoapify','https://www.geoapify.com/'),link('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright'));
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;addressSearch.disabled=false;}}
  };

  gps.onclick=()=>{
    const id=++geoVersion;
    if(!navigator.geolocation){status.textContent=t('denied');return;}
    if(!window.confirm(t('gpsLookup')))return;
    navigator.geolocation.getCurrentPosition(async pos=>{
      if(id!==geoVersion)return;
      const p={lat:pos.coords.latitude,lng:pos.coords.longitude,kind:'gps'};
      p.name=t('gps')+' ('+p.lat.toFixed(5)+', '+p.lng.toFixed(5)+')';
      p.name=await resolvePoint(p);
      if(id===geoVersion)choose(p);
    },()=>{if(id===geoVersion)status.textContent=t('denied');},{timeout:9000,maximumAge:0});
  };
  pick.setAttribute('aria-expanded','false');
  pick.onclick=()=>{
    if(pickMap){closePicker();}panel.insertBefore(picker,matchesBox);
    if(!window.L){status.textContent=t('unavailable');return;}
    const canvas=node('div',null,'route-map'),center=button(t('center'));picker.append(node('small',t('mapHelp')),canvas,center);
    pickMap=makeMap(canvas,destination);pick.setAttribute('aria-expanded','true');
    const select=({lat,lng})=>choose({lat,lng,name:t('pin')+' ('+lat.toFixed(4)+', '+lng.toFixed(4)+')',kind:'pin'});
    pickMap.on('click',e=>select(e.latlng));center.onclick=()=>select(pickMap.getCenter());
  };
  go.onclick=async()=>{
    if(go.disabled)return;
    const name=input.value.trim();
    const start=origin||choices.find(p=>p.name===name||p.address===name)||{name};
    const end=editedDestination||destination;
    if(start.lat===end.lat && start.lng===end.lng){status.textContent=t('same');return;}
    geoVersion++;clear();hidePanel();go.disabled=true;const ticket=version;
    controller=new AbortController();
    const q={origin:start,destination:end,region,country:region==='nonsan'?'KR':'JP',mode:mode.value,lang,departureTime:new Date().toISOString()};
    status.textContent=t('loading');
    try{
      let r=await calculateRoute(q,{signal:controller.signal});
      if(ticket!==version)return;
      if(r.reason==='private_origin'&&window.confirm(t('allowGPS'))){q.allowLoggedOrigin=true;r=await calculateRoute(q,{signal:controller.signal});if(ticket!==version)return;}
      if(r.ok){
        status.textContent='';
        const seen=new Set(),openers=[];
        const routes=[r,...(r.alternatives||[])].filter(option=>{
          const key=JSON.stringify(option.geometry||option.legs);if(seen.has(key))return false;seen.add(key);return true;
        });
        let selected=0;const cards=[];
        const resultHeader=node('div',null,'journey-result-header');resultHeader.append(node('strong',t('foundRoutes')),node('small',t('total')+' '+routes.length+t('routeCount')));output.append(resultHeader);
        const shared=button(t('full')+' ↗');shared.className='journey-open-all';
        function selectRoute(n){selected=n;for(const [j,c] of cards.entries())c.setAttribute('aria-pressed',String(j===n));}
        routes.forEach((option,index)=>renderCard({...r,...option},index));
        selectRoute(0);shared.onclick=()=>openers[selected]?.();output.append(shared);
        const credit=node('div',null,'travel-inline-credit');const first=output.querySelector('.journey-detail-source');for(const child of first?.querySelectorAll(':scope > small')||[])credit.append(child.cloneNode(true));output.append(credit);
        if(reopen&&openers[0])openers[0]();
        function renderCard(r,index){
        const info=routeInfo(r,q,t),badges=routeBadges(routes,index,t),summary=button('');
        summary.className='journey-summary-card';summary.setAttribute('aria-pressed','false');
        const top=node('span',null,'journey-summary-top'),num=node('span',String(index+1),'journey-number');top.append(num,node('span',badges.join(' · ')||t('expected')+' '+(index+1)));summary.append(top);
        const line=node('span',null,'journey-summary-line');line.append(node('strong',info.time),node('span',info.distance),node('span','›','journey-chevron'));summary.append(line);
        if(info.cost)summary.append(node('span',info.cost,'journey-summary-cost'));if(info.routeText)summary.append(node('span',info.routeText,'journey-summary-roads'));
        summary.onclick=()=>selectRoute(index);cards.push(summary);output.append(summary);
        const card=node('article',null,'travel-card journey-detail-source');card.hidden=true;output.append(card);
        const heading=node('strong',badges.join(' · ')||t('expected')+' '+(index+1));card.append(heading);
        const metrics=node('div',null,'travel-metrics');metrics.append(node('strong',info.time,'journey-metric-time'),node('span',info.distance,'journey-metric-distance'));card.append(metrics,node('p',start.name+' → '+end.name,'journey-trip-title'));showResult(card,r,q,t);
        if(info.cost)card.append(node('p',info.cost,'journey-detail-cost'));
        if(q.mode==='transit'&&info.routeText)card.append(node('p',info.routeText));
        const detail=node('details'),steps=node('ol');detail.append(node('summary',t('steps')),steps);
        steps.append(node('li',t('from')+' · '+start.name));
        for(const [legIndex,leg] of r.legs.entries()){
          const item=node('li'),road=leg.mode==='car'||(q.mode==='walk'&&leg.mode==='walk');const kind=road?turnKind(r.legs[legIndex-1],leg):null;const direction=kind&&kind!=='unknown'?t('shape_'+kind):null;const title=road?(r.provider==='ors'&&leg.label?leg.label:[leg.label||t('continueRoad'),direction].filter(Boolean).join(' · ')):[t(leg.mode),leg.label].filter(Boolean).join(' · ');if(road)item.classList.add('journey-road-step');
          if(leg.geometry?.length){const step=button(title);step.className='travel-step-control';step.onclick=()=>viewer?.highlight(leg.geometry);item.append(node('strong',title,'travel-step-text'),step);}else item.append(node('strong',title));
          const icon=road?stepArrow(r.legs[legIndex-1],leg):mode.querySelector('[data-mode="'+(shapes[leg.mode]?leg.mode:'transit')+'"] svg')?.cloneNode(true);
          if(icon)item.prepend(icon);
          const parts=[leg.board&&t('board')+' '+leg.board,leg.alight&&t('alight')+' '+leg.alight,
            leg.stops!=null&&t('stopCount')+' '+leg.stops,leg.distanceM!=null&&(leg.distanceM>=1000?(leg.distanceM/1000).toFixed(1)+' km':Math.round(leg.distanceM)+' m'),
            leg.durationS!=null&&(leg.durationS<60?Math.round(leg.durationS)+t('second'):formatDuration(leg.durationS,t))].filter(Boolean);
          if(parts.length)item.append(node('small',parts.join(' · '),'journey-step-metrics'));
          if(leg.arrivalId){
            const refresh=button(t('arrivalSearch')),live=node('small');
            refresh.onclick=async()=>{
              refresh.disabled=true;
              const data=await calculateRoute({...q,arrivalId:leg.arrivalId});
              if(ticket!==version)return;
              live.textContent=data.ok?data.arrivals.map(a=>a.routeName+' · '+Math.ceil(a.seconds/60)+t('after')).join(' / ')+' · '+new Date(data.queriedAt).toLocaleTimeString(lang):t('realtime');
              refresh.disabled=false;
            };item.append(refresh,live);
          }
          steps.append(item);
        }
        steps.append(node('li',t('to')+' · '+end.name));card.append(detail);
        if(r.provider==='fossgis'||r.provider==='ors'){
          const credit=node('small');credit.append(link(r.provider==='fossgis'?'OSRM · FOSSGIS':'openrouteservice · HeiGIT',r.provider==='fossgis'?'https://routing.openstreetmap.de/about.html':'https://openrouteservice.org/'),
            document.createTextNode(' · © '),link('OpenStreetMap contributors','https://www.openstreetmap.org/copyright'),' · ',link(t('data'),'https://www.openstreetmap.org/fixthemap'));card.append(credit);
        }
        function expand(){selectRoute(index);const body=node('div',null,'travel-card');for(const child of card.children){if(child!==detail&&child.tagName!=='BUTTON')body.append(child.cloneNode(true));}
          const wasOpen=detail.open;body.append(detail);detail.open=true;
          let next;
          viewer=openViewer({q,r,t,lang,content:body,parking:editedDestination?null:parking,routeOptions:routes.map(opt=>({...r,...opt})),options:routes.map(opt=>(opt.durationS==null?'—':formatDuration(opt.durationS,t))+' · '+(opt.distanceM==null?'—':(opt.distanceM/1000).toFixed(1)+' km')),index,onOption:i=>{next=openers[i];viewer.close();},onChange:(field,value)=>{next=()=>recalculate(field,value);viewer.close();},onClose:()=>{card.append(detail);detail.open=wasOpen;viewer=null;shared.focus({preventScroll:true});if(ticket===version)next?.();}});}
        openers.push(expand);
        }
      }else {
        status.textContent=t(['not_configured','quota','address','private_origin','no_route'].includes(r.reason)?r.reason:'unavailable');
        if(q.mode==='car'&&Number.isFinite(start.lat)){
          const nearby=button(t('parkingMap'));output.append(nearby);
          nearby.onclick=()=>{
            let next;
            viewer=openViewer({q,r:{geometry:null,legs:[]},t,lang,options:[],index:0,content:node('p',status.textContent),
              onChange:(field,value)=>{next=()=>recalculate(field,value);viewer.close();},
              onClose:()=>{viewer=null;nearby.focus({preventScroll:true});if(ticket===version)next?.();}});
          };
          if(reopen)nearby.click();
        }
      }
      const links=node('div',null,'route-links');links.append(node('strong',t('external')));
      for(const l of r.externalLinks)links.append(link(l.label,l.url));
      external.replaceChildren(...links.childNodes);
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;go.disabled=false;reopen=false;}}
  };
  return ()=>{geoVersion++;clear();closePicker();};
}
function formatDuration(seconds,t){const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
function showResult(output,r,q,t){
  const parts=[];
  if(r.durationS!=null)parts.push(formatDuration(r.durationS,t));
  if(r.distanceM!=null)parts.push(new Intl.NumberFormat(q.lang,{maximumFractionDigits:1}).format(r.distanceM/1000)+'\u00a0km');
  if(r.fare!=null)parts.push(new Intl.NumberFormat(q.lang,{style:'currency',currency:r.currency}).format(r.fare));
  if(r.transfers!=null)parts.push(t('transfers')+' '+r.transfers);
  if(r.arrivalAt&&Number.isFinite(Date.parse(r.arrivalAt)))parts.push(t('arrival')+' '+new Intl.DateTimeFormat(q.lang,{hour:'2-digit',minute:'2-digit',timeZone:q.country==='KR'?'Asia/Seoul':'Asia/Tokyo'}).format(new Date(r.arrivalAt)));
  const notes=[q.mode==='car'?t('carNote'):null,q.mode!=='transit'?t('near'):null,q.mode!=='transit'?t('directionNote'):null,
    r.timing==='average'?t('average'):null,q.mode==='transit'&&!r.legs.some(l=>l.arrivalId)?t('realtime'):null,
    r.provider==='odsay'?'powered by www.ODsay.com':r.provider==='navitime'?'© NAVITIME JAPAN':null,
    r.queriedAt&&Number.isFinite(Date.parse(r.queriedAt))?t('now')+' '+new Intl.DateTimeFormat(q.lang,{hour:'2-digit',minute:'2-digit',timeZone:q.country==='KR'?'Asia/Seoul':'Asia/Tokyo'}).format(new Date(r.queriedAt)):null];
  output.append(node('small',notes.filter(Boolean).join(' · ')));
  return parts.join(' · ');
}
