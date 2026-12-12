"""Inspect a local GTFS archive. Only explicitly reviewed, current trips can leave quarantine."""
import argparse
import csv
import datetime as dt
import io
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2] / 'routes/data/nonsan'
WEEK = 'sunday monday tuesday wednesday thursday friday saturday'.split()


def date(value):
    if not re.fullmatch(r'\d{8}', value):
        raise ValueError('date')
    return dt.datetime.strptime(value, '%Y%m%d').date().isoformat()


def seconds(value):
    if not re.fullmatch(r'(?:[0-3]?\d|4[0-7]):[0-5]\d:[0-5]\d', value):
        raise ValueError('time')
    h, m, s = map(int, value.split(':'))
    return h*3600 + m*60 + s


def rows(archive, name):
    members = [f for f in archive.infolist() if Path(f.filename).name == name + '.txt']
    if not members:
        return
    if len(members) != 1:
        raise ValueError('select one feed per zip')
    with archive.open(members[0]) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding='utf-8-sig', newline=''))


def unique(items, key):
    out = {}
    for row in items:
        if row[key] in out:
            raise ValueError('duplicate ' + key)
        out[row[key]] = row
    return out


def service_for(cal, exceptions, as_of):
    if not cal:
        raise ValueError('weekly plan missing')
    start, end = date(cal['start_date']), date(cal['end_date'])
    if not start <= as_of <= end or any(cal[d] not in ('0','1') for d in WEEK):
        raise ValueError('expired or invalid calendar')
    svc = dict(start=start, end=end, weekdays=[i for i,d in enumerate(WEEK) if cal[d]=='1'],
               add=[], remove=[])
    used = set()
    for row in exceptions:
        day = date(row['date'])
        if not start <= day <= end or day in used or row['exception_type'] not in ('1','2'):
            raise ValueError('calendar exception')
        svc['add' if row['exception_type']=='1' else 'remove'].append(day)
        used.add(day)
    if not svc['weekdays'] and not svc['add']:
        raise ValueError('empty service')
    return svc


def convert(archive, catalog, approval, as_of, held):
    # Not inferred from a filename, stop proximity, timepoint default or timetable year.
    if not all(approval.get(k) is True for k in
               ('useAllowed','officialScheduledTimes','calendarReviewed','crosswalkReviewed')):
        raise ValueError('evidence required')
    if not approval.get('source') or not approval.get('trips'):
        raise ValueError('missing review')
    wanted = approval['trips']
    trips = unique((t for t in rows(archive,'trips') if t['trip_id'] in wanted), 'trip_id')
    if trips.keys() != wanted.keys() or any(r['trip_id'] in wanted for r in rows(archive,'frequencies')):
        raise ValueError('unknown or frequency-based service')
    operators = list(rows(archive,'agency'))
    if any(a['agency_name'].strip().upper() == 'KTDB' for a in operators):
        raise ValueError('analysis-only KTDB calendar')
    if not operators or any(a['agency_timezone'] != 'Asia/Seoul' for a in operators):
        raise ValueError('timezone')
    routes = unique(rows(archive,'routes'), 'route_id')
    stops = unique(rows(archive,'stops'), 'stop_id')
    calendars = unique(rows(archive,'calendar'), 'service_id')
    exceptions, calls = defaultdict(list), defaultdict(list)
    for row in rows(archive, 'calendar_dates'):
        exceptions[row['service_id']].append(row)
    for row in rows(archive,'stop_times'):
        if row['trip_id'] in wanted:
            calls[row['trip_id']].append(row)
    result = []
    for tid, meta in wanted.items():
        trip = trips[tid]
        service = service_for(calendars.get(trip['service_id']),exceptions[trip['service_id']],as_of)
        rid, direction = meta['pattern'].split('/')
        target = catalog['routes'][rid]
        route = routes[trip['route_id']]
        if (rid in held or target.get('review') or target.get('orderReview') or
                target['status'] != 'listed' or trip['route_id'] != meta['route_id'] or
                route['route_type'] != '3' or route['route_short_name'] != target['number'] or
                direction not in ('0','1') or (direction == '1' and target['turn'] is None)):
            raise ValueError('route or direction')
        start = target['turn'] if direction == '1' else 0
        end = target['turn'] if direction == '0' and target['turn'] is not None else len(target['stops'])-1
        ordered = sorted(calls[tid],key=lambda r:int(r['stop_sequence']))
        if len(ordered) < 2 or len(ordered) != len(meta['orders']):
            raise ValueError('incomplete chain')
        previous_order, previous_time, previous_seq = start-1, -1, -1
        out = []
        for row, order in zip(ordered,meta['orders']):
            sid = approval['stopIds'][row['stop_id']]
            if (type(order) is not int or not previous_order < order <= end or
                    target['stops'][order] != sid or sid in catalog['conflicts'] or
                    int(row['stop_sequence']) <= previous_seq):
                raise ValueError('stop identity/order')
            name, lng, lat = catalog['stops'][sid]
            point = stops[row['stop_id']]
            offset = math.hypot((float(point['stop_lon'])-lng)*math.cos(math.radians(lat)),
                                float(point['stop_lat'])-lat)*111195
            norm = lambda s: re.sub(r'[\s.·()]','',s)
            if not offset <= 45 or norm(point['stop_name']) != norm(name):
                raise ValueError('stop conflict')
            a,b = seconds(row['arrival_time']),seconds(row['departure_time'])
            if row.get('timepoint') != '1' or not previous_time < a <= b:
                raise ValueError('unverified time')
            out.append(dict(order=order,stopId=sid,arrival=a,departure=b,
                            pickup=row.get('pickup_type','') in ('','0'),
                            dropoff=row.get('drop_off_type','') in ('','0')))
            previous_order, previous_time, previous_seq = order,b,int(row['stop_sequence'])
        result.append(dict(id=tid,pattern=meta['pattern'],source=approval['source'],verified=True,
                           calls=out,service=service))
    return dict(trips=result,walks=[])


def inventory(archive,catalog):
    # Aggregate only. Same-number lines elsewhere are not coverage.
    xyz = {(round(x,2),round(y,2)) for _,x,y in catalog['stops'].values()}
    area = {(x+i,y+j) for x,y in ((round(x*100),round(y*100)) for x,y in xyz)
            for i in (-1,0,1) for j in (-1,0,1)}
    nearby = {s['stop_id'] for s in rows(archive,'stops')
              if s.get('stop_lon') and s.get('stop_lat') and
              (round(float(s['stop_lon'])*100),round(float(s['stop_lat'])*100)) in area}
    touched, points = set(), Counter()
    for r in rows(archive,'stop_times'):
        if r['stop_id'] in nearby:
            touched.add(r['trip_id'])
            points[r.get('timepoint') or 'unspecified'] += 1
    lines, shapes, services = set(), set(), set()
    for t in rows(archive,'trips'):
        if t['trip_id'] in touched:
            lines.add(t['route_id'])
            services.add(t['service_id'])
            if t.get('shape_id'):
                shapes.add(t['shape_id'])
    return dict(files=[Path(p).name for p in archive.namelist() if p.endswith('.txt')],
                nearbyStops=len(nearby),candidateTrips=len(touched),timepoints=points,
                candidateRoutes=len(lines),shapeReferences=len(shapes),
                dateRanges=sorted({(r['start_date'],r['end_date']) for r in rows(archive,'calendar')
                                   if r['service_id'] in services}),
                exceptions=sum(r['service_id'] in services for r in rows(archive,'calendar_dates')))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('zip')
    parser.add_argument('--review',type=Path)
    opts = parser.parse_args()
    data = json.loads((ROOT/'catalog.json').read_text())
    with ZipFile(opts.zip) as z:
        if opts.review:
            holds = {r['routeId'] for r in csv.DictReader((ROOT/'levels.csv').open()) if r['level']=='D'}
            today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
            report = convert(z,data,json.loads(opts.review.read_text()),today,holds)
        else:
            report = inventory(z,data)
    print(json.dumps(report,ensure_ascii=False))
