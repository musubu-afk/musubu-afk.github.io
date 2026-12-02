import {calculateRoute,stations} from './service.js';
import {openViewer} from './viewer.js';
import {makeMap} from './map.js';
import {labels} from './labels.js';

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
  const root=node('section',null,'route-planner'),from=node('label',t('from')),input=node('input');
  input.autocomplete='off';input.maxLength=180;input.placeholder=t('hint');from.append(input);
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
  let origin=null,controller=null,version=0,geoVersion=0,pickMap=null,viewer=null;
  function clear(){version++;controller?.abort();controller=null;viewer?.close();output.replaceChildren();external.replaceChildren();status.textContent='';go.disabled=!input.value.trim();addressSearch.disabled=input.value.trim().length<2;}
  function closePicker(){pickMap?.remove();pickMap=null;picker.replaceChildren();pick.setAttribute('aria-expanded','false');}
  function hidePanel(){panel.hidden=true;closePicker();}
  function choose(p){geoVersion++;origin=p;input.value=p.name;clear();hidePanel();}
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
    navigator.geolocation.getCurrentPosition(pos=>{if(id===geoVersion)choose({lat:pos.coords.latitude,lng:pos.coords.longitude,name:t('gps'),kind:'gps'});},
      ()=>{if(id===geoVersion)status.textContent=t('denied');},{timeout:9000,maximumAge:0});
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
    if(start.lat===destination.lat && start.lng===destination.lng){status.textContent=t('same');return;}
    clear();hidePanel();go.disabled=true;const ticket=version;
    controller=new AbortController();
    const q={origin:start,destination,region,country:region==='nonsan'?'KR':'JP',mode:mode.value,lang,departureTime:new Date().toISOString()};
    status.textContent=t('loading');
    try{
      const r=await calculateRoute(q,{signal:controller.signal});
      if(ticket!==version)return;
      if(r.ok){
        for(const option of [r,...(r.alternatives||[])])renderCard({...r,...option});
        function renderCard(r){
        const card=node('article',null,'travel-card');output.append(card);
        const heading=node('strong',t('expected')+' · '+t(q.mode));card.append(heading);
        const metrics=node('b',null,'travel-metrics');card.append(metrics,node('p',start.name+' → '+destination.name));metrics.textContent=showResult(card,r,q,t);
        if(q.mode==='transit')card.append(node('p',r.legs.map(l=>l.label||t(l.mode)).join(' → ')));
        const detail=node('details'),steps=node('ol');detail.append(node('summary',t('steps')),steps);
        for(const leg of r.legs){
          const item=node('li'),title=[t(leg.mode),leg.label].filter(Boolean).join(' · ');
          if(leg.geometry?.length){const step=button(title);step.className='travel-step-control';step.onclick=()=>viewer?.highlight(leg.geometry);item.append(node('strong',title,'travel-step-text'),step);}else item.append(node('strong',title));
          const parts=[leg.board&&t('board')+' '+leg.board,leg.alight&&t('alight')+' '+leg.alight,
            leg.stops!=null&&t('stopCount')+' '+leg.stops,leg.distanceM!=null&&Math.round(leg.distanceM)+' m',
            leg.durationS!=null&&Math.ceil(leg.durationS/60)+t('minute')].filter(Boolean);
          if(parts.length)item.append(node('small',parts.join(' · ')));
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
        if(steps.childElementCount)card.append(detail);
        if(r.provider==='fossgis'||r.provider==='ors'){
          const credit=node('small');credit.append(link(r.provider==='fossgis'?'OSRM · FOSSGIS':'openrouteservice · HeiGIT',r.provider==='fossgis'?'https://routing.openstreetmap.de/about.html':'https://openrouteservice.org/'),
            document.createTextNode(' · © '),link('OpenStreetMap contributors','https://www.openstreetmap.org/copyright'),' · ',link(t('data'),'https://www.openstreetmap.org/fixthemap'));card.append(credit);
        }
        const full=button(t('full'));function expand(){const body=node('div',null,'travel-card');for(const child of card.children){if(child!==detail&&child.tagName!=='BUTTON')body.append(child.cloneNode(true));}
          const wasOpen=detail.open;body.append(detail);detail.open=!matchMedia('(max-width:660px)').matches;
          viewer=openViewer({q,r,t,content:body,parking,onClose:()=>{card.insertBefore(detail,full);detail.open=wasOpen;viewer=null;full.focus({preventScroll:true});}});}
        if(r.geometry?.length){full.onclick=expand;card.append(full);}
        if(q.mode==='car'){const p=button(t('parking'));p.onclick=()=>{parking.open=true;parking.scrollIntoView({block:'nearest'});};card.append(p);}
        }
      }else status.textContent=t(['not_configured','quota','address','private_origin','no_route'].includes(r.reason)?r.reason:'unavailable');
      const links=node('div',null,'route-links');links.append(node('strong',t('external')));
      for(const l of r.externalLinks)links.append(link(l.label,l.url));
      external.replaceChildren(...links.childNodes);
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;go.disabled=false;}}
  };
  return ()=>{geoVersion++;clear();closePicker();};
}
function formatDuration(seconds,t){const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
function showResult(output,r,q,t){
  const parts=[];
  if(r.durationS!=null)parts.push(t('eta')+' '+formatDuration(r.durationS,t));
  if(r.distanceM!=null)parts.push(new Intl.NumberFormat(q.lang,{maximumFractionDigits:1}).format(r.distanceM/1000)+' km');
  if(r.fare!=null)parts.push(new Intl.NumberFormat(q.lang,{style:'currency',currency:r.currency}).format(r.fare));
  if(r.transfers!=null)parts.push(t('transfers')+' '+r.transfers);
  if(r.arrivalAt&&Number.isFinite(Date.parse(r.arrivalAt)))parts.push(t('arrival')+' '+new Intl.DateTimeFormat(q.lang,{hour:'2-digit',minute:'2-digit',timeZone:q.country==='KR'?'Asia/Seoul':'Asia/Tokyo'}).format(new Date(r.arrivalAt)));
  const notes=[q.mode==='car'?t('carNote'):null,q.mode!=='transit'?t('near'):null,
    r.timing==='average'?t('average'):null,q.mode==='transit'&&!r.legs.some(l=>l.arrivalId)?t('realtime'):null,
    r.provider==='odsay'?'powered by www.ODsay.com':r.provider==='navitime'?'© NAVITIME JAPAN':null,
    t('now')+' '+new Intl.DateTimeFormat(q.lang,{hour:'2-digit',minute:'2-digit',timeZone:q.country==='KR'?'Asia/Seoul':'Asia/Tokyo'}).format(new Date(r.queriedAt))];
  output.append(node('small',notes.filter(Boolean).join(' · ')));
  return parts.join(' · ');
}
