"""No network. Exercise both GPS entry points and the actual Leaflet fallback."""
from browser_fukuoka import SITE, intercept_jp, MOCK_JP, choose, expect, sync_playwright, datetime, which
from browser_check import intercept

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
   expect(field).to_have_value('GPS test (±12 m)')
   print(region,width,'origin retry OK',flush=True)
   if region=='fukuoka':
    choose(p,0,'하카타역')
    p.locator('.route-search').click()
    card=p.locator('.route-result .journey-summary-card').first
    card.click()
    dlg=p.locator('.travel-viewer[open]')
    dlg.locator('.journey-map-error-actions button').last.click()
    expect(dlg.locator('.travel-canvas')).to_have_attribute('data-map-state','fallback')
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
    p.evaluate("document.querySelector('.travel-viewer[open]').close()")
    p.wait_for_function('cleared===2')
    print(width,'follow pause stop close OK',flush=True)
   assert not errors,errors
   p.close()
 b.close()
