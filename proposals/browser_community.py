"""Run from checkout root. All requests use local fixtures."""
from pathlib import Path
from urllib.parse import urlsplit
from shutil import which
from playwright.sync_api import sync_playwright,expect
site='https://musubu.test'
place=dict(id='96403b1b-e074-412f-8f9a-eb3cc8864b97',name='Test',category='scenery',language='ko',latitude=36.18,longitude=127.15,region='nonsan',kind='resident',status='approved',is_example=False)
def mock(r):
 u=urlsplit(r.request.url)
 if u.hostname=='musubu.test':
  f=(Path.cwd()/(u.path.lstrip('/') or 'index.html')).resolve()
  if f.is_relative_to(Path.cwd()) and f.is_file():
   if f.name=='map-config.js':return r.fulfill(content_type='text/javascript',body=f.read_text()+'\nwindow.MUSUBU_MAP_CONFIG.categoryEditing=true;')
   return r.fulfill(path=f)
 if u.path.startswith('/rest/v1/'):return r.fulfill(json=[place] if u.path=='/rest/v1/places' else [])
 r.abort()

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=which('chromium'))
 for width in [390,1280]:
  p=b.new_page(viewport={'width':width,'height':850},reduced_motion='reduce',has_touch=width<600)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.route('**/*',mock);p.set_default_timeout(5000);p.goto(site)
  p.wait_for_function('window.MUSUBU_EXPLORE?.places.length===1')
  p.evaluate("""()=>{
   const A=MUSUBU_ACCOUNT;
   window.session={id:'guest',is_anonymous:true};
   Object.defineProperty(A,'account',{get:()=>window.session});
   Object.defineProperty(A,'currentPolicy',{get:()=>({kind:'guest',google:true})});
   A.policy=async()=>A.currentPolicy;
   window.result=[];A.google=(...args)=>result.push(args);
   window.panel=MUSUBU_ACCOUNT_PANEL.makePanel({balance:()=>100,hasHistory:()=>true});
   A.db.rpc=async(n,args)=>({data:n==='edit_place_category'?true:[]});
   window.host=document.createElement('div');document.body.append(host);
   window.texts={ko:'멋진 공원',en:'Beautiful park',ja:'きれいな公園'};
   window.calls=[];
   Object.defineProperty(window,'Translator',{configurable:true,value:{availability:async()=> 'available',create:async pair=>({
    translate:async text=>{calls.push([text,pair]);return 'translated '+text;},destroy(){}
   })}});
   window.renderReview=(language,edit='')=>MUSUBU_REVIEW_CARDS.list(host,[{id:'r',review_text:texts[language]+edit,language,rating:4,created_at:'2026-01-01'}],'reviews','test')
  }""")
  for lang,title in [('ko','Google로 계속하기'),('ja','Google で続ける'),('en','Continue with Google')]:
   p.evaluate('l=>MUSUBU_I18N.setLanguage(l)',lang)
   p.evaluate('panel.open()')
   dialog=p.locator('.coupon-account-dialog[open]')
   expect(dialog.locator('.account-google')).to_have_count(1)
   expect(dialog.locator('.account-google')).to_have_text(title)
   dialog.locator('.account-google').click()
   assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
   dialog.locator('.coupon-account-body button').first.click()
   assert p.evaluate('result.at(-1)[0]')=='login'
   dialog.evaluate('el=>el.close()')
   for source in ['ko','ja','en']:
    if lang==source:continue
    p.evaluate('l=>renderReview(l)',source)
    p.evaluate("""async()=>{const el=host.querySelector('.review-translation button');await el.onclick();await el.onclick();await el.onclick();}""")
    assert p.evaluate("host.querySelector('.visitor-review-body').lang")==lang
    assert p.evaluate("calls.at(-1)[0]===texts["+repr(source)+"]")
    assert p.evaluate("host.querySelector('strong').textContent.includes('4.0')")
  assert p.evaluate('calls.length')==6
  p.evaluate("""async()=>{renderReview('ja','!');await host.querySelector('.review-translation button').onclick();}""")
  assert p.evaluate('calls.length')==7
  p.evaluate("""async()=>{delete window.Translator;renderReview('ko','!');await host.querySelector('.review-translation button').onclick();}""")
  assert p.evaluate("host.querySelector('.visitor-review-body').textContent===texts.ko+'!'")
  p.evaluate("""()=>{
   placeCategory.value='gift';placeCategory.dispatchEvent(new Event('change'));
   placeName.value='coffee';placeName.dispatchEvent(new Event('input'));
   if(placeCategory.value!=='gift'||placeCategory.nextElementSibling.hidden)throw Error('suggestion changed form');
   MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0]);
  }""")
  p.wait_for_selector('#editPlaceCategory',state='attached')
  p.locator('#editPlaceCategory').select_option('walk',force=True)
  p.locator('#categoryEditor button').evaluate('el=>el.click()')
  p.wait_for_function("MUSUBU_EXPLORE.places[0].category==='walk'&&MUSUBU_DISCOVERY.group(MUSUBU_EXPLORE.places[0])==='walk'")
  assert not errors,errors
  print(width,'PASS single entry in 3 languages, 6 translation pairs, revision, fallback, manual override, edit and filter',flush=True)
  p.close()
 b.close()
