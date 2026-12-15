import {boardingPanel,clearRides} from './boarding.js';
import {geoOptions,fix,locating,retry} from './location.js';
import {loadNonsan,matchBus,referenceForFailure,referencePanel,reviewIndependentLayers} from './nonsan-integration.js?v=tf1';
import {busQuery,stopDisclosure} from './stops.js?v=ni1';
import {missingApproach,routePins} from './route-map-style.js?v=u23';
import {trackArrivals,scheduled,recommendedOrder} from './live-arrivals.js?v=tf1';
import {loadNaverMaps} from './naver-map.js?v=u23';
import {loadGoogleMaps} from './google-map.js?v=ni1';
import {chooseJourneyMap} from './map-provider.js?v=journey-final1';
import {modesFor,modeIcon} from './mode-icons.js?v=bike2';
import {charichari,bikeCautions,bikeRuleSources,inRentalArea,metresText,splitUnderground} from './bike.js?v=opt5';
import {estimates} from './estimates.js?v=fukuoka-access2';
import {calculateRoute,stations,externalLinks,fukuokaTransit} from './service.js?v=tf1';
import {SUBWAY_SOURCES,loadSubway,relabel} from './fukuoka-subway.js?v=tf1';
import {landmarks,rankLocal} from './landmarks.js?v=air1';
import {SHUTTLE_SOURCE} from './airport-shuttle.js?v=tf1';
import {loadRail,railHint,railParts} from './rail-hint.js?v=tf1';
import {railReading} from './transit-names.js?v=u1';
import {localizeSubway,rideName} from './transit-names.js?v=u1';
import {mobileSummary,mobileTransferDisclosure,updateMobileSummary,finalWalkLegs,alightingWalkLabel,boardingTime} from './mobile-cards.js?v=p07b';
import {detailedWalk,mobileMovement,movementStepMinutes} from './mobile-transit.js?v=u23';
import {openViewer} from './viewer.js?v=p07b';
import {bikeParkingNear} from './bike-parking.js?v=u14';
import {mountPointMap} from './point-map.js?v=ni1';
import {labels} from './labels.js?v=tf1';
import {placeAliases,matchesQuery} from './place-names.js?v=fukuoka-search1';
import {accessTarget,destinationPick,restoredDestination} from './access-points.js?v=opt6';
import {rankResults,resultKind} from './search-rank.js?v=fukuoka-access2';
import {providerQuery} from './search-aliases.js?v=search-alias1';
import {stepArrow,turnKind} from './directions.js?v=fukuoka-access1';
import {routeInfo,sortedIndices,transitTravelSeconds,averageSegments,journeyTimes,tripTransfers,minutesText,timeLabel} from './summary.js?v=u11';
import {createClock,nextSameRoute,rideWord,routeShape} from './journey-time.js?v=u11';
import {loadBusGtfs,busStopChoices} from './bus-gtfs.js?v=final1';
import {loadHistoricalStops,historicalStops} from './bus-reference.js?v=final1';
import {createRouteCache,routeKey} from './route-cache.js?v=opt5-ni1';
import {placeKind,kindIcon,uiIcon,dropdownPlace} from './place-dropdown.js?v=category2';
import {modeStrip} from './mode-strip.js?v=u11';
import {locateCautions} from './bike-segments.js?v=u23';
import {verifiedPortNear,portsNear,noticesNear,compoundBikePlan,loadBikePorts,GRADE_LABEL} from './bike-ports.js?v=u13';
import {bikeRulesFor} from './bike-rules.js?v=u14';
import {linkBar} from './link-bar.js?v=u1';
import {infoTip} from './info-tip.js?v=u1';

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
  const named=s=>({...s,name:s.names[{ko:0,ja:1,en:2}[lang]]});
  // Verified landmarks first: a typed hotel or campus name is answered locally, never by a guessed search result.
  return [...landmarks.filter(s=>s.region===region).map(s=>({...named(s),landmark:true})),...stations.filter(s=>s.region===region).map(named),
    ...(window.MUSUBU_SHOPS||[]).filter(s=>s.directory&&s.region===region&&model.recommendable(s)&&coordinate(s))
      .map(s=>({shop_id:s.shop_id,name:s.name,address:s.address,lat:s.latitude,lng:s.longitude,category:s.category,musubu:true,aliases:[]})),
    ...explorer.places.filter(p=>p.region===region&&model.publicPlace(p)&&!model.testPlace(p)&&coordinate(p)).map(p=>{
      const v=explorer.view(p);return {id:p.id,lat:p.latitude,lng:p.longitude,name:v.name,address:v.address,musubu:true,resident:p.kind==='resident',category:p.category,
        aliases:placeAliases(p,{content:window.MUSUBU_CONTENT_LOCALES||{},regionLocales:window.MUSUBU_REGION_LOCALES||{}})};})];
}
// Provider search results of this page, keyed by region, language and query (memory only).
const searchCache=new Map();
// TAGO answers for this page (entries carry their own expiry): a language change or reopened planner reuses them instead of asking again.
const arrivalCache=new Map();
// Road routes of this page (5 minutes, memory only) and requests that are already on the way.
const routeCache=createRouteCache();
// Each planner on the page gets its own id so that time blocks of different planners never share a key.
let mountSeq=0;
window.MUSUBU_ROUTE_STATS=routeCache.stats;
// restore: the state of the same planner before a language change; the result is drawn again from it
// in the new language without asking any provider again.
export function mountRoutes(box,place,lang,visitList,parkingInfo=null,restore=null){
  if(!coordinate(place)||!window.MUSUBU_PHASE_THREE_MODEL.publicPlace(place)||window.MUSUBU_PHASE_THREE_MODEL.testPlace(place))return;
  const mountId=++mountSeq;
  const view=place.shop_id?window.MUSUBU_I18N.shopView(place):window.MUSUBU_EXPLORE.view(place);
  const t=labels(lang),region=place.region,destination={id:place.id,name:view.name,lat:place.latitude,lng:place.longitude,address:view.address};
  if(region==='fukuoka')loadBikePorts().catch(()=>{}); // 2차 B-1: small static file, once per page
  const choices=places(region,lang),stopRequests=new Map();
  if(region==='fukuoka')loadBusGtfs().then(data=>choices.push(...busStopChoices(data,lang))).catch(()=>{});
  async function loadStops(bus){
    if(reviewIndependentLayers&&region==='nonsan'){
      const local=await loadNonsan().then(({network})=>matchBus(network,bus,lang)).catch(()=>null);
      if(local)return local;
    }
    const key=JSON.stringify(bus);
    if(!stopRequests.has(key)){
      const request=window.MUSUBU_ACCOUNT.db.functions.invoke('travel-route',{body:{operation:'bus-stops',region,bus}})
        .then(({data})=>{if(!data?.ok)stopRequests.delete(key);return data;})
        .catch(error=>{stopRequests.delete(key);throw error;});
      stopRequests.set(key,request);
    }
    return stopRequests.get(key);
  }
  const root=node('section',null,'route-planner'),from=node('label'),input=node('input');
  input.autocomplete='off';input.maxLength=180;input.placeholder=t('hint');from.append(node('small',t('from')),input);
  const to=node('label',null,'travel-to'),destInput=node('input');destInput.value=destination.name;destInput.placeholder=t('hint');destInput.autocomplete='off';to.append(node('small',t('to')),destInput);
  let field=input;
  const originAction=button(''),destAction=button('');
  function actionIcon(b,kind,label){if(b.dataset.action!==kind){b.dataset.action=kind;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',kind==='locate'?'M12 2v3m0 14v3M2 12h3m14 0h3M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4':kind==='clear'?'M6 6l12 12M18 6L6 18':'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 5 5');svg.append(path);b.replaceChildren(svg);}b.setAttribute('aria-label',label);b.title=label;}
  from.append(originAction);to.append(destAction);
  const endpoints=node('div',null,'travel-endpoints');endpoints.append(from,to);
  // 사용자 검수 1차: the search panel is a dropdown under the active field: a header (address search, current location,
  // pick on map), the list (type icon · name · preview icon), a preview area and a short notice with ⓘ for details.
  const panel=node('div',null,'travel-search-panel travel-dropdown'),actions=node('div',null,'route-actions travel-dropdown-head'),gps=button(t('location')),pick=button(t('map')),addressSearch=button(t('addressSearch')),picker=node('div',null,'travel-dropdown-preview'),matchesBox=node('div',null,'travel-matches'),listNote=node('p',null,'travel-dropdown-note'),credit=node('div',null,'travel-dropdown-credit');
  addressSearch.prepend(uiIcon('search'));gps.prepend(uiIcon('locate'));pick.prepend(uiIcon('pick'));
  matchesBox.id='travel-list-'+mountId;matchesBox.setAttribute('role','listbox');matchesBox.setAttribute('aria-label',t('placeResults'));listNote.setAttribute('role','status');
  credit.append(link('Powered by Geoapify','https://www.geoapify.com/'),link('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright'));credit.hidden=true;
  // The notice that the chosen points are sent for the route stays visible; the provider details are behind ⓘ.
  // 1.1: one "ⓘ 위치정보 이용 안내" button. The notice and consent needed before the current location is used are not
  // hidden here: they are asked in the confirmation shown when "현재 위치 사용" is tapped (gpsLookup), every time.
  const foot=node('div',null,'travel-dropdown-foot'),privacy=infoTip({label:t('locationInfo'),text:t('locationInfo'),className:'journey-info-text',fill:box=>box.append(node('p',t('sendNotice')),node('p',t('privacy')),node('p',t('gpsNotice')))});
  foot.append(privacy.button);
  actions.append(addressSearch,gps,pick);panel.append(actions,matchesBox,listNote,credit,picker,foot,privacy.panel);panel.hidden=true;
  const mode=node('div',null,'travel-modes');mode.value='transit';mode.setAttribute('role','group');mode.setAttribute('aria-label',t('mode'));
  // Fukuoka has four modes in one row: three fit, car scrolls in from the right (arrow on PC, swipe on mobile).
  const modes=modesFor(region),modeBar=node('div',null,'travel-mode-bar');
  if(modes.length>3)modeBar.classList.add('travel-mode-scroll');
  for(const value of modes){const b=button(t(value));b.prepend(modeIcon(value));b.dataset.mode=value;b.setAttribute('aria-pressed',String(value===mode.value));b.onclick=()=>{if(mode.value===value)return;geoVersion++;mode.value=value;for(const other of mode.children)other.setAttribute('aria-pressed',String(other===b));revealMode();tollOption.hidden=value!=='car';timeBox.hidden=value!=='transit';hidePanel();if(input.value.trim()&&destInput.value.trim()){go.disabled=false;go.click();}else clear();};mode.append(b);}
  // Keep the selected mode fully in view (also after the form moves into the full-screen viewer). Chevrons, drag,
  // wheel and arrow keys: mode-strip.js (a drag never selects a mode).
  modeBar.append(mode);const strip=modeStrip(modeBar,mode,t);
  function revealMode(){strip.reveal();}
  // Departure time (transit only): leave now (default) or a chosen local time. Korea and Japan are both UTC+9 with
  // no summer time, so the entered wall-clock time is read as +09:00. Arrive-by is not offered (see 9단계 report).
  const timeBox=node('div',null,'journey-time-mode'),timeChoice=node('div',null,'journey-time-choice'),timeNow=button(t('timeNow')),timeDepart=button(t('timeDepart'));
  const whenLabel=node('label',null,'journey-time-when'),whenInput=node('input');whenInput.type='datetime-local';whenInput.step='60';
  whenLabel.append(node('small',t(region==='nonsan'?'timeZoneKr':'timeZoneJp')),whenInput);whenLabel.hidden=true;
  timeChoice.setAttribute('role','group');timeChoice.setAttribute('aria-label',t('timeLegend'));timeChoice.append(timeNow,timeDepart);timeBox.append(timeChoice,whenLabel);
  let timeMode='now';
  const local=ms=>new Date(ms+9*3600e3).toISOString().slice(0,16);
  function setTimeMode(value){timeMode=value;timeNow.setAttribute('aria-pressed',String(value==='now'));timeDepart.setAttribute('aria-pressed',String(value==='depart'));whenLabel.hidden=value!=='depart';
    if(value==='depart'){whenInput.min=local(Date.now());whenInput.max=local(Date.now()+30*864e5);if(!whenInput.value)whenInput.value=local(Math.ceil(Date.now()/9e5)*9e5+9e5);}}
  timeNow.onclick=()=>{if(timeMode==='now')return;setTimeMode('now');clear();};
  timeDepart.onclick=()=>{if(timeMode==='depart')return;setTimeMode('depart');clear();whenInput.focus();};
  whenInput.onchange=()=>clear();
  setTimeMode('now');timeBox.hidden=mode.value!=='transit';
  const go=button(t('search')),status=node('p',null,'route-status'),output=node('div',null,'route-result'),external=node('div',null,'route-links');
  const tollOption=node('label',null,'journey-toll-option'),avoid=node('input');avoid.type='checkbox';tollOption.append(avoid,t('avoidTolls'));tollOption.hidden=true;avoid.onchange=()=>clear();
  const parking=node('details');parking.append(node('summary',t('parking')),...Array.from(box.children).slice(1).filter(n=>!n.matches('.visit-note')));
  box.querySelector(':scope > .visit-note')?.remove();
  go.className='route-search';status.setAttribute('role','status');go.disabled=true;
  if(visitList)parking.append(visitList.cloneNode(true));
  root.append(modeBar,endpoints,timeBox,panel,tollOption,go,status,output,external);box.append(root);
  let editedDestination=null,reopen=false,origin=null,controller=null,version=0,geoVersion=0,pickMap=null,viewer=null;
  // last: the drawn response; restoreSlot: a response to draw again; refreshNext: skip the kept road route once.
  let last=null,restoreSlot=null,refreshNext=false,viewIndex=null,searching=false;
  let stopTracking=()=>{};
  // One page clock for every card of the shown result (and the full-screen copies): 15 s, no network.
  const pageClock=createClock();
  // Endpoints as chosen now (for the map of a full-screen view being edited); null when a field has no point yet.
  function currentEnds(){const typed=destInput.value===destination.name?destination:null;
    return {origin:origin&&Number.isFinite(origin.lat)?origin:null,destination:editedDestination||typed};}
  function syncViewerEnds(){if(viewer?.invalidate&&viewer.showEndpoints)viewer.showEndpoints(currentEnds());}
  // A point picked on the full-screen map fills the field; the search runs when both ends are known.
  function pickPoint(which,p){
    if(which==='origin'){origin=p;input.value=p.name;}else{editedDestination=destinationPick(p,place.id);destInput.value=editedDestination?p.name:destination.name;parking.hidden=!!editedDestination;}
    geoVersion++;clear();hidePanel();if(!go.disabled){reopen=true;go.click();}
  }
  function clear(){stopTracking();pageClock.clear();version++;controller?.abort();controller=null;last=null;searching=false;if(viewer?.invalidate){viewer.invalidate();syncViewerEnds();}else viewer?.close();output.replaceChildren();external.replaceChildren();status.textContent='';go.disabled=!input.value.trim()||!destInput.value.trim();addressSearch.disabled=field.value.trim().length<2;syncActions();}
  function recalculate(field,value){
    if(field==='origin'){origin=value;input.value=value.name;clear();hidePanel();}else if(field==='destination'){editedDestination=destinationPick(value,place.id);destInput.value=editedDestination?value.name:destination.name;}
    else {mode.querySelector('[data-mode='+value+']').click();return;}
    parking.hidden=!!editedDestination;reopen=true;go.click();
  }
  function closePicker(){pickMap?.remove();pickMap=null;picker.replaceChildren();pick.setAttribute('aria-expanded','false');}
  function hidePanel(){panel.hidden=true;closePicker();setOpen(false);}
  // Dropdown state: shown rows, the active row (arrow keys), placement under the field and outside-click closing.
  let shown=[],activeIndex=-1,typing=0;
  const mobileMedia=matchMedia('(max-width:850px)');
  const floatMedia=matchMedia('(min-width:851px)');
  function outsideDown(e){if(!panel.contains(e.target)&&!endpoints.contains(e.target))hidePanel();}
  const reposition=()=>placePanel();
  function setOpen(open){
    for(const c of [input,destInput])c.setAttribute('aria-expanded',String(open&&c===field));
    if(open){document.addEventListener('pointerdown',outsideDown,true);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);placePanel();}
    else{document.removeEventListener('pointerdown',outsideDown,true);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);field.removeAttribute('aria-activedescendant');}
  }
  function openPanel(){const was=panel.hidden;panel.hidden=false;gps.hidden=field!==input;if(was)setOpen(true);else placePanel();}
  // PC (wider than 850 px): fixed under the field, or above it when there is more room there; not clipped by the
  // scrolling column. Narrower screens keep the panel in the form (mobile layout unchanged in this phase).
  function placePanel(){
    if(panel.hidden)return;const on=floatMedia.matches&&root.isConnected!==false;
    panel.classList.toggle('travel-dropdown-float',on);
    if(!on){panel.removeAttribute('style');panel.classList.remove('travel-dropdown-up');return;}
    const label=field.closest('label')||field,pos=dropdownPlace(label.getBoundingClientRect(),{innerWidth,innerHeight});
    Object.assign(panel.style,{left:pos.left+'px',width:pos.width+'px',maxHeight:pos.maxHeight+'px',top:pos.up?'auto':pos.top+'px',bottom:pos.up?pos.bottom+'px':'auto'});
    panel.classList.toggle('travel-dropdown-up',pos.up);
  }
  function setActive(i,scroll=true){
    const rows=[...matchesBox.querySelectorAll('[role=option]')];if(!rows.length)return;
    activeIndex=(i+rows.length)%rows.length;
    rows.forEach((r,n)=>{r.setAttribute('aria-selected',String(n===activeIndex));r.classList.toggle('travel-option-active',n===activeIndex);});
    field.setAttribute('aria-activedescendant',rows[activeIndex].id);if(scroll)rows[activeIndex].scrollIntoView({block:'nearest'});
  }
  function syncActions(){originAction.removeAttribute("aria-busy");actionIcon(originAction,'locate',t('location'));originAction.dataset.fixed=String(origin?.kind==='gps'&&origin.name===input.value);actionIcon(destAction,destInput.value?'clear':'search',destInput.value?t('clearTo'):t('to'));}
  let originalInput='';
  const editingMobile=()=>mobileMedia.matches&&input.closest('dialog')?.classList.contains('journey-mobile-edit');
  function choose(p){const auto=editingMobile();geoVersion++;if(field===input){origin=p;field.value=p.name;}else{editedDestination=destinationPick(p,place.id);field.value=editedDestination?p.name:destination.name;parking.hidden=!!editedDestination;}clear();hidePanel();if(auto&&!go.disabled)runAgain();}
  function empty(target){target.value='';target.dispatchEvent(new Event('input'));target.focus();}
  originAction.onclick=e=>{e.preventDefault();field=input;gps.click();};
  destAction.onclick=e=>{e.preventDefault();empty(destInput);};
  syncActions();
  async function resolvePoint(p,signal){try{return await window.MUSUBU_JOURNEY_LOOKUP('reverse',p,region,lang,signal)||p.name;}catch{return p.name;}}
  function bindForm(host){
    // output: in the view only its failure aids show (JR card, bike notes); result cards are hidden there by CSS.
    const controls=[modeBar,endpoints,timeBox,panel,tollOption,go,status,output];
    const wrapper=node('section',null,'route-planner route-viewer-form');
    originalInput=input.value;
    const restoreNames=()=>{geoVersion++;controller?.abort();clearTimeout(typing);input.value=origin?.name||originalInput;destInput.value=editedDestination?.name||destination.name;syncActions();hidePanel();};
    const swap=button('⇅');swap.className='mobile-swap';swap.setAttribute('aria-label',({ko:'출발지·도착지 교환',ja:'出発地と目的地を入れ替え',en:'Swap origin and destination'})[lang]);
    swap.onclick=()=>{restoreNames();const ends=currentEnds();if(!ends.origin||!ends.destination)return;origin=ends.destination;editedDestination=destinationPick(ends.origin,place.id);restoreNames();parking.hidden=!!editedDestination;clear();runAgain();};
    wrapper.addEventListener('pointerdown',e=>{if(editingMobile()&&e.target.closest('.travel-mode-bar,.journey-time-mode,.journey-toll-option'))restoreNames();},true);
    endpoints.append(swap);host.addEventListener('mobile-edit-cancel',restoreNames);
    wrapper.append(...controls);host.prepend(wrapper);
    return ()=>{if(editingMobile())restoreNames();swap.remove();host.removeEventListener('mobile-edit-cancel',restoreNames);root.prepend(...controls);wrapper.remove();};
  }
  function runAgain(){reopen=true;go.click();}
  // Preview: in the full-screen view on its map (the same map object; nothing is selected); in the place detail a
  // small map under the list. The row itself selects the place.
  function preview(p,row){
    for(const r of matchesBox.querySelectorAll('.travel-match'))r.classList.toggle('travel-match-previewed',r===row);
    const target=field,selectLabel=t(target===input?'pickAsOrigin':'pickAsDest'),kind=t('pk_'+placeKind(p));
    if(viewer?.previewPlace){viewer.previewPlace(p,{kind,selectLabel,onSelect:()=>{field=target;choose(p);}});return;}
    closePicker();const c=node('div',null,'route-map'),expand=button(t('preview')+' ↗'),info=node('div',null,'travel-preview-info'),use=button(selectLabel);
    use.className='travel-preview-select';use.onclick=()=>{field=target;choose(p);};expand.className='travel-preview-expand';
    info.append(node('strong',p.name),node('small',[kind,p.address&&p.address!==p.name?p.address:''].filter(Boolean).join(' · ')));
    const actions=node('div',null,'travel-preview-actions');actions.append(use,expand);picker.append(info,c,actions);pickMap=mountPointMap(c,{point:p,region,lang,t});expand.onclick=()=>{if(viewer)return;closePicker();viewer=openViewer({point:p,t,region,lang,onClose:()=>{viewer=null;}});};placePanel();}
  function detailOf(p){const address=p.address&&p.address!==p.name?p.address:'';return [t('pk_'+placeKind(p)),address].filter(Boolean).join(' · ');}
  function showMatches(matches,{provider=false,note=''}={}){
    closePicker();matchesBox.replaceChildren();credit.hidden=!provider||!matches.length;activeIndex=-1;field.removeAttribute('aria-activedescendant');shown=matches;
    listNote.textContent=note||(matches.length?'':field.value.trim().length>=2?t(mobileMedia.matches?'mobileAddressEnter':'noLocalMatch'):t('typeToSearch'));
    matches.forEach((p,i)=>{
      const row=node('div',null,'travel-match'),opt=node('div',null,'travel-option'),text=node('span',null,'travel-option-text'),peek=button('');
      row.setAttribute('role','presentation');opt.setAttribute('role','option');opt.id=matchesBox.id+'-'+i;opt.setAttribute('aria-selected','false');
      const kind=placeKind(p);opt.dataset.kind=kind;text.append(node('strong',p.name),node('small',detailOf(p)));opt.append(kindIcon(kind),text);
      opt.onclick=()=>choose(p);opt.onpointermove=()=>{if(activeIndex!==i)setActive(i,false);};
      peek.className='travel-peek';peek.append(uiIcon('preview'));peek.setAttribute('aria-label',t('previewOf').replace('{p}',p.name));peek.title=t('preview');
      peek.onclick=e=>{e.stopPropagation();preview(p,row);};
      row.append(opt,peek);matchesBox.append(row);
    });
    placePanel();
  }
  // Escape inside the list (e.g. after a preview button) closes only the list and returns to the field.
  let quietFocus=false;
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();hidePanel();quietFocus=true;field.focus();quietFocus=false;}});
  const localMatches=query=>rankLocal(choices.filter(p=>matchesQuery(p,query)),query);
  for(const control of [input,destInput]){
    control.enterKeyHint='search';
    control.setAttribute('role','combobox');control.setAttribute('aria-autocomplete','list');control.setAttribute('aria-controls',matchesBox.id);control.setAttribute('aria-expanded','false');
    control.onfocus=control.onclick=e=>{
      if(quietFocus&&e.type==='focus')return;
      if(field!==control){
        if(editingMobile())field.value=field===input?origin?.name||originalInput:editedDestination?.name||destination.name;
        geoVersion++;controller?.abort();if(!panel.hidden)setOpen(false);
      }
      field=control;
      if(editingMobile()&&field.value===(field===input?origin?.name||originalInput:editedDestination?.name||destination.name)){hidePanel();return;}
      openPanel();showMatches(localMatches(field.value));addressSearch.disabled=field.value.trim().length<2;
    };
    // Registered places autocomplete locally. Enter opens the existing address lookup for unmatched text.
    control.oninput=e=>{field=control;geoVersion++;if(!editingMobile()){if(field===input)origin=null;else editedDestination=null;clear();}else{controller?.abort();syncActions();addressSearch.disabled=field.value.trim().length<2;}openPanel();if(e.isComposing)return;clearTimeout(typing);typing=setTimeout(()=>{typing=0;showMatches(localMatches(field.value));},90);};
    control.oncompositionend=()=>showMatches(localMatches(field.value));
    control.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();hidePanel();}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(panel.hidden){openPanel();showMatches(localMatches(field.value));}else if(shown.length)setActive(activeIndex<0&&e.key==='ArrowUp'?-1:activeIndex+(e.key==='ArrowDown'?1:-1));}
      else if(e.key==='Enter'&&!panel.hidden){
        if(mobileMedia.matches&&typing){clearTimeout(typing);typing=0;showMatches(localMatches(field.value));}
        if(activeIndex>=0&&shown[activeIndex]){e.preventDefault();choose(shown[activeIndex]);}
        else if(mobileMedia.matches&&field.value.trim().length>=2&&!addressSearch.disabled){
          e.preventDefault();
          const matches=localMatches(field.value);
          if(matches.length===1)choose(matches[0]);else if(matches.length)showMatches(matches);else addressSearch.click();
        }else if(!shown.length&&!addressSearch.disabled){e.preventDefault();addressSearch.click();}
      }
    };
  }
  addressSearch.onclick=async()=>{
    const query=field.value.trim();
    if(query.length<2||addressSearch.disabled)return;
    if(editingMobile())controller?.abort();else clear();const ticket=version;controller=new AbortController();const {signal}=controller;
    addressSearch.disabled=true;showMatches([],{note:t('addressLoading')});
    try{
      const local=rankLocal(choices.filter(p=>matchesQuery(p,query)),query);
      let matches=local;
      if(!matches.length){
        // Same text in the same page asks the provider once (no extra permit or search call).
        const text=providerQuery(query,region),key=[region,lang,text].join('|');
        matches=searchCache.get(key);
        if(!matches){
          const account=window.MUSUBU_ACCOUNT;await account.ensure();
          if(signal.aborted)return;
          const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'address-permit',region},signal});
          if(signal.aborted)return;
          if(!data?.ok){showMatches([],{note:t(data?.reason==='quota'?'quota':'addressFailed')});return;}
          matches=rankResults(await window.MUSUBU_GEOCODE_SEARCH(text,region,lang,signal));
          if(signal.aborted)return;
          if(searchCache.size>=40)searchCache.delete(searchCache.keys().next().value);
          searchCache.set(key,matches);
        }
      }
      if(signal.aborted)return;
      showMatches(matches,{provider:!local.length,note:matches.length?'':t('noAddresses')});
    }catch{if(ticket===version&&!signal.aborted)showMatches([],{note:t('addressFailed')});}
    finally{if(ticket===version&&controller?.signal===signal){controller=null;addressSearch.disabled=false;}}
  };

  gps.onclick=()=>{
    const target=field;
    const note=text=>{status.textContent=text;if(!panel.hidden)listNote.textContent=text;};
    if(!navigator.geolocation){note(retry(lang));return;}
    if(!window.confirm(t('gpsLookup')))return;
    const id=++geoVersion,active=()=>id===geoVersion&&field===target&&target.isConnected;
    const fail=e=>{if(active())originAction.removeAttribute('aria-busy');if(active())note((e?.code===1?t('denied')+' · ':'')+retry(lang));};
    note(locating(lang));originAction.setAttribute('aria-busy','true');
    try{navigator.geolocation.getCurrentPosition(async pos=>{
      if(!active())return;
      const sample=fix(pos);
      if(!sample)return fail();
      const {lat,lng,accuracy}=sample;
      const p={lat,lng,kind:'gps',name:t('gps')};
      const label=await resolvePoint(p);
      if(!active())return;
      p.name=(label===t('gps')?label:t('gps')+' · '+label)+' (±'+Math.ceil(accuracy)+' m)';
      choose(p);
    },fail,geoOptions);}catch{fail();}
  };
  pick.setAttribute('aria-expanded','false');
  // 1.1: "지도에서 선택" always opens the wide picking screen: on the open full-screen view's own map, or a view made
  // only to pick (place detail). A click puts a temporary green pin; nothing changes until it is confirmed.
  let pickViewer=null;
  const known=()=>choices.map(p=>({...p,kindLabel:t('pk_'+placeKind(p))}));
  pick.onclick=()=>{
    const which=field===input?'origin':'destination',target=field;hidePanel();
    if(viewer?.pickOnMap){if(searching)clear();viewer.pickOnMap(which);return;}
    if(pickViewer)return;
    const ends=currentEnds(),center=(which==='origin'?ends.origin:ends.destination)||ends.destination||ends.origin||destination;
    pickViewer=openViewer({point:{...center,mute:true},t,region,lang,pickField:which,knownPlaces:known(),
      onPickPoint:(f,p)=>{field=target;choose(p);},onClose:()=>{pickViewer=null;if(target.isConnected)target.focus({preventScroll:true});}});
    pickViewer.showEndpoints(ends);
  };
  function bikeSections(card,r,q,cost){
    // journey-keep: moved (not copied) into the full-screen view, so its buttons keep working there.
    const box=node('div',null,'journey-bike journey-keep');
    const checks=node('section',null,'journey-bike-checks'),head=node('div',null,'journey-bike-head');
    const rules=node('details',null,'journey-bike-rules');
    rules.append(node('summary',t('safety')));
    const routeInfo=card.querySelector('.journey-route-info');
    if(routeInfo)rules.append(routeInfo);
    const priorityRows=node('ul',null,'journey-bike-priority');
    const found=locateCautions(r,bikeCautions(r)),list=node('ul',null,'journey-caution-list');
    // ⓘ: what the engine does, what each flagged kind means (long texts), and that a footway is not a ban.
    const engine=infoTip({label:t('bikeChecksInfo'),fill:p=>{p.append(node('p',t('bikeEngine')));for(const c of found)p.append(node('p',t('caution_'+c.key)));p.append(node('p',t('footwayNotBan')),node('p',t('sectionLegend')));}});
    head.append(node('strong',t('bikeChecks')),engine.button);checks.append(head,engine.panel);
    const legend=node('p',t('sectionLegendShort'),'journey-section-legend'),whole=button(t('fit')),said=node('p',null,'journey-sr-only');
    legend.hidden=true;whole.className='journey-section-all';whole.hidden=true;said.setAttribute('role','status');
    let active=null;
    const items=[];
    function select(item,runs,key){
      active=item===active?null:item;
      for(const b of items)b.setAttribute('aria-pressed',String(b===active));
      viewer?.setSections?.(active?runs:[],{fitTo:!!active});
      said.textContent=active?t('sectionShown').replace('{c}',t('short_'+key)).replace('{n}',runs.length):'';
      legend.hidden=whole.hidden=!active;
    }
    whole.onclick=()=>viewer?.fitRoute?.();
    function sectionButton(text,runs,key){
      const buttonEl=button(text);buttonEl.className='journey-caution-item';buttonEl.setAttribute('aria-pressed','false');
      buttonEl.onclick=()=>select(buttonEl,runs,key);items.push(buttonEl);return buttonEl;
    }
    box.addEventListener('journey-section-reset',()=>{if(active)select(active,[],null);});
    for(const c of found.filter(c=>c.key!=='footway')){
      const li=node('li',null,'journey-caution'),title=t('short_'+c.key)+(c.metres?' · '+metresText(c.metres):''),sub=node('small',t('sub_'+c.key),'journey-caution-sub');
      if(c.located&&c.key==='push'){
        const group=node('details',null,'journey-push-sections'),toggle=node('summary');
        toggle.append(node('strong',title),node('small',t('sectionCount').replace('{n}',c.runs.length)+' · '+t('showOnMap'),'journey-caution-map'));
        group.append(toggle,sub);
        const runs=node('ol',null,'journey-push-list');
        for(const [i,run] of c.runs.entries()){
          const name=t('sectionIndex').replace('{n}',i+1);
          const time=Number.isFinite(run.durationS)&&run.durationS>0?minutesText(Math.ceil(run.durationS/60),t):'';
          const row=node('li');row.append(sectionButton([name,metresText(run.distanceM),time].filter(Boolean).join(' · '),[run],c.key));
          runs.append(row);
        }
        group.append(runs);li.append(group);
      }else if(c.located){
        const b=sectionButton('',c.runs,c.key);
        const where=(c.runs.length>1?t('sectionCount').replace('{n}',c.runs.length)+' · ':'')+t('showOnMap');
        b.append(node('strong',title),sub,node('small',where,'journey-caution-map'));li.append(b);
      }else li.append(node('strong',title,'journey-caution-title'),sub,node('small',t('sectionUnknown'),'journey-caution-map journey-caution-unknown'));
      (['push','steps','water'].includes(c.key)?priorityRows:list).append(li);
    }
    checks.append(list,legend,whole,said);
    if(list.childElementCount)rules.append(checks);
    const sectionFeedback=node('div',null,'journey-section-feedback');sectionFeedback.append(legend,whole,said);
    if(found.some(c=>c.key==='footway'))rules.append(node('p',t('footwayNotBan'),'journey-caution-text'));
    // 1.1 · B: official rules of the places this route passes (only what an official page states, with its date).
    const placeRules=bikeRulesFor(q,r);
    const official=placeRules.filter(rule=>!rule.status.includes('unknown'));
    if(official.length){
      const sec=node('section',null,'journey-bike-official');sec.append(node('strong',t('ruleTitle')));
      const ol=node('ul',null,'journey-official-list');
      for(const rule of official){
        const li=node('li',null,'journey-official '+rule.status.map(s=>'rule-'+s).join(' ')),tags=node('span',null,'journey-official-tags');
        for(const s of rule.status)tags.append(node('b',t('rule_status_'+s)));
        const src=link(t('ruleSource').replace('{d}',rule.checked)+' ↗',rule.source.url);src.className='journey-official-src';
        li.append(tags,node('span',t('rule_'+rule.id),'journey-official-text'),src);ol.append(li);
      }
      sec.append(ol);rules.append(sec);
    }
    for(const rule of placeRules.filter(r=>r.status.includes('unknown')))rules.append(node('p',t('rule_'+rule.id),'journey-caution-text'));
    const fee=node('div',null,'journey-bike-fee');
    if(cost){
      const detail=infoTip({label:t('rentalDetail'),fill:p=>{
        const rates=node('ul',null,'journey-bike-rates');
        rates.append(node('li',t('rentalStdRate').replace('{p}',charichari.standardYenPerMinute)),
          node('li',t('rentalEleRate').replace('{p}',charichari.electricYenPerMinute)));
        p.append(rates,node('p',t('rentalFormula')),node('p',t('rentalRounding')),node('p',t('rentalDiffer')),
          node('p',t('rentalArea')),link(t('chariAppLink')+' ↗',charichari.site));
      }});
      const heading=node('div',null,'bike-inline-info');heading.append(node('span',cost),detail.button);fee.append(heading,detail.panel);
      box.append(fee);
    }
    if(priorityRows.childElementCount)box.append(priorityRows);
    box.append(sectionFeedback);

    const share=node('details',null,'journey-bike-share-details');
    const shareLine=node('summary',t('bikeShareInfo')),badge=node('span','i','share-info-icon');
    badge.setAttribute('aria-hidden','true');shareLine.append(badge);share.append(shareLine);
    const ports=node('dl');
    // Keep verified ports, map actions and operator links available on demand.
    const near={};
    for(const [key,p] of [['bikeRental',q.origin],['bikeReturn',q.destination]]){
      const list=portsNear(p,{lang}),first=list[0]||verifiedPortNear(p,lang);near[key]=list[0]||null;
      if(first){
        ports.append(node('dt',t(key)));
        const dd=node('dd',null,'journey-port');
        const row=port=>{const line=node('div',null,'journey-port-row');
          line.append(node('strong',port.name),node('b',t(GRADE_LABEL[port.grade]||'portGradeD'),'journey-port-grade grade-'+(port.grade||'D').toLowerCase()),
            node('small',t('straightLine')+' '+metresText(port.metres)+(port.walkEstimate?' · '+t('walkEstimate').replace('{m}',metresText(port.walkEstimate)).replace('{n}',Math.max(1,Math.round(port.walkSeconds/60))):''),'journey-port-dist'));
          if(port.position==='gate')line.append(node('small',t('portAtGate'),'journey-port-note'));
          const acts=node('div',null,'journey-port-actions'),see=button(t('portOnMap'));see.className='journey-port-see';
          see.onclick=()=>{const pt={lat:port.lat,lng:port.lng,name:port.name,address:port.address};if(viewer?.previewPlace)viewer.previewPlace(pt,{kind:t('sharePort')});else{closePicker();viewer=openViewer({point:pt,t,region,lang,onClose:()=>{viewer=null;}});}};
          acts.append(see);line.append(acts);return line;};
        dd.append(row(first));
        if(list.length>1){const more=button(t('portOthers').replace('{n}',list.length-1)),rest=node('div',null,'journey-port-more');more.className='journey-port-toggle';more.setAttribute('aria-expanded','false');rest.hidden=true;
          for(const port of list.slice(1))rest.append(row(port));more.onclick=()=>{rest.hidden=!rest.hidden;more.setAttribute('aria-expanded',String(!rest.hidden));};dd.append(more,rest);}
        ports.append(dd);
      }
      for(const n of noticesNear(p,{lang,landmarks}))ports.append(node('dd',n.name+' · '+t(n.kind==='temporary'?'portNoticeTemp':'portNoticeReported').replace('{d}',n.until||n.from||''),'journey-port-notice'));
    }
    // Walk → port → bike → port → walk: only with two different confirmed ports; the ride time is this route's.
    const plan=compoundBikePlan({rental:near.bikeRental,ret:near.bikeReturn,rideSeconds:r.durationS,rideMetres:r.distanceM,yenPerMinute:charichari.standardYenPerMinute});
    if(plan){const c=node('p',null,'journey-port-plan');c.textContent=t('portPlan').replace('{a}',Math.round(plan.parts[0].seconds/60)).replace('{b}',plan.rideMinutes).replace('{c}',Math.round(plan.parts[2].seconds/60));share.append(c);}
    const links=node('div',null,'journey-bike-links journey-bike-actions');links.append(link(t('showOnMap')+' ↗',charichari.map),link(t('chariOpenApp')+' ↗',charichari.site));
    share.append(node('small',t('bikeAvailability')),ports,links);
    rules.append(share);
    // 2차 B-2: municipal bicycle parking near the destination (own bicycle; not a share-bike port). Text only —
    // the city pages show lot positions as a drawing, so nothing is placed on the map.
    const lots=bikeParkingNear(q.destination,lang);
    if(lots.length){const sec=node('section',null,'journey-bike-parking');sec.append(node('strong',t('parkTitle')),node('small',t('parkNotPort'),'journey-park-note'));
      for(const l of lots){const facts=[l.hours==='24h'?t('park24h'):t('parkHours').replace('{h}',l.hours),
          l.capacity?t('parkCapacity').replace('{n}',l.capacity)+(l.capacityNote?' '+t('parkTwoLots'):''):t('infoUnconfirmed'),
          l.feeYen?t(l.feeUnit==='24h'?'parkFee24h':'parkFeeDay').replace('{p}',l.feeYen):t('parkFeeUnknown'),
          l.mopeds===false?t('parkNoMoped'):''].filter(Boolean);
        const row=node('div',null,'journey-park-row');row.append(node('b',l.name),node('small',facts.join(' · ')),node('small',t('parkWhere'),'journey-park-note'));
        const src=link(t('ruleSource').replace('{d}',l.checked)+' ↗',l.source.url);src.className='journey-official-src';row.append(src);sec.append(row);}
      rules.append(sec);}
    // Traffic rules: the same official sentences as short bullets (a plain list, not the step timeline).
    const ul=node('ul',null,'journey-rule-list');for(const line of t('bikeRules').split('|'))ul.append(node('li',line));
    rules.append(ul,node('small',t('bikeRulesSource')));const refs=node('div',null,'journey-bike-links');for(const s of bikeRuleSources)refs.append(link(s.label+' ↗',s.url));rules.append(refs);box.append(rules);
    card.append(box);
  }
  go.onclick=async()=>{
    if(go.disabled)return;
    let previousViewer=viewer;
    const name=input.value.trim();
    const start=origin||choices.find(p=>p.name===name||p.address===name)||{name};
    if(place.shop_id||editedDestination?.shop_id){
      // Shop identifiers are not approved attraction UUIDs. Keep the existing external provider.
      const point=x=>Number.isFinite(x?.lat)&&Number.isFinite(x?.lng)?x.lat+','+x.lng:x.name;
      const params=new URLSearchParams({api:'1',origin:point(start),destination:point(editedDestination||(destInput.value===destination.name?destination:{name:destInput.value})),
        travelmode:({walk:'walking',bike:'bicycling',car:'driving',transit:'transit'})[mode.value]});
      const action=link('Google Maps ↗','https://www.google.com/maps/dir/?'+params);
      external.replaceChildren(action);status.textContent=t('external');hidePanel();return;
    }
    const typed=destInput.value===destination.name?null:choices.find(p=>p.name===destInput.value);
    const end=editedDestination||(destInput.value===destination.name?destination:typed&&(destinationPick(typed,place.id)||destination));
    if(!end){field=destInput;destInput.focus();status.textContent=t('pickDestination');return;}
    // The card's own place keeps its id; another pick links only the registered place it names.
    const target={...end,placeId:end===destination?place.id:end.registeredId,id:place.id,kind:end===destination?undefined:'pin',edited:end!==destination};
    if(end===destination){
      const access=accessTarget(place.id,mode.value,parkingInfo?.lots);
      if(access?.type==='lot'){
        const lot=access.lot;
        Object.assign(target,{kind:'pin',lat:lot.lat,lng:lot.lng,address:lot.address,name:end.name+' · '+lot.name});
      }else if(access?.type==='point'){
        Object.assign(target,{kind:'pin',lat:access.lat,lng:access.lng,name:end.name+' · '+t(access.label),address:null,bridgeAccess:access.bridgeAccess===true});
      }else if(access?.type==='unverified')target.accessNote=t('accessUnverified');
    }
    if(start.lat===end.lat && start.lng===end.lng){status.textContent=t('same');return;}
    // Use the selected local departure on both mobile and desktop.
    const mobile=mobileMedia.matches;
    const slotTime=restoreSlot?.q;
    const depart=mode.value==='transit'&&(slotTime?slotTime.timeMode==='depart':timeMode==='depart');
    const chosen=depart?(slotTime?Date.parse(slotTime.when):Date.parse(whenInput.value+'+09:00')):NaN;
    if(depart&&!slotTime){
      if(!Number.isFinite(chosen)||chosen<Date.now()-60000){status.textContent=t('timePast');whenInput.focus();return;}
      if(chosen>Date.now()+30*864e5){status.textContent=t('timeFar');whenInput.focus();return;}
    }
    stopTracking();geoVersion++;version++;controller?.abort();last=null;hidePanel();previousViewer?.pending?.(t(mode.value)+' · '+t('loading'));go.disabled=true;const ticket=version;searching=true;
    controller=new AbortController();
    // searchedAt: the base of every time shown for a search from now; a chosen time is the base while it is ahead.
    const searchedAt=Date.now();
    const q={avoidTolls:!mobile&&mode.value==='car'&&avoid.checked,origin:start,destination:target,region,country:region==='nonsan'?'KR':'JP',mode:mode.value,lang,
      searchedAt:new Date(searchedAt).toISOString(),timeMode:depart?'depart':'now',...(depart?{when:new Date(chosen).toISOString()}:{}),
      departureTime:new Date(depart?chosen:searchedAt+(mode.value==='transit'?90000:0)).toISOString()};
    const slot=restoreSlot,refresh=refreshNext;restoreSlot=null;refreshNext=false;
    if(slot){q.departureTime=slot.q.departureTime;if(slot.q.searchedAt)q.searchedAt=slot.q.searchedAt;if(slot.q.allowLoggedOrigin)q.allowLoggedOrigin=true;}
    const reuse=slot?.r&&slot.key===routeKey(q)?slot:null;
    status.textContent=t('loading');
    try{
      // Warm the regional SDK while the road route is being calculated.
      if(q.mode!=='transit'&&!reuse){
        const config=window.MUSUBU_MAP_CONFIG||{};
        const provider=chooseJourneyMap(region,null,config);
        if(provider==='naver')loadNaverMaps(config.naverClientId).catch(()=>{});
        if(provider==='google')loadGoogleMaps().catch(()=>{});
      }
      const walk=(w,signal)=>routeCache.fetch(w,s=>calculateRoute(w,{signal:s}),{signal}).then(x=>x.r);
      if(q.region==='nonsan'&&q.mode==='transit'&&!reuse)loadNonsan().catch(()=>{}); // static index only, no location sent
      const ask=()=>routeCache.fetch(q,signal=>calculateRoute(q,{signal,walk}),{signal:controller.signal,refresh});
      let got=reuse?{r:reuse.r,cached:false,labelLang:reuse.labelLang}:await ask();
      if(ticket!==version)return;
      if(got.r.reason==='private_origin'&&window.confirm(t('allowGPS'))){q.allowLoggedOrigin=true;got=await ask();if(ticket!==version)return;}
      if(ticket!==version)return;
      // The full-screen view was closed while loading: show the result in the card instead of dropping it.
      if(previousViewer&&viewer!==previousViewer)previousViewer=null;
      let r=got.r;const labelLang=got.labelLang||q.lang;
      // Subway results are relabelled locally in the new language (official names; no search is repeated).
      if(r.ok&&r.provider==='fukuoka-subway'&&labelLang!==q.lang){r=relabel(await loadSubway(),r,q.lang);if(ticket!==version)return;}
      last={key:routeKey(q),q,r,labelLang,cached:got.cached};
      // Korean: "기온역(祇園駅)", "지하철 공항선(空港線)"; Japanese: "祇園駅", "地下鉄空港線" (display only).
      if(r.ok&&r.provider==='fukuoka-subway')r=localizeSubway(r,q.lang);
      output.replaceChildren();external.replaceChildren();
      // Bike: routes through an underground pedestrian way are not recommended (see bike.js).
      let underground=null;
      if(r.ok&&q.mode==='bike'){underground=splitUnderground([r,...(r.alternatives||[])]);
        if(!underground.kept.length)r={...r,ok:false,reason:'bike_underground'};
        else if(underground.excluded.length)r={...r,...underground.kept[0],alternatives:underground.kept.slice(1)};}
      if(r.ok){
        status.textContent='';
        if(got.cached){const again=button(t('refreshRoute'));again.className='journey-refresh';again.onclick=()=>{refreshNext=true;go.click();};status.append(node('span',t('reusedRoute')+' '),again);}
        const seen=new Set(),openers=[],startLive=[];
        // Transit ranks by the total including waiting when the times are known (else the moving time), and by
        // changes over the whole trip (the airport shuttle included).
        const durationKey=q.mode==='transit'?'rankS':'durationS';
        const uniqueRoutes=[r,...(r.alternatives||[])].filter(option=>{
          const key=JSON.stringify(region==='nonsan'&&q.mode==='transit'?[option.geometry,option.legs]:option.geometry||option.legs);if(seen.has(key))return false;seen.add(key);return true;
        });
        // NAVITIME (timing 'average') gives one total average time per route; other providers sum the moving legs.
        const timedRoutes=q.mode==='transit'?uniqueRoutes.map(option=>{const travelDurationS=option.timing==='average'&&Number.isFinite(option.durationS)?option.durationS:transitTravelSeconds(option.legs);
          // Rank by the total from the same base as the card (search time or chosen time) = by arrival time. A route
          // whose planned start has already passed has no total and goes last.
          const times=journeyTimes({...r,...option},q);
          return {...option,travelDurationS,rankS:times?times.totalS:travelDurationS,rankTransfers:tripTransfers({...r,...option})??option.transfers};}):uniqueRoutes;
        // Timetable (subway) options of the same lines and stations at a later train are not separate routes: the
        // departure board under the ride already lists the following trains. Keep the first of each shape in rank order.
        const shapes=new Set();
        const ordered=recommendedOrder(sortedIndices(timedRoutes,durationKey).map(i=>timedRoutes[i]),q)
          .filter(o=>{if(r.provider!=='fukuoka-subway')return true;const k=routeShape(o);if(shapes.has(k))return false;shapes.add(k);return true;});
        // NAVITIME may add routes that only walk. They stay as marked alternatives after the rail routes.
        const routes=[...ordered.filter(o=>o.walkOnly!==true),...ordered.filter(o=>o.walkOnly===true)];
        let selected=0;const cards=[],actions=[],disclosures=[],painters=[];
        const resultHeader=node('div',null,'journey-result-header');const count=node('span',null,'journey-result-count');count.append(node('strong',t('foundRoutes')),node('small',routes.length+t('routeCount')));if(q.timeMode==='depart')count.append(node('small',t('departSearch').replace('{a}',timeLabel(q.when,q,t)),'journey-result-basis'));resultHeader.append(count);if(routes.length>1){const sort=node('select');sort.setAttribute('aria-label',t('sort'));for(const [key,label] of [['',t('sort')],[durationKey,t('fast')],...(routes.every(o=>Number.isFinite(o.distanceM))?[['distanceM',t('short')]]:[]),...(q.mode==='transit'?[['rankTransfers',t('few')]]:[])]){const opt=node('option',label);opt.value=key;sort.append(opt);}sort.onchange=()=>{for(const i of (sort.value?sortedIndices(routes,sort.value):routes.map((_,i)=>i))){output.insertBefore(cards[i],shared);if(disclosures[i])output.insertBefore(disclosures[i],shared);if(actions[i])output.insertBefore(actions[i],shared);}};resultHeader.append(sort);}output.append(resultHeader);
        // Special-timetable cautions (year end, Obon, beyond the holiday list) stay visible above the cards, not only in the detail view.
        {const keys=new Set(routes.flatMap(o=>o.provider==='fukuoka-subway'?(o.warnings||[]).map(w=>w.split(':')[0]):[]));if(keys.size){const w=node('div',null,'journey-subway-notes journey-list-warn');for(const k of keys)w.append(node('small','⚠ '+t('warn_'+k)));output.append(w);}}
        const shared=button(t('full')+' ↗');shared.className='journey-open-all';
        function selectRoute(n){selected=n;for(const [j,c] of cards.entries())c.setAttribute('aria-pressed',String(j===n));}
        routes.forEach((option,index)=>renderCard({...r,...option},index));
        if(q.mode==='transit'&&painters.length){const paint=now=>{for(const p of painters)p?.all(now);};paint(Date.now());pageClock.add(paint);}
        selectRoute(0);shared.onclick=()=>openers[selected]?.();shared.hidden=true;output.append(shared);
        const credit=node('div',null,'travel-inline-credit');const first=output.querySelector('.journey-detail-source');for(const child of first?.querySelectorAll(':scope > .journey-route-credit .journey-credit-line')||[]){if(child.textContent.trim())credit.append(child.cloneNode(true));}if(credit.childNodes.length)output.append(credit);
        const back=slot?.view&&openers[slot.view.index]?slot.view:null;
        if(previousViewer){const state=previousViewer.mobileState?.();previousViewer.replace(()=>{if(ticket===version)openers[0](state);});}
        else if(back&&!viewer)openers[back.index](back.mobileState);
        else if(reopen&&openers[0]&&!viewer)openers[0]();else startLive[0]?.();
        if(slot?.sort&&output.querySelector('.journey-result-header select')){const sort=output.querySelector('.journey-result-header select');sort.value=slot.sort;sort.onchange();}
        if(slot?.steps)for(const [i,open] of slot.steps.entries()){const d=output.querySelectorAll('.journey-detail-source > details')[i];if(d&&open)d.open=true;}
        function renderCard(r,index){
        const info=routeInfo(r,q,t),summary=button('');
        const disclosure=mobileTransferDisclosure(r,q,t,info);

        summary.className='journey-summary-card';summary.dataset.recommended=String(index===0);summary.setAttribute('aria-pressed','false');
        const top=node('span',null,'journey-summary-top');top.append(node('span',r.walkOnly===true?t('walkOnlyRoute'):index===0?t(q.mode==='transit'?'primaryRoute':'optimal'):t('alternative')));summary.append(top);
        // Repaint the same route summary in the inline results and desktop viewer.
        const timed=!!info.times,timeKey='jt'+mountId+'-'+ticket+'-'+index;
        let nextRide,nextBusy=false;
        const extra=c=>{
          if(!c.missed||r.provider!=='fukuoka-subway')return [];
          if(nextRide&&journeyTimes(nextRide,q)?.missed)nextRide=undefined;
          if(nextRide===undefined&&!nextBusy){nextBusy=true;
            nextSameRoute(r,q,Date.now(),fukuokaTransit).then(x=>{nextRide=x||null;}).catch(()=>{nextRide=null;}).finally(()=>{nextBusy=false;if(ticket===version)paintAll(Date.now());});}
          if(nextRide===undefined)return [];
          if(!nextRide)return [node('small',t('nextSameNone'),'journey-time-next')];
          const first=nextRide.legs.find(l=>l.mode!=='walk');
          return [node('small',t('nextSame').replace('{m}',rideWord(first,t)).replace('{a}',timeLabel(first.departAt,q,t)).replace('{b}',timeLabel(nextRide.arrivalAt,q,t)),'journey-time-next')];
        };
        const action=node('div',null,'journey-card-action');action.hidden=true;
        const transit=q.mode==='transit';
        const again=(timed||transit&&region==='nonsan'&&r.legs.some(l=>l.mode==='bus'))?button(t('recalcNow')):null;
        if(again){
          again.className='journey-recalc';
          again.onclick=()=>{setTimeMode('now');go.disabled=false;go.click();};
          action.append(again);
        }
        function paintSummary(host,now,hasDisclosure=false){
          const latest=routeInfo(r,q,t,now);
          const trip=mobileSummary(r,q,t,latest,arrivalCache,now,hasDisclosure);
          const notes=latest.times?.missed?extra(latest.times):[];
          if(notes.length)trip.append(...notes);
          updateMobileSummary(host,trip);
          const option=host.closest('.journey-route-option');
          if(option&&region==='nonsan'&&trip.dataset.recheck==='true'){
            option.dataset.recommended='false';
            option.querySelector('.journey-option-heading span').textContent=t('needsUpdate');
          }
          return trip.dataset.recheck==='true'?{missed:true}:latest.times;
        }
        function transitBlock(){
          const host=node('div',null,'journey-shared-summary');
          host.dataset.transitKey=timeKey;
          const transfer=mobileTransferDisclosure(r,q,t,info);
          paintSummary(host,Date.now(),!!transfer);
          if(transfer)host.append(transfer);
          return host;
        }
        function paintAll(now){
          const state=paintSummary(summary,now,!!disclosure);
          for(const host of document.querySelectorAll('[data-transit-key="'+timeKey+'"]')){
            if(host!==summary)paintSummary(host,now,!!host.querySelector(':scope > .mobile-transfer')||host.dataset.transferOutside==='true');
          }
          if(again)action.hidden=!state?.missed;
          if(region==='nonsan'){
            summary.dataset.recommended=String(!state?.missed&&index===0);
            top.firstChild.textContent=state?.missed?t('needsUpdate'):r.walkOnly?t('walkOnlyRoute'):t(index?'alternative':'primaryRoute');
          }
        }
        painters[index]={transitBlock,all:paintAll};
        const chevron=node('span',t('details')+' ›','journey-chevron');
        if(transit){summary.dataset.transitKey=timeKey;top.append(chevron);}
        else{
          const line=node('span',null,'journey-summary-line');line.append(node('strong',info.time));if(info.distance)line.append(node('span',info.distance));line.append(chevron);summary.append(line);
          if(info.cost)summary.append(node('span',info.cost,'journey-summary-cost'));
          if(info.routeText)summary.append(node('span',info.routeText,'journey-summary-roads'));
          const cautions=q.mode==='bike'?bikeCautions(r).filter(c=>c.key!=='footway'):[];
          if(cautions.length)summary.append(node('span','⚠ '+cautions.map(c=>t('step_'+c.key)+(c.metres?' '+metresText(c.metres):'')).join(' · '),'journey-bike-flags'));
          paintSummary(summary,Date.now());
        }
        summary.onclick=()=>openers[index]?.();cards.push(summary);output.append(summary);
        if(disclosure){disclosures[index]=disclosure;output.append(disclosure);}
        if(timed){actions[index]=action;output.append(action);}
        const card=node('article',null,'travel-card journey-detail-source');card.dataset.recommended=String(index===0);card.hidden=true;output.append(card);
        const heading=node('strong',r.walkOnly===true?t('walkOnlyRoute'):index===0?t(q.mode==='transit'?'primaryRoute':'optimal'):t('alternative'));card.append(heading);
        if(transit){const block=transitBlock();block.classList.add('journey-shared-detail');card.append(block);}
        else{const metrics=node('div',null,'travel-metrics');metrics.append(node('strong',info.time,'journey-metric-time'));if(info.distance)metrics.append(node('span',info.distance,'journey-metric-distance'));card.append(metrics);card.append(node('p',start.name+' → '+target.name,'journey-trip-title'));}
        showResult(card,r,q,t);
        if(info.cost&&!transit&&q.mode!=='bike')card.append(node('p',info.cost,'journey-detail-cost'));
        else if(timed&&r.fareIncludesCharge===true)card.append(node('p',t('fareCharge'),'journey-detail-cost'));
        if(q.mode==='bike'){bikeSections(card,r,q,info.cost);if(underground?.excluded.length)card.querySelector('.journey-bike-rules')?.append(node('small',t('bikeUndergroundExcluded').replace('{n}',underground.excluded.length)+(underground.names.length?' ('+underground.names.join(', ')+')':''),'journey-bike-note'));}
        if(q.mode==='car'){
          const e=estimates(q,r);if(e.basis){const b=e.basis,notes=node('details');notes.append(node('summary',t('estimateBasis')),node('p','km ÷ 20.2 km/L × '+b.price+' '+(q.country==='JP'?'JPY':'KRW')+'/L · '+b.date),link('Toyota Yaris 1.0 CVT · WLTC',b.model),' · ',link(q.country==='JP'?'資源エネルギー庁':'오피넷',b.fuel));if(e.taxiFare!=null){notes.append(node('p',t(q.country==='JP'?'taxiBasisJp':'taxiBasis')),link(q.country==='JP'?'福岡市タクシー協会':'논산시',b.taxi));if(b.notice)notes.append(' · ',link('九州運輸局',b.notice));}card.append(notes);}
        }
        const liveEntries=[];let walkRequest;
        card.addEventListener('arrival-update',()=>paintAll(Date.now()),true);
        const detail=node('details'),steps=node('ol',null,'journey-timeline');detail.append(node('summary',t('steps')),steps);
        const pins=routePins(q,r,t);
        function terminal(spec,cls){
          const row=node('li',null,cls),action=button(spec.role+' · '+spec.name);
          action.className='journey-place-action';action.onclick=()=>viewer?.focusStop(spec);row.append(action);return row;
        }
        steps.append(terminal(pins[0],'journey-terminal journey-depart'));
        // When to set off (from the planned times; the wait before it is in the time block, which follows the clock).
        // 9.1: shown inside the start row (one row per place), not as a step of its own.
        if(info.times&&!info.times.missed){const setOff=info.times.first?.mode==='shuttle'&&info.times.first.interval?null:info.times.leaveAt;
          if(setOff)steps.lastChild.append(node('small',t('startAt').replace('{a}',timeLabel(setOff,q,t)),'journey-step-metrics journey-start-time'));}
        const stopPins=q.mode==='transit'?routePins(q,r,t):[];
        // Time between steps, only for NAVITIME average routes, keyed by the step it follows (or 'end').
        const gaps=new Map();if(r.timing==='average'){let after=-1;for(const part of averageSegments(r)){if(part.leg){after=r.legs.indexOf(part.leg);continue;}const at=after===r.legs.length-1?'end':after;gaps.set(at,[...(gaps.get(at)||[]),part]);}}
        const movement=new Map(transit?mobileMovement(r).parts.map(part=>[part.leg,part.min]):[]);
        const mins=m=>m>0?minutesText(m,t):t('underMinute');
        const finalWalk=q.mode==='transit'?new Set(finalWalkLegs(r.legs)):new Set();
        const missingFinalWalk=[...finalWalk].find(leg=>!detailedWalk(leg));
        const lastAlight=r.legs.findLast(step=>step.mode!=='walk');
        for(const [legIndex,leg] of r.legs.entries()){
          const item=node('li'),road=leg.mode==='car'||leg.mode==='bike'||(q.mode==='walk'&&leg.mode==='walk');
          const clean=text=>typeof text==='string'&&!/^\s*[-–—]*\s*$/.test(text)?text.trim():'';
          // ORS steps: street name for ko/ja, the English instruction for en (whatever language they were asked in).
          const both=r.provider==='ors'&&('street' in leg||'instruction' in leg);
          const instruction=r.provider==='ors'&&lang==='en'?clean(both?leg.instruction:labelLang==='en'?leg.label:''):'';
          const cleanLabel=road&&r.provider==='ors'?clean(both?leg.street:labelLang==='en'?'':leg.label):clean(leg.label);
          if(road&&leg.distanceM===0&&leg.durationS===0&&!cleanLabel&&!instruction)continue;
          const transitSegment=q.mode==='transit'&&leg.mode!=='walk';
          const kind=road&&Number.isInteger(leg.turn)?turnKind(r.legs[legIndex-1],leg):null;
          const direction=kind&&kind!=='unknown'?t('shape_'+kind):null;
          // Subway access/egress walks carry walkS (walking) and stationS (estimated in-station time) separately.
          const own=leg.mode==='walk'&&Number.isFinite(leg.walkS)?leg.walkS:leg.durationS;
          const [partMin,stationMin]=movementStepMinutes(leg,movement.get(leg));
          const duration=Number.isInteger(partMin)&&own>0?mins(partMin):Number.isFinite(own)&&!(own===0&&Number.isFinite(leg.walkS))?(own<60?Math.round(own)+t('second'):formatDuration(own,t)):'';
          const inStation=leg.mode==='walk'&&leg.role!=='transfer'&&leg.stationS>0?t('stationTime')+' '+(Number.isInteger(stationMin)?mins(stationMin):formatDuration(leg.stationS,t)):'';
          const distance=Number.isFinite(leg.distanceM)?(leg.distanceM>=1000?(leg.distanceM/1000).toFixed(1)+' km':Math.round(leg.distanceM)+' m'):'';
          // Subway and shuttle legs carry their full official name ("지하철 공항선(空港線)", "무료 셔틀버스 (국제선 → 국내선)").
          const named=transitSegment&&(leg.mode==='shuttle'||(leg.mode==='rail'&&r.provider==='fukuoka-subway'));
          const shortLabel=named?rideName(leg,lang,t):transitSegment?cleanLabel.split(/[（(]/)[0].trim():cleanLabel;
          const title=finalWalk.has(leg)?[alightingWalkLabel(lang),duration].filter(Boolean).join(' '):road?(instruction||[cleanLabel,direction].filter(Boolean).join(' · ')||t('continueRoad'))
            :named?shortLabel:transitSegment&&shortLabel?(lang==='ko'&&leg.mode==='bus'&&/^\d+$/.test(shortLabel)?shortLabel+'번 '+t('bus'):[shortLabel,t(leg.mode)].join(' ')):leg.role==='transfer'?[t('transferWalk'),leg.transferAt,duration].filter(Boolean).join(' · '):[t(leg.mode),duration].filter(Boolean).join(' ');
          if(road)item.classList.add('journey-road-step');
          if(transitSegment){item.classList.add('journey-ride');item.dataset.leg=String(legIndex);item.dataset.mode=leg.mode==='rail'&&r.provider==='fukuoka-subway'?'subway':leg.mode;}
          if(leg.role==='transfer')item.classList.add('journey-transfer-step');
          const bridgeGap=legIndex===r.legs.length-1&&missingApproach(q,leg);
          if(leg.geometry?.length&&!bridgeGap&&!(transit&&leg.mode==='walk'&&!detailedWalk(leg))){
            const step=button(title);step.className='travel-step-control';
            step.onclick=()=>{const board=stopPins.find(pin=>pin.legIndex===legIndex&&pin.position==='boarding');if(board)viewer?.focusStop(board);else viewer?.highlight(leg.geometry);};
            item.append(node('strong',title,'travel-step-text'),step);
          }else item.append(node('strong',title));
          if(finalWalk.has(leg))item.classList.add('journey-final-walk');
          const icon=road?stepArrow(null,leg):modeIcon(leg.mode);
          if(icon){item.classList.add('journey-has-icon');item.prepend(icon);}
          if(transitSegment&&leg.board)item.append(node('small',leg.board+' · '+t('board'),'journey-step-metrics'));
          const walkTarget=q.mode==='transit'&&leg.mode==='walk'?(r.legs.slice(legIndex+1).find(next=>next.mode!=='walk')?.board||target.name):'';
          // A ride: its scheduled departure → arrival, riding time and stop count (stops after boarding, alighting included).
          const span=transitSegment&&leg.departAt&&leg.arriveAt&&!(leg.mode==='shuttle'&&leg.interval)?t('rideSpan').replace('{a}',timeLabel(leg.departAt,q,t)).replace('{b}',timeLabel(leg.arriveAt,q,t)):'';
          const stopCount=transitSegment&&Number.isFinite(leg.stops)&&leg.stops>0&&(leg.mode==='rail'||region==='nonsan')?t('stopsCount').replace('{n}',leg.stops):'';
          const laterBus=leg.mode==='bus'&&r.legs.slice(0,legIndex).some(previous=>previous.mode!=='walk');
          const parts=[leg.role==='transfer'?'':walkTarget,span,distance,(road||transitSegment)&&duration,stopCount,inStation,leg.mode==='walk'&&leg.estimated&&leg.role!=='transfer'?t('walkUnconfirmed'):'',transitSegment&&leg.headsign?'→ '+leg.headsign:'',leg.through?t('throughTrain'):''].filter(Boolean);
          // 사용자 검수 1차: a timed ride shows its facts in one departure box (below) instead of this line.
          const boxed=transitSegment&&r.timing!=='average';
          if(parts.length&&!boxed)item.append(node('small',parts.join(' · '),'journey-step-metrics'));
          if(leg.mode==='shuttle'&&!boxed)item.append(node('small',t('shuttleStep'),'journey-step-metrics'));
          if(leg.mode==='bike'&&leg.cautions?.length){
            const warnings=leg.cautions.filter(c=>c!=='footway'||leg.push).map(c=>t(c==='footway'?'step_push':'step_'+c));
            if(warnings.length)item.append(node('small','⚠ '+warnings.join(' · '),'journey-step-caution'));
          }
          if(bridgeGap||leg===missingFinalWalk){
            const walkHelp=node('div',null,'journey-walk-help');
            const notice=node('small','ⓘ '+t('noShape'),'journey-step-metrics');
            notice.setAttribute('role','status');notice.hidden=true;walkHelp.append(notice);item.append(walkHelp);
            const alight=lastAlight?.alightPoint;
            const fromWalk=r.provider==='fukuoka-subway'?leg.walkFrom:null;
            const point=alight?.length===2&&alight.every(Number.isFinite)?{lat:alight[1],lng:alight[0],name:lastAlight.alight}:fromWalk;
            if(Number.isFinite(point?.lat)&&Number.isFinite(point?.lng)){
              const showWalk=button(t('viewWalk'));showWalk.className='journey-separate-walk';showWalk.prepend(uiIcon('pick'));
              walkHelp.prepend(showWalk);
              showWalk.onclick=async()=>{
                const activeViewer=viewer,request=new AbortController();walkRequest=request;showWalk.disabled=true;
                const walk={...q,mode:'walk',separateWalk:true,origin:{...point,kind:'pin'},via:[]};
                try{
                  const path=await calculateRoute(walk,{signal:request.signal});
                  if(viewer!==activeViewer||request.signal.aborted)return;
                  if(!path.ok||!['ors','fossgis'].includes(path.provider)||!detailedWalk({geometry:path.geometry,confirmedBy:path.provider})){
                    notice.hidden=false;notice.textContent='ⓘ '+t('noShape')+' · '+t('unavailable');return;
                  }
                  const summary=routeInfo(path,walk,t),content=node('div',null,'travel-card');
                  content.append(node('strong',[summary.time,summary.distance].join(' · ')),node('small',t('separateWalkBasis')));
                  const guide=node('ol',null,'mobile-separate-guide');
                  for(const [i,step] of (path.legs||[]).entries()){
                    const direction=Number.isInteger(step.turn)?turnKind(path.legs[i-1],step):null;
                    const instruction=(lang==='en'?clean(step.instruction):'')||[clean(step.street),
                      direction&&direction!=='unknown'?t('shape_'+direction):''].filter(Boolean).join(' · ')||t('continueRoad');
                    if(!Number.isFinite(step.distanceM)||step.distanceM<=0){
                      if(direction==='arrive')guide.append(node('li',instruction));
                      continue;
                    }
                    guide.append(node('li',instruction+' · '+metresText(step.distanceM)));
                  }
                  if(guide.children.length)content.append(guide);
                  content.append(path.provider==='ors'
                    ?link('© openrouteservice · HeiGIT','https://openrouteservice.org/')
                    :link('OSRM · FOSSGIS','https://routing.openstreetmap.de/about.html'),
                    link('© OpenStreetMap','https://www.openstreetmap.org/copyright'));
                  openViewer({q:walk,r:path,t,lang,content,standalone:true});
                }catch{if(!request.signal.aborted){notice.hidden=false;notice.textContent='ⓘ '+t('noShape')+' · '+t('unavailable');}}
                finally{if(walkRequest===request)walkRequest=null;showWalk.disabled=false;}
              };
            }else notice.hidden=false;
          }
          if(transitSegment){
            if(r.timing!=='average'){
              // Departure board: next / following vehicles with a countdown (live in Nonsan when TAGO matches, timetable in
              // Fukuoka). Filled and kept up to date by trackArrivals without extra requests.
              // One box per ride: departure board (kept up to date by trackArrivals), then alighting time, riding time,
              // stop count (bus: stops, rail: stations), direction and through service, then the stop list.
              const live=node('div',null,'journey-live-status');live.append(node('small',scheduled(leg,q)));
              const box=node('div',null,'journey-dep-box');box.append(live);
              if(region==='nonsan'&&leg.mode==='bus'&&!laterBus){
                const times=routeInfo(r,q,t).times;
                if(times&&!times.missed&&times.preWaitMin+times.waitMin>0){
                  const title={ko:'전체 대기 예정',ja:'待ち時間合計（予定）',en:'Scheduled waiting time'}[q.lang];
                  box.append(node('small',title+' '+minutesText(times.preWaitMin+times.waitMin,t),'journey-dep-facts'));
                }
              }
              const planned=laterBus?boardingTime(leg,q,t):'';
              if(planned){box.classList.add('journey-mobile-transfer-board');box.prepend(node('strong',planned,'mobile-planned-board'));}
              const interval=leg.mode==='shuttle'&&leg.interval;
              const listed=leg.mode==='rail'&&Array.isArray(leg.stopNames)&&leg.stopNames.length;
              const facts=[leg.arriveAt&&!interval?t('alightAt').replace('{a}',timeLabel(leg.arriveAt,q,t)):'',duration&&leg.mode!=='shuttle'?t('rideFor').replace('{d}',duration):'',
                stopCount&&!listed?t(leg.mode==='rail'?'stationsN':'busStopsN').replace('{n}',leg.stops):'',leg.headsign?t('towards').replace('{h}',leg.headsign):''].filter(Boolean);
              if(facts.length)box.append(node('small',facts.join(' · '),'journey-dep-facts'));
              if(leg.through)box.append(node('small',t('throughTrain'),'journey-dep-through'));
              // Shuttle: the interval board already says fare and riding time; posted-time rides keep the short estimate note.
              if(leg.mode==='shuttle'&&!interval)box.append(node('small',t('shuttleStep'),'journey-dep-through'));
              item.querySelector('.journey-step-metrics')?.after(box);if(!box.parentNode)item.append(box);
              liveEntries.push({leg,element:live,route:r,legIndex,refresh:()=>{setTimeMode('now');runAgain();}});
            }
            steps.append(item);
            if(leg.mode==='rail'&&leg.checkpoints?.length>1)steps.append(boardingPanel(r,leg,lang,pageClock));
            const bus=busQuery(leg);
            const lookup=r.provider==='google'&&region==='nonsan'&&leg.mode==='bus'&&bus.line&&bus.board&&bus.alight?()=>loadStops(bus):null;
            const stops=stopDisclosure({leg,lookup,lang,t,onFocus:spec=>viewer?.focusStop(spec)});
            if(stops){const box=item.querySelector('.journey-dep-box');if(box){const details=stops.querySelector('details');details.classList.add('journey-dep-stops');box.append(details);}else{stops.dataset.mode=item.dataset.mode;steps.append(stops);}}
            if(leg.alight){
              const alight=node('li',null,'journey-has-icon journey-alight');alight.dataset.leg=String(legIndex);alight.dataset.pos='alighting';alight.dataset.mode=item.dataset.mode;
              const alightPin=stopPins.find(pin=>pin.legIndex===legIndex&&pin.position==='alighting');
              if(alightPin){
                const show=button(leg.alight);show.className='travel-step-control';show.onclick=()=>viewer?.focusStop(alightPin);
                alight.append(modeIcon(leg.mode),node('strong',leg.alight,'travel-step-text'),show);
              }else alight.append(modeIcon(leg.mode),node('strong',leg.alight));
              alight.append(node('small',t('alight'),'journey-step-metrics'));steps.append(alight);
            }
          }else steps.append(item);
          for(const gap of gaps.get(legIndex)||[])steps.append(gapRow(gap));
        }
        for(const gap of gaps.get('end')||[])steps.append(gapRow(gap));
        function gapRow(gap){const row=node('li',null,'journey-gap-step');row.append(node('strong',t(gap.type==='transfer'?'transferTime':'otherTime')+' '+formatDuration(gap.seconds,t)));if(gap.type==='other')row.append(node('small',t('otherTimeNote'),'journey-step-metrics'));return row;}
        steps.append(terminal(pins[1],'journey-terminal'));card.append(detail);
        // 사용자 검수 1차: required credits stay visible in one short line (map and route data, CC BY with "加工",
        // operators); the full source names, terms and the basis notes are behind one "ⓘ 교통정보 출처" button.
        const source=node('div',null,'journey-route-credit journey-source-body'),line=node('span',null,'journey-credit-line'),full=[];
        // 1.1: the names stay visible as plain text in one line (terms that could not be confirmed to allow a click-to-show
        // credit, and 国土数値情報's 出典 + 加工 rule); every link, licence and note is behind the one ⓘ.
        const credit=(text,url)=>{if(line.hasChildNodes())line.append(' · ');line.append(node('span',text));if(url&&!full.some(([,u])=>u===url))full.push([text,url]);};
        if(r.provider==='google'){
          credit('Google Maps');
          for(const agency of new Map(r.legs.flatMap(leg=>(leg.agencies||[]).map(a=>[a.name,a]))).values()){
            if(agency.name)credit(agency.name,typeof agency.uri==='string'&&/^https?:/.test(agency.uri)?agency.uri:null);
          }
          if(q.destination.bridgeAccess)credit('© OpenStreetMap','https://www.openstreetmap.org/node/9054780178');
          full.push([t('terms'),'https://maps.google.com/help/terms_maps/'],[t('privacyLink'),'https://policies.google.com/privacy']);
        }else if(r.provider==='fukuoka-subway'){
          const short=['福岡市交通局','BODIK','国土数値情報 (加工)'];
          if(r.legs.some(l=>l.mode==='rail'))SUBWAY_SOURCES.forEach((s,i)=>{line.append(...(line.hasChildNodes()?[' · ']:[]),node('span',short[i]||s.label));full.push([s.label,s.url]);});
          for(const src of new Map(r.legs.filter(l=>l.gtfs&&l.source).map(l=>[l.source.url,l.source])).values()){
            credit(src.label+' (CC BY 4.0, 加工)',src.url);
            full.push(['CC BY 4.0',src.licenceUrl||'https://creativecommons.org/licenses/by/4.0/']);
          }
          if(r.notice)full.push([t('scheduleReference'),r.notice]);
          if(r.legs.some(l=>l.mode==='shuttle')){credit(t('shuttleSource'),SHUTTLE_SOURCE.url);}
          if(r.legs.some(l=>l.confirmedBy==='ors')){credit('© openrouteservice','https://openrouteservice.org/');credit('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright');}
        }else if(r.provider==='fossgis'||r.provider==='ors'){
          credit(r.provider==='fossgis'?'OSRM · FOSSGIS':'© openrouteservice',r.provider==='fossgis'?'https://routing.openstreetmap.de/about.html':'https://openrouteservice.org/');
          credit('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright');
        }
        // Basis and scope notes (subway / shuttle), formerly a separate "교통정보 출처 및 이용 안내" section above the steps.
        const notes=card.querySelector(':scope > details.journey-sources');notes?.remove();
        if(line.hasChildNodes()){
          source.append(line);
          if(full.length||notes){
            const info=infoTip({label:t('sourcesInfo'),text:t('sourcesInfo'),className:'journey-sources-tip',fill:panel=>{
              if(notes)panel.append(...notes.querySelector('.journey-subway-notes')?.childNodes||[]);
              if(full.length){const list=node('ul',null,'journey-info-links');for(const [text,url] of full){const li=node('li');li.append(link(text,url));list.append(li);}panel.append(list);}
            }});
            source.append(info.button,info.panel);
          }
        }
        if(source.hasChildNodes())card.append(source);

        let tracking=false;
        const startArrivals=()=>{if(tracking||!liveEntries.length)return;stopTracking();tracking=true;const stop=trackArrivals(liveEntries,q,arrivalCache,{clock:pageClock});stopTracking=()=>{tracking=false;stop();};};startLive.push(startArrivals);
        function expand(mobileState){selectRoute(index);viewIndex=index;const body=node('div',null,'travel-card'),kept=[];body.dataset.recommended=card.dataset.recommended;for(const child of [...card.children]){if(child===detail||child===source||child.tagName==='BUTTON')continue;if(child.classList.contains('journey-keep')){const mark=document.createComment('');child.replaceWith(mark);kept.push([mark,child]);body.append(child);}else body.append(child.cloneNode(true));}
          const wasOpen=detail.open;body.append(detail);if(source.hasChildNodes())body.append(source);detail.open=true;
          let next;
          viewer=openViewer({q,r,pageClock,arrivalCache,walk:place.kind==='official'?walk:null,bindForm,runAgain,onPickPoint:pickPoint,knownPlaces:known(),t,lang,content:body,parking:editedDestination?null:parking,parkingInfo:editedDestination?null:parkingInfo,routeOptions:routes.map(opt=>({...r,...opt})),routeSummary:transit?i=>painters[i].transitBlock():null,options:routes.map(opt=>{const i=routeInfo({...r,...opt},q,t);return [i.time,i.distance].filter(Boolean).join(' · ');}),index,mobileState,onOption:i=>{const state=viewer?.mobileState?.();next=()=>openers[i](state);viewer.close();},onChange:(field,value)=>{next=()=>recalculate(field,value);viewer.close();},onClose:()=>{clearRides(r);viewIndex=null;walkRequest?.abort();stopTracking();for(const [mark,child] of kept)mark.replaceWith(child);card.append(detail);if(source.hasChildNodes())card.append(source);detail.open=wasOpen;viewer=null;cards[index]?.focus({preventScroll:true});if(ticket===version)next?.();}});startArrivals();}
        openers.push(expand);
        }
      }else {
        status.textContent=t(r.reason==='destination'&&r.provider==='navitime'?'railDestination':['not_configured','provider_auth','quota','visitor_quota','address','private_origin','no_route','bike_underground','subway_none','subway_walk','subway_no_route'].includes(r.reason)?r.reason:'unavailable')+
          (r.reason==='bike_underground'&&underground.names.length?' ('+underground.names.join(', ')+')':'');
        const reference=await referenceForFailure(q,r,{signal:controller.signal});
        if(ticket!==version)return;
        if(reference)output.append(referencePanel(reference,lang));
        if(r.reason==='bike_underground')output.append(node('p',t('bikeUndergroundHelp'),'journey-bike-blocked'));
        if(r.airportShuttle)output.append(node('p',t('airportShuttleHint'),'journey-bike-blocked'));
        if(q.region==='fukuoka'&&q.mode==='transit'&&['subway_none','subway_walk','subway_no_route','unavailable'].includes(r.reason))output.append(railBox(q,t));
        if(q.mode==='car'&&Number.isFinite(start.lat)){
          const nearby=button(t('parkingMap'));output.append(nearby);
          nearby.onclick=()=>{
            let next;
            viewer=openViewer({q,bindForm,runAgain,onPickPoint:pickPoint,knownPlaces:known(),r:{geometry:null,legs:[],externalLinks:r.externalLinks},t,lang,options:[],index:0,content:node('p',status.textContent),
              onChange:(field,value)=>{next=()=>recalculate(field,value);viewer.close();},
              onClose:()=>{viewer=null;nearby.focus({preventScroll:true});if(ticket===version)next?.();}});
          };
          if(reopen&&!previousViewer)nearby.click();
        }
      }
      // The JR/Nishitetsu card already carries these links (Google first) when the subway has no answer.
      if(!output.querySelector('.journey-rail-primary')){
        // Two buttons ([Google 지도] [공식 교통정보]); the notes stay visible under them.
        const bar=linkBar(r.externalLinks||[],{t,label:l=>l.labelKey?t(l.labelKey):l.label,
          notes:[r.ok&&q.region==='fukuoka'&&q.mode==='transit'?t('railSecondaryNote'):'',q.timeMode==='depart'&&r.externalLinks?.length?t('externalNoTime'):'']});
        external.replaceChildren(...(bar?[node('strong',t('external')),bar]:[]));
        if(bar&&r.ok&&q.region==='fukuoka'&&q.mode==='transit'){
          // For example, airport and tower buses may also be worth checking
          // when we already have a subway option. Keep them out of rankings.
          import('./fukuoka-connections.js?v=final1').then(({fukuokaConnections})=>{
            const info=fukuokaConnections(q);
            if(!info||ticket!==version)return;
            const details=node('details'),links=node('div',null,'journey-rail-official');
            details.append(node('summary',info.title),node('small',info.note));
            for(const l of info.links)links.append(link(l.label+' ↗',l.url));
            details.append(links);
            bar.append(details);
          }).catch(()=>{});
        }
      }
    }catch{if(ticket===version)status.textContent=t('unavailable');}
    finally{if(ticket===version){controller=null;go.disabled=false;reopen=false;searching=false;if(status.textContent&&!last?.r?.ok&&previousViewer===viewer&&previousViewer){
      // 1.1: a failed search leaves the editing state (endpoints only, map usable), never the previous route dimmed.
      if(previousViewer.invalidate){previousViewer.invalidate();syncViewerEnds();}else previousViewer.pending?.(status.textContent);}}}
  };
  const dispose=()=>{geoVersion++;viewer?.close();clear();closePicker();pageClock.stop();};
  // State kept across a language change: form, mode, the drawn response, the open view and expanded steps.
  dispose.snapshot=()=>({placeId:place.id,mode:mode.value,avoid:avoid.checked,timeMode,when:whenInput.value,input:input.value,origin,editedDestination,
    destEdited:destInput.value!==destination.name,dest:destInput.value,searching,viewing:!!viewer,
    result:last&&{...last,view:viewer&&viewIndex!=null?{index:viewIndex,mobileState:viewer.mobileState?.()}:null,
      sort:output.querySelector('.journey-result-header select')?.value||'',
      steps:viewer?[]:[...output.querySelectorAll('.journey-detail-source > details')].map(d=>d.open)},
    launch:!!viewer&&viewIndex==null&&!last});
  dispose.launch=()=>{if(viewer)return;hidePanel();const target=editedDestination||destination;const prompt=node('p',t('startPrompt'));prompt.className='journey-start-prompt';viewer=openViewer({point:target,region,lang,t,content:prompt,bindForm,runAgain,onPickPoint:pickPoint,onClose:()=>{viewer=null;}});};
  if(restore&&restore.placeId===place.id)applyRestore(restore);
  function applyRestore(s){
    const local=p=>p&&(p.id&&choices.find(c=>c.id===p.id))||p;
    if(s.mode!==mode.value&&mode.querySelector('[data-mode="'+s.mode+'"]')){mode.value=s.mode;for(const b of mode.children)b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode));tollOption.hidden=s.mode!=='car';}
    avoid.checked=!!s.avoid;timeBox.hidden=mode.value!=='transit';if(s.when)whenInput.value=s.when;setTimeMode(s.timeMode==='depart'?'depart':'now');
    origin=local(s.origin);input.value=origin?.name||s.input;
    if(s.destEdited){editedDestination=restoredDestination(s.editedDestination,choices,place.id);destInput.value=editedDestination?.name||s.dest;parking.hidden=!!editedDestination;}
    go.disabled=!input.value.trim()||!destInput.value.trim();addressSearch.disabled=true;syncActions();
    if(s.result){restoreSlot={...s.result,steps:s.result.steps,sort:s.result.sort,view:s.result.view};go.click();}
    else if(s.searching&&!go.disabled){reopen=s.viewing;go.click();}
    else if(s.launch)dispose.launch();
  }
  return dispose;
}
function formatDuration(seconds,t){const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
// Fukuoka transit: nearby JR / Nishitetsu stations as a hint only (no timetable or fare of theirs is used). It is
// not a route: no walking distance or time is given, only the straight line to the trip's start or end point.
// When the subway has no answer the card leads to Google Maps with the current start and end (built from this q,
// so a changed destination never keeps an old link) and to the operators' official sites.
const OFFICIAL=[['jrkyushu.co.jp',['JR 규슈 공식 안내','JR九州 公式サイト','JR Kyushu']],['nishitetsu.jp',['니시테쓰 시간표','西鉄 時刻表','Nishitetsu timetable']],
  ['subway.city.fukuoka.lg.jp',['후쿠오카시 지하철','福岡市地下鉄','Fukuoka City Subway']]];
function railBox(q,t){
  // Shown only when the subway has no answer. With a subway route the external links block carries a short note
  // and the Google link instead (no card above the steps).
  const box=node('section',null,'journey-rail-card journey-rail-primary');box.hidden=true;
  const ix={ko:0,ja:1,en:2}[q.lang]??2;
  const outLink=(text,href,cls)=>{const a=link(text+' ↗',href);a.className=cls;a.setAttribute('aria-label',text+' ('+t('newTab')+')');return a;};
  // Operator links remain available when either static index is unavailable.
  loadRail().catch(()=>({stations:[]})).then(data=>{
    const hint=railHint(data,q);let reading=false;
    box.append(node('strong',t('railOtherTitle'),'journey-rail-title'),node('p',t('railOtherLead'),'journey-rail-lead'));
    for(const [key,list,place] of [['railFromHead',hint?.from||[],q.origin],['railToHead',hint?.to||[],q.destination]]){
      if(!list.length)continue;
      const group=node('div',null,'journey-rail-group');group.append(node('small',t(key),'journey-rail-head'));
      for(const s of list){
        const p=railParts(s,q.lang),row=node('div',null,'journey-rail-station');reading||=q.lang==='ko'&&railReading(s);
        row.append(node('strong',p.station),node('span',p.operator+' · '+p.lines),
          node('span',(p.metres<=50?t('railAdjacent'):t('railStraight')).replace('{p}',place?.name||'').replace('{m}',p.metres+' m'),'journey-rail-distance'));
        group.append(row);
      }
      box.append(group);
    }
    const advice=node('div',null,'journey-rail-group');advice.hidden=true;
    box.append(advice);
    import('./fukuoka-connections.js?v=final1').then(async({fukuokaConnections})=>{
      let info=fukuokaConnections(q,data);
      if(q.origin.lat<33.56&&q.destination.lat<33.56){
        const guide=await import('./dazaifu.js?v=final1').then(m=>m.vanGuide(q)).catch(()=>null);
        info=guide||info;
      }
      if(!info)return;
      advice.append(node('strong',info.title),node('small',info.note));
      const list=node('div',null,'journey-rail-official');
      for(const l of info.links)list.append(outLink(l.label,l.url,'journey-rail-link'));
      advice.append(list);advice.hidden=false;
    }).catch(()=>{});
    const links=externalLinks(q),google=links.find(l=>l.url.startsWith('https://www.google.com/maps/'));
    if(google)box.append(outLink(t('railCta'),google.url,'journey-rail-cta'));
    if(google&&q.timeMode==='depart')box.append(node('small',t('externalNoTime'),'journey-rail-notime'));
    const official=node('div',null,'journey-rail-official');official.append(node('small',t('railOfficial')));
    for(const [host,names] of OFFICIAL){const l=links.find(l=>new URL(l.url).hostname.endsWith(host));if(l)official.append(outLink(names[ix],l.url,'journey-rail-link'));}
    if(official.children.length>1)box.append(official);
    box.append(node('small',t('railNoCalc')),node('small',t('railNotRoute')));
    if(reading)box.append(node('small',t('koReading')));
    box.append(node('small',t('railSource')),historicalPanel(q,t));box.hidden=false;
  }).catch(()=>{});
  return box;
}
function showResult(output,r,q,t){
  const notes=[q.mode==='car'?t('carNote'):null,q.mode==='bike'?t('bikeRouteNote'):null,q.mode!=='transit'?t('near'):null,r.provider==='fossgis'?t('directionNote'):null,
    r.timing==='average'?t('average'):null,
    r.provider==='navitime'?t('navitimeList'):null,r.provider==='navitime'?t('timetableCheck'):null,r.provider==='navitime'?t('busNotIncluded'):null,
    r.provider==='odsay'?'powered by www.ODsay.com':r.provider==='navitime'?'© NAVITIME JAPAN':null,
    null];
  if(r.provider==='fukuoka-subway'){
    // Warnings stay in view; the basis, scope and estimate notes go into one collapsible "sources and notes" section.
    const warn=node('div',null,'journey-subway-notes');
    for(const w of new Set((r.warnings||[]).map(w=>w.split(':')[0])))warn.append(node('small','⚠ '+t('warn_'+w)));
    if(r.walkFaster)warn.append(node('small','ⓘ '+t('walkFaster')));
    const shuttle=(r.legs||[]).find(l=>l.mode==='shuttle');
    if(r.legs.some(l=>l.gtfs))warn.append(node('small',t('nagisaBasis')));
    if(shuttle?.nextDay)warn.append(node('small','⚠ '+t('warn_shuttleNextDay')));
    if(warn.childNodes.length)output.append(warn);
    const more=node('details',null,'journey-sources');more.append(node('summary',t('sourcesTitle')));
    const body=node('div',null,'journey-subway-notes');
    // A trip between the two airport terminals is the shuttle alone: no subway notice applies.
    if(r.legs.some(l=>l.mode==='rail')){
      for(const key of ['subwayBasis','subwayNoLive','subwayScope','subwayExternal'])body.append(node('small',t(key)));
      body.append(node('small',t('day_'+r.dayType)+' · '+t('subwayTimetable')),node('small',t('subwayEstimate')));
    }
    if(shuttle)for(const key of ['shuttleBasis','shuttleEstimate',shuttle.interval?'shuttleInterval':null,'shuttleNoLine'])if(key)body.append(node('small',t(key)));
    more.append(body);output.append(more);
  }
  // 1.1: for bike routes the engine and data notes are behind one "ⓘ 경로 계산 및 이용 안내" button.
  if(notes.some(Boolean)&&q.mode==='bike'){const tip=infoTip({label:t('bikeRouteInfo'),text:t('bikeRouteInfo'),className:'journey-info-text',fill:p=>{for(const n of notes.filter(Boolean))p.append(node('p',n));}});const wrap=node('div',null,'journey-route-info');wrap.append(tip.button,tip.panel);output.append(wrap);}
  else if(notes.some(Boolean))output.append(node('small',notes.filter(Boolean).join(' · ')));

}

// This panel is deliberately outside the list of routable options. No historical
// stop index is fetched unless a visitor opens the disclosure.
function historicalPanel(q,t){
  const panel=node('details'),body=node('div',null,'journey-rail-group');
  panel.append(node('summary',t('busArchive')),body);
  panel.ontoggle=async()=>{
    if(!panel.open||body.childNodes.length)return;
    body.append(node('small',t('loading')));
    try{
      const data=await loadHistoricalStops(),result=historicalStops(data,q);
      body.replaceChildren(node('small',t('busArchiveScope')));
      for(const [key,stops] of [['railFromHead',result.from],['railToHead',result.to]]){
        body.append(node('strong',t(key)),node('span',stops.map(s=>s.name+' ('+s.metres+' m)').join(' · ')||'—'));
      }
      if(result.systems.length)body.append(node('small',t('busArchiveShared')+' · '+result.systems.join(' / ')));
      const credit=node('small');
      credit.append(link(data.source.label,data.source.url),' · ',link(data.source.licence,'https://creativecommons.org/licenses/by/4.0/'));
      body.append(credit);
    }catch{body.replaceChildren(node('small',t('unavailable')));}
  };
  return panel;
}
