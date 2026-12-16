(() => {
'use strict';
const I=window.MUSUBU_I18N,D=window.MUSUBU_DISCOVERY,X=window.MUSUBU_EXPLORE,M=window.MUSUBU_PHASE_THREE_MODEL,R=window.MUSUBU_REGION,t=(k,v)=>I.t(k,v),$=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls||'';if(text!==undefined)e.textContent=text;return e;};
const button=(key,fn)=>{const b=el('button','p3-button',t(key));b.type='button';b.dataset.i18n=key;b.onclick=fn;return b;};
const localized=(obj,key)=>obj.translations?.[I.lang]?.[key]||obj[key]||'';
const safeUrl=value=>{try{const u=new URL(value,location.href);return ['https:','http:'].includes(u.protocol)?u.href:null;}catch{return null;}};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
const festivalPreview=new URL(location.href).searchParams.get('festival_preview')==='1';
const festivals=()=>M.activeFestivals(window.MUSUBU_FESTIVALS,R.current,today(),festivalPreview);
const banners=()=>window.MUSUBU_TRAVEL_BANNERS.filter(f=>f.region===R.current&&f.is_active&&(window.MUSUBU_PLACE_SCOPE?.showBanner?.(f)??true)&&(!(f.end_date||f.start_date)||(f.end_date||f.start_date)>=today())).sort((a,b)=>a.display_order-b.display_order);
class Carousel {
 constructor(root,draw){
  this.root=root;this.draw=draw;this.items=[];this.index=0;this.pauses=new Set();
  this.motion=matchMedia('(prefers-reduced-motion: reduce)');
  this.body=el('div','p3-slide');this.controls=el('div','p3-carousel-controls');
  root.append(this.body,this.controls);
  new IntersectionObserver(entries=>this.hold('offscreen',!entries[0].isIntersecting)).observe(root);
  document.addEventListener('visibilitychange',()=>this.update());
  this.motion.addEventListener('change',()=>this.update());
  new MutationObserver(()=>this.hold('dialog',!!document.querySelector('dialog[open]')))
   .observe(document.body,{attributes:true,attributeFilter:['open'],subtree:true});
 }
 hold(key,on){on?this.pauses.add(key):this.pauses.delete(key);this.update();}
 advance(delta){this.move(delta);}
 update(){
  const running=(this.pages?this.pages():this.items.length)>=this.autoMinimum()&&!this.motion.matches&&!document.hidden&&!this.root.hidden&&!this.pauses.size;
  if(running){
   if(!this.timer)this.timer=setTimeout(()=>{this.timer=null;this.advance(1);},3000);
  }else{clearTimeout(this.timer);this.timer=null;}
 }
}
class RecommendationCarousel extends Carousel {
 constructor(root,draw){
  super(root,draw);
  this.viewport=el('div','ux-recommend-viewport');this.body.before(this.viewport);this.viewport.append(this.body);
  this.dots=el('div','ux-slide-dots');this.controls.append(this.dots);
  const header=el('div','ux-recommend-heading');root.prepend(header);header.append(root.querySelector('h2'));root.append(this.controls);
  this.viewport.tabIndex=0;this.viewport.setAttribute('role','group');
  this.viewport.setAttribute('aria-roledescription','carousel');
  window.MUSUBU_SWIPE.bind(this.body,delta=>this.advance(delta),{
   enabled:()=>this.canMove(),pause:on=>this.hold('touch',on)
  });
  root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')this.hold('hover',true);});
  root.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')this.hold('hover',false);});
  root.addEventListener('focusin',e=>this.hold('focus',e.target.matches(':focus-visible')));
  root.addEventListener('focusout',()=>queueMicrotask(()=>{
   const active=document.activeElement;
   this.hold('focus',root.contains(active)&&active.matches(':focus-visible'));
  }));
  root.addEventListener('pointerdown',()=>this.hold('focus',false));
  this.viewport.addEventListener('keydown',e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   this.viewport.focus({preventScroll:true});
   this.hold('focus',true);
   if(e.key==='Home'||e.key==='End')this.goPage(e.key==='Home'?0:this.pages()-1);else this.advance(e.key==='ArrowRight'?1:-1);
  });
  new ResizeObserver(()=>this.update()).observe(this.viewport);
  new MutationObserver(()=>this.update()).observe(root,{attributes:true,attributeFilter:['hidden']});
 }
 set(items){
  const key=p=>String(p.id||p.shop_id);
  const changed=this.items.map(key).join('|')!==items.map(key).join('|');
  this.source=items;if(changed)this.index=0;
  this.root.hidden=!items.length;this.paint();
 }
 // PHASE 07-A: a page is what one view shows (3 cards on a wide screen, 2 on a tablet, 1 on a phone) and the
 // home recommendation keeps at most three pages, so it never draws one dot per place. Festival banners keep
 // one banner per page and every banner (they are few and dated).
 perPage(){if(this.root.classList.contains('ux-travel-carousel'))return 1;return matchMedia('(min-width:900px)').matches?3:matchMedia('(min-width:601px)').matches?2:1;}
 maxPages(){return this.root.classList.contains('ux-travel-carousel')?Infinity:3;}
 cap(){const all=this.source||[];return all.slice(0,Math.min(all.length,this.perPage()*this.maxPages()));}
 pages(){return Math.ceil(this.items.length/this.perPage());}
 page(){return Math.min(this.pages()-1,Math.floor(this.index/this.perPage()));}
 // dir: +1/-1 when stepping (auto-rotation, arrows, swipe) so the last page wraps to the first; a dot moves straight to its page.
 goPage(target,dir=0){
  const n=this.items.length,size=this.perPage(),last=this.pages()-1;if(!n||last<1)return;
  target=((target%(last+1))+last+1)%(last+1);const to=target*size;if(to===this.index)return;
  const forward=(to-this.index+n)%n,backward=(this.index-to+n)%n;
  const step=dir>0?forward:dir<0?-backward:to>this.index?forward:-backward;
  this.move(step);this.index=to;this.update();
 }
 advance(delta){const d=delta>0?1:-1;this.goPage(this.page()+d,d);}
 autoMinimum(){return matchMedia('(max-width:600px)').matches||this.perPage()>1?2:3;}
 canMove(){return this.pages()>1&&!!this.viewport;}
 paint(){
  clearTimeout(this.transitionTimer);this.transitionTimer=null;
  this.items=this.cap();if(this.index>=this.items.length||this.index%this.perPage())this.index=0;
  this.body.style.transition='none';this.body.style.transform='translateX(0)';
  const ordered=this.items.map((_,i)=>this.items[(this.index+i)%this.items.length]);
  this.body.replaceChildren(...ordered.map(this.draw));
  if(this.root.classList.contains('ux-travel-carousel'))[...this.body.children].forEach((card,i)=>{if(i){card.setAttribute('aria-hidden','true');card.inert=true;}});
  this.root.dataset.itemCount=String(this.items.length);this.update();
 }

 update(){
  super.update();
  const movable=this.canMove();if(!movable){clearTimeout(this.timer);this.timer=null;}
  this.controls.hidden=!movable;
  this.viewport.setAttribute('aria-label',this.root.querySelector('h2').textContent);
  const pages=this.pages(),page=this.page();
  if(this.dots.children.length!==pages){this.dots.replaceChildren();for(let i=0;i<pages;i++){const dot=el('button','ux-slide-dot');dot.type='button';dot.onclick=()=>this.goPage(i);this.dots.append(dot);}}
  [...this.dots.children].forEach((dot,i)=>{dot.setAttribute('aria-label',t('p3Slide',{current:i+1,total:pages}));dot.setAttribute('aria-current',String(i===page));});
 }
 move(delta){
  if(!delta||!this.canMove())return;
  if(this.transitionTimer)this.paint();
  const next=(this.index+delta+this.items.length)%this.items.length;
  if(this.motion.matches){this.index=next;this.paint();return;}
  const count=Math.abs(delta);
  const step=this.body.children[0].getBoundingClientRect().width+(this.root.classList.contains('ux-travel-carousel')?0:12);
  const clones=[];
  for(let n=0;n<count;n++){
   const item=delta<0?this.items[(next+n)%this.items.length]:this.items[(this.index+n)%this.items.length];
   const clone=this.draw(item);clone.setAttribute('aria-hidden','true');clone.inert=true;clones.push(clone);
  }
  this.body.style.transition='none';
  if(delta<0){this.body.prepend(...clones);this.body.style.transform='translateX(-'+step*count+'px)';}else this.body.append(...clones);
  void this.body.offsetWidth;
  this.body.style.transition='transform 360ms ease';
  this.body.style.transform=delta<0?'translateX(0)':'translateX(-'+step*count+'px)';
  this.index=next;this.update();
  this.transitionTimer=setTimeout(()=>this.paint(),360);
 }

}
class TravelCarousel extends RecommendationCarousel {
 autoMinimum(){return 2;}
}
function travelDates(f){
 const range=[f.start_date,f.end_date].filter(Boolean).join(' ~ ');
 const provisional=f.start_date>today()||['planned','tentative'].includes(f.event_status);
 return range+(provisional?(I.lang==='ja'?'（予定）':' (예정)'):'');
}
function aiNotice(){return I.lang==='ja'?'AI生成によるイメージ画像です。実際の現地写真ではありません。':'AI 연출 이미지 · 실제 현장 사진이 아닙니다.';}
function travelCard(f){
 const ja=I.lang==='ja',card=el('article','ux-travel-card');card.dataset.bannerId=f.id;
 const img=el('img');img.src=f.banner_image_url||f.image_url;img.alt='';img.draggable=false;img.style.objectPosition=f.image_position||'center';img.onerror=()=>img.hidden=true;
 const copy=el('div','ux-travel-copy');
 const regionLabels={shinsegae:['대전','大田'],hanbit:['대전','大田'],yeonsan:['논산','論山'],nakasu:['후쿠오카','福岡'],ohori:['후쿠오카','福岡'],yufuin:['유후인','由布院']};
 const regionLabel=regionLabels[f.id]?.[ja?1:0]||window.MUSUBU_MAP_CONFIG.regions[f.region]?.[ja?'name_ja':'name_ko'];
 const tag=el('small','ux-travel-region',regionLabel);
 copy.append(el('h3','',ja?f.title_ja:f.title_ko));
 function bannerFact(shape,cls,value){const row=el('p',cls);row.append(window.MUSUBU_PHASE_ONE.icon(shape),el('span','',value));copy.append(row);}
 if(f.start_date)bannerFact('calendar','ux-travel-date',travelDates(f).replaceAll('-', '.'));

 const trigger=el('button','travel-detail-trigger');
 trigger.type='button';trigger.setAttribute('aria-label',ja?f.title_ja:f.title_ko);
 trigger.onclick=()=>openFestival(f);
 card.append(img,tag,copy,trigger);return card;
}
let festivalDialog,openedFestival;
function closeFestival(){festivalDialog?.close();openedFestival=null;}
function openFestival(f){
 if(!festivalDialog){festivalDialog=el('dialog','festival-dialog');festivalDialog.setAttribute('aria-labelledby','festivalDialogTitle');document.body.append(festivalDialog);festivalDialog.addEventListener('click',e=>{if(e.target===festivalDialog)closeFestival();});festivalDialog.addEventListener('close',()=>openedFestival=null);}
 openedFestival=f;festivalDialog.replaceChildren();const close=button('festivalClose',closeFestival);close.classList.add('festival-close');const h=el('h2','',localized(f,'name'));if(f.content_type)h.textContent=I.lang==='ja'?f.title_ja:f.title_ko;h.id='festivalDialogTitle';festivalDialog.append(close,h);
 festivalDialog.classList.toggle('travel-detail',!!f.content_type);
 if(f.content_type){
  const ja=I.lang==='ja',event=f.content_type==='event';
  const image=el('img','festival-detail-image');image.src=f.detail_image_url||f.image_url;image.alt='';
  const info=el('section','festival-info');
  close.removeAttribute('data-i18n');close.setAttribute('aria-label',t('festivalClose'));close.replaceChildren(window.MUSUBU_PHASE_ONE.icon('close'));
  info.append(h,el('span','festival-subtitle',event?(ja?f.category_ja:f.category_ko):(ja?'旅のコンセプト':'여행 콘셉트')));
  function fact(shape,label,value){
   if(!value)return;
   const row=el('div','festival-fact'),valueBox=el('div');
   valueBox.append(el('strong','',label),el('div','',value));
   row.append(window.MUSUBU_PHASE_ONE.icon(shape),valueBox);info.append(row);
  }
  if(event){
   if(f.start_date)fact('calendar',ja?'開催期間':'행사 일정',[travelDates(f),ja?f.hours_ja:f.hours_ko].filter(Boolean).join('\n'));
   fact('pin',ja?'会場':'행사 장소',[ja?f.venue_ja:f.venue_ko,ja?f.address_ja:f.address_ko].filter(Boolean).join('\n'));
  }
  const description=event?(ja?f.description_ja:f.description_ko):(ja?'冬の旅をテーマにしたイメージです。実際の開催情報ではありません。':'겨울 여행을 주제로 한 예시 콘텐츠입니다. 실제 행사 일정은 없습니다.');
  if(description)info.append(el('p','',description));
  if(f.image_is_ai)info.append(el('small','',aiNotice()));
  const note=ja?f.note_ja:f.note_ko;
  if(note)info.append(el('p','festival-event-note',note));
  if(f.official_url){
   const link=el('a','festival-official');
   link.href=f.official_url;
   link.target='_blank';
   link.rel='noopener noreferrer';
   const symbol=document.createElementNS('http://www.w3.org/2000/svg','svg');
   symbol.setAttribute('viewBox','0 0 24 24');
   symbol.setAttribute('aria-hidden','true');
   symbol.innerHTML='<path d="M14 3h7v7m0-7L10 14m0-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>';
   link.append(symbol,ja?f.link_ja:f.link_ko);
   info.append(link);
  }
  const media=el('div','festival-media');
  media.append(image);
  festivalDialog.append(media,info);
 }else{
 if(f.demo||festivalPreview)festivalDialog.append(el('p','festival-test-note',t(f.demo?'festivalDemoNote':'festivalPreviewNote')));
 festivalDialog.append(el('p','',festivalDates(f)),el('p','',localized(f,'schedule')),el('p','',localized(f,'location')),el('p','',localized(f,'description')),el('small','',t('festivalOperatorNote')));
 }
 if(!festivalDialog.open)festivalDialog.showModal();
}
function festivalDates(f){return f.start_date&&f.end_date?f.start_date+' ~ '+f.end_date:t('festivalDatePending');}
function festivalCard(f){
 if(f.promo){const card=el('article','ux-promo');const img=el('img');img.src=f.image_url;img.alt='';img.onerror=()=>img.hidden=true;const copy=el('div');copy.append(el('small','',t('uxTravelIntro')),el('h3','',localized(f,'name')),el('p','',localized(f,'description')));card.append(img,copy);return card;}
 const card=el('article','p3-festival-card');card.dataset.festivalId=f.id;
 const surface=el('div','festival-surface');
 if(f.image_url&&safeUrl(f.image_url)){const im=el('img','festival-art');im.src=f.image_url;im.alt='';im.onerror=()=>im.hidden=true;surface.append(im);}
 const copy=el('div','festival-copy');copy.append(el('small','festival-kicker',t(f.demo?'festivalDemoLabel':festivalPreview?'festivalPreviewLabel':'p3Festival')),el('h3','',localized(f,'name')),el('p','festival-dates',festivalDates(f)));
 if(f.schedule)copy.append(el('p','festival-schedule',localized(f,'schedule')));
 copy.append(el('p','festival-description',localized(f,'description')));
 const url=f.url?safeUrl(f.url):null,cta=el(url?'a':'button','festival-cta',(localized(f,'button_text')||t('p3FestivalDetail'))+' ›');
 if(url){cta.href=url;cta.target='_blank';cta.rel='noopener noreferrer';}else{cta.type='button';cta.onclick=()=>openFestival(f);}
 if(f.start_date>today()&&!f.demo)copy.prepend(el('small','ux-upcoming',t('uxUpcoming')));copy.append(cta);if(f.image_reference)copy.append(el('small','festival-image-note',t('festivalImageNote')));surface.append(copy);card.append(surface);return card;
}
document.addEventListener('musubu:languagechange',()=>{if(openedFestival)openFestival(openedFestival);});
document.addEventListener('musubu:regionchange',closeFestival);
let search,searchRegion,resultBox,resultTitle,resultCards,preview,festival,searchRoot,previewRoot,festivalRoot;
function textFor(p){const v=p.shop_id?I.shopView(p):X.view(p),key=({history:'phaseHistory',nature:'phaseNature',walk:'phaseWalk',local:'phaseExperience',meal:'phaseMeal',dessert:'phaseDessert',gift:'phaseGift',stay:'phaseStay'})[D.group(p)];const categoryWords=[...['ko','ja','en'].flatMap(l=>[window.MUSUBU_LOCALES[l]?.[key],window.MUSUBU_LOCALES[l]?.['mapCategory_'+p.category]]),...(window.MUSUBU_PLACE_TYPE?.categoryWords?.(p)||[])];return [p.name,v.name,window.MUSUBU_SHOP_NAMES_JA?.[p.shop_id],...Object.values(p.translations||{}).map(v=>v.name),...Object.values(window.MUSUBU_CONTENT_LOCALES?.[p.name]||{}).map(v=>v.name),p.region,window.MUSUBU_MAP_CONFIG.regions[p.region]?.name_ko,window.MUSUBU_MAP_CONFIG.regions[p.region]?.name_ja,...categoryWords].join(' ');}
function openResult(p){if(p.region!==R.current)R.setRegion(p.region);D.open(p);}
document.addEventListener('musubu:places-loaded',searchRender);
function searchRender(){if(!search)return;document.querySelector('.p3-search-clear').hidden=!search.value;resultBox.hidden=!search.value.trim();if(resultBox.hidden)return;const list=D.allPlaces().filter(p=>p.region===R.current),found=M.search(list,search.value,textFor);resultCards.replaceChildren();for(const p of found){const card=D.createCard(p);card.querySelector('.discovery-open').onclick=()=>openResult(p);resultCards.append(card);}const fs=festivals();const matches=M.search(fs,search.value,f=>[f.name,localized(f,'name'),f.region,...Object.values(f.translations||{}).map(v=>v.name),window.MUSUBU_MAP_CONFIG.regions[f.region]?.name_ko,window.MUSUBU_MAP_CONFIG.regions[f.region]?.name_ja].join(' '));matches.forEach(f=>resultCards.append(festivalCard(f)));resultTitle.textContent=t('p3Results',{count:found.length+matches.length});if(!found.length&&!matches.length)resultCards.append(el('p','notice',t('discoverEmpty')));}
function update(){if(!search)return;I.apply(searchRoot);search.placeholder=t('p3SearchHint');search.setAttribute('aria-label',t('p3Search'));searchRegion.setAttribute('aria-label',t('p3SearchRegion'));[...searchRegion.options].forEach(o=>o.textContent=o.value==='all'?t('p3AllRegions'):(I.lang==='ja'?window.MUSUBU_MAP_CONFIG.regions[o.value].name_ja:window.MUSUBU_MAP_CONFIG.regions[o.value].name_ko));const view=document.body.dataset.browseView||'home';previewRoot.querySelector('h2').textContent=t(view==='discover'?'uxRecommendShops':'uxRecommend');preview.set(D.ranked(view==='discover'));if(view==='home')document.querySelector('.phase-navigation').after(previewRoot);else document.querySelector('footer').before(previewRoot);previewRoot.hidden=['coupon','review','bookmarks'].includes(view)||X.picking;previewRoot.querySelector('.ux-recommend-empty').hidden=preview.items.length>0;previewRoot.querySelector('.ux-recommend-empty').textContent=t('uxRecommendEmpty');festivalRoot.querySelector('h2').textContent=I.lang==='ja'?'地域のイベント・旅案内':'지역 행사·여행 안내';festival.set(banners());searchRender();}
document.addEventListener('DOMContentLoaded',()=>{
 const nav=document.querySelector('.phase-navigation');searchRoot=el('section','p3-search');searchRoot.setAttribute('role','search');const row=el('div','p3-search-row');search=el('input');search.type='search';search.maxLength=120;searchRegion=el('select');for(const value of [R.current,...Object.keys(window.MUSUBU_MAP_CONFIG.regions).filter(k=>k!==R.current),'all']){const option=el('option');option.value=value;searchRegion.append(option);}const clear=button('p3Clear',()=>{search.value='';searchRender();search.focus();});clear.classList.add('p3-search-clear');clear.hidden=true;row.append(search,clear);resultBox=el('section','p3-results');resultBox.hidden=true;resultTitle=el('h2');resultTitle.setAttribute('role','status');resultCards=el('div','discovery-cards');resultBox.append(resultTitle,resultCards);searchRoot.append(row,resultBox);nav.before(searchRoot);
 festivalRoot=el('section','p3-festival ux-travel-carousel');festivalRoot.append(el('h2'));festivalRoot.hidden=true;searchRoot.after(festivalRoot);festival=new TravelCarousel(festivalRoot,travelCard);
 previewRoot=el('section','p3-preview');previewRoot.append(el('h2'));nav.after(previewRoot);preview=new RecommendationCarousel(previewRoot,p=>{const card=D.createCard(p,false,{favorite:false});card.classList.add('ux-recommend-card');return card;});const empty=el('p','notice ux-recommend-empty');empty.dataset.i18n='uxRecommendEmpty';previewRoot.append(empty);
 search.addEventListener('input',searchRender);searchRegion.onchange=searchRender;window.addEventListener('resize',()=>preview.paint());
 const suggest=button('p3Suggest',()=>{$('registerPlaces').click();$('storyMap').scrollIntoView({block:'center'});});suggest.id='p3Suggest';$('discovery').append(suggest);
 for(const category of M.businessCategories){const option=el('option');option.value=category;option.dataset.i18n='mapCategory_'+category;$('placeCategory').append(option);}const help=el('p','notice');help.dataset.i18n='p3SuggestNote';$('placeCategory').after(help);I.apply($('recommendForm'));
 const sourceUpdate=()=>{suggest.hidden=D.source!=='shops';};document.addEventListener('musubu:discovery-source',sourceUpdate);sourceUpdate();update();
});
for(const event of ['musubu:discovery-rendered','musubu:languagechange','musubu:locationchange','musubu:browse-view'])document.addEventListener(event,update);
document.addEventListener('musubu:regionchange',()=>{if(searchRegion)searchRegion.value=R.current;update();});
document.addEventListener('musubu:picking',e=>{if(previewRoot)previewRoot.hidden=e.detail.picking||!preview.items.length||document.body.dataset.browseView==='bookmarks';});
// Course map is scoped to an existing attraction detail; no invented geometry.
let routeMap,routeSection;
function renderRoute(p){routeMap?.remove();routeMap=null;routeSection?.remove();routeSection=null;const config=window.MUSUBU_ROUTES[p.id]||window.MUSUBU_ROUTES[p.story_key]||{},points=M.routePoints(p.route_points||config.points);if(!points||M.business(p))return;
 routeSection=el('section','p3-route');const heading=el('h3','',localized(config,'name')||t('p3Route')),canvas=el('div','p3-route-map');canvas.setAttribute('role','region');canvas.setAttribute('aria-label',heading.textContent);routeSection.append(heading,canvas);const info=el('dl','p3-route-info');for(const [key,value] of [['p3Distance',p.distance_m||config.distance_m],['p3Duration',p.duration_minutes||config.duration_minutes],['p3Difficulty',config.difficulty]]){if(!value)continue;const group=el('div');group.append(el('dt','',t(key)),el('dd','',key==='p3Distance'?(Number(value)/1000).toFixed(1)+' km':key==='p3Duration'?t('p3Minutes',{minutes:value}):t({easy:'p3Easy',moderate:'p3Moderate',hard:'p3Hard'}[value]||'p3Difficulty')));info.append(group);}routeSection.append(info);if(config.source_url&&safeUrl(config.source_url)){const a=el('a','',t('p3Source'));a.href=safeUrl(config.source_url);a.target='_blank';a.rel='noopener noreferrer';routeSection.append(a);}$('placeDialog').querySelector('.p2-detail').append(routeSection);
 requestAnimationFrame(()=>{if(!routeSection?.isConnected||!window.L)return;routeMap=L.map(canvas,{scrollWheelZoom:false});const C=window.MUSUBU_MAP_CONFIG;L.tileLayer(C.tileUrl,{attribution:C.attribution,maxZoom:C.maxZoom}).addTo(routeMap);const line=L.polyline(points,{color:'#1c7155',weight:5}).addTo(routeMap);for(const [i,point] of points.entries()){if(i!==0&&i!==points.length-1)continue;L.circleMarker(point,{radius:7,color:i===0?'#1c7155':'#b87925',fillOpacity:1}).bindTooltip(t(i===0?'p3Start':'p3End')).addTo(routeMap);}for(const [i,w] of (config.waypoints||[]).entries()){if(M.routePoints([w.point,w.point]))L.circleMarker(w.point,{radius:5,color:'#527cba'}).bindTooltip(localized(w,'name')||t('p3Waypoint',{number:i+1})).addTo(routeMap);}routeMap.fitBounds(line.getBounds(),{padding:[18,18]});});
}
document.addEventListener('musubu:place-detail',e=>queueMicrotask(()=>renderRoute(e.detail.place)));
$('placeDialog').addEventListener('close',()=>{routeMap?.remove();routeMap=null;routeSection?.remove();routeSection=null;});
})();

