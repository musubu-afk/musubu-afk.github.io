import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {segmentAt} from '../roulette.js';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=process.argv[2];
if(out) await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  for (const width of [320,1280]) {
    const page=await browser.newPage({viewport:{width,height:940},reducedMotion:'no-preference',isMobile:width===320});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:/,r=>r.abort());
    await page.goto((process.env.COURSE_URL||'http://127.0.0.1:8770/')+'course/?lang=ko&fresh=1');
    await page.waitForSelector('.cp-welcome .mu-arm');
    const shot=async name=>out&&page.screenshot({path:out+'/'+width+'-'+name+'.png'});
    const poses=await page.locator('.cp-welcome .mu-arm').evaluate(async el=>{
      const motion=el.getAnimations().find(a=>a.animationName==='cp-wave');
      motion.pause();
      const img=new Image();
      img.src=getComputedStyle(el).backgroundImage.split('"')[1];
      await img.decode();
      const positions=[400,750,990].map(ms=>{
        motion.currentTime=ms;
        return getComputedStyle(el).backgroundPositionX;
      });
      motion.play();
      return {positions,frames:img.width/img.height};
    });
    assert.equal(poses.frames,10);
    assert.equal(new Set(poses.positions).size,3);
    await shot('home');
    for(const key of ['course','custom','community','roulette']){
      await page.click('[data-menu='+key+']');
      await page.waitForSelector('.cp-guide');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,key);
      if(key==='course'){
        assert.equal(await page.locator('.cp-setup .cp-step:visible').count(),3);
        await page.click('.cp-step .cp-chips button:nth-child(5)');
        await page.click('.cp-setup .cp-primary');
        await page.waitForSelector('.cp-visit');
        await page.click('.cp-back');
        await page.waitForSelector('.cp-setup');
        assert.equal(await page.evaluate(()=>MUSUBU_COURSE_PREVIEW.planner.state.plan.days[0].end),'09:30');
      }
      if(key!=='roulette') await page.click('.cp-back');
    }
    const seen=new Set();
    for(let run=0;run<3;run++){
      const reduced=run===2;
      if(reduced) await page.emulateMedia({reducedMotion:'reduce'});
      await page.click(run?'.cp-win .cp-again':'.cp-start-spin');
      await page.evaluate(()=>{
        const planner=MUSUBU_COURSE_PREVIEW.planner;
        const wheel=document.querySelector('.cp-wheel-g');
        window.angles=[];
        const fixed=[...document.querySelectorAll('.cp-pointer,.cp-dial .cp-spin')];
        const positions=()=>fixed.map(e=>e.getBoundingClientRect().toJSON());
        window.still=new Set();
        window.ids=[...document.querySelectorAll('.cp-seg')].map(e=>e.dataset.id);
        function sample(){
          if(wheel.isConnected) still.add(JSON.stringify(positions()));
          angles.push([performance.now(),parseFloat(wheel.style.transform.slice(7)),getComputedStyle(wheel).transform]);
          if(wheel.isConnected)requestAnimationFrame(sample);
        }
        sample();
        planner.refreshPlaces();
        document.querySelector('.cp-wheel-box').click();
      });
      assert.equal(await page.locator('.cp-roulette button:enabled').count(),0);
      const marks=await page.locator('.cp-seg-text').allTextContents();
      assert.deepEqual(marks,Array(await page.locator('.cp-seg').count()).fill('?'));
      assert.equal(await page.locator('.cp-win').count(),0);
      const disc=await page.locator('.cp-wheel-box').boundingBox();
      assert.ok(disc.x>=0 && disc.x+disc.width<=width+1,JSON.stringify(disc));
      if(!run) {await page.waitForTimeout(720);await shot('moving');}
      await page.waitForSelector('.cp-win');
      const {angles,ids,result,rotation}=await page.evaluate(()=>({angles:window.angles,
        ids:window.ids,
        ...MUSUBU_COURSE_PREVIEW.planner.state.roulette}));
      assert.equal(await page.evaluate(()=>still.size),1);
      const travel=angles.at(-1)[1]-angles[0][1];
      assert.ok(reduced ? travel>0 && travel<=45 : travel>1080);
      assert.ok(new Set(angles.map(a=>a[2])).size>(reduced?5:20));
      const mid=angles[Math.floor(angles.length/2)][1];
      assert.ok(mid-angles[0][1]>angles.at(-1)[1]-mid);
      assert.equal(ids[segmentAt(rotation,ids.length)],result);
      assert.equal(ids[segmentAt(angles.at(-1)[1],ids.length)],result);
      assert.ok(!seen.has(result)); seen.add(result);
      console.log(width,run,angles.length,'frames',angles[0][1],mid,angles.at(-1)[1],result);
      if(out) await (await import('node:fs/promises')).writeFile(out+'/'+width+'-'+run+'.json',JSON.stringify(angles));
      await shot('won');
    }
    await page.click('.cp-picked button');
    assert.equal(await page.locator('.cp-picked').count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {await browser.close();}
