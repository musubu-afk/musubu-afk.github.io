"""No network. Exercise both GPS entry points and the actual Leaflet fallback."""
from browser_fukuoka import SITE, intercept_jp, MOCK_JP, choose, expect, sync_playwright, datetime, which
from browser_check import intercept
import os

with sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=which('chromium'))
 for width in [390,1280]:
  for region in ['nonsan','fukuoka']:
   p=b.new_page(viewport={'width':width,'height':860},has_touch=width<850,reduced_motion='reduce',timezone_id='Asia/Tokyo')
   p.set_default_timeout(6500)
   p.clock.set_fixed_time(datetime.fromisoformat('2026-12-14T09:00:00+09:00'))
   errors=[]
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.on('dialog',lambda d:d.accept())
   p.route('**/*',intercept_jp if region=='fukuoka' else intercept)
   p.goto(SITE+'/?lang=ko&region='+region)
   p.wait_for_function('window.MUSUBU_EXPLORE?.places.length===2')
   p.evaluate(MOCK_JP)
   p.evaluate("""()=>{
     window.MUSUBU_JOURNEY_LOOKUP=async()=> 'GPS test';
     window.cleared=0;
     Object.defineProperty(navigator,'geolocation',{value:{
       getCurrentPosition(ok,fail){window.once=ok;window.deny=fail;},
       watchPosition(ok){window.nextFix=ok;return 0;},clearWatch(id){if(id===0)cleared++;}
     }});
     window.sample=(offset=0)=>({timestamp:Date.now()-6000+offset,coords:{
       latitude:MUSUBU_REGION.current==='nonsan'?36.18:33.59,longitude:MUSUBU_REGION.current==='nonsan'?127.15:130.42,accuracy:12}});
     MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0])
   }""")
   field=p.locator('.travel-endpoints input').first
   gps=p.locator('.travel-endpoints button[data-action=locate]').first
   gps.evaluate('b=>b.click()')
   p.evaluate('deny({code:1})')
   expect(field).to_be_enabled()
   gps.evaluate('b=>b.click()')
   p.evaluate("once(sample())")
   expect(field).to_have_value('현재 위치 · GPS test (±12 m)')
   print(region,width,'origin retry OK',flush=True)
   if region=='fukuoka':
    choose(p,0,'하카타역')
    p.locator('.route-search').click()
    card=p.locator('.route-result .journey-summary-card').first
    card.click()
    dlg=p.locator('.travel-viewer[open]')
    dlg.locator('.journey-map-error-actions button').last.click()
    expect(dlg.locator('.travel-canvas')).to_have_attribute('data-map-state','fallback')
    canvas=dlg.locator('.travel-canvas')
    for merchant in [False,True]:
     p.evaluate("""async isShop=>{
      const {placeMarker}=await import('/routes/nearby-places.js');
      const {placePopup}=await import('/routes/route-map-style.js');
      const canvas=document.querySelector('.travel-viewer[open] .travel-canvas');
      const place={...(isShop?MUSUBU_SHOPS[0]:MUSUBU_EXPLORE.places[0]),image_url:'assets/tapjeongho.jpg',is_demo:false,status:'approved'};
      const spec={kind:'poi',place,name:place.name,key:'demo',detail:{href:'?place=test'}};
      const pin=placeMarker(spec);
      pin.style.cssText='position:absolute;left:45%;top:22%;z-index:1100';
      canvas.append(pin);pin.onclick=()=>placePopup(canvas,spec,k=>k);
      pin.click();
     }""",merchant)
     box=canvas.locator('.journey-rich-card')
     expect(box).to_be_visible()
     expect(box.locator('.m4-card-actions a')).to_be_visible()
     expect(canvas.locator('[data-key=demo] .m4-marker')).to_have_count(1)
     expect(canvas.locator('[data-key=demo] .m4-marker img')).to_have_count(1)
     assert box.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
     if os.getenv('SHOTS'):canvas.screenshot(path=os.getenv('SHOTS')+f'/map-{merchant}-{width}.png')
     box.locator('.m4-close').click()
     expect(box).to_have_count(0)
     expect(canvas.locator('path[stroke-width="6"]').first).to_be_visible()
     canvas.locator('[data-key=demo]').evaluate('e=>e.remove()')
    print(width,'photo and card OK',flush=True)
    locate=dlg.locator('.journey-locate')
    locate.click()
    before=p.evaluate('calls.length')
    p.evaluate('nextFix(sample())')
    panel=dlg.locator('.location-progress')
    expect(panel).to_contain_text('±12')
    expect(panel).to_contain_text('열차 위치 정보 없음')
    dlg.locator('.travel-canvas').dispatch_event('pointerdown')
    expect(locate).to_have_attribute('title','내 위치로')
    p.evaluate('nextFix(sample(4000))')
    locate.click()
    assert p.evaluate('calls.length')==before
    panel.locator('button').click()
    expect(panel).to_be_hidden()
    locate.click()
    if width<850:dlg.locator('.mobile-route-card .mobile-card-label').first.tap()
    rail=dlg.locator('.ride-progress').first
    expect(rail).to_be_visible()
    dots=canvas.locator('.ride-stop')
    expect(dots.first).to_have_attribute('fill','#ffffff')
    rail.locator('button.ride-name').click()
    expect(dots.first).to_have_attribute('fill','#1263cb')
    expect(dots.last).to_have_attribute('stroke','#118455')
    expect(dots.last).to_have_attribute('fill','#ffffff')
    expect(rail.locator('.ride-tag').first).to_have_text('탑승 완료')
    if os.getenv('SHOTS'):rail.screenshot(path=os.getenv('SHOTS')+f'/rail-route-{width}.png')
    rail.locator('.ride-cancel').click()
    expect(dots.first).to_have_attribute('fill','#ffffff')
    rail.locator('button.ride-tag').click()
    rail.locator('.ride-exit').click()
    expect(dots.last).to_have_attribute('fill','#118455')
    print(width,'rail on computed journey OK',flush=True)
    p.evaluate("document.querySelector('.travel-viewer[open]').close()")
    p.wait_for_function('cleared===2')
    print(width,'follow pause stop close OK',flush=True)
   p.evaluate('''()=>{
    if(placeDialog.open)placeDialog.close();
    const p=MUSUBU_EXPLORE.places[0];
    const shop={...MUSUBU_SHOPS[0],region:p.region,latitude:p.latitude,longitude:p.longitude,is_demo:false,status:'approved'};
    MUSUBU_OPEN_INTERNAL_DIRECTIONS(shop);
   }''')
   shop=p.locator('.shop-directions[open]')
   shop.locator('.travel-endpoints button[data-action=locate]').first.click()
   p.evaluate("once(sample())")
   expect(shop.locator('.travel-endpoints input').first).to_have_value('현재 위치 · GPS test (±12 m)')
   shop.locator('.route-search').click()
   expect(shop.locator('a[href*="google.com/maps/dir"]').first).to_be_visible()
   print(region,width,'shop origin OK',flush=True)
   assert not errors,errors
   p.close()
 b.close()
