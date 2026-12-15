"""Offline integration checks. Run python -B tools/nonsan/browser_fukuoka.py with Playwright and Chromium."""
from datetime import datetime
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

from browser_check import PLACE, SITE, intercept

PARK = dict(PLACE, id='ceb3134d-f2f8-4203-b3ac-4df8a935edd0', name='오호리공원', story_key='ohori',
            region='fukuoka', latitude=33.586, longitude=130.376)
CAFE = dict(PARK, id='00000000-0000-4000-b000-000000000001', name='Sample café',
            story_key=None, kind='resident', category='dessert')


def intercept_jp(route):
    path = urlsplit(route.request.url).path
    if path == '/rest/v1/places':
        return route.fulfill(json=[PARK, CAFE])
    if path.startswith('/tiles/'):
        return route.fulfill(content_type='image/svg+xml', body=(
            '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'
            '<rect width="256" height="256" fill="#eee"/></svg>'))
    return intercept(route)


# The Google SDK fails to initialise. Use the existing, permitted Leaflet fallback with
# offline tiles. Exercise the actual subway and shuttle code with synthetic ORS walks.
MOCK_JP = """()=>{
    window.calls=[];
    window.MUSUBU_MAP_CONFIG={...MUSUBU_MAP_CONFIG,routeTileUrl:null,
        tileUrl:'https://musubu.test/tiles/{z}/{x}/{y}',attribution:'Offline tiles'};
    L.Map.addInitHook(function(){
        if(this.getContainer().classList.contains('travel-canvas'))window.journeyMap=this;
    });
    MUSUBU_ACCOUNT.ensure=async()=>{};
    Object.defineProperty(MUSUBU_ACCOUNT.db,'functions',{value:{invoke:async(name,{body})=>{
        calls.push(body.operation||body.mode);
        if(body.operation||body.mode==='transit')return {data:{ok:false,reason:'provider_auth'}};
        const geometry=[body.origin,body.destination].map(p=>[p.lng,p.lat]);
        const leg={mode:body.mode,durationS:300,distanceM:360,geometry};
        return {data:{...leg,ok:true,provider:'ors',legs:[leg],queriedAt:new Date().toISOString()}};
    }}});
}"""


def choose(page, index, name):
    page.locator('.travel-endpoints input').nth(index).fill(name)
    page.get_by_role('option').filter(has_text=name).first.click()


def swipe(page, x, y, dy):
    session = page.context.new_cdp_session(page)
    for i in range(7):
        session.send('Input.dispatchTouchEvent', {
            'type': 'touchStart' if i == 0 else 'touchMove',
            'touchPoints': [{'x': x, 'y': y+dy*i/6}]
        })
    session.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    session.detach()


def check_map(page, width, card):
    mobile = width < 850
    card.tap() if mobile else card.click()
    viewer = page.locator('.travel-viewer[open]')
    canvas = viewer.locator('.travel-canvas')
    expect(canvas).to_have_attribute('data-map-state', 'error')
    viewer.locator('.journey-map-error-actions button').last.click()
    expect(canvas).to_have_attribute('data-map-state', 'fallback')
    expect(canvas).to_have_attribute('data-map-provider', 'leaflet')
    expect(canvas.locator('.leaflet-tile-loaded').first).to_be_visible()
    expect(canvas.locator('.journey-map-credit-line')).to_contain_text('Offline tiles')
    expect(canvas.locator('path[stroke-width="6"]').first).to_be_visible()
    expect(canvas.locator('path[stroke-dasharray]').first).to_be_visible()
    expect(canvas.locator('.journey-pin-label.stop')).to_have_count(2)
    expect(canvas).to_contain_text('탑승')
    expect(canvas).to_contain_text('하차')
    zoom = page.evaluate('journeyMap.getZoom()')
    box = canvas.bounding_box()
    x, y = box['x']+box['width']/2, box['y']+box['height']/2
    for action, change in [('in', 1), ('out', 0)]:
        if mobile:
            session = page.context.new_cdp_session(page)
            for i in range(9):
                r = 60+5*i if change else 100-5*i
                session.send('Input.dispatchTouchEvent', {
                    'type': 'touchStart' if i == 0 else 'touchMove',
                    'touchPoints': [{'x': x-r, 'y': y, 'id': 1}, {'x': x+r, 'y': y, 'id': 2}]
                })
            session.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            session.detach()
        else:
            page.mouse.move(x, y)
            page.mouse.wheel(0, -40 if change else 40)
        page.wait_for_function('n=>journeyMap.getZoom()===n', arg=zoom+change)
    panel = viewer.locator('aside')
    if mobile:
        expect(viewer).to_have_attribute('data-mobile-sheet', 'half')
        bounds, sheet = canvas.bounding_box(), viewer.locator('.journey-mobile-sheet')
        assert abs(bounds['y'] + bounds['height'] - panel.bounding_box()['y']) < 2
        swipe(page, width/2, sheet.bounding_box()['y']+15, 90)
        expect(viewer).to_have_attribute('data-mobile-sheet', 'peek')
        assert canvas.bounding_box()['height'] > bounds['height']
        swipe(page, width/2, sheet.bounding_box()['y']+15, -90)
        expect(viewer).to_have_attribute('data-mobile-sheet', 'half')
        if width==412:
            for i in range(8):
                target=viewer.locator('.mobile-route-card .mobile-card-label').first
                if i%2==0:
                    target.evaluate("n=>n.addEventListener('touchend',e=>e.preventDefault(),{once:true,passive:false})")
                target.tap()
                expect(viewer).to_have_attribute('data-mobile-page','detail')
                expect(viewer).to_have_attribute('data-mobile-sheet','full')
                viewer.locator('.mobile-back').first.tap()
                expect(viewer).to_have_attribute('data-mobile-page','list')
        page.wait_for_timeout(500)  # allow pinch/swipe gesture suppression to end
        viewer.locator('.mobile-route-card .mobile-card-label').first.tap()
        expect(viewer).to_have_attribute('data-mobile-sheet', 'full')
        expect(viewer).to_have_attribute('data-mobile-page', 'detail')
        assert canvas.bounding_box()['height'] < bounds['height']
        swipe(page, width/2, 740, -180)
        page.wait_for_function("document.querySelector('.travel-viewer aside').scrollTop>0")
    else:
        toggle = viewer.locator('.journey-panel-toggle')
        toggle.click()
        expect(toggle).to_have_attribute('aria-expanded', 'false')
        toggle.click()
        expect(toggle).to_have_attribute('aria-expanded', 'true')
    expect(panel.locator('.journey-ride')).to_have_count(2)
    expect(panel.locator('.journey-alight')).to_have_count(2)
    expect(panel).to_contain_text('0~6분')
    expect(panel).to_contain_text('09:15')
    if mobile:
        # A fling can still be scrolling when the first nonzero scrollTop is
        # observed. Wait for the real panel to settle before tapping Back.
        page.wait_for_function('''() => {
            const el = document.querySelector('.travel-viewer aside');
            const now = performance.now();
            if (el.scrollTop !== window.lastPanelTop) {
                window.lastPanelTop = el.scrollTop;
                window.stableSince = now;
            }
            return now - window.stableSince > 350;
        }''')
        viewer.locator('.mobile-back').tap()
        expect(viewer).to_have_attribute('data-mobile-page', 'list')
        expect(viewer).to_have_attribute('data-mobile-sheet', 'half')
    viewer.locator('.p2-viewer-close').click()
    expect(viewer).to_have_count(0)
    expect(card).to_be_visible()


def check(chromium, width):
    mobile = width < 850
    context = chromium.new_context(viewport={'width': width, 'height': 850}, is_mobile=mobile,
                                   has_touch=mobile, timezone_id='Asia/Tokyo', reduced_motion='reduce',
                                   service_workers='block')
    context.route('**/*', intercept_jp)
    page = context.new_page()
    page.set_default_navigation_timeout(30000)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.clock.set_fixed_time(datetime.fromisoformat('2026-12-14T09:00:00+09:00'))
    page.goto(SITE+'/?lang=ko&region=fukuoka')
    page.wait_for_function('window.MUSUBU_EXPLORE?.places.length===2')
    page.evaluate(MOCK_JP)

    page.evaluate("MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[1])")
    expect(page.locator('#placeDialog')).to_contain_text('Sample café')
    expect(page.locator('.visit-route-launch[open]')).to_be_visible()
    page.evaluate("document.querySelector('#placeDialog').close()")
    page.evaluate("MUSUBU_OPEN_INTERNAL_DIRECTIONS(MUSUBU_EXPLORE.places[0])")
    expect(page.locator('#placeDialog .visit-hours')).to_be_visible()
    choose(page, 0, '하카타역')
    search = page.locator('.route-search')
    card = page.locator('.route-result .journey-summary-card').first
    search.click()
    expect(card.locator('.journey-estimated-arrival')).to_contain_text('09:26')
    expect(card.locator('.mobile-bus')).to_contain_text('09:10')
    expect(card.locator('.mobile-segment[data-mode=subway]')).to_be_visible()
    assert page.evaluate('calls') == ['walk', 'walk']
    for mode in ('bike', 'car', 'walk'):
        btn = page.locator('.travel-modes button[data-mode='+mode+']')
        btn.tap() if mobile else btn.click()
        expect(btn).to_have_attribute('aria-pressed', 'true')
        expect(card.locator('.mobile-trip[data-mode='+mode+']')).to_have_count(1)
        summary = card.locator('.mobile-trip' if mobile else '.journey-summary-line')
        expect(summary).to_be_visible()
        expect(summary).to_contain_text('5분')
        expect(card.locator('.journey-estimated-arrival')).to_have_count(0)
    assert page.evaluate("calls.filter(m=>m!=='map-config')") == ['walk', 'walk', 'bike', 'car', 'walk']

    choose(page, 1, '국제선')
    page.locator('.travel-modes button[data-mode=transit]').click()
    expect(card.locator('.journey-estimated-arrival')).to_contain_text('09:40')
    expect(card.locator('.mobile-segment[data-mode=shuttle]')).to_be_visible()
    expect(card.locator('.mobile-trip-cost')).to_contain_text('환승 1회')
    expect(card.locator('.mobile-trip-cost')).to_contain_text('¥260')
    check_map(page, width, card)
    expect(card.locator('.mobile-plan')).to_contain_text('대기 9분')
    before = page.evaluate('calls')
    for lang in ('ja', 'en', 'ko'):
        page.evaluate('lang=>MUSUBU_I18N.setLanguage(lang)', lang)
        expect(page.locator('html')).to_have_attribute('lang', lang)
        expect(card.locator('.journey-estimated-arrival')).to_contain_text('09:40')
        expect(card.locator('.mobile-trip-cost')).to_contain_text('260')
        assert card.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        assert page.evaluate('calls') == before

    page.locator('.journey-time-choice button').last.click()
    page.locator('.journey-time-when input').fill('2026-12-15T09:00')
    choose(page, 0, '今宿駅')
    choose(page, 1, '姪浜駅北口')
    search.click()
    expect(card.locator('.mobile-bus')).to_contain_text('09:30')
    expect(card.locator('.journey-estimated-arrival')).to_contain_text('09:51')
    expect(page.locator('.journey-time-when input')).to_have_value('2026-12-15T09:00')
    assert page.evaluate('calls') == before
    choose(page, 0, '규슈산업대학 (')
    choose(page, 1, '하카타역')
    search.click()
    rail = page.locator('.journey-rail-card')
    expect(rail).to_contain_text('九産大前')
    expect(rail.locator('a[href^="https://www.google.com/maps"]')).to_be_visible()
    expect(card).to_have_count(0)
    rail.locator('details summary').click()
    expect(rail.locator('details')).to_contain_text('CC BY 4.0')
    expect(rail.locator('details')).to_contain_text('九州産業大学')
    assert page.evaluate('calls') == before
    assert not errors, errors
    print(f'{width}px Fukuoka OK {before}', flush=True)
    context.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which('chromium'))
        print('Chromium', browser.version, 'offline')
        for size in (360, 390, 412, 430, 768, 1280):
            check(browser, size)
        browser.close()
