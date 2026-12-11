import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {road} from '../supabase/functions/travel-route/providers.js';
import {labels} from '../routes/labels.js';
import {charichari} from '../routes/bike.js';
import {destinationPick,restoredDestination} from '../routes/access-points.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const coords=[[130.4206,33.59],[130.41,33.589],[130.40,33.588]];
const body={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:coords},
  properties:{summary:{distance:2600,duration:700},segments:[{steps:[
    {distance:1300,duration:350,type:11,name:'Taihaku-dori',instruction:'Head west on Taihaku-dori',way_points:[0,1]},
    {distance:1300,duration:350,type:1,name:'-',instruction:'Turn right',way_points:[1,2]}]}]}}]};
async function orsWith(lang,mode='car'){
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
  try{return await road({mode,lang,region:'fukuoka',country:'JP',origin:{lat:33.59,lng:130.4206},destination:{lat:33.588,lng:130.40}},'ors','k');}
  finally{globalThis.fetch=original;}
}

test('ORS steps carry both the street name and the English instruction, whatever the request language', async () => {
  for(const lang of ['ko','ja','en']){
    const r=await orsWith(lang);
    assert.equal(r.legs[0].street,'Taihaku-dori');
    assert.equal(r.legs[0].instruction,'Head west on Taihaku-dori');
    assert.equal(r.legs[0].label,lang==='en'?'Head west on Taihaku-dori':'Taihaku-dori','label kept for older clients');
  }
  const bike=await orsWith('ko','bike');
  assert.equal(bike.legs[1].instruction,'Turn right','bike legs keep the fields through bikeDetails');
});

test('road step titles follow the current language, not the language of the response', () => {
  const src=read('routes/interface.js');
  assert.match(src,/instruction=r\.provider==='ors'&&lang==='en'\?clean\(both\?leg\.instruction:labelLang==='en'\?leg\.label:''\)/);
  assert.match(src,/cleanLabel=road&&r\.provider==='ors'\?clean\(both\?leg\.street:labelLang==='en'\?'':leg\.label\)/);
  assert.doesNotMatch(src,/q\.lang==='en'&&cleanLabel/,'the old request-language test is gone');
});

test('language change hands the planner state over instead of searching again', () => {
  const planner=read('routes/interface.js'),visit=read('visit/interface.js');
  assert.match(planner,/export function mountRoutes\(box,place,lang,visitList,parkingInfo=null,restore=null\)/);
  assert.match(planner,/dispose\.snapshot=\(\)=>/);
  assert.match(planner,/const reuse=slot\?\.r&&slot\.key===routeKey\(q\)\?slot:null;/);
  assert.match(planner,/let got=reuse\?\{r:reuse\.r,cached:false,labelLang:reuse\.labelLang\}:await ask\(\);/,'a restored result makes no request');
  assert.match(visit,/carrying=true;keepRoute\(\);/);
  assert.match(visit,/if\(carrying\)keepRoute\(\);\n  unmount\(\);/,'every redraw during the change carries the state');
  assert.match(visit,/mountRoutes\(planner\.box,place,lang,list,\{[^\n]*\},restore\)/);
});

test('a search whose full-screen view was closed while loading is still shown in the card', () => {
  const src=read('routes/interface.js');
  assert.match(src,/if\(previousViewer&&viewer!==previousViewer\)previousViewer=null;/);
  assert.doesNotMatch(src,/if\(ticket!==version\|\|previousViewer&&viewer!==previousViewer\)return;/);
});

test('new labels exist in Korean, Japanese and English', () => {
  for(const lang of ['ko','ja','en'])for(const key of ['reusedRoute','refreshRoute','startPrompt']){
    const v=labels(lang)(key);assert.ok(v&&v!==key,lang+':'+key);
    if(lang!=='ko')assert.doesNotMatch(v,/[가-힣]/,lang+':'+key);
  }
  assert.doesNotMatch(read('routes/interface.js'),/出発地を選択してルートを検索してください|출발지를 선택하고 경로를 찾아보세요/,'no inline prompt strings');
});

test('known untranslated texts use existing translations', () => {
  const locales=read('nearby-locales.js');
  for(const key of ['recentReviews','allReviews','reviewPrevious','reviewNext','reviewPause','reviewResume','reviewPosition'])
    assert.match(locales,new RegExp('"en": \\{[^}]*"'+key+'": "[^"가-힣]+"'),key);
  assert.match(read('phase-two.js'),/const editLabel=t\('p2ManageEdit'\);/);
  assert.match(read('ux-four.js'),/I\.lang==='en'\?\(window\.MUSUBU_REGION_LOCALES\?\.en\?\.\[R\.current\]/);
});

test('bike card: route note once, fee date matches the rental basis text', () => {
  const src=read('routes/interface.js');
  const bikeSections=src.slice(src.indexOf('function bikeSections'),src.indexOf('go.onclick'));
  assert.doesNotMatch(bikeSections,/t\('bikeRouteNote'\)/,'already in the card notes');
  assert.match(src,/q\.mode==='bike'\?t\('bikeRouteNote'\)/);
  assert.equal(charichari.checked,'2026-12-08');
  for(const lang of ['ko','ja','en'])assert.match(labels(lang)('rentalBasis'),/2026-12-08/);
});

test('parking near a destination is reused for 10 minutes; device reverse lookups are not kept', () => {
  const src=read('geocoding.js');
  assert.match(src,/parkingKey=operation==='parking'\?/);
  assert.match(src,/parkingTtl=600000/);
  assert.doesNotMatch(src,/parkingCache\.set\([^)]*reverse/);
  assert.match(src,/if\(!parking\)return body\.results\?\.\[0\]\?\.formatted\|\|null;/,'reverse results are returned, not stored');
});

test('static files and imports share one version tag for changed modules', () => {
  const html=read('index.html'),planner=read('routes/interface.js'),visit=read('visit/interface.js');
  assert.match(planner,/route-cache\.js\?v=opt5/);
  const mobileVersion=html.match(/routes\/mobile-directions\.css\?v=([\w-]+)/)?.[1];
  assert.ok(mobileVersion,'mobile route stylesheet is versioned');
  for(const [source,path] of [[html,'visit/interface.js'],[html,'routes/map-check.js'],[html,'phase-two.js'],
      [visit,'routes/interface.js'],[visit,'routes/viewer.js'],[planner,'./viewer.js'],
      [planner,'./mobile-cards.js'],[read('routes/viewer.js'),'./mobile-layout.js'],
      [read('routes/map-check.js'),'./viewer.js'],[read('routes/mobile-layout.js'),'./mobile-cards.js']]){
    assert.ok(source.includes(path+'?v='+mobileVersion),path+' uses the mobile route release version');
  }
  assert.match(planner,/access-points\.js\?v=opt6/);
  for(const file of ['geocoding.js','nearby-locales.js','ux-four.js'])
    assert.match(html,new RegExp(file.replace('.','\\.')+'\\?v=[^"]*opt5'),file);
});

test('an edited destination survives a language change instead of falling back to the card place', () => {
  const home='home-uuid',choices=[{id:home,name:'大濠公園',lat:33.586,lng:130.376},{id:'tower-uuid',name:'福岡タワー',lat:33.5933,lng:130.3515}];
  // A search result (no registered id): kept as it was, never matched to the card by its id.
  const searched=destinationPick({name:'天神',lat:33.5912,lng:130.3989},home);
  assert.equal(searched.id,home);
  const kept=restoredDestination(searched,choices,home);
  assert.equal(kept.name,'天神');assert.equal(kept.lat,33.5912);assert.equal(kept.kind,'pin');
  // A registered place: renamed in the new language, same coordinates and registered id.
  const tower=destinationPick({id:'tower-uuid',name:'Fukuoka Tower',lat:33.5933,lng:130.3515},home);
  const renamed=restoredDestination(tower,choices,home);
  assert.equal(renamed.name,'福岡タワー');assert.equal(renamed.registeredId,'tower-uuid');assert.equal(renamed.id,home);assert.equal(renamed.lat,33.5933);
  assert.equal(restoredDestination(null,choices,home),null);
  assert.match(read('routes/interface.js'),/editedDestination=restoredDestination\(s\.editedDestination,choices,place\.id\)/);
});
