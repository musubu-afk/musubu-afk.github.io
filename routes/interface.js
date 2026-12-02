import {calculateRoute,stations} from './service.js';
import {makeMap,routeMap} from './map.js';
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
  const root=node('section',null,'route-planner'),from=node('label',t('from')),input=node('input'),list=node('datalist');
  list.id='travel-origin-list';input.setAttribute('list',list.id);input.maxLength=180;input.autocomplete='off';input.placeholder=t('hint');
  for(const p of choices){const op=node('option');op.value=p.name;op.label=p.address||p.name;list.append(op);}
  from.append(input);const actions=node('div',null,'route-actions'),gps=button(t('location')),pick=button(t('map'));
  const addressSearch=button(t('addressSearch'));addressSearch.disabled=true;
  actions.append(gps,pick,addressSearch);const picker=node('div'),to=node('p'), modeLabel=node('label',t('mode')),mode=node('select');
  for(const value of ['transit','car','walk']){const op=node('option',t(value));op.value=value;mode.append(op);}
  modeLabel.append(mode);to.append(node('strong',t('to')+'  '),document.createTextNode(destination.name));
  const go=button(t('search')),status=node('p',null,'route-status'),output=node('div',null,'route-result');
  go.className='route-search';status.setAttribute('role','status');go.disabled=true;
  root.append(node('h4',t('title')),from,list,actions,picker,to,modeLabel,node('small',t('privacy')),go,status,output);box.append(root);
  let origin=null,controller=null,version=0,geoVersion=0,pickMap=null,map=null;
  function clear(){version++;controller?.abort();controller=null;map?.remove();map=null;output.replaceChildren();status.textContent='';go.disabled=!input.value.trim();addressSearch.disabled=input.value.trim().length<2;}
  function closePicker(){pickMap?.remove();pickMap=null;picker.replaceChildren();pick.setAttribute('aria-expanded','false');}
  function choose(p){geoVersion++;origin=p;input.value=p.name;clear();closePicker();}
  input.oninput=()=>{geoVersion++;origin=null;clear();};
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
      for(const p of matches){const b=button(p.address?p.name+' · '+p.address:p.name);b.onclick=()=>choose(p);output.append(b);}
      if(!local.length)output.append(link('Powered by Geoapify','https://www.geoapify.com/'),link('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright'));
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;addressSearch.disabled=false;}}
  };
  mode.onchange=clear;
  gps.onclick=()=>{
    const id=++geoVersion;
    if(!navigator.geolocation){status.textContent=t('denied');return;}
    navigator.geolocation.getCurrentPosition(pos=>{if(id===geoVersion)choose({lat:pos.coords.latitude,lng:pos.coords.longitude,name:t('gps'),kind:'gps'});},
      ()=>{if(id===geoVersion)status.textContent=t('denied');},{timeout:9000,maximumAge:0});
  };
  pick.setAttribute('aria-expanded','false');
  pick.onclick=()=>{
    if(pickMap){closePicker();return;}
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
    clear();closePicker();go.disabled=true;const ticket=version;
    controller=new AbortController();
    const q={origin:start,destination,region,country:region==='nonsan'?'KR':'JP',mode:mode.value,lang,departureTime:new Date().toISOString()};
    status.textContent=t('loading');
    try{
      const r=await calculateRoute(q,{signal:controller.signal});
      if(ticket!==version)return;
      if(r.ok){
        status.textContent=showResult(output,r,q,t);
        if(r.geometry?.length&&window.L){const canvas=node('div',null,'route-map');output.append(canvas);map=routeMap(canvas,q,r,t);}
        const detail=node('details'),steps=node('ol');detail.append(node('summary',t('steps')),steps);
        for(const leg of r.legs){
          const item=node('li'),title=[t(leg.mode),leg.label].filter(Boolean).join(' · ');
          if(leg.geometry?.length && map){const step=button(title);step.onclick=()=>map.fitBounds(leg.geometry.map(([x,y])=>[y,x]),{maxZoom:17,padding:[20,20],animate:false});item.append(step);}
          else item.append(node('strong',title));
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
        if(steps.childElementCount)output.append(detail);
        if(r.provider==='fossgis'||r.provider==='ors'){
          const credit=node('small');credit.append(link(r.provider==='fossgis'?'OSRM · FOSSGIS':'openrouteservice · HeiGIT',r.provider==='fossgis'?'https://routing.openstreetmap.de/about.html':'https://openrouteservice.org/'),
            document.createTextNode(' · © '),link('OpenStreetMap contributors','https://www.openstreetmap.org/copyright'),' · ',link(t('data'),'https://www.openstreetmap.org/fixthemap'));output.append(credit);
        }
      }else status.textContent=t(['not_configured','quota','address','private_origin','no_route'].includes(r.reason)?r.reason:'unavailable');
      const links=node('div',null,'route-links');links.append(node('strong',t('external')));
      for(const l of r.externalLinks)links.append(link(l.label,l.url));
      output.append(links);
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;go.disabled=false;}}
  };
  return ()=>{geoVersion++;clear();closePicker();};
}
function showResult(output,r,q,t){
  const parts=[];
  if(r.durationS!=null)parts.push(t('eta')+' '+Math.ceil(r.durationS/60)+t('minute'));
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
