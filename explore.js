(() => {
'use strict';
const I=window.MUSUBU_I18N, t=(k,v)=>I.t(k,v), $=id=>document.getElementById(id), C=window.MUSUBU_MAP_CONFIG;
const text=(id,key,vars)=>I.message($(id),key,vars);
let visitor, liked=new Set();
try { visitor=localStorage.getItem('musubu.visitor'); if(!/^[0-9a-f-]{36}$/i.test(visitor||'')) {visitor=crypto.randomUUID();localStorage.setItem('musubu.visitor',visitor);} liked=new Set(JSON.parse(localStorage.getItem('musubu.likes')||'[]')); } catch {visitor=crypto.randomUUID();}
const projectUrl='https://fzynbjgkictmlmuxfldl.supabase.co';
const publishableKey='sb_publishable_x08dJFDQ_zuP0IKJ83jFYg_1so-HCCN';
const makeClient=auth=>window.supabase?.createClient(projectUrl,publishableKey,{
 auth,global:{headers:{'x-musubu-visitor':visitor}}
});
const db=makeClient({persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'musubu-map'});
function makeAccountClient(){
 return makeClient({persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'musubu-account-v1'});
}
async function readAuthSettings(){
 const result=await fetch(projectUrl+'/auth/v1/settings',{headers:{apikey:publishableKey}});
 if(!result.ok)throw new Error('Authentication settings unavailable');
 return result.json();
}
let categoryFilter=()=>true, browseRenderer=null, formStarted=false;
let places=[], counts=new Map(),selected=null,map=null,markers=null,picking=false,point=null,formRegion=null,sending=false,liking=false,loadVersion=0,submissionId=null,draftMarker=null,pointAddress='',deleting=false,addressRequest=null,addressVersion=0,addressEdited=false,pointOriginal='',addressPartial=false;
const region=()=>window.MUSUBU_REGION.current;
const currentRegion=()=>C.regions[region()];
const view=p=>{const v={...p,...(p.translations?.[I.lang]||{}),...(p.wiki||{}),...(window.MUSUBU_PLACE_SCOPE?.edited?.(p,I.lang)||{})};if(I.lang==='en'&&p.story_key&&!p.wiki){const key={donam:'donam',tapjeong:'tapjeong',ohori:'ohori',yufuin:'yufuin'}[p.story_key];const r=window.MUSUBU_REGION_LOCALES.en;v.name=r[key+'Title']||t(key+'Title');v.reason=r[key+'Text']||t(key+'Text');}const extra=window.MUSUBU_CONTENT_LOCALES?.[p.name]?.[I.lang];if(extra&&!p.wiki)Object.assign(v,extra);const a=window.MUSUBU_ADDRESS.format(v.address_original||v.address,I.lang);v.address=a.address;v.addressPartial=a.partial;v.address_original=v.address_original||a.original;return v;};
const explorer=document.createElement('div');explorer.id='explorer';
explorer.innerHTML=`<div class="explore-heading"><span class="tag">MUSUBU · LOCAL STORIES</span><h2 data-i18n="mapTitle"></h2><p data-i18n="mapIntro"></p></div>
<div class="explore-tabs" role="group"><button id="browsePlaces" type="button" data-i18n="browsePlaces" aria-pressed="true"></button><button id="registerPlaces" type="button" data-i18n="registerPlaces" aria-pressed="false"></button></div><div class="map-legend"><span data-i18n="mapOfficial"></span><span data-i18n="mapResident"></span><span data-i18n="mapWalk"></span></div>
<div class="map-toolbar" hidden><button type="button" class="recommend" id="recommendPlace" data-i18n="mapRecommend"></button><button type="button" id="mapHome" data-i18n="mapFit"></button></div>
<div class="map-pick" id="mapPick" hidden><p data-i18n="mapPick"></p><div class="map-pick-actions"><button type="button" id="pickCenter" data-i18n="mapChooseCenter"></button><button type="button" id="continuePick" disabled data-i18n="mapContinue"></button><button type="button" id="cancelPick" data-i18n="mapCancel"></button></div><p id="selectedAddress" role="status"></p></div>
<div class="map-wrap"><div id="storyMap" class="map-canvas" role="region" tabindex="0" data-i18n-aria="mapStory"><span class="map-center" aria-hidden="true">＋</span></div></div>
<p id="mapTileStatus" class="map-status" role="status"></p><p id="mapStatus" class="map-status" role="status"></p>
<section class="map-preview" id="mapPreview" tabindex="-1" aria-labelledby="previewTitle" hidden><button type="button" class="preview-close" id="closePreview" data-i18n-aria="mapClose">✕</button><span class="tag" id="previewKind"></span><h3 id="previewTitle"></h3><p id="previewReason"></p><p id="previewLikes"></p><div class="preview-actions"><button type="button" id="listenPlace" data-i18n="mapListen"></button><button type="button" id="openPlace" data-i18n="mapDetails"></button></div><small class="preview-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors</small></section>
<details class="map-list" open><summary data-i18n="mapList"></summary><div id="browseFilters"><label for="placeSort" data-i18n="sortLabel"></label><select id="placeSort"><option value="popular" data-i18n="sortPopular"></option><option value="latest" data-i18n="sortLatest"></option></select></div><div class="map-list-items" id="placeList"></div></details><button type="button" class="text-button" id="refreshPlaces" data-i18n="mapRefresh"></button>`;
function mount(){ $(region()==='nonsan'?'story':'fukuoka-story').append(explorer); }
mount();I.apply(explorer);
function rememberLike(id){liked.add(id);try{localStorage.setItem('musubu.likes',JSON.stringify([...liked]));}catch{}}
function kindLabel(p){return p.is_example?t('mapExample'):t(p.kind==='official'?'mapOfficial':p.kind==='walk'?'mapWalk':'mapResident');}
function shownPlaces(){return places.filter(p=>p.region===region()&&(picking||categoryFilter(p))).sort((a,b)=>$('placeSort').value==='latest'?new Date(b.created_at)-new Date(a.created_at):(counts.get(b.id)||0)-(counts.get(a.id)||0)||a.name.localeCompare(b.name));}
$('placeSort').onchange=draw;
function pin(p){const palette={blue:'#2974bb',green:'#18835d',orange:'#d18423',pink:'#cc477b',purple:'#7952b3',red:'#c54848'};const color=palette[p.wiki?.pin_color||p.pin_color]||palette[p.kind==='official'?'blue':p.kind==='walk'?'orange':'green'];return L.divIcon({className:'map-pin '+p.kind,html:'<span style="background:'+color+'"><b></b></span>',iconSize:[36,36],iconAnchor:[18,36]});}
function draw(){
 document.querySelectorAll('.leaflet-control-zoom-in,.leaflet-control-zoom-out').forEach(el=>{const label=t(el.classList.contains('leaflet-control-zoom-in')?'mapZoomIn':'mapZoomOut');el.title=label;el.setAttribute('aria-label',label);});
 if(markers)markers.clearLayers(); $('placeList').replaceChildren();
 shownPlaces().forEach(p=>{
  const v=view(p), b=document.createElement('button');b.type='button';b.dataset.placeId=p.id;
  const label=document.createElement('span'), title=document.createElement('strong'), sub=document.createElement('small');title.textContent=v.name;sub.textContent=kindLabel(p);label.append(title,sub);b.append(label);
  const heart=document.createElement('span');heart.textContent='❤️ '+(counts.get(p.id)??'—');b.append(heart);b.onclick=()=>choose(p,true);$('placeList').append(b);
  if(map&&(!browseRenderer||picking)){const marker=L.marker([p.latitude,p.longitude],{icon:pin(p),title:v.name+' · '+categoryName(p),alt:v.name});marker.on('click',()=>{if(picking)pick({lat:p.latitude,lng:p.longitude});else choose(p);});marker.addTo(markers);}
 });
 if(browseRenderer)browseRenderer(picking);
 document.dispatchEvent(new Event('musubu:place-list-rendered'));
 if(!shownPlaces().length){const p=document.createElement('p');p.textContent=t('mapNoPlaces');$('placeList').append(p);}
}
function preview(){
 if(!selected)return; const v=view(selected);
 $('previewKind').textContent=kindLabel(selected);$('previewTitle').textContent=v.name;$('previewReason').textContent=v.reason;
 $('previewLikes').textContent=counts.has(selected.id)?t('mapLikes',{count:counts.get(selected.id)}):t('mapLikesLoading');
 $('listenPlace').hidden=!selected.story_key;
}
function choose(p,pan=false){
 selected=p;I.clear($('likeStatus'));preview();$('mapPreview').hidden=false;
 if(pan&&map)map.setView([p.latitude,p.longitude],Math.max(map.getZoom(),14));
 $('mapPreview').focus({preventScroll:true});
 document.dispatchEvent(new CustomEvent('musubu:map-selection',{detail:{place:p}}));
}
function likeButton(){if(window.MUSUBU_COMMUNITY){window.MUSUBU_COMMUNITY.renderVotes();return;}if(!selected)return;const count=counts.get(selected.id)??'—';text('detailLike',liked.has(selected.id)?'mapLiked':'mapLike',{count});$('detailLike').disabled=liking||!db;}
function detail(){
 if(!selected)return;const p=selected,v=view(p);$('placeDetailTitle').textContent=v.name;$('placeDetailMeta').textContent=kindLabel(p)+' · '+categoryName(p)+' · '+(v.address||t('mapAddressUnknown'));
 document.querySelectorAll('#officialStories .destination-story').forEach(a=>a.hidden=a.id!=='story-'+p.story_key);
 $('officialStories').hidden=!p.story_key;$('communityStory').hidden=!!p.story_key;
 $('communityReason').textContent=v.reason;$('communityReason').lang=p.language;
 $('communityTip').textContent=v.tip||t('mapNoTip');$('placeExample').hidden=!p.is_example;likeButton();
 document.dispatchEvent(new CustomEvent('musubu:place-detail',{detail:{place:p}}));
}
function openDetail(){if(!selected)return;$('deletePlaceForm').reset();I.clear($('deleteStatus'));$('sendDelete').disabled=false;document.querySelector('.delete-request').open=false;detail();$('mapPreview').hidden=true;$('placeDialog').showModal();document.body.classList.add('modal-open');$('placeDialog').querySelector('.place-scroll').scrollTop=0;}
function closeDetail(){document.querySelectorAll('#placeDialog audio').forEach(a=>a.pause());document.body.classList.remove('modal-open');}
$('placeDialog').addEventListener('close',closeDetail);
document.querySelector('[data-close-place]').onclick=()=>$('placeDialog').close();
$('openPlace').onclick=openDetail;$('listenPlace').onclick=openDetail;
$('closePreview').onclick=()=>{$('mapPreview').hidden=true;};
$('placeToShops').onclick=()=>{
 $('placeDialog').close();const target=$(region()==='nonsan'?'shops':'fukuoka-shops');
 if(selected){const heading=target.querySelector(':scope > h2');if(heading){I.message(heading,'mapNearby',{name:view(selected).name});delete heading.dataset.regionText;}}
 window.MUSUBU_SCREENS.go('shops');
};
async function loadCounts(){if(!db)return;const {data,error}=await db.rpc('place_reaction_counts');if(error)throw error;counts=new Map(places.map(p=>[p.id,0]));(data||[]).forEach(r=>counts.set(r.place_id,Number(r.likes)));draw();preview();likeButton();}
// Optional static photo package for the six approved Nonsan attractions.
const nonsanPhotoSlugs = Object.freeze({
 '312e55ba-196c-4bc1-ad86-5f5bc5328cf3':'gwanchoksa',
 'd6d73807-2a85-43d4-b148-72ad484f0d36':'gaetaesa',
 'ff718453-06a2-494b-930c-23d4b6a68e6a':'gyeonhwon-tomb',
 'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58':'ssanggyesa',
 '2887ef08-b1a8-4ac4-94fc-c4e742d22337':'sunshine-land',
 'eabd6699-3528-42f6-865a-fb583cab7a2e':'onbit-forest'
});
const licensedNonsanPhotoManifest = {"d6d73807-2a85-43d4-b148-72ad484f0d36":{"photos":["assets/nonsan-photos/final-gaetaesa-f0630c16.jpg","assets/nonsan-photos/final-gaetaesa-402a7e34.jpg","assets/nonsan-photos/gaetaesa-1.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes.","desktopHero":"assets/nonsan-photos/final-gaetaesa-402a7e34.jpg"},"312e55ba-196c-4bc1-ad86-5f5bc5328cf3":{"photos":["assets/nonsan-photos/final-gwanchoksa-10001555.jpg","assets/nonsan-photos/final-gwanchoksa-10001564.jpg","assets/nonsan-photos/gwanchoksa-2.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes."},"ff718453-06a2-494b-930c-23d4b6a68e6a":{"photos":["assets/nonsan-photos/gyeonhwon-tomb-1.jpg","assets/nonsan-photos/final-gyeonhwon-82680345.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes."},"eabd6699-3528-42f6-865a-fb583cab7a2e":{"photos":["assets/nonsan-photos/onbit-forest-1.jpg","assets/nonsan-photos/onbit-forest-2.jpg","assets/nonsan-photos/onbit-forest-3.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes."},"ae611a9c-ec22-4fd6-8d3d-5e89fe473b58":{"photos":["assets/nonsan-photos/final-ssanggyesa-c4a8dac5.jpg","assets/nonsan-photos/ssanggyesa-1.jpg","assets/nonsan-photos/ssanggyesa-3.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes."},"2887ef08-b1a8-4ac4-94fc-c4e742d22337":{"photos":["assets/nonsan-photos/final-sunshine-235074.jpg","assets/nonsan-photos/final-sunshine-235071.jpg","assets/nonsan-photos/final-sunshine-235073.jpg"],"source":"See photo-credits.json for individual source, creator, license and changes."},"story:donam":{"photos":["assets/nonsan-photos/final-donam-226596.jpg","assets/nonsan-photos/final-donam-226595.jpg","assets/donam-seowon.jpg"],"card":"assets/nonsan-photos/final-donam-226595.jpg","source":"See photo-credits.json for individual source, creator, license and changes."}};
async function attachNonsanPhotos(rows){
 for(const p of rows){
  if(p.region!=='nonsan'||p.kind!=='official')continue;
  const entry=licensedNonsanPhotoManifest[p.id]||licensedNonsanPhotoManifest['story:'+p.story_key];
  if(entry){p.image_url=entry.card||entry.photos[0];p.photos=entry.photos.slice();p.desktopHero=entry.desktopHero||null;p.photo_url=null;}
  else if(p.story_key==='donam'||p.story_key==='tapjeong'){
   const path=p.story_key==='donam'?'assets/donam-seowon.jpg':'assets/tapjeongho.jpg';
   p.image_url=path;p.photos=[path];p.photo_url=null;
  }
 }
}
const licensedFukuokaPhotos={"ohori":["assets/fukuoka-photos/ohp-19.webp","assets/fukuoka-photos/ohl-09.webp","assets/fukuoka-photos/ohlk-11.webp"],"yufuin":["assets/fukuoka-photos/yt-09.webp","assets/fukuoka-photos/yk-06.webp","assets/fukuoka-photos/yt-02.webp"]};
const fukuokaExamplePhotos=[{"name":"오호리공원의 조용한 벤치","lat":33.5889,"lng":130.3755,"photo":"assets/fukuoka-photos/ohlk-14.webp","labels":{"ko":"참고 이미지 · 오호리공원의 일반 풍경이며 이 가상 추천 장소의 실제 위치를 보여주지 않습니다.","ja":"参考写真｜大濠公園の風景です。この架空のおすすめスポットの位置を示すものではありません。","en":"Reference photo of Ohori Park, not the actual location of this fictional recommendation."}},{"name":"학생 추천 산책 쉼터","lat":33.5847,"lng":130.3802,"photo":"assets/fukuoka-photos/ohl-11.webp","labels":{"ko":"참고 이미지 · 오호리공원의 일반 풍경이며 이 가상 추천 장소의 실제 위치를 보여주지 않습니다.","ja":"参考写真｜大濠公園の風景です。この架空のおすすめスポットの位置を示すものではありません。","en":"Reference photo of Ohori Park, not the actual location of this fictional recommendation."}}];
function attachFukuokaPhotos(rows){
 for(const p of rows){if(p.region!=='fukuoka')continue;
  const official=p.kind==='official'&&licensedFukuokaPhotos[p.story_key];
  if(official){p.image_url=official[0];p.photos=official.slice();p.photo_url=null;continue;}
  if(p.kind!=='resident'||!p.is_example||p.image_url)continue;
  const entry=fukuokaExamplePhotos.find(x=>x.name===p.name&&Math.abs(Number(p.latitude)-x.lat)<0.00001&&Math.abs(Number(p.longitude)-x.lng)<0.00001);
  if(entry){p.image_url=entry.photo;p.photos=[entry.photo];p.photo_url=null;p.photoReference=entry.labels;}
 }
}
// The launch category and the local suggestion are hints. Only a selection
// made by the person filling out this form changes the submitted value.
const categoryChoice=$('placeCategory'),suggestion=document.createElement('button');
// 기타: the person names the category. Kept in the first wiki row of the new place (details.label).
let labelField=null;
function mountLabel(){
 const T=window.MUSUBU_PLACE_TYPE;if(!T?.labelField)return;
 if(!labelField){labelField=T.labelField('placeCategoryLabel',categoryChoice,'');suggestion.after(labelField);}
 labelField.relabel();labelField.sync();
}
const categoryName=p=>window.MUSUBU_PLACE_TYPE?.customCategory(p)||t('mapCategory_'+p.category);
const localized=(ko,ja,en)=>I.lang==='ja'?ja:I.lang==='en'?en:ko;
suggestion.type='button';suggestion.hidden=true;categoryChoice.after(suggestion);
function recommendCategory(){
 const text=$('placeName').value+' '+$('placeReason').value;
 const value=[
  ['stay',/호텔|숙소|ホテル|旅館|\bhotel\b/i],['dessert',/카페|커피|カフェ|café|coffee/i],
  ['meal',/식당|맛집|レストラン|食堂|restaurant/i],['gift',/기념품|お土産|souvenir/i],
  ['walk',/산책|散歩|trail/i],['photo',/포토|撮影|photo/i],['scenery',/전망|景色|viewpoint/i]
 ].find(([,rule])=>rule.test(text))?.[0];
 suggestion.hidden=!value||value===categoryChoice.value||![...categoryChoice.options].some(o=>o.value===value);
 if(!suggestion.hidden){
  suggestion.textContent=localized('추천 적용 · ','候補を適用 · ','Use suggestion · ')+t('mapCategory_'+value);
  suggestion.onclick=()=>{categoryChoice.value=value;categoryChoice.dispatchEvent(new Event('change'));};
 }
}
for(const control of [$('placeName'),$('placeReason'),categoryChoice])control.addEventListener('input',recommendCategory);
categoryChoice.addEventListener('change',()=>{categoryChoice.dataset.manual='yes';recommendCategory();});
$('recommendForm').addEventListener('reset',()=>{delete categoryChoice.dataset.manual;suggestion.hidden=true;setTimeout(()=>labelField?.sync(),0);});
document.addEventListener('musubu:languagechange',recommendCategory);
document.addEventListener('musubu:languagechange',mountLabel);

// Off until the proposed narrowly scoped RPC and read grant are approved.
const editCategories=C.categoryEditing===true;
const directoryEnabled=C.approvedShopDirectory===true;
const editShops=directoryEnabled&&C.shopCategoryEditing===true;
let visitEntry;
import('./visit/registration.js').then(({install})=>{visitEntry=install(C.visitInfoEnabled===true);}).catch(()=>{/* Keep the manual address, category and tip available offline. */});
let editVersion=0;
async function categoryEditor(p){
 const version=++editVersion,account=window.MUSUBU_ACCOUNT,shop=!!p?.shop_id;
 const sheet=$(shop?'shopDialog':'placeDialog');
 $('categoryEditor')?.remove();
 if(!(shop?editShops:editCategories)||!p||p.status!=='approved'||p.is_example||p.is_demo||(!shop&&!['resident','official'].includes(p.kind))||!account?.account?.id)return;
 const actor=account.account.id;
 const active=()=>version===editVersion&&(shop?window.MUSUBU_SHOP_APP.activeShop===p:selected===p)&&account.account?.id===actor;
 const expected=p.category,revision=p.category_version;
 if(!Number.isSafeInteger(revision)||revision<0)return;
 const edit=replacement=>account.db.rpc(shop?'edit_shop_category':'edit_place_category',{pid:shop?p.shop_id:p.id,expected,replacement,revision});
 try{
  const check=await edit(null);
  if(!active()||check.error||check.data!==true)return;
  const box=document.createElement('div'),select=categoryChoice.cloneNode(true),save=document.createElement('button'),msg=document.createElement('small');
  box.id='categoryEditor';select.id='editPlaceCategory';select.removeAttribute('name');
  if(shop)for(const o of [...select.options])if(!['meal','dessert','gift','stay'].includes(o.value))o.remove();
  select.setAttribute('aria-label',t('mapCategory'));select.value=expected;
  save.type='button';save.textContent=localized('유형 저장','分類を保存','Save category');
  msg.setAttribute('role','status');
  box.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px 0';
  for(const control of [select,save])control.style.cssText='font:inherit;max-width:100%;padding:10px;border-radius:8px';
  const label=document.createElement('label');label.htmlFor=select.id;label.textContent=t('mapCategory');
  box.append(label,select,save,msg);
  (sheet.querySelector('.p2-meta')||$('placeDetailTitle')).after(box);
  save.onclick=async()=>{
   const value=select.value;
   if(!active()||!value||value===expected||save.disabled)return;
   save.disabled=select.disabled=true;
   try{
    const result=await edit(value);
    if(result.error||result.data!==true)throw Error('stale');
    if(!active()){await load();return;}
    p.category=value;p.category_manual=true;p.category_version=revision+1;
    draw();document.dispatchEvent(new Event('musubu:places-loaded'));
    if(shop){window.MUSUBU_SHOP_APP.refresh();window.MUSUBU_SHOP_APP.openShop(p);}else detail();
   }catch{msg.textContent=localized('저장 실패 · 새로고침하세요','保存失敗 · 再読込してください','Save failed · refresh and retry');}
   finally{save.disabled=select.disabled=false;}
  };
 }catch{/* Keep the approved category when the capability check is unavailable. */}
}
document.addEventListener('musubu:place-detail',e=>categoryEditor(e.detail.place));
document.addEventListener('musubu:shop-detail',e=>categoryEditor(e.detail.shop));
document.addEventListener('musubu:account-change',()=>categoryEditor($('shopDialog').open?window.MUSUBU_SHOP_APP.activeShop:$('placeDialog').open?selected:null));
$('shopDialog').addEventListener('close',()=>{editVersion++;$('categoryEditor')?.remove();});
$('placeDialog').addEventListener('close',()=>{editVersion++;$('categoryEditor')?.remove();});

async function load(){
 const version=++loadVersion;text('mapStatus','mapLoading');$('refreshPlaces').disabled=true;
 try{
  if(!db)throw Error('client');
  const [a,b]=await Promise.all([
   db.from('places').select('id,region,latitude,longitude,name,kind,category,reason,tip,language,story_key,translations,is_example,address,address_original,pin_color,created_at,status,image_url,route_points,distance_m,duration_minutes'+(editCategories?',category_manual,category_version':'')+(C.visitInfoEnabled===true?',visit_details':'')).eq('status','approved').order('created_at',{ascending:false}).limit(1000),
   db.from('tour_regions').select('*')]);
  if(a.error||b.error)throw a.error||b.error;if(version!==loadVersion)return;
  const nextPlaces=window.MUSUBU_PLACE_SCOPE?window.MUSUBU_PLACE_SCOPE.apply(a.data):a.data;await attachNonsanPhotos(nextPlaces);attachFukuokaPhotos(nextPlaces);if(version!==loadVersion)return;places=nextPlaces;if(window.MUSUBU_COMMUNITY)await window.MUSUBU_COMMUNITY.decorate(places);for(const r of b.data)C.regions[r.id]=r;
  if(directoryEnabled){
   try{
    const {refreshShops}=await import('./approved-shops.js');
    await refreshShops(db,window.MUSUBU_SHOPS,places,C.regions,()=>version===loadVersion);
   }catch{/* Leave core place browsing available when the optional module cannot load. */}
   if(version!==loadVersion)return;
  }
  if(selected){selected=places.find(p=>p.id===selected.id)||null;if(!selected){$('mapPreview').hidden=true;if($('placeDialog').open)$('placeDialog').close();}}
  draw();text('mapStatus','mapCount',{count:shownPlaces().length});await loadCounts();document.dispatchEvent(new Event('musubu:places-loaded'));
 }catch{if(version===loadVersion)text('mapStatus','mapLoadError');}
 finally{if(version===loadVersion)$('refreshPlaces').disabled=false;}
}
$('detailLike').onclick=async()=>{
 if(!selected||liking||!db||liked.has(selected.id))return;const p=selected;liking=true;likeButton();
 try{const {error}=await db.from('place_likes').insert({place_id:p.id});if(error&&error.code!=='23505')throw error;rememberLike(p.id);await loadCounts();}
 catch{text('likeStatus','mapSaveError');}finally{liking=false;likeButton();}
};
function setPicking(value){$('browsePlaces').setAttribute('aria-pressed',String(!value));$('registerPlaces').setAttribute('aria-pressed',String(value));$('browseFilters').hidden=value;document.querySelector('.map-toolbar').hidden=!value;document.querySelector('.map-list').hidden=value;picking=value;$('mapPick').hidden=!value;$('storyMap').classList.toggle('picking',value);$('mapPreview').hidden=true;$('recommendPlace').disabled=!map;draw();document.dispatchEvent(new CustomEvent('musubu:picking',{detail:{picking:value}}));}
$('recommendPlace').onclick=()=>setPicking(true);$('registerPlaces').onclick=()=>setPicking(true);$('browsePlaces').onclick=()=>{clearDraft();setPicking(false);};
$('cancelPick').onclick=()=>{clearDraft();setPicking(false);};
$('pickCenter').onclick=()=>{if(map)pick(map.getCenter());};
function clearDraft(){formStarted=false;document.dispatchEvent(new Event('musubu:draft-cleared'));addressVersion++;addressRequest?.abort();if(draftMarker){draftMarker.remove();draftMarker=null;}point=null;pointAddress='';pointOriginal='';addressPartial=false;$('continuePick').disabled=true;I.clear($('selectedAddress'));}
function showOriginal(){const box=$('addressOriginalBox');box.hidden=!pointOriginal||pointOriginal===$('placeAddress').value;$('addressOriginalText').textContent=pointOriginal;}
function showAddress(){
 const el=$('selectedAddress');I.clear(el);el.textContent=(pointAddress||t('mapAddressFallback'));
 $('chosenPoint').textContent=t('mapSelected')+' · '+(C.regions[formRegion]['name_'+I.lang]||(I.lang==='en'?formRegion:C.regions[formRegion].name_ko));
 document.dispatchEvent(new Event('musubu:draft-location'));
}
function pick(latlng){addressVersion++;addressRequest?.abort();
 const r=currentRegion(),b=r.bounds;
 if(latlng.lat<b[0][0]||latlng.lat>b[1][0]||latlng.lng<b[0][1]||latlng.lng>b[1][1]){text('mapStatus','mapOutside');document.dispatchEvent(new Event('musubu:draft-outside'));return;}
 point={lat:Number(latlng.lat.toFixed(6)),lng:Number(latlng.lng.toFixed(6))};formRegion=r.id;pointAddress='';pointOriginal='';addressPartial=false;
 if(draftMarker)draftMarker.remove();
 draftMarker=L.marker([point.lat,point.lng],{icon:pin({kind:'resident'}),title:t('mapSelected'),alt:t('mapSelected'),zIndexOffset:2000,interactive:false}).addTo(map);draftMarker.getElement()?.classList.add('r42-selected-pin');
 $('continuePick').disabled=false;text('mapStatus','mapPinSelected');text('selectedAddress','mapAddressLoading');
 showAddress();
}
$('placeAddress').addEventListener('input',()=>{addressEdited=true;});
$('continuePick').onclick=async()=>{
 if(!point)return;
 if(!formStarted){$('recommendForm').reset();submissionId=crypto.randomUUID();formStarted=true;}I.clear($('placeSubmitStatus'));$('sendPlace').disabled=false;
 showAddress();$('placeAddress').value=pointAddress;addressEdited=false;showOriginal();
 mountLabel();$('recommendDialog').showModal();document.body.classList.add('modal-open');
 const version=++addressVersion;addressRequest?.abort();const controller=new AbortController();addressRequest=controller;
 text('addressStatus','mapAddressLoading');const timer=setTimeout(()=>controller.abort(),10000);
 try{
  const result=await window.MUSUBU_GEOCODE({...point},I.lang,controller.signal);
  if(version!==addressVersion||!$('recommendDialog').open)return;
  pointAddress=result.address;pointOriginal=result.original;addressPartial=result.partial;showAddress();if(!addressEdited)$('placeAddress').value=pointAddress;showOriginal();
  text('addressStatus',result.partial?'mapAddressPartial':'mapAddressFound');
 }catch{if(version===addressVersion&&$('recommendDialog').open)text('addressStatus','mapAddressFailed');}
 finally{clearTimeout(timer);}
};
async function refreshAddressLanguage(){const version=++addressVersion;addressRequest?.abort();const controller=new AbortController();addressRequest=controller;text('addressStatus','mapAddressLoading');const timer=setTimeout(()=>controller.abort(),10000);try{const r=await window.MUSUBU_GEOCODE({...point},I.lang,controller.signal);if(version!==addressVersion||addressEdited||!$('recommendDialog').open)return;pointAddress=r.address;pointOriginal=r.original;addressPartial=r.partial;$('placeAddress').value=pointAddress;showAddress();showOriginal();text('addressStatus',r.partial?'mapAddressPartial':'mapAddressFound');}catch{if(version===addressVersion)text('addressStatus','mapAddressFailed');}finally{clearTimeout(timer);}}
$('deletePlaceForm').onsubmit=async e=>{
 e.preventDefault();if(deleting||!selected)return;
 const reason=new FormData(e.currentTarget).get('reason').trim();if(reason.length<5)return;
 deleting=true;$('sendDelete').disabled=true;
 try{const {error}=await db.from('place_deletion_requests').insert({place_id:selected.id,reason});
 if(error&&error.code!=='23505')throw error;text('deleteStatus',error?'mapDeleteDuplicate':'mapDeleteSent');}
 catch{text('deleteStatus','mapSaveError');$('sendDelete').disabled=false;}finally{deleting=false;}
};
$('closeRecommend').onclick=()=>{if(!sending)$('recommendDialog').close();};
$('recommendDialog').addEventListener('cancel',e=>{if(sending)e.preventDefault();});
$('recommendDialog').addEventListener('close',()=>{addressVersion++;addressRequest?.abort();document.body.classList.remove('modal-open');});
$('recommendForm').onsubmit=async e=>{
 e.preventDefault();if(sending||!db||!point)return;
 if(!$('placeAddress').value.trim()){$('placeAddress').focus();return;}
 const data=new FormData(e.currentTarget),name=data.get('name').trim(),reason=data.get('reason').trim(),tip=data.get('tip').trim();
 if([...name].length<2||[...name].length>80||[...reason].length<10||[...reason].length>1200||[...tip].length>300){text('placeSubmitStatus','mapValidation');return;}
 sending=true;$('sendPlace').disabled=true;$('closeRecommend').disabled=true;text('placeSubmitStatus','mapSending');
 try{
  const account=window.MUSUBU_ACCOUNT;await account.ensure();
  const image_url=await window.MUSUBU_REGISTRATION?.preparePhoto();
  const {error}=await account.db.from('places').insert({...(C.visitInfoEnabled===true&&visitEntry?{visit_details:visitEntry.values()}:{}),... (image_url?{image_url}:{}),id:submissionId,region:formRegion,latitude:point.lat,longitude:point.lng,name,category:data.get('category'),reason,tip,language:I.lang,address:data.get('address').trim(),address_original:addressEdited?data.get('address').trim():pointOriginal,pin_color:data.get('pin_color')});
  // The UUID is retained on retry. An identical accepted request cannot create duplicates.
  if(error&&error.code!=='23505')throw error;
  const label=data.get('category')==='other'?window.MUSUBU_PLACE_TYPE?.cleanLabel($('placeCategoryLabel')?.value):'';
  // The place is already public here; if naming the category fails it simply stays 기타 and can be edited.
  if(label){const address=data.get('address').trim(),named=await db.from('place_edits').insert({place_id:submissionId,previous_id:null,name,reason,tip,address,address_original:addressEdited?address:pointOriginal,pin_color:data.get('pin_color'),language:I.lang,edit_note:'카테고리: '+label,place_type:'spot',category:'other',details:{label}});if(named.error)console.warn('[MUSUBU category]',named.error.code);}
  text('placeSubmitStatus','mapSubmitted');$('recommendForm').reset();clearDraft();setPicking(false);await load();document.dispatchEvent(new Event('musubu:reward-earned'));
 }catch(error){text('placeSubmitStatus',error.code==='musubu_auth_required'?'accountAuthError':error.message?.includes('musubu_registration_limit')?'r42Limit':error.message==='r42PhotoError'?'r42PhotoError':'mapSaveError');$('sendPlace').disabled=false;}
 finally{sending=false;$('closeRecommend').disabled=false;}
};
function resetRegion(){
 if(sending)return;
 $('placeDialog').close();$('recommendDialog').close();selected=null;clearDraft();setPicking(false);mount();
 if(map){map.invalidateSize();const r=currentRegion();map.setView([r.latitude,r.longitude],r.zoom);}
 draw();text('mapStatus','mapCount',{count:shownPlaces().length});
}
$('refreshPlaces').onclick=load;
$('mapHome').onclick=()=>{if(map){const r=currentRegion();map.setView([r.latitude,r.longitude],r.zoom);}};
if(window.L){
 const r=currentRegion();map=L.map('storyMap',{scrollWheelZoom:false,zoomControl:true,zoomAnimation:false,fadeAnimation:false,attributionControl:!window.MUSUBU_MAP_CREDITS}).setView([r.latitude,r.longitude],r.zoom);
 window.MUSUBU_MAP_CREDITS?.mount(map,()=>I.lang);
 markers=L.layerGroup().addTo(map);let failed=0;
 const baseTiles=L.tileLayer(C.tileUrl,{maxZoom:C.maxZoom,attribution:C.attribution}).on('tileerror',()=>{if(++failed>=2)text('mapTileStatus','mapTileError');}).on('tileload',()=>{failed=0;I.clear($('mapTileStatus'));}).addTo(map);
 window.MUSUBU_LOCALIZE_MAP?.(map,baseTiles);
 let clickTimer;map.on('click',e=>{clearTimeout(clickTimer);if(picking)clickTimer=setTimeout(()=>{if(picking)pick(e.latlng);},230);});map.on('dblclick',()=>clearTimeout(clickTimer));
}else{text('mapTileStatus','mapTileError');$('recommendPlace').disabled=true;$('mapHome').disabled=true;}
document.addEventListener('musubu:regionchange',resetRegion);
document.addEventListener('musubu:languagechange',()=>{I.apply(explorer);draw();preview();if(selected){detail();const h=$(region()==='nonsan'?'shops':'fukuoka-shops').querySelector(':scope > h2');if(h?.dataset.i18n==='mapNearby')I.message(h,'mapNearby',{name:view(selected).name});}if(point){showAddress();if($('recommendDialog').open&&!addressEdited)refreshAddressLanguage();}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load();});
window.addEventListener('online',load);
document.addEventListener('musubu:screenchange',e=>{if(e.detail.screen==='story'){requestAnimationFrame(()=>map?.invalidateSize());}else{$('mapPreview').hidden=true;document.querySelectorAll('audio').forEach(a=>a.pause());}});
// Keep the nearby-shop promise honest until partner coordinates are available.
const note=document.createElement('p');note.className='notice';note.dataset.i18n='mapShopNote';$('shops').append(note);I.apply();window.MUSUBU_EXPLORE={db,visitor,makeAccountClient,readAuthSettings,registration:{pick,get point(){return point?{...point}:null;},get sending(){return sending;},setAddress(p,address){if(point&&point.lat===p.lat&&point.lng===p.lng){pointAddress=address.slice(0,300);showAddress();}}},get picking(){return picking;},shownPlaces,setBrowseRenderer(fn){browseRenderer=fn;draw();},get map(){return map;},count:id=>counts.get(id)||0,setFilter(fn){categoryFilter=fn;draw();},load,loadCounts,view,choose,openDetail,get places(){return places;},get selected(){return selected;}};load();
})();
