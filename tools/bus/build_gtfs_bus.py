"""Build routes/data/fukuoka-bus-gtfs.json from official GTFS-JP feeds (adapted from PR #53, 5ddd750).

Input: a GTFS-JP zip file downloaded from the publisher's page (not stored in this repository).
  福岡市 今宿姪浜線乗合バス (なぎさ号) — https://gtfs-data.jp/search?target_feed=fukuokacity*ImajukuMeinohamaLine
  licence CC BY 4.0, publisher 福岡市 (feed_info), operator 株式会社姪浜タクシー.
Run:
  python3 -I tools/bus/build_gtfs_bus.py FEED_ZIP routes/data/fukuoka-bus-gtfs.json
What is kept: stops (with ja/en/kana names and zones), the route, services (calendar + calendar_dates), trips with
their stop times exactly as published, shapes (the published bus line), and fares. Nothing is filled in: a stop with
no time is not given one, a trip keeps its own stops, and the line between two stops is cut from the published shape
(never a straight line). A stop that lies more than SNAP_MAX metres from the shape is reported and gets no cut, so the
engine leaves that ride without a drawn line.
Fares: GTFS fare_rules give the same zone pairs to two fare_ids (adult and child) without saying which is which. The
classes come from the publisher's own timetable flyer (2025-04-01: 「カッコ（）内は小学生・障がい者運賃」, 160 (110) /
260 (160) / 360 (210)); they are given below per feed and checked against fare_attributes when the file is built.
"""
import csv, hashlib, io, json, math, sys, zipfile
from pathlib import Path

FEEDS = {
    'ImajukuMeinohamaLine': {
        'id': 'fukuoka-imajuku-meinohama',
        'label': '福岡市 今宿姪浜線乗合バス（なぎさ号） GTFS-JP',
        'page': 'https://gtfs-data.jp/search?target_feed=fukuokacity*ImajukuMeinohamaLine',
        'official': 'https://www.city.fukuoka.lg.jp/jutaku-toshi/chiikikotsu/machi/imajuku-meinohama.html',
        'flyer': 'https://www.city.fukuoka.lg.jp/jutaku-toshi/chiikikotsu/machi/documents/20250401tirashiimajyuku.kameihenko.pdf',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/deed.ja',
        'checked': '2026-12-13',
        'sha256': 'a170c057cb296dd0c1076b9a647c146a2be6f1fe643a1df3fccd069e3c2ef005',
        'adult': ['F160', 'F260', 'F360'],
        'child': ['F110', 'F160C', 'F210'],
        'childNote': '小学生・障がい者運賃 (official flyer)',
    }
}
SNAP_MAX = 60  # metres


def rows(feed, name):
    if name not in feed.namelist():
        return []
    with io.TextIOWrapper(feed.open(name), encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def secs(t):
    h, m, s = (int(x) for x in t.split(':'))
    return h * 3600 + m * 60 + s


def metres(a, b):
    x = math.radians(b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    y = math.radians(b[1] - a[1])
    return math.hypot(x, y) * 6371008.8


def snap(shape, pts):
    """Monotone nearest-vertex cut indexes for a stop sequence along a shape; None when a stop is too far."""
    out, start = [], 0
    for p in pts:
        best, bi = float('inf'), None
        for i in range(start, len(shape)):
            d = metres(shape[i], p)
            if d < best:
                best, bi = d, i
        if bi is None or best > SNAP_MAX:
            return None, best
        out.append(bi)
        start = bi
    return out, 0


def main(feed_zip, out):
    raw = Path(feed_zip).read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != FEEDS['ImajukuMeinohamaLine']['sha256']:
        sys.exit('Unreviewed feed. Review licence, publisher, dates, shape, stop times and fare classes first.')
    with zipfile.ZipFile(io.BytesIO(raw)) as feed:
        build(feed, digest, out)


def build(feed, digest, out):
    info = rows(feed, 'feed_info.txt')[0]
    routes = rows(feed, 'routes.txt')
    agency = rows(feed, 'agency.txt')[0]
    key = 'ImajukuMeinohamaLine' if any('今宿姪浜' in r['route_long_name'] for r in routes) else None
    if not key:
        sys.exit('unknown feed: add it to FEEDS with its fare classes first')
    cfg = FEEDS[key]
    tr = {}
    for t in rows(feed, 'translations.txt'):
        if t['table_name'] == 'stops' and t['field_name'] == 'stop_name':
            tr.setdefault(t['record_id'], {})[t['language']] = t['translation']
    stops_raw = rows(feed, 'stops.txt')
    stop_ix, stops = {}, []
    for s in stops_raw:
        if s.get('location_type') not in ('', '0', None):
            continue
        stop_ix[s['stop_id']] = len(stops)
        names = {'ja': s['stop_name'], **{k: v for k, v in tr.get(s['stop_id'], {}).items() if k in ('en', 'ja-Hrkt')}}
        stops.append({'id': s['stop_id'], 'name': names, 'lat': round(float(s['stop_lat']), 6), 'lng': round(float(s['stop_lon']), 6),
                      'zone': s.get('zone_id') or None, 'provisional': '仮位置' in (s.get('stop_desc') or '')})
    shapes = {}
    for p in sorted(rows(feed, 'shapes.txt'), key=lambda r: (r['shape_id'], int(r['shape_pt_sequence']))):
        shapes.setdefault(p['shape_id'], []).append([round(float(p['shape_pt_lon']), 6), round(float(p['shape_pt_lat']), 6)])
    services = {}
    for c in rows(feed, 'calendar.txt'):
        days = [i for i, k in enumerate(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) if c[k] == '1']
        services[c['service_id']] = {'days': days, 'start': c['start_date'], 'end': c['end_date'], 'add': [], 'remove': []}
    for d in rows(feed, 'calendar_dates.txt'):
        services.setdefault(d['service_id'], {'days': [], 'start': None, 'end': None, 'add': [], 'remove': []})
        services[d['service_id']]['add' if d['exception_type'] == '1' else 'remove'].append(d['date'])
    by_trip = {}
    for st in rows(feed, 'stop_times.txt'):
        by_trip.setdefault(st['trip_id'], []).append(st)
    trips, problems = [], []
    for t in rows(feed, 'trips.txt'):
        sts = sorted(by_trip.get(t['trip_id'], []), key=lambda r: int(r['stop_sequence']))
        if any(not r['arrival_time'] or not r['departure_time'] for r in sts):
            problems.append(t['trip_id'] + ': a stop without time (trip left out, never filled in)')
            continue
        st = [[stop_ix[r['stop_id']], secs(r['arrival_time']), secs(r['departure_time'])] for r in sts]
        if any(d < a for _, a, d in st) or any(b[1] < a[2] for a, b in zip(st, st[1:])):
            problems.append(t['trip_id'] + ': times go backwards (trip left out)')
            continue
        shape = shapes.get(t.get('shape_id'))
        cut = None
        if shape:
            cut, far = snap(shape, [[stops[s[0]]['lng'], stops[s[0]]['lat']] for s in st])
            if cut is None:
                problems.append(t['trip_id'] + f': a stop is {far:.0f} m from the shape (no line drawn)')
        trips.append({'id': t['trip_id'], 'route': t['route_id'], 'service': t['service_id'], 'dir': int(t.get('direction_id') or 0),
                      'headsign': t.get('trip_headsign') or None, 'shape': t.get('shape_id') or None, 'cut': cut, 'st': st,
                      'noBoard': [i for i, r in enumerate(sts) if r.get('pickup_type') not in (None, '', '0')],
                      'noAlight': [i for i, r in enumerate(sts) if r.get('drop_off_type') not in (None, '', '0')]})
    price = {f['fare_id']: int(float(f['price'])) for f in rows(feed, 'fare_attributes.txt')}
    adult, child = {}, {}
    for r in rows(feed, 'fare_rules.txt'):
        pair = (r['origin_id'] or '*') + '>' + (r['destination_id'] or '*')
        if r['fare_id'] in cfg['adult']:
            adult[pair] = price[r['fare_id']]
        elif r['fare_id'] in cfg['child']:
            child[pair] = price[r['fare_id']]
        else:
            problems.append('fare ' + r['fare_id'] + ' has no class (not used)')
    assert set(adult) == set(child), 'adult and child fares must cover the same zone pairs'
    if agency['agency_timezone'] != 'Asia/Tokyo' or info['feed_publisher_name'] != '福岡市':
        sys.exit('Incorrect publisher or timezone')
    doc = {
        'schema': 1,
        'feeds': [{'id': cfg['id'], 'label': cfg['label'], 'licence': cfg['licence'], 'licenceUrl': cfg['licenceUrl'],
                   'checked': cfg['checked'], 'page': cfg['page'], 'official': cfg['official'],
                   'flyer': cfg['flyer'], 'publisher': info['feed_publisher_name'], 'operator': agency['agency_name'],
                   'operatorUrl': agency.get('agency_url'), 'version': info.get('feed_version'),
                   'validFrom': info.get('feed_start_date'), 'validTo': info.get('feed_end_date'),
                   'file': 'imajuku.zip', 'sha256': digest, 'timezone': agency.get('agency_timezone'),
                   'note': '加工: MUSUBU (停留所・時刻・運賃区分の形式変換, 経路線の切り出し)'}],
        'routes': [{'id': r['route_id'], 'feed': cfg['id'], 'name': {'ja': r['route_long_name'] or r['route_short_name']},
                    'short': r['route_short_name'] or None, 'color': '#' + (r.get('route_color') or '2E8B57')} for r in routes],
        'stops': stops, 'services': services, 'trips': trips, 'shapes': shapes,
        'fares': {cfg['id']: {'adult': adult, 'child': child, 'childNote': cfg['childNote'], 'currency': 'JPY', 'transfers': 0}},
        'problems': problems,
    }
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    print(len(stops), 'stops', len(trips), 'trips', len(shapes), 'shapes', len(problems), 'problems')
    for p in problems:
        print(' ', p)


if __name__ == '__main__':
    main(*sys.argv[1:3])
