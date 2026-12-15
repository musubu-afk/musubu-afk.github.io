import {mapProgress} from './boarding.js';
import {followMap,words} from './location.js';
import {reviewIndependentLayers} from './nonsan-integration.js?v=tf1';
import {resolveNonsanWalk,nonsanWalkJobs} from './nonsan-walk-overlay.js?v=tf1';
import {nearbyPlaces,parkingDetailsUrl} from './nearby-places.js?v=u23';
import {placePopup,PICK_PIN,bicycleParkingIcon,parkingFactList} from './route-map-style.js?v=u23';
import {pickCandidate,viewerState} from './pick-state.js?v=u11';
import {modesFor,modeIcon} from './mode-icons.js?v=bike2';
import {mobileJourneyLayout} from './mobile-layout.js?v=p07b';
import {mobileMapRoute} from './mobile-transit.js?v=u23';
import {googleMap} from './google-map.js?v=ni1';
import {naverMap} from './naver-map.js?v=u23';
import {chooseJourneyMap,canFallback} from './map-provider.js?v=journey-final1';
import {makeMap,routeMap} from './map.js?v=u23';
import {routeInfo,sortedIndices} from './summary.js?v=u11';
import {linkBar} from './link-bar.js?v=u1';
export function openViewer({q,r,t,point,content,parking,onClose,lang,options,index,onOption,onChange,routeOptions=[],bindForm,runAgain,parkingSearch=false,registeredLot=null,parkingInfo=null,region=null,onMapStatus=null,mobileState=null,standalone=false,routeSummary=null,onPickPoint=null,knownPlaces=[],arrivalCache,pageClock,pickField=null,walk=null}){
  const isBikeLot=registeredLot?.kind==='bikeparking';
  if(point&&isBikeLot)point={...point,mute:true};
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const dlg=el('dialog'),header=el('header'),canvas=el('div'),panel=el('aside'),fit=el('button',t('fit')),back=el('button',t('back')),close=el('button');
  close.className='p2-viewer-close';close.type='button';close.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 4 16 16m0-16L4 20"/></svg>';
  options=options||[];index=index??0;
  const title=point?point.name:q.origin.name+' → '+q.destination.name;
  dlg.className=standalone?'travel-viewer journey-walk-view':'travel-viewer';dlg.setAttribute('aria-label',t('full'));close.setAttribute('aria-label',t('close'));
  const home=el('button','MUSUBU');home.className='journey-home';home.title=t('home');home.setAttribute('aria-label',t('home'));home.onclick=()=>{const url=new URL(window.location.href);url.searchParams.set('view','home');url.hash='story';dlg.close();window.location.assign(url.href);};header.append(home,el('strong',t(standalone?'separateWalk':'viewerTitle')),close,el('small',title));
  const heading=el('h3',title);panel.append(heading);
  if(content)panel.append(content);
  if(parking)panel.append(parking.cloneNode(true));
  if(point&&bindForm)dlg.classList.add('journey-start');
  const searchPanel=el('section');searchPanel.className='journey-search';if(!point&&!standalone){dlg.classList.add('journey-three');dlg.append(header,searchPanel,panel,canvas,fit);}else dlg.append(header,panel,canvas,fit);canvas.className='travel-canvas';fit.className='travel-fit';
  document.body.append(dlg);dlg.showModal();
  const locate=el('button');locate.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></svg>';
  // Map-only controls are shown only while a map is on screen (loading or failed: hidden, never over the cards).
  function mapControls(on){fit.hidden=!on;locate.hidden=!on;}
  const config=window.MUSUBU_MAP_CONFIG||{},routeProvider=r?.provider,regionId=q?.region||region||parkingSearch?.region;
  dlg.dataset.region=regionId||'';
  const provider=chooseJourneyMap(regionId,routeProvider,config);
  canvas.dataset.mapProvider=provider;canvas.dataset.mapState='loading';
  const report=(actual,state,reason='')=>{if(!dlg.open)return;canvas.dataset.mapProvider=actual;canvas.dataset.mapState=state;onMapStatus?.({expected:provider,actual,state,reason});};
  const mq=q||{origin:point,destination:point,region:regionId,lang};
  const mr=r&&q?.mode==='transit'?mobileMapRoute(r):r||{geometry:null,legs:[]};
  const routePlaceIds=new Set([q?.origin,q?.destination].map(p=>p?.placeId||(p?.edited?null:p?.id)));
  const places=q&&!standalone?nearbyPlaces(regionId,lang,t,parkingInfo?.lots).filter(p=>!routePlaceIds.has(p.key)):[];
  const controller=new AbortController();let g=null,map=null,layers=null,userDot=null,userAccuracy=null,failed=false;
  let stationMarkers;
  function updateStations(){
    if(!dlg.open||!r||failed)return;
    const progress=dlg.classList.contains('journey-editing')?[]:mapProgress(r);
    if(g){g.setStations?.(progress);return;}
    if(!map)return;
    stationMarkers?.clearLayers();
    if(!progress.length)return;
    stationMarkers??=window.L.layerGroup().addTo(map);
    for(const {segments,dots} of progress){
      for(const {path,color} of segments)window.L.polyline(path.map(([x,y])=>[y,x]),{color,weight:5,opacity:1,interactive:false}).addTo(stationMarkers);
      for(const p of dots)window.L.circleMarker([p.lat,p.lng],{className:'ride-stop',radius:6,color:p.color,weight:2,fillColor:p.fill,fillOpacity:1,interactive:false}).addTo(stationMarkers);
    }
    userDot?.bringToFront();
  }
  dlg.addEventListener('musubu:ride-map',updateStations);
  function initLeaflet(){
    if(!dlg.open)return;
    canvas.replaceChildren();
    map=point?makeMap(canvas,point,lang):routeMap(canvas,q,mr,t,places);
    if(point&&!point.mute)window.L.marker([point.lat,point.lng],{icon:lfPickIcon(),interactive:false,keyboard:false}).addTo(map);
    updateStations();map.scrollWheelZoom.enable();layers=window.L.layerGroup().addTo(map);
    const c=window.L.control({position:'topright'});c.onAdd=()=>{window.L.DomEvent.disableClickPropagation(locate);return locate;};c.addTo(map);
    const b=window.L.control({position:'bottomright'});b.onAdd=()=>{window.L.DomEvent.disableClickPropagation(fit);return fit;};b.addTo(map);
    map.on('click',e=>{if(edit)selectPin(e.latlng,edit);});
  }
  const reviewWalk=walk&&provider==='google'&&!standalone&&q?.region==='nonsan'
    &&reviewIndependentLayers&&nonsanWalkJobs(q,r).length>0;
  let walkController,walkLegend;
  function stopIndependentWalk(){
    walkController?.abort();walkLegend?.remove();g?.setIndependentWalks?.([]);
  }
  async function drawIndependentWalk(adapter){
    if(!reviewWalk||!dlg.open||g!==adapter||dlg.classList.contains('journey-editing'))return;
    stopIndependentWalk();
    const request=new AbortController();walkController=request;
    const {segments,unresolved,mismatched}=await resolveNonsanWalk(q,r,{walk,signal:request.signal});
    if(request.signal.aborted||!dlg.open||g!==adapter)return;
    adapter.setIndependentWalks(segments.map(segment=>segment.coordinates));
    if(!segments.length&&!unresolved&&!mismatched)return;
    walkLegend=el('div');walkLegend.className='journey-independent-walk';walkLegend.setAttribute('role','status');
    walkLegend.dataset.segments=segments.map(segment=>segment.role).join(' ');
    if(segments.length){
      walkLegend.append(el('strong',t('independentWalk')));
      for(const [name,url] of [['openrouteservice · HeiGIT','https://openrouteservice.org/'],['© OpenStreetMap contributors','https://www.openstreetmap.org/copyright'],['TS-BIS','https://www.tsbis.kr/'],['TAGO','https://www.data.go.kr/data/15098529/openapi.do']]){
        const ref=el('a',name);ref.href=url;ref.target='_blank';ref.rel='noopener noreferrer';walkLegend.append(ref);
      }
    }
    if(unresolved)walkLegend.append(el('small',t('independentWalkUnresolved')));
    if(mismatched)walkLegend.append(el('small',t('independentWalkMismatch')));
    canvas.append(walkLegend);
  }
  const onPick=p=>{if(!edit)return false;selectPin(p,edit);return true;};
  let ready,hadFailure=false;
  // 1.1: a map shown after a failure (retry or the fallback map) starts from the current state: while the search is
  // being edited it shows only the chosen start and end, never the old route; a picking screen keeps its pin.
  function afterMapSwap(){if(!dlg.open)return;if(dlg.classList.contains('journey-editing')&&ends)showEndpoints(ends);if(edit&&pin)selectPin(pin.p,edit);resizeMap();}
  if(provider==='leaflet'){initLeaflet();mapControls(true);report('leaflet','fallback');ready=Promise.resolve();}
  else{
    function connect(allowRetry=true){failed=false;canvas.textContent=t('loadingMap');report(provider,'loading');mapControls(false);
      const attempt=provider==='google'?googleMap(canvas,mq,mr,t,routeOptions,index,onOption,onPick,locate,fit,point,'viewer',places):naverMap(canvas,mq,mr,t,routeOptions,index,onOption,onPick,locate,fit,point,config.naverClientId,places);g=attempt;
      ready=attempt.ready.then(()=>{if(dlg.open&&g===attempt){report(provider,'ready');updateStations();mapControls(true);if(hadFailure)afterMapSwap();drawIndependentWalk(attempt);}}).catch(error=>{if(!dlg.open||g!==attempt)return;attempt.close();g=null;failed=hadFailure=true;canvas.replaceChildren();
        if(allowRetry && /timeout|network error|tiles not loaded/i.test(error.message)){
          return new Promise(resolve=>setTimeout(resolve,800)).then(()=>{if(dlg.open&&!g){connect(false);return ready;}});
        }
        canvas.dataset.mapError=/authorization/i.test(error.message)?"auth":/quota/i.test(error.message)?"quota":/timeout|network|tiles/i.test(error.message)?"network":"initialization";
        // 9.1: a short notice inside the map area only. The route, its cards and steps stay as they are; buttons that
        // need a map (fit, locate) are hidden until a map is shown again, so nothing floats over the cards.
        mapControls(false);
        const msg=el('div');msg.className='journey-map-error';msg.setAttribute('role','status');
        msg.dataset.provider=provider;msg.append(el('strong',t('mapUnavailableShort')),el('p',navigator.onLine===false?t('mapOffline'):t('mapStepsKept')));
        const buttons=el('div');buttons.className='journey-map-error-actions';
        const retry=el('button',t('mapRetry'));retry.type='button';retry.onclick=()=>connect();buttons.append(retry);
        if(canFallback(routeProvider)){const alternative=el('button',t('mapAlternative'));alternative.type='button';alternative.onclick=()=>{failed=false;initLeaflet();mapControls(true);reset();ready=Promise.resolve();report('leaflet','fallback');afterMapSwap();};buttons.append(alternative);}
        const outside=(r?.externalLinks||[]).find(l=>/^https:\/\/www\.google\.com\/maps\//.test(l.url))||(mq.origin&&mq.destination&&Number.isFinite(mq.destination.lat)?{url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(mq.destination.lat+','+mq.destination.lng)}:null);
        if(outside){const a=el('a',t('mapOpenExternal')+' ↗');a.href=outside.url;a.target='_blank';a.rel='noopener noreferrer';a.className='journey-map-error-link';buttons.append(a);}
        msg.append(buttons);canvas.append(msg);report(provider,'error',String(error?.message||'map unavailable'));
      });}connect();
  }
  // 9.1: tapping a route marker points to its step (start, boarding, alighting, arrival) in the list beside the map.
  canvas.addEventListener('journey-pin',e=>{const d=e.detail||{};
    const row=d.kind==='start'?panel.querySelector('.journey-depart'):d.kind==='end'?[...panel.querySelectorAll('.journey-terminal')].at(-1)
      :panel.querySelector((d.position==='alighting'?'.journey-alight':'.journey-ride')+'[data-leg="'+d.legIndex+'"]');
    if(!row)return;const box=row.closest('details');if(box)box.open=true;
    for(const x of panel.querySelectorAll('.journey-step-focus'))x.classList.remove('journey-step-focus');
    row.classList.add('journey-step-focus');if(dlg.dataset.mobileSheet!=='peek')row.scrollIntoView({block:'nearest',behavior:'smooth'});});
  let edit=null,pin=null,selection=0,parkingGroup=null;
  let restoreForm,submitted=false,mobileLayout=null,pickOnly=!!pickField;
  // 1.1: one picking screen for every view (result, editing, or a view opened only to pick): the map fills the view,
  // a click puts a green pin (a temporary choice, nothing changes yet) and "이 위치 선택하기" confirms it. Cancel
  // leaves the origin, destination, mode and conditions as they were.
  const pickTop=el('div'),pickBottom=el('div'),pickTitle=el('strong'),pickBack=el('button'),pickClose=el('button');
  pickTop.className='journey-pick-top';pickBottom.className='journey-pick-bottom';pickTop.hidden=pickBottom.hidden=true;
  pickBack.type=pickClose.type='button';pickBack.className='journey-pick-back';pickBack.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';pickBack.setAttribute('aria-label',t('pickBack'));
  pickClose.className='journey-pick-close';pickClose.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 5 14 14m0-14L5 19"/></svg>';pickClose.setAttribute('aria-label',t('pickCancel'));pickClose.title=t('pickCancel');
  pickTop.append(pickBack,pickTitle,pickClose);
  const message=el('p'),pickSub=el('small'),confirm=el('button',t('pickConfirm')),cancelPick=el('button',t('pickCancel')),pickActions=el('div');
  message.className='journey-pick-name';message.setAttribute('role','status');pickSub.className='journey-pick-sub';
  confirm.type=cancelPick.type='button';confirm.className='journey-pick-confirm';cancelPick.className='journey-pick-cancel';pickActions.className='journey-pick-actions';
  pickActions.append(cancelPick,confirm);pickBottom.append(message,pickSub,pickActions);dlg.append(pickTop,pickBottom);
  let nameTimer=0;
  const resizeMap=()=>requestAnimationFrame(()=>{if(!dlg.open)return;map?.invalidateSize({pan:false});g?.resize?.();});
  function lfPickIcon(){return window.L.divIcon({className:'journey-pick-pin',html:PICK_PIN.svg,iconSize:[PICK_PIN.w,PICK_PIN.h],iconAnchor:[PICK_PIN.ax,PICK_PIN.ay]});}
  // A registered place within 30 m of the click is the place chosen (its own name, address and point).
  function endPick(){
    selection++;clearTimeout(nameTimer);const was=edit;edit=null;pin=null;g?.clearSelection?.();lf.pick?.remove();
    pickTop.hidden=pickBottom.hidden=true;dlg.classList.remove('journey-pickmode');delete dlg.dataset.pick;canvas.classList.remove('journey-picking');
    if(hint){hint.textContent=t('mapBeforeSearch');hint.hidden=!!(ends?.origin&&ends?.destination);}
    if(was){resizeMap();requestAnimationFrame(()=>{if(!dlg.open)return;if(dlg.classList.contains('journey-editing')&&ends)fitEnds();else reset();});}
  }
  function startPick(field){stopLocation();
    selection++;clearTimeout(nameTimer);edit=field;pin=null;g?.clearSelection?.();lf.pick?.remove();closePreview();
    // A search that failed or is still loading no longer dims the map: picking is its own state.
    dlg.classList.remove('journey-updating');notice.hidden=true;
    dlg.classList.add('journey-pickmode');dlg.dataset.pick=field;canvas.classList.add('journey-picking');
    pickTitle.textContent=t(field==='origin'?'pickOriginTitle':'pickDestTitle');message.textContent=t('pickTapMap');pickSub.textContent='';confirm.disabled=true;
    pickTop.hidden=pickBottom.hidden=false;if(hint)hint.hidden=true;resizeMap();setTimeout(()=>{if(edit===field)pickBack.focus({preventScroll:true});},0);
  }
  async function selectPin(latlng,field){
    const ticket=++selection;clearTimeout(nameTimer);
    const at={lat:typeof latlng.lat==='function'?latlng.lat():latlng.lat,lng:typeof latlng.lng==='function'?latlng.lng():latlng.lng};
    const {place:p,known}=pickCandidate(at,knownPlaces,t('pin'));
    await ready;if(!dlg.open||ticket!==selection||failed||edit!==field)return;
    if(g)g.place({lat:p.lat,lng:p.lng},x=>selectPin(x,field));
    else if(map){const group=lfGroup('pick');const marker=window.L.marker([p.lat,p.lng],{draggable:true,icon:lfPickIcon(),keyboard:false}).addTo(group);marker.on('dragend',()=>selectPin(marker.getLatLng(),field));}
    pin={field,p};confirm.disabled=false;message.textContent=p.name;
    if(known){pickSub.textContent=[p.kindLabel,p.address&&p.address!==p.name?p.address:''].filter(Boolean).join(' · ');return;}
    // The address of a free point is asked once the pin has rested (not while clicking around or dragging).
    pickSub.textContent=t('pickResolving');
    nameTimer=setTimeout(async()=>{
      if(ticket!==selection||!dlg.open)return;let name='';
      try{name=await window.MUSUBU_JOURNEY_LOOKUP?.('reverse',{lat:p.lat,lng:p.lng},regionId,lang,controller.signal)||'';}catch{}
      if(ticket!==selection||!dlg.open)return;
      if(name){p.name=name;p.address=name;message.textContent=name;pickSub.textContent=t('pickNearAddress');}else pickSub.textContent=t('pickNoAddress');
    },700);
  }
  confirm.onclick=()=>{if(!pin)return;const chosen=pin,only=pickOnly;pickOnly=false;endPick();if(onPickPoint)onPickPoint(chosen.field,chosen.p);else onChange?.(chosen.field,chosen.p);if(only)dlg.close();};
  const leavePick=()=>{const only=pickOnly;endPick();if(only)dlg.close();};
  cancelPick.onclick=pickBack.onclick=pickClose.onclick=leavePick;
  // Escape while picking cancels the pick only (not the whole view).
  dlg.addEventListener('cancel',e=>{if(edit){e.preventDefault();leavePick();}});
  if(point&&bindForm)restoreForm=bindForm(panel);
  if(!point){
    const handle=el('button','‹');handle.className='journey-panel-toggle';handle.type='button';handle.setAttribute('aria-expanded','true');handle.setAttribute('aria-label',t('collapsePanel'));handle.title=t('collapsePanel');dlg.append(handle);
    let folded=false;handle.onclick=()=>{folded=!folded;dlg.classList.toggle('journey-map-focus',folded);handle.textContent=folded?'›':'‹';handle.setAttribute('aria-expanded',String(!folded));handle.setAttribute('aria-label',t(folded?'expandPanel':'collapsePanel'));handle.title=t(folded?'expandPanel':'collapsePanel');requestAnimationFrame(()=>{map?.invalidateSize({pan:false});g?.resize?.();reset();});};
    const controls=el('div');controls.className='journey-controls';
    const select=(label,items,active,fn)=>{const wrapper=el('label',label),select=el('select');items.forEach(([value,text])=>{const opt=el('option',text);opt.value=value;select.append(opt);});select.value=active;select.onchange=()=>fn(select.value);wrapper.append(select);controls.append(wrapper);};
    const modes=el('div');modes.className='journey-mode-tabs';for(const m of modesFor(q.region)){const b=el('button',t(m));b.prepend(modeIcon(m));b.setAttribute('aria-pressed',String(m===q.mode));b.onclick=()=>{if(m!==q.mode)onChange('mode',m);};modes.append(b);}searchPanel.append(modes);
    const endpoints=el('div');endpoints.className='journey-endpoint-list';for(const [field,label] of [['origin','from'],['destination','to']]){const b=el('button');b.className='journey-endpoint';b.dataset.field=field;b.append(el('small',t(label)),el('strong',q[field].name),el('span',t('map')));b.onclick=()=>{
      if(edit===field)leavePick();else startPick(field);
    };endpoints.append(b);}searchPanel.append(endpoints);

    searchPanel.append(controls);const find=el('button',t('search'));find.className='journey-search-again';find.onclick=()=>{if(pin)onChange(pin.field,pin.p);else onChange('mode',q.mode);};searchPanel.append(find);
    if(bindForm){restoreForm=bindForm(searchPanel);modes.remove();endpoints.remove();find.remove();}
    const routeList=el('div');routeList.className='journey-route-list';const filters=el('div'),results=el('div');filters.className='journey-sort-tabs';results.className='journey-view-options';
    function renderList(key){
      const expanded=new Set([...results.querySelectorAll('.journey-option-group:has(details[open])')].map(row=>row.dataset.route));
      results.replaceChildren();
      const ids=key?sortedIndices(routeOptions,key):options.map((_,n)=>n);
      for(const n of ids){
        const opt=routeOptions[n],b=el('button'),selected=n===index;
        b.className='journey-route-option';b.setAttribute('aria-pressed',String(selected));b.dataset.recommended=String(n===0);
        const info=opt?routeInfo(opt,q,t):null,tag=el('small');
        tag.className='journey-option-heading';
        const num=el('span',String(n+1));num.className='journey-option-number';
        tag.append(el('span',opt?.walkOnly===true?t('walkOnlyRoute'):n===0?t(q.mode==='transit'?'primaryRoute':'optimal'):t('alternative')));
        const chevron=el('span','›');chevron.className='journey-option-chevron';
        b.append(tag,chevron);
        const summary=routeSummary?.(n);
        if(summary){
          if(summary.querySelector('[data-recheck=true]')){
            b.dataset.recommended='false';
            tag.firstChild.textContent=t('needsUpdate');
          }
          const transfer=summary.querySelector(':scope > .mobile-transfer');
          if(transfer){transfer.open=expanded.has(String(n));summary.dataset.transferOutside='true';}
          b.insertBefore(summary,chevron);
          const row=el('div');row.className='journey-option-group';row.dataset.route=String(n);row.append(b);
          if(transfer)row.append(transfer);
          results.append(row);
        }else{
          const metrics=el('div');metrics.className='journey-option-metrics';
          metrics.append(el('strong',info?.time||options[n]));
          if(info?.distance)metrics.append(el('span',info.distance));
          b.insertBefore(metrics,chevron);
          if(opt?.timing==='average'){const avg=el('small',t('averageCard'));avg.className='journey-option-extra';b.append(avg);}
          if(info?.cost){const cost=el('small',info.cost);cost.className='journey-option-extra';b.append(cost);}
          if(info?.routeText){const road=el('small',info.routeText);road.className='journey-option-extra';b.append(road);}
          results.append(b);
        }
        b.onclick=()=>{if(!selected)onOption(n);};
      }
      syncPager(true);
    }
    // 9.1 mobile: the routes are a swipe row; a pager says how many there are, which one is in view, and moves by one.
    const pager=el('div');pager.className='journey-route-pager';const prev=el('button','‹'),count=el('span'),next=el('button','›');
    prev.type=next.type='button';prev.setAttribute('aria-label',t('prevRoute'));next.setAttribute('aria-label',t('nextRoute'));prev.title=t('prevRoute');next.title=t('nextRoute');
    count.className='journey-route-count';count.setAttribute('aria-live','polite');pager.append(prev,count,next);pager.hidden=options.length<2;
    const cardsIn=()=>[...results.children];
    function inView(){const list=cardsIn();if(!list.length)return 0;const x=results.scrollLeft+8;let best=0;list.forEach((c,i)=>{if(c.offsetLeft-list[0].offsetLeft<=x)best=i;});return best;}
    // A new viewer is laid out after this runs: wait a few frames so the chosen card can be scrolled into view.
    function syncPager(jump=false,tries=12){const list=cardsIn();if(!list.length)return;
      if(jump&&!results.clientWidth&&tries>0){requestAnimationFrame(()=>syncPager(true,tries-1));return;}
      if(jump&&results.scrollWidth>results.clientWidth+1){const on=list.findIndex(c=>c.matches('[aria-pressed=true], :has(>[aria-pressed=true])'));if(on>0)results.scrollLeft=list[on].offsetLeft-list[0].offsetLeft;}
      const i=inView();count.replaceChildren(el('strong',t('routePager').replace('{i}',i+1).replace('{n}',list.length)),el('small',t('routePagerHint')));prev.disabled=i===0;next.disabled=i>=list.length-1;}
    function go(step){const list=cardsIn(),i=Math.max(0,Math.min(list.length-1,inView()+step));results.scrollTo({left:list[i].offsetLeft-list[0].offsetLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
    prev.onclick=()=>go(-1);next.onclick=()=>go(1);
    let pagerFrame=0;results.addEventListener('scroll',()=>{cancelAnimationFrame(pagerFrame);pagerFrame=requestAnimationFrame(()=>syncPager());},{passive:true});
    // One route: no sort tabs (nothing to compare). Distance sorting only when every route has a known distance.
    if(options.length){const transit=q.mode==='transit'&&routeOptions.some(o=>'rankS' in o);if(options.length>1)for(const [key,label] of [['',t('foundRoutes')+' '+options.length],[transit?'rankS':'durationS',t('fast')],...(routeOptions.length&&routeOptions.every(o=>Number.isFinite(o.distanceM))?[['distanceM',t('short')]]:[]),...(q.mode==='transit'?[[transit?'rankTransfers':'transfers',t('few')]]:[])]){const b=el('button',label);b.setAttribute('aria-pressed',String(!key));b.onclick=()=>{for(const x of filters.children)x.setAttribute('aria-pressed',String(x===b));renderList(key);};filters.append(b);}routeList.classList.toggle('journey-single-route',options.length===1);routeList.append(filters,pager,results);renderList('');searchPanel.append(routeList);}
    const tabs=el('div');tabs.className='journey-detail-tabs';const detailPane=el('section');detailPane.className='journey-detail-pane';const parkingPane=el('section');parkingPane.className='journey-parking-pane';const visitPane=el('section');visitPane.className='journey-visit-pane';if(content)detailPane.append(content);if(q.destination.accessNote)detailPane.append(el('small',q.destination.accessNote));const visit=panel.querySelector(':scope > details');if(visit){visit.remove();}else visitPane.append(el('p',t('noVisit')));const groups=[['routeTab',detailPane],...(q.mode==='car'?[['lot',parkingPane]]:[]),...[]];for(const [name,pane] of groups){const b=el('button',t(name));b.setAttribute('aria-pressed',String(name==='routeTab'));b.onclick=()=>{for(const [,p] of groups)p.hidden=p!==pane;for(const x of tabs.children)x.setAttribute('aria-pressed',String(x===b));};pane.hidden=name!=='routeTab';tabs.append(b);panel.append(pane);}heading.remove();panel.prepend(tabs);if(groups.length===1){tabs.replaceChildren(el('h3',t('steps')));}
    // Responsive layout relocates the same route list.
    // 사용자 검수 1차: [Google 지도] [공식 교통정보] (one link, or a small menu), same height; notes stay visible.
    if(r.externalLinks?.length){const bar=linkBar(r.externalLinks,{t,label:l=>l.labelKey?t(l.labelKey):l.label,
      notes:[q.region==='fukuoka'&&q.mode==='transit'&&r.legs?.length?t('railSecondaryNote'):'',q.timeMode==='depart'?t('externalNoTime'):'']});
      if(bar){const external=el('div');external.className='journey-external';external.append(el('strong',t('external')),bar);detailPane.append(external);}}
    mobileLayout=mobileJourneyLayout({dlg,searchPanel,panel,routeList,t,q,options,index,routeOptions,routeInfo,initialState:mobileState,onOption,arrivalCache,pageClock,onLayout:()=>{map?.invalidateSize({pan:false});g?.resize?.();reset();}});
    if(q.mode==='car'){
      const lots=el('section'),search=el('button',t('nearParking')),list=el('div');list.className='journey-parking-results';lots.append(search,list);
      if(parkingInfo?.summary){const summary=el('p',parkingInfo.summary);summary.className='journey-parking-summary';parkingPane.append(summary);}
      if(parkingInfo?.lots?.length){const registered=el('div');registered.className='journey-parking-results';for(const lot of parkingInfo.lots){const b=el('button');b.append(el('strong',lot.name),el('small',lot.address));const facts=parkingFactList(lot.facts);if(facts)b.append(facts);b.onclick=async()=>{b.disabled=true;try{const matches=await locateRegistered(lot,q.region,lang);if(!dlg.open)return;if(!matches.length){list.textContent=t('parkingAddressUnknown');return;}await ready;if(!dlg.open||failed)return;clearParking();parkingMarker(matches[0])?.show();}catch{if(dlg.open)list.textContent=t('unavailable');}finally{b.disabled=false;}};registered.append(b);}parkingPane.append(registered);}
      parkingPane.append(lots);
      search.onclick=async()=>{
        search.disabled=true;list.textContent=t('loading');
        try{
          const results=await window.MUSUBU_JOURNEY_LOOKUP('parking',q.destination,q.region,lang,controller.signal);
          if(!dlg.open)return;
          await ready;if(!dlg.open||failed)return;list.replaceChildren();clearParking();
          if(!results.length)list.textContent=t('emptyLots');
          for(const place of results){
            const name=place.name||t('lot'),btn=el('button');btn.append(el('strong',name));if(place.address)btn.append(el('small',place.address));if(place.distance!=null)btn.append(el('small',Math.round(place.distance)+' m'));
            const marker=parkingMarker({...place,name},()=>onChange('destination',{...place,name:place.name||place.address||name}));
            btn.onclick=()=>marker?.show();list.append(btn);
          }
          const credit=el('a','Geoapify · OpenStreetMap');credit.href='https://www.geoapify.com/';credit.target='_blank';credit.rel='noopener';list.append(credit);
        }catch{if(dlg.open)list.textContent=t('unavailable');}finally{search.disabled=false;}
      };
    }
  }
  let parkingCard;const displayedParking=[];
  function clearParking(){parkingCard?.close();g?.clearParking?.();parkingGroup?.remove();parkingGroup=null;displayedParking.length=0;map?.setPlaceParking?.(displayedParking);}
  function parkingMarker(p,onDirections){
    const detail=parkingDetailsUrl(p);
    const bike=p.kind==='bikeparking',category=t(bike?'bikeParkShort':'lot');
    const showCard=()=>{parkingCard=placePopup(canvas,{point:p,name:p.name||category,kind:bike?'bikeparking':'parking',
      category,lines:[p.address,p.description],facts:p.facts,detail:{href:detail},onDirections},t);};
    if(g)return g.parking(p,showCard);
    if(!map)return null;
    displayedParking.push(p);map.setPlaceParking?.(displayedParking);
    if(!parkingGroup)parkingGroup=window.L.layerGroup().addTo(map);
    const marker=window.L.marker([p.lat,p.lng],{icon:window.L.divIcon({className:bike?'journey-parking journey-bike-parking':'journey-parking',html:bike?bicycleParkingIcon:'P',iconSize:[24,24]}),title:p.name||t('lot')}).addTo(parkingGroup);
    const show=()=>{map.setView(marker.getLatLng(),16);showCard();};
    marker.on('click',show);return {show};
  }
  function fitParking(ps){if(g)g.fitParking(ps);else if(map&&ps.length)map.fitBounds(window.L.latLngBounds(ps.map(p=>[p.lat,p.lng])),{maxZoom:17,padding:[35,35]});}
  async function locateRegistered(lot,region,language){
    if(Number.isFinite(lot.lat)&&Number.isFinite(lot.lng))return [lot];
    const account=window.MUSUBU_ACCOUNT;await account.ensure();const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'address-permit',region},signal:controller.signal});if(!data?.ok)throw Error('permit');
    const matches=await window.MUSUBU_GEOCODE_SEARCH(lot.address,region,language,controller.signal);const norm=s=>String(s||'').replace(/[^\p{L}\p{N}]/gu,'');const target=norm(lot.address);const match=matches.find(p=>target&&norm(p.address).includes(target));return match?[{...lot,lat:match.lat,lng:match.lng}]:[];
  }
  if(point&&parkingSearch){
    panel.classList.add('journey-parking-preview');
    const heading=el('h3',registeredLot?.name||t('parkingDetails'));panel.replaceChildren(heading);
    if(registeredLot?.address)panel.append(el('p',registeredLot.address));
    if(registeredLot?.description)panel.append(el('p',registeredLot.description));
    const facts=parkingFactList(registeredLot?.facts);if(facts)panel.append(facts);
    if(isBikeLot&&registeredLot.detailsUrl){
      const official=el('a',t('details')+' ↗');official.href=registeredLot.detailsUrl;official.target='_blank';official.rel='noopener noreferrer';panel.append(official);
    }
    const canPlaceBicycleLot=Number.isFinite(registeredLot?.lat)&&Number.isFinite(registeredLot?.lng);
    if(isBikeLot&&!canPlaceBicycleLot){
      const note=el('p',registeredLot.areaNote);note.className='journey-bike-parking-area';panel.append(note);
    }else{
      const list=el('div');list.className='journey-parking-results';panel.append(list);
      const search=el('button',registeredLot?t('preview'):t('nearParking'));panel.append(search);
      const region=parkingSearch.region, language=parkingSearch.lang;
      function displayLot(p){
        const marker=parkingMarker(p);
        const b=el('button');b.append(el('strong',p.name||t('lot')));if(p.address)b.append(el('small',p.address));b.onclick=()=>marker?.show();list.append(b);return marker;}
      search.onclick=async()=>{search.disabled=true;list.textContent=t('loading');try{
        let results;if(registeredLot)results=await locateRegistered(registeredLot,region,language);
        else results=await window.MUSUBU_JOURNEY_LOOKUP('parking',point,region,language,controller.signal);
        await ready;if(!dlg.open||failed)return;clearParking();list.replaceChildren();if(!results.length){list.textContent=t(registeredLot?'parkingAddressUnknown':'emptyLots');return;}const marks=results.map(displayLot);fitParking(results);if(registeredLot)marks[0]?.show();
      }catch{if(dlg.open)list.textContent=t('unavailable');}finally{search.disabled=false;}};
      search.click();
    }
  }
  function reset(){if(!dlg.open)return;if(g){g.reset();return;}if(!map)return;map.invalidateSize();if(point)map.setView([point.lat,point.lng],15);else map.fitBounds([...(r.geometry||[]).map(([x,y])=>[y,x]),[q.origin.lat,q.origin.lng],[q.destination.lat,q.destination.lng],...(r.legs||[]).flatMap(l=>[l.boardPoint,l.alightPoint].filter(Boolean).map(([x,y])=>[y,x]))],{padding:[Math.min(90,Math.round(map.getSize().x*.14)),Math.min(65,Math.round(map.getSize().y*.14))],maxZoom:17,animate:false});}
  locate.className='journey-locate';locate.setAttribute('aria-label',t('location'));locate.title=t('location');
  const stopLocation=followMap({dlg,canvas,locate,lang,route:r,mode:q?.mode,
    enabled:()=>dlg.open&&!failed,
    draw(sample,follow){
      const p=sample&&{lat:sample.lat,lng:sample.lng};
      if(g){g.center(p,sample?.accuracy,follow);return;}
      userDot?.remove();userAccuracy?.remove();
      if(!map||!p)return;
      userAccuracy=window.L.circle(p,{radius:sample.accuracy,color:'#2878e9',weight:1,fillColor:'#2878e9',fillOpacity:.12,interactive:false}).addTo(map);
      userDot=window.L.circleMarker(p,{radius:8,color:'#fff',weight:3,fillColor:'#2878e9',fillOpacity:1,interactive:false}).addTo(map);
      if(follow)map.panTo(p);
    }
  });
  // PHASE 05: remaining distance/time while following the user's location lives in the steps panel, not on the map.
  const remain=el('p');remain.className='journey-follow-remain';remain.hidden=true;remain.setAttribute('aria-live','polite');
  dlg.addEventListener('musubu:follow-progress',e=>{
    const d=e.detail,w=(...a)=>words(lang,...a);
    if(!d||d.meters==null){remain.hidden=true;remain.textContent='';return;}
    const dist=d.meters>=1000?(Math.round(d.meters/100)/10)+' km':d.meters+' m';
    remain.textContent=w('현재 위치 기준 남은 거리 약 ','現在地から残り約 ','About ')+dist+(d.minutes==null?'':' · '+w('약 ','約 ','~')+d.minutes+w('분','分',' min'))+w(' (추정)','（推定）',' left (estimate)');
    if(remain.parentNode!==panel){const tabs=panel.querySelector(':scope > .journey-detail-tabs');if(tabs)tabs.after(remain);else panel.prepend(remain);}
    remain.hidden=false;
  });
  const observer=new ResizeObserver(()=>{if(dlg.open){map?.invalidateSize({pan:false});g?.resize?.();}});observer.observe(canvas);fit.onclick=reset;requestAnimationFrame(()=>{if(map)reset();});
  if(!point&&matchMedia('(max-width:850px)').matches)ready.then(()=>requestAnimationFrame(()=>{if(dlg.open&&!failed&&!dlg.classList.contains('journey-editing'))reset();}));
  back.onclick=close.onclick=()=>dlg.close();
  let replacement;
  const notice=el('p');notice.className='journey-update-notice';notice.hidden=true;notice.setAttribute('role','status');dlg.append(notice);
  dlg.addEventListener('close',()=>{selection++;controller.abort();stopIndependentWalk();parkingCard?.close();observer.disconnect();mobileLayout?.destroy();g?.close();map?.stop();map?.remove();restoreForm?.();dlg.remove();onClose?.();replacement?.();if(submitted)runAgain?.();},{once:true});
  // 사용자 검수 1차: layers of the same map (no new map): endpoint marks while the search is edited, a preview pin
  // from the search list, and highlighted route sections (bike cautions). Leaflet uses layer groups of its own.
  const lf={};
  function lfGroup(name){lf[name]?.remove();lf[name]=window.L.layerGroup().addTo(map);return lf[name];}
  function lfPin(group,spec){const label=document.createElement('span');label.textContent=spec.label||spec.role;
    window.L.circleMarker([spec.point.lat,spec.point.lng],{radius:7,color:spec.kind==='start'?'#1761bb':spec.kind==='preview'?'#8a5a12':'#256342',fillColor:spec.kind==='start'?'#1761bb':spec.kind==='preview'?'#f2c46b':'#256342',fillOpacity:1,weight:2})
      .bindTooltip(label,{permanent:true,direction:'top',offset:[0,-6],className:'journey-pin-label '+spec.kind}).addTo(group);}
  const regionView=()=>{const c=(window.MUSUBU_MAP_CONFIG||{}).regions?.[regionId];return c?{lat:c.latitude,lng:c.longitude,zoom:c.zoom}:null;};
  let ends=null,hint=null;
  function fitEnds(){
    const points=[ends?.destination,ends?.origin].filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng));
    if(g){if(points.length)g.fitPoints(points,15);else{const v=regionView();if(v)g.fitPoints([v],v.zoom);}return;}
    if(!map)return;map.invalidateSize();
    if(points.length>1)map.fitBounds(points.map(p=>[p.lat,p.lng]),{padding:[60,60],maxZoom:16,animate:false});
    else if(points.length)map.setView([points[0].lat,points[0].lng],15,{animate:false});
    else{const v=regionView();if(v)map.setView([v.lat,v.lng],v.zoom,{animate:false});}
  }
  // The search is being edited: the old route leaves the map, the chosen start and end (if any) are marked, and the
  // map stays usable (zoom, pan, preview, current location, pick). Centre: destination (the place the planner was
  // opened from, unless changed), then origin, then the region default from map-config.
  async function showEndpoints(next){
    ends=next;stopIndependentWalk();await ready;if(!dlg.open||failed)return;
    stationMarkers?.clearLayers();if(g)g.clearRoute?.();else map?.clearRoute?.();setSections([]);
    const specs=[next?.origin&&{point:next.origin,kind:'start',role:t('depart'),label:t('depart'),name:next.origin.name,lines:[next.origin.address].filter(Boolean)},
      next?.destination&&{point:next.destination,kind:'end',role:t('arrive'),label:t('arrive'),name:next.destination.name,lines:[next.destination.address].filter(Boolean)}]
      .filter(s=>s&&Number.isFinite(s.point.lat)&&Number.isFinite(s.point.lng));
    closePreview();if(g)g.setMarks?.(specs);else if(map){const group=lfGroup('marks');for(const spec of specs)lfPin(group,spec);}
    if(!hint){hint=el('p',t('mapBeforeSearch'));hint.className='journey-map-hint';hint.setAttribute('role','status');}
    if(hint.parentNode!==canvas)canvas.append(hint);hint.hidden=specs.length===2||!!edit;
    fitEnds();
  }
  // Preview from the search list: green pin + a small card (name, kind, address, select button). Nothing is selected
  // until the card's button; the card and pin go when another place is previewed, the search changes or the view closes.
  let previewCard=null;
  function closePreview(){if(!previewCard&&!lf.preview)return;previewCard?.remove();previewCard=null;if(g)g.setPreview?.(null);else{lf.preview?.remove();lf.preview=null;}}
  async function previewPlace(p,opts={}){
    await ready;if(!dlg.open||!Number.isFinite(p?.lat))return;
    if(edit)leavePick();closePreview();
    // Without a map (it failed to load) the card still shows the place and the select button.
    if(failed){}else if(g)g.setPreview?.({point:{lat:p.lat,lng:p.lng},name:p.name});
    else if(map){window.L.marker([p.lat,p.lng],{icon:lfPickIcon(),interactive:false,keyboard:false}).addTo(lfGroup('preview'));map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));}
    const card=el('section');card.className='journey-preview-card';card.setAttribute('aria-label',t('previewing')+' · '+p.name);
    const close=el('button');close.type='button';close.className='journey-preview-close';close.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12m0-12L6 18"/></svg>';close.setAttribute('aria-label',t('close'));close.onclick=closePreview;
    const tag=el('small',t('previewing'));tag.className='journey-preview-tag';
    card.append(tag,el('strong',p.name));
    if(opts.kind){const k=el('span',opts.kind);k.className='journey-preview-kind';card.append(k);}
    if(p.address&&p.address!==p.name){const a=el('p',p.address);a.className='journey-preview-address';card.append(a);}
    if(opts.onSelect){const b=el('button',opts.selectLabel||t('select'));b.type='button';b.className='journey-preview-select';b.onclick=()=>{closePreview();opts.onSelect();};card.append(b);}
    card.append(close);canvas.append(card);previewCard=card;
  }
  // runs: [{coordinates:[[lng,lat],...]}]; each run is drawn on its own (separate sections are never joined).
  async function setSections(runs,{fitTo=false}={}){
    await ready;if(!dlg.open||failed)return;
    if(g){g.setSections?.(runs,{fitTo});return;}if(!map)return;
    const group=lfGroup('sections');const all=[];
    for(const run of runs){const c=run.coordinates.map(([x,y])=>[y,x]);all.push(...c);
      window.L.polyline(c,{color:'#ffffff',weight:11,opacity:1,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(group);
      window.L.polyline(c,{color:run.color||'#D7872B',weight:6,opacity:1,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(group);
      for(const end of [c[0],c.at(-1)])window.L.circleMarker(end,{radius:4.5,color:run.color||'#B86A1B',weight:2.5,fillColor:'#ffffff',fillOpacity:1,interactive:false}).addTo(group);}
    if(fitTo&&all.length)map.fitBounds(all,{padding:[50,50],maxZoom:17,animate:false});
  }
  let selected;
  async function highlight(geometry){await ready;if(!dlg.open||failed)return;if(g){g.highlight(geometry);return;}if(!map)return;selected?.remove();selected=window.L.polyline(geometry.map(([x,y])=>[y,x]),{color:'#6FB482',weight:6}).addTo(map);map.fitBounds(selected.getBounds(),{maxZoom:17,padding:[18,18]});}
  // In the editing state the fit button frames the chosen endpoints instead of the old route.
  function resetSections(){
    dlg.querySelectorAll('.journey-bike').forEach(box=>box.dispatchEvent(new Event('journey-section-reset')));
    reset();
  }
  fit.onclick=()=>{if(dlg.classList.contains('journey-editing')&&ends)fitEnds();else resetSections();};
  // A view opened only to pick (place detail planner): the picking screen straight away.
  if(pickField){dlg.classList.add('journey-pick-only');startPick(pickField);}
  return {showEndpoints,previewPlace,setSections,fitRoute:resetSections,pickOnMap:field=>startPick(field),closePreview,pending(text){if(edit)return;stopLocation();stopIndependentWalk();dlg.classList.remove('journey-editing');dlg.classList.add('journey-updating');notice.textContent=text;notice.hidden=false;},state:()=>viewerState(dlg.classList,!!edit),replace(fn){replacement=fn;dlg.close();},close:()=>dlg.close(),highlight,async focusStop(spec){await ready;if(!dlg.open||failed)return;if(g)g.focusStop?.(spec);else map?.focusRouteStop?.(spec);},mobileState:()=>mobileLayout?.state(),...(bindForm?{invalidate:()=>{dlg.classList.remove('journey-updating');notice.hidden=true;stopLocation();stopIndependentWalk();dlg.classList.add('journey-editing');mobileLayout?.invalidate();},submit:()=>{submitted=true;dlg.close();}}:{})};
}
