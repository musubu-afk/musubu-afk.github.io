"""Offline regression for deployments with the original schema and no feature grants."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit

root=Path.cwd()
place=dict(id='96403b1b-e074-412f-8f9a-eb3cc8864b97',name='Fixture',category='meal',language='ko',latitude=36.18,longitude=127.15,region='nonsan',kind='resident',status='approved',is_example=False)
flags=['categoryEditing','approvedShopDirectory','shopCategoryEditing','visitInfoEnabled','officialVisitFeed']
bad=[]
def handle(route):
    url=urlsplit(route.request.url)
    if any(key in route.request.url for key in ['category_version','category_manual','visit_details','approved_shop_directory','edit_shop_category','edit_place_category','official-facts.json','approved-shops.js']):
        bad.append(url.path)
        return route.abort()
    if url.hostname=='musubu.test':
        path=(root/(url.path.lstrip('/') or 'index.html')).resolve()
        if path.is_relative_to(root) and path.is_file():
            return route.fulfill(path=path)
    if url.path.startswith('/rest/v1/'):
        return route.fulfill(json=[place] if url.path=='/rest/v1/places' else [])
    route.abort()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=which('chromium'))
    for w in [390,1280]:
        p=b.new_page(viewport={'width':w,'height':860})
        p.route('**/*',handle)
        p.on('pageerror',lambda e:bad.append(str(e)))
        p.goto('https://musubu.test/',timeout=60000)
        p.wait_for_function('window.MUSUBU_EXPLORE?.places.length===1 && document.getElementById("visitEntry")')
        assert p.evaluate('flags=>flags.every(k=>MUSUBU_MAP_CONFIG[k]!==true)',flags)
        p.evaluate("MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0])")
        p.wait_for_selector('.travel-mode-bar')
        assert not p.locator('#categoryEditor').count()
        p.evaluate("placeDialog.close();MUSUBU_SHOP_APP.openShop(MUSUBU_SHOPS[0])")
        assert p.evaluate("MUSUBU_SHOPS.length===18 && MUSUBU_SHOPS.every(s=>s.is_demo) && shopDialog.open")
        p.evaluate("shopDialog.close();recommendDialog.showModal();visitEntry.open=true")
        assert p.locator('#visitEntry button:visible').count()>=1
        assert not bad,bad
        print(w,'PASS original schema, five flags off, place, directions, demo, visit tip')
        p.close()
    b.close()
