// Run with the repository root served at COURSE_URL. The host, forecasts and directions are local fixtures.
// No credentials, database, route-provider requests or production mutations.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {places} from './fixtures.mjs';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=process.argv[2];
if(out) await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
try {
  const p=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce'});
  p.setDefaultTimeout(15000);
  const errors=[], calls=[];
  p.on('pageerror',e=>errors.push(e.message));
  const base=process.env.COURSE_URL || 'http://127.0.0.1:8770/';
  await p.route(base+'host.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}</style><body data-browse-view="course"><main id="courseScreen"></main></body></html>'}));
  await p.route('https://api.open-meteo.com/**',r=>{
    calls.push(new URL(r.request().url()).searchParams.get('timezone'));
    return r.fulfill({status:429,body:'test'});
  });
  if (!out) await p.route(/^https:\/\/(?!api\.open-meteo\.com)/,r=>r.abort());
  await p.goto(base+'host.html');
  await p.addScriptTag({url:base+'place-scope.js'});
  await p.evaluate(async rows=>{
    window.MUSUBU_I18N={lang:'ja'};
    window.MUSUBU_EXPLORE={places:MUSUBU_PLACE_SCOPE.apply(rows.map(row=>({...row,status:'approved'}))),choose:row=>window.chosen=row.id,openDetail:()=>{}};
    window.MUSUBU_REGION={current:'fukuoka'};
    window.MUSUBU_MAP_CONFIG={regions:{fukuoka:{latitude:33.59,longitude:130.4},nonsan:{latitude:36.2,longitude:127.09}}};
    window.MUSUBU_OPEN_INTERNAL_DIRECTIONS=row=>{window.destination=row.id;};
    window.planner=(await import('./course/integration/main.js')).coursePlanner();
  },places);
  await p.waitForSelector('.cp-menu');
  const shot=async name=>{ if(out) {
    await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{}))));
    await p.screenshot({path:out+'/'+name+'.png'});
  }};
  const click=s=>p.locator(s).first().click();
  const go=screen=>p.evaluate(v=>window.planner.go(v),screen);
  // p09: the course home no longer lists every place; the registry behind the themes and the wheel does.
  const spotNames = () => p.evaluate(()=>{const s=planner.state;return planner.ctx.candidates(s.form.region).filter(i=>!i.outOfArea).map(i=>i.names[s.lang]||i.names.original||i.names.ko);});
  assert.ok((await spotNames()).includes('博多駅'));
  assert.ok(!(await spotNames()).some(name=>/由布院|大分/.test(name)));
  assert.equal(await p.locator('.cp-spots').count(),0);
  assert.ok(await p.locator('.cp-trip-card').count()>0);
  assert.equal(await p.locator('.cp-forecast').innerText(),'天気未確認');
  await p.evaluate(()=>{
    const source = MUSUBU_EXPLORE.places.find(p=>p.region==='fukuoka' && p.kind==='resident' && !p.is_example);
    MUSUBU_EXPLORE.places.push({...source,id:'fixture-approval',name:'New café',translations:{},category:'dessert',status:'pending'});
    document.dispatchEvent(new Event('musubu:places-loaded'));
  });
  assert.ok(!(await spotNames()).includes('New café'));
  await p.evaluate(()=>{
    MUSUBU_EXPLORE.places.at(-1).status='approved';
    document.dispatchEvent(new Event('musubu:places-loaded'));
  });
  assert.ok((await spotNames()).includes('New café'));
  await p.evaluate(()=>{
    MUSUBU_EXPLORE.places.pop();
    document.dispatchEvent(new Event('musubu:places-loaded'));
    planner.setLanguage('en');
  });
  assert.ok((await spotNames()).includes('Hakata Station'));
  assert.ok(!(await spotNames()).includes('New café'));
  await p.evaluate(()=>planner.setLanguage('ja'));
  await shot('home-ja');
  assert.deepEqual(calls,['Asia/Tokyo']);
  for(const width of [360,390,412,430,768,1280]){
    await p.setViewportSize({width,height:900});
    for(const lang of ['ja','ko','en']) for(const region of ['fukuoka','nonsan']){
      const bad=await p.evaluate(([l,r])=>{
        const app=window.planner;
        app.setLanguage(l);app.setRegion(r);
        const bad=[];
        for (const screen of ['hub','recommend','roulette','custom','community']){
          app.go(screen);
          if(document.documentElement.scrollWidth>innerWidth+1 || document.body.innerText.includes('undefined')) bad.push(screen);
        }
        return bad;
      },[lang,region]);
      assert.deepEqual(bad,[],[width,lang,region,bad].join('/'));
    }
  }
  assert.deepEqual(calls,['Asia/Tokyo','Asia/Seoul']);
  console.log('36 viewport/language/region combinations × 5 screens, 429 deduplication OK');
  await p.evaluate(()=>{planner.setRegion('fukuoka');planner.setLanguage('ja')});
  await p.setViewportSize({width:390,height:950});
  await go('community');await shot('community-ja');
  await go('roulette');await click('.cp-start-spin');
  await p.locator('.cp-win').waitFor();
  await p.evaluate(()=>document.querySelector('.cp-win').scrollIntoView());
  await shot('wheel-ja');
  await click('.cp-win .cp-ghost');
  assert.equal(await p.locator('.wheel-result .cp-win button').count(),3);
  assert.ok(await p.evaluate(()=>chosen===planner.state.roulette.result));
  await go('recommend');
  await shot('wizard-ja');
  await click('.cp-step:first-of-type .cp-chips button:nth-child(2)');
  await click('.cp-step:nth-of-type(2) .cp-chips button');
  await click('.cp-extras summary');await click('.cp-extras summary');
  assert.equal(await p.locator('.cp-step:nth-of-type(2) button.on').count(),1);
  await click('.cp-extras summary');
  assert.ok(await p.isVisible('.cp-extras input[type=date]'));
  // Stop all external route calls even if a host engine is available.
  await p.route(/^https:\/\/(?!.*\/storage\/v1\/object\/public\/place-photos\/)/,r=>r.abort());
  await click('.cp-setup .cp-primary');
  await p.waitForSelector('.cp-show-result:has(.cp-summary[aria-busy=false]) .cp-visit');
  await p.setViewportSize({width:1360,height:1000});
  await p.evaluate(()=>scrollTo(0,0));await shot('result-ja');
  await click('.cp-bar .cp-link');
  await p.waitForSelector('.cp-summary[aria-busy=false]');
  await p.evaluate(()=>scrollTo(0,0));await shot('editor-ja');
  await click('.cp-new-day');
  await p.waitForFunction(()=>!planner.state.busy && planner.state.day===2);
  await click('.cp-days button');
  const ids=()=>p.locator('.cp-visit').evaluateAll(rows=>rows.map(r=>r.dataset.uid));
  const before=await ids();
  assert.ok(before.length>1);
  await p.locator('.cp-grip').first().dragTo(p.locator('.cp-visit').nth(1));
  await p.waitForFunction(()=>!planner.state.busy);
  assert.equal((await ids())[1],before[0]);
  await click('.cp-visit-head');
  await p.fill('.cp-edit input[type=time]','14:15');
  await p.locator('.cp-edit input[type=time]').blur();
  await p.waitForFunction(()=>!planner.state.busy);
  await p.fill('.cp-name','福岡');await click('.cp-save-row button');
  await go('hub');await click('.cp-recent button');
  await p.waitForFunction(()=>!planner.state.busy);
  assert.equal(await p.evaluate(()=>planner.state.plan.items.find(i=>i.type==='visit').visitAt),'14:15');
  assert.equal(await p.evaluate(()=>planner.state.plan.days.length),3);
  assert.deepEqual(errors,[]);
  console.log('Host directions, detail, spin, step persistence, generation, drag, add day, time, save and restore OK');
} finally {await browser.close();}
