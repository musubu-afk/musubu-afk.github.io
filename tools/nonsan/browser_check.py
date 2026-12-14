"""Offline browser regression. Run python -B tools/nonsan/browser_check.py with Playwright + Chromium."""
from datetime import datetime
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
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


# Synthetic routing responses exercise the real service, rendering and language change code.
MOCK = """scenario => {
  window.calls = [];
  const now = Date.now(), start = scenario==='future' ? now+86400000 : now;
  const at = m => new Date(start + m*60000).toISOString();
  const walk = {mode:'walk', durationS:300, distanceM:340};
  const ride = {mode:'bus', label:'419', board:'논산역', alight:'탑정호', stops:25,
    boardPoint:[127.0918631,36.207833], alightPoint:[127.1593501,36.177102],
    departAt:at(scenario==='missed'?2:10), arriveAt:at(30),
    durationS:(scenario==='missed'?28:20)*60, distanceM:8000};
  MUSUBU_ACCOUNT.ensure = async () => {};
  Object.defineProperty(MUSUBU_ACCOUNT.db, 'functions', {value:{invoke: async (name, {body}) => {
    calls.push(body.operation || body.mode);
    if(body.operation==='map-config') return {data:{ok:false,reason:'provider_auth'}};
    if(body.operation==='bus-arrivals'){
      const arrivals = [120,480].map(seconds=>({routeName:'419',seconds}));
      return {data:scenario==='missed'
        ? {ok:true,queriedAt:at(0),arrivals}
        : {ok:false,reason:'no_arrivals',queriedAt:at(0)}};
    }
    if(scenario==='future' && Date.parse(body.departureTime)!==start) return {data:{ok:false}};
    if(scenario==='quota') return {data:{ok:false,reason:'quota'}};
    return {data:{ok:true,provider:'google',timing:'scheduled',queriedAt:new Date(now).toISOString(),
      legs:[walk,ride,walk],distanceM:8680,durationS:2100,arrivalAt:at(35)}};
  }}});
}"""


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


def check(browser, width, scenario):
    mobile = width <= 850
    context = browser.new_context(viewport={'width': width, 'height': 850},
                                  is_mobile=mobile, has_touch=mobile, timezone_id='Asia/Seoul',
                                  reduced_motion='reduce', service_workers='block')
    context.route('**/*', intercept)
    page = context.new_page()
    page.set_default_navigation_timeout(30000)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.clock.set_fixed_time(datetime.fromisoformat('2026-12-14T09:00:00+09:00'))
    page.goto(SITE + '/?lang=ko')
    page.wait_for_function("window.MUSUBU_EXPLORE?.places.length===2")
    if scenario == 'scheduled':
        gallery(page, width)
    page.evaluate(MOCK, scenario)
    page.evaluate("MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0])")
    page.locator('.travel-endpoints input').first.fill('논산역')
    page.get_by_role('option').filter(has_text='논산역').first.click()
    if scenario == 'future':
        page.locator('.journey-time-choice button').last.click()
        page.locator('.journey-time-when input').fill('2026-12-15T09:00')
    page.locator('.route-search').click()
    for lang in ('ko', 'ja', 'en'):
        if scenario == 'future' and lang == 'ja':
            # Resizing while switching languages must preserve the specific departure date.
            page.set_viewport_size({'width': 390, 'height': 850})
        if lang != 'ko':
            page.evaluate('lang=>MUSUBU_I18N.setLanguage(lang)', lang)
        expect(page.locator('html')).to_have_attribute('lang', lang)
        expect(page.locator('.visit-route-launch[open]')).to_be_visible()
        display = page.locator('.route-result .nonsan-reference' if scenario == 'quota'
                               else '.route-result .journey-summary-card')
        expect(display).to_be_visible()
        if scenario == 'quota':
            warning = {'ko': '무료 조회 한도', 'ja': '無料検索の制限', 'en': 'Search limit reached'}
            expect(page.locator('.route-status')).to_contain_text(warning[lang])
            expect(display.locator('details').first).to_be_visible()
            expect(page.locator('.route-links a[href^="https://www.google.com/maps"]')).to_be_visible()
        else:
            title = {'ko': '검색된 경로', 'ja': '検索結果', 'en': 'Routes found'}
            expect(page.locator('.journey-result-count')).to_contain_text(title[lang])
            expect(display).to_contain_text('419')
            if scenario == 'future':
                expect(display.locator('.journey-estimated-arrival')).to_contain_text('09:35')
                expect(page.locator('.journey-result-basis')).to_contain_text('09:00')
                expect(page.locator('.journey-time-when input')).to_have_value('2026-12-15T09:00')
            elif scenario == 'scheduled':
                expect(display.locator('.journey-estimated-arrival')).to_contain_text('09:35')
            else:
                expect(display).not_to_contain_text('09:35')
                expect(display.locator('.mobile-bus')).to_contain_text('09:08')
                expect(page.locator('.route-result .journey-recalc')).to_be_visible()
        assert display.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (width, scenario, lang)
        calls = page.evaluate('calls')
        assert calls == (['transit'] if scenario in ('quota', 'future') else ['transit', 'bus-arrivals']), calls
        assert not errors, errors
    if scenario in ('scheduled', 'missed'):
        # A missing Maps configuration must leave both the step list and the summary intact.
        display.click()
        viewer = page.locator('.travel-viewer[open]')
        expect(viewer.locator('.travel-canvas')).to_have_attribute('data-map-state', 'error')
        if mobile:
            expect(viewer).to_have_attribute('data-mobile-sheet', 'half')
            viewer.locator('.mobile-route-card').click()
            expect(viewer).to_have_attribute('data-mobile-sheet', 'full')
        expect(viewer.locator('.journey-live-status')).to_be_visible()
        summary = viewer.locator('.mobile-detail-head' if mobile else '.journey-route-option')
        expect(summary).to_be_visible()
        expect(summary).to_contain_text('09:35' if scenario == 'scheduled' else '09:08')
        if scenario == 'missed':
            expect(viewer).not_to_contain_text('09:35')
        viewer.locator('.p2-viewer-close').click()
        expect(viewer).to_have_count(0)
        if scenario == 'missed':
            page.locator('.route-result .journey-recalc').click()
            expect(display.locator('.mobile-bus')).to_contain_text('09:08')
        calls = page.evaluate('calls')
        assert calls == ['transit', 'bus-arrivals', 'map-config'] + (
            ['transit'] if scenario == 'missed' else []), calls
        assert not errors, errors
    print(f'{width}px {scenario} ko → ja → en OK {calls}', flush=True)
    context.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=which('chromium'))
        print('Chromium', chromium.version, 'offline')
        check(chromium, 1280, 'future')
        for size in (360, 390, 412, 430, 768, 1280):
            for case in ('scheduled', 'quota', 'missed'):
                check(chromium, size, case)
        chromium.close()
