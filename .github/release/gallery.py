"""Offline browser regression. Run python -B .github/release/gallery.py with Playwright + Chromium."""
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path.cwd()
SITE = 'https://musubu.test'
PLACE = dict(id='96403b1b-e074-412f-8f9a-eb3cc8864b97', name='탑정호', story_key='tapjeong',
             status='approved', region='nonsan', kind='official', category='scenery',
             latitude=36.1839972, longitude=127.1568266, language='ko')
TEMPLE = dict(PLACE, id='312e55ba-196c-4bc1-ad86-5f5bc5328cf3', name='관촉사',
              story_key=None, latitude=36.18832, longitude=127.11315)


def intercept(route):
    # Fulfill from the checkout. No local server, keys, remote calls or saved responses.
    url = urlsplit(route.request.url)
    if route.request.resource_type == 'media':
        return route.abort()
    if url.hostname == 'musubu.test':
        path = (ROOT / (url.path.lstrip('/') or 'index.html')).resolve()
        if path.is_relative_to(ROOT) and path.is_file():
            return route.fulfill(path=path)
    if url.path.startswith('/rest/v1/'):
        return route.fulfill(json=[PLACE, TEMPLE] if url.path == '/rest/v1/places' else [])
    return route.abort()


def gallery(page, width):
    page.evaluate("MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[1])")
    expect(page.locator('#placeDialog .visit-hours')).to_be_visible()
    if width <= 600:
        page.locator('.place-photo-all-mobile').click()
        button = page.locator('.place-photo-pick').first
        button.click()
        expect(button).to_have_attribute('aria-expanded', 'true')
    else:
        page.locator('.place-photo-tile').first.click()
    expect(page.locator('.p2-viewer[open] .licensed-photo-viewer-credit a').first).to_be_visible()
    page.wait_for_function("document.querySelector('.p2-viewer img').naturalWidth>0")
    page.locator('.p2-viewer-close').click()
    page.evaluate("document.querySelector('#placeDialog').close()")


with sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=which('chromium'),args=['--no-sandbox'])
 for w in [360,390,412,430,768,1280]:
  p=b.new_page(viewport={'width':w,'height':850},is_mobile=w<600,has_touch=w<600,reduced_motion='reduce')
  p.route('**/*',intercept)
  p.set_default_timeout(7000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(SITE,wait_until='domcontentloaded')
  p.wait_for_function('window.MUSUBU_EXPLORE?.places.length===2')
  for lang in ['ko','ja','en']:
   p.evaluate('l=>MUSUBU_I18N.setLanguage(l)',lang)
   gallery(p,w)
   assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
  p.evaluate("MUSUBU_REGION.setRegion('fukuoka')")
  p.wait_for_function("MUSUBU_REGION.current==='fukuoka'")
  p.evaluate("MUSUBU_REGION.setRegion('nonsan')")
  assert not errors,errors
  print(w,'OK')
  p.close()
