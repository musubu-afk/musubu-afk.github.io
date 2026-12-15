"""Run from checkout root. All requests use local fixtures."""
from pathlib import Path
import os
shots=os.getenv('SHOTS')
from urllib.parse import urlsplit
from shutil import which
from playwright.sync_api import sync_playwright,expect
site='https://musubu.test'
place=dict(id='96403b1b-e074-412f-8f9a-eb3cc8864b97',name='Test',category='scenery',language='ko',latitude=36.18,longitude=127.15,region='nonsan',kind='resident',status='approved',category_version=0,is_example=False)
def mock(r):
 u=urlsplit(r.request.url)
 if u.path=='/rest/v1/rpc/approved_shop_directory':
  return r.fulfill(json=[dict(shop_id='test-01',name='Approved fixture',region='nonsan',address='Fixture',category='meal',latitude=36.19,longitude=127.15,status='approved',category_version=0,is_demo=False)])
 if u.path=='/visit/official-facts.json':
  from datetime import datetime,timezone
  return r.fulfill(json=[dict(name='other',address='fixture',region='nonsan',latitude=36.18,longitude=127.15,hours='10-18',reviewed=True,url='https://example.invalid/',checked=datetime.now(timezone.utc).date().isoformat())])
 if u.hostname=='musubu.test':
  f=(Path.cwd()/(u.path.lstrip('/') or 'index.html')).resolve()
  if f.is_relative_to(Path.cwd()) and f.is_file():
   if f.name=='map-config.js':return r.fulfill(content_type='text/javascript',body=f.read_text()+'\nObject.assign(window.MUSUBU_MAP_CONFIG,{categoryEditing:true,approvedShopDirectory:true,shopCategoryEditing:true,officialVisitFeed:true});')
   return r.fulfill(path=f)
 if u.path.startswith('/rest/v1/'):return r.fulfill(json=[place] if u.path=='/rest/v1/places' else [])
 r.abort()

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=which('chromium'))
 for width in [390,1280,360,412,430,768]:
  p=b.new_page(viewport={'width':width,'height':850},reduced_motion='reduce',has_touch=width<600)
  errors=[]
  p.on('pageerror',lambda e:errors.append(e.stack))
  p.route('**/*',mock);p.set_default_timeout(5000);p.goto(site,timeout=45000)
  p.wait_for_function('window.MUSUBU_EXPLORE?.places.length===1')
  p.evaluate("""()=>{
   const A=MUSUBU_ACCOUNT;
   window.session={id:'guest',is_anonymous:true};
   Object.defineProperty(A,'account',{get:()=>window.session});
   Object.defineProperty(A,'currentPolicy',{configurable:true,get:()=>({kind:'guest',google:true})});
   A.policy=async()=>A.currentPolicy;
   window.result=[];A.google=(...args)=>result.push(args);
   window.panel=MUSUBU_ACCOUNT_PANEL.makePanel({balance:()=>100,hasHistory:()=>true});
   A.db.rpc=async(n,args)=>({data:['edit_place_category','edit_shop_category'].includes(n)?Number.isSafeInteger(args.revision):[]});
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
   if shots and width in [390,1280] and lang=='ko':dialog.screenshot(path=f'{shots}/after-account-{width}.png')
   dialog.locator('.account-google').click()
   assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
   dialog.locator('.coupon-account-body button').first.click()
   assert p.evaluate('result.at(-1)[0]')=='login'
   dialog.evaluate('el=>el.close()')
   p.evaluate('''()=>{
    const A=MUSUBU_ACCOUNT;
    window.allowed=false;
    Object.defineProperty(A,'currentPolicy',{configurable:true,get:()=>({kind:'guest',google:allowed})});
    A.policy=async()=>{await new Promise(r=>setTimeout(r,80));allowed=true;return A.currentPolicy};
    panel.open({notice:'accountConflict',rewardId:'must-not-transfer'});
   }''')
   expect(dialog.locator('.account-google')).to_be_enabled()
   dialog.locator('.account-google').click()
   assert p.evaluate("result.at(-1)[0]==='login'&&result.at(-1)[1]===null")
   dialog.evaluate('el=>el.close()')
   for source in ['ko','ja','en']:
    if lang==source:continue
    p.evaluate('l=>renderReview(l)',source)
    p.wait_for_function("host.querySelector('.review-translation button')")
    p.evaluate("""async()=>{const el=host.querySelector('.review-translation button');await el.onclick();await el.onclick();await el.onclick();}""")
    assert p.evaluate("host.querySelector('.visitor-review-body').lang")==lang
    assert p.evaluate("calls.at(-1)[0]===texts["+repr(source)+"]")
    assert p.evaluate("host.querySelector('strong').textContent.includes('4.0')")
  assert p.evaluate('calls.length')==6
  p.evaluate("renderReview('ja','!')")
  p.wait_for_function("host.querySelector('.review-translation button')")
  p.evaluate("""async()=>{await host.querySelector('.review-translation button').onclick();}""")
  assert p.evaluate('calls.length')==7
  p.evaluate("delete window.Translator;renderReview('ko','!')")
  assert p.evaluate("!host.querySelector('.review-translation button')&&!!host.querySelector('.review-translation small').textContent")
  assert p.evaluate("host.querySelector('.visitor-review-body').textContent===texts.ko+'!'")
  assert p.evaluate("()=>{host.querySelector('.review-select-original').click();return String(getSelection())===texts.ko+'!'}")
  p.evaluate("""()=>{
   placeCategory.value='gift';placeCategory.dispatchEvent(new Event('change'));
   placeName.value='coffee';placeName.dispatchEvent(new Event('input'));
   if(placeCategory.value!=='gift'||placeCategory.nextElementSibling.hidden)throw Error('suggestion changed form');
   MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0]);
  }""")
  p.wait_for_selector('#editPlaceCategory',state='visible')
  if shots and width in [390,1280]:p.locator('#categoryEditor').screenshot(path=f'{shots}/after-editor-{width}.png')
  p.locator('#editPlaceCategory').select_option('walk')
  p.locator('#categoryEditor button').click()
  p.wait_for_function("MUSUBU_EXPLORE.places[0].category==='walk'&&MUSUBU_DISCOVERY.group(MUSUBU_EXPLORE.places[0])==='walk'")
  p.evaluate("placeDialog.close()")
  p.wait_for_timeout(150)
  p.evaluate('''()=>{
   const shop=MUSUBU_SHOPS.find(x=>x.directory);
   if(!shop||shop.shop_id!=='test-01'||MUSUBU_SHOPS.length!==19)throw Error('directory');
   MUSUBU_SHOP_APP.openShop(shop);
  }''')
  p.wait_for_selector('#shopDialog #editPlaceCategory',state='visible')
  assert p.locator('#editPlaceCategory option').count()==4
  p.locator('#editPlaceCategory').select_option('gift')
  p.locator('#categoryEditor button').click()
  p.wait_for_function("MUSUBU_SHOP_APP.activeShop.category==='gift'")
  p.evaluate('''()=>{
   shopDialog.close();MUSUBU_I18N.setLanguage('ko');
   Object.assign(MUSUBU_EXPLORE.places[0],{kind:'official',name:'탑정호'});
   Object.defineProperty(MUSUBU_EXPLORE.registration,'point',{get:()=>({lat:36.18,lng:127.15})});
   recommendDialog.showModal();placeName.value='탑정호';placeName.dispatchEvent(new Event('input'));
   visitEntry.open=true;
  }''')
  p.locator('#visitEntry button').filter(has_text='무료').first.click()
  p.locator('#visit-hours').fill('manual')
  p.evaluate("placeName.value='other';placeName.dispatchEvent(new Event('input'))")
  p.evaluate("placeAddress.value='fixture';placeAddress.dispatchEvent(new Event('input'))")
  p.locator('#visitEntry button').filter(has_text='10-18').first.wait_for()
  assert p.locator('#visit-hours').input_value()=='manual'
  p.evaluate("placeAddress.value=''")
  p.evaluate("placeName.value='탑정호';placeName.dispatchEvent(new Event('input'))")
  assert p.evaluate('visitEntry.scrollWidth<=visitEntry.clientWidth+1')
  if shots and width in [390,1280]:
   p.evaluate("visitEntry.scrollIntoView({block:'start'})")
   p.locator('#recommendDialog').screenshot(path=f'{shots}/after-visit-{width}.png')
  p.locator('#visitEntry button').filter(has_text='팁에 추가').click()
  assert 'manual' in p.locator('#placeTip').input_value() and '무료' in p.locator('#placeTip').input_value()
  assert not errors,errors
  print(width,'PASS single entry in 3 languages, 6 translation pairs, revision, fallback, manual override, edit and filter, shop edit, visitor facts',flush=True)
  p.close()
 b.close()
