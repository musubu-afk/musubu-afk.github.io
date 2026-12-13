"""Compile factual Nonsan stop, route and schedule indexes in a fresh review directory."""
import argparse
import csv
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
import re
import tempfile


def require(ok, label):
    if not ok:
        raise ValueError(label)


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n')


def point(x, y):
    require(124 < x < 132 and 33 < y < 39, 'Invalid WGS84 location')
    return [x, y]


def unique(rows, key):
    result = {}
    for row in rows:
        identity = row[key]
        require(identity and identity not in result, f'Duplicate or empty {key} {identity}')
        result[identity] = row
    return result


def normalized_time(t):
    if not t:
        return None
    t = t.replace(':', '')
    require(re.fullmatch('[0-2][0-9][0-5][0-9]', t), 'Bad service time')
    return t[:2] + ':' + t[2:]


def hours(day, count, first, last, back_first, back_last, shortest, longest):
    require(day in ('평일', '토요일', '공휴일', '매일', '비정기') and int(count) > 0, 'Unknown service')
    return [day, int(count), *map(normalized_time, [first, last, back_first, back_last]),
            int(shortest) or None, int(longest) or None]


def portal_files(ts, national):
    with ts.open(encoding='cp949', newline='') as fh:
        schedules = {}
        for row in csv.reader(fh):
            if re.fullmatch('290[0-9]{6}', row[0]):
                schedules.setdefault(row[0], []).append(hours(*row[1:]))
    with national.open(encoding='cp949', newline='') as fh:
        stops = unique([s for s in csv.reader(fh) if s[6] == '34060'], 0)
    require(schedules and stops, 'Empty government file')
    return schedules, stops


def shape(rows):
    # Never join across a missing link or invent geometry between stop locations.
    vertices = []
    link, vertex = -1, -1
    for row in rows:
        xy = point(row['coordsX'], row['coordsY'])
        if row['linkSeq'] != link:
            require(row['linkSeq'] == link + 1 and (not vertices or vertices[-1] == xy), 'Broken shape')
            link, vertex = row['linkSeq'], -1
        require(row['vertexSeq'] == vertex + 1, 'Broken vertex order')
        vertex += 1
        if not vertices or vertices[-1] != xy:
            vertices.append(xy)
    require(len(vertices) > 2, 'Missing shape')
    return vertices


def build(folder, ts, national, checked, with_lines):
    schedules, national_stops = portal_files(ts, national)
    municipal = read(Path(__file__).resolve().parents[2] / '.github/review/nonsan/municipal.json')
    hold = {n for issue in municipal['conflicts'] for n in issue.get('hold', [])}
    routes = unique(read(folder / 'routes.json'), 'routeId')
    current = unique(read(folder / 'ts-map')['data'], 'stationId')
    tago = read(folder / 'tago.json') if (folder / 'tago.json').exists() else None
    require(routes and current, 'Empty TS-BIS result')
    conflicts, lines, stops, network = {}, {}, {}, {}
    def register(s):
        sid = 'TSB' + s['stationId']
        item = [s['stationKnm'], *point(s['coordsX'], s['coordsY'])]
        require(item[0] and stops.setdefault(sid, item) == item, 'Inconsistent stop ' + sid)
        return sid
    for s in current.values():
        require(s['adminId'] == '290', 'Foreign registry')
        register(s)
    for rid, row in routes.items():
        require(row['adminId'] == '290' and re.fullmatch('290[0-9]{6}', rid), 'Invalid route ' + rid)
        key = 'TSB' + rid
        def load(kind):
            raw = read(folder / 'official' / f'_{rid}_{kind}')
            require(raw['success'] and raw['data'], 'Missing ' + kind + rid)
            return raw['data']
        seq = load('stations')
        ids = [register(s) for s in seq]
        require(len(seq) >= 2 and [s['stationOrder'] for s in seq] == list(range(len(seq))), 'Order ' + key)
        require(seq[0]['stationId'] == row['stStaId'] and seq[-1]['stationId'] == row['edStaId'], 'Endpoints ' + key)
        mid = row['mdStaId']
        turn = None
        if mid:
            turns = [i for i, s in enumerate(seq) if s['stationId'] == mid]
            require(len(turns) == 1 and 0 < turns[0] < len(seq)-1, 'Ambiguous turn ' + key)
            turn = turns[0]
        expected = ['0'] * turn + ['1'] * (len(seq)-turn) if turn else ['2'] * len(seq)
        require([s['upDown'] for s in seq] == expected, 'Direction ' + key)
        if tago is not None:
            require(tago.get(key) == [row['routeNm'], ids], 'TAGO disagreement ' + key)
        times = sorted(hours(t['operWeekNm'], t['operCnt'], t['stFirstTm'], t['stLastTm'],
                             t['edFirstTm'], t['edLastTm'], t['minHead'], t['maxHead'])
                       for t in load('timetables'))
        require(len(set(t[0] for t in times)) == len(times), 'Duplicate calendar ' + key)
        require(times == sorted(schedules.get(rid, [])), 'TS CSV disagreement ' + key)
        route = dict(number=row['routeNm'], type=row['routeTyNm'], turn=turn, stops=ids,
                     hours=times, status='listed', serviceConfirmed=None)
        if row['routeNm'] in hold:
            route['review'] = 'municipal'
        if any(row['routeNm'] in issue.get('orderHold', []) for issue in municipal['conflicts']):
            route['orderReview'] = True
        if with_lines:
            raw = load('line')
            coords = shape(raw)
            lines[key] = coords
            route['shape'] = dict(vertices=len(coords), sha256=sha256(json.dumps(coords).encode()).hexdigest())
        network[key] = route
    require(set(routes) == set(schedules), 'TS-BIS / TS CSV route set changed. Review before promotion.')
    if tago is not None:
        require(set(network) == set(tago), 'TAGO route set changed')
    for sid, item in national_stops.items():
        old = [item[1], float(item[3]), float(item[2])]
        if sid in stops and stops[sid] != old:
            conflicts[sid] = dict(national=old, bis=stops[sid])
        elif sid not in stops:
            require('미정차' in item[1], 'Unmatched national stop ' + sid)
    return dict(cityCode='34060', adminId='290', checked=checked, nationalDates=sorted({r[4] for r in national_stops.values()}),
                sourceHashes={k: sha256(v.read_bytes()).hexdigest() for k, v in [('15150451', ts), ('15067528', national)]},
                stops=dict(sorted(stops.items())), conflicts=conflicts, routes=network), lines


def save_catalog(path, data):
    # A line per stop and route keeps a refresh reviewable.
    def encode(value):
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    fields = []
    for key, value in data.items():
        body = encode(value)
        if key in ('stops','routes'):
            rows = [encode(k) + ':' + encode(v) for k,v in value.items()]
            body = '{\n' + ',\n'.join(rows) + '\n}'
        fields.append(encode(key) + ':' + body)
    path.write_text('{\n' + ',\n'.join(fields) + '\n}\n')


def diff(old, new):
    before, after = old['routes'], new['routes']
    both = sorted(before.keys() & after.keys())
    return dict(added=sorted(after.keys()-before.keys()), missingReview=sorted(before.keys()-after.keys()),
                hours=[k for k in both if before[k]['hours'] != after[k]['hours']],
                changed=[k for k in both if before[k] != after[k]],
                conflictsChanged=old['conflicts'] != new['conflicts'],
                stops=sorted(k for k in old['stops'].keys() | new['stops'].keys()
                             if old['stops'].get(k) != new['stops'].get(k)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ['folder', 'ts', 'national', 'out']:
        parser.add_argument(name, type=Path)
    parser.add_argument('--checked', required=True, type=date.fromisoformat)
    parser.add_argument('--previous', type=Path)
    parser.add_argument('--lines', action='store_true')
    args = parser.parse_args()
    require(not args.out.exists(), 'Choose a fresh staging directory')
    if args.previous:
        # Even if validation blocks the new build, make the cause visible without replacing the old catalog.
        old = read(args.previous)['routes']
        incoming = {'TSB'+r['routeId'] for r in read(args.folder / 'routes.json')}
        print('New IDs', sorted(incoming-old.keys()), 'missing IDs for review', sorted(old.keys()-incoming))
    data, lines = build(args.folder, args.ts, args.national, str(args.checked), args.lines)
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        target = Path(tmp) / 'candidate'
        target.mkdir()
        save_catalog(target / 'catalog.json', data)
        if lines:
            save(target / 'local-lines.json', lines)
        if args.previous:
            save(target / 'changes.json', diff(read(args.previous), data))
        target.rename(args.out)
