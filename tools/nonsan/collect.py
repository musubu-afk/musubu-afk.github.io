"""Collect a new local review snapshot. No vehicle positions, users or API keys in the output."""
import argparse
import json
import os
from pathlib import Path
import time
from urllib.parse import urlencode, unquote
from urllib.request import urlopen


def fetch(url, params):
    time.sleep(1)
    try:
        with urlopen(url + '?' + urlencode(params), timeout=25) as response:
            return json.load(response)
    except Exception:
        raise SystemExit('Request failed. Stop collection and check permissions or quota.') from None


def tago(out):
    key = os.environ.get('TAGO_API_KEY')
    if not key:
        raise SystemExit('Set TAGO_API_KEY in a trusted offline build environment.')
    def pages(operation, **params):
        rows = []
        for page in range(1, 11):
            doc = fetch('https://apis.data.go.kr/1613000/BusRouteInfoInqireService/' + operation,
                        dict(params, cityCode=34060, pageNo=page, numOfRows=999,
                             serviceKey=unquote(key), _type='json'))['response']
            if str(doc['header']['resultCode']) not in ('0', '00'):
                raise SystemExit('TAGO request rejected. No retries.')
            body = doc['body']
            items = body['items']['item']
            rows.extend(items if isinstance(items, list) else [items])
            if len(rows) == int(body['totalCount']):
                return rows
        raise ValueError('Incomplete TAGO response')
    routes = pages('getRouteNoList')
    catalog = {}
    for route in routes:
        rid = route['routeid']
        if rid in catalog:
            raise ValueError('Duplicate TAGO route')
        stops = sorted(pages('getRouteAcctoThrghSttnList', routeId=rid), key=lambda s: int(s['nodeord']))
        order = [int(s['nodeord']) for s in stops]
        if not order or order != list(range(order[0], order[0]+len(order))):
            raise ValueError('Ambiguous TAGO order ' + rid)
        catalog[rid] = [str(route['routeno']), [s['nodeid'] for s in stops]]
    (out / 'tago.json').write_text(json.dumps(catalog, ensure_ascii=False))


def bis(out, lines):
    def read(path, **params):
        doc = fetch('https://www.tsbis.kr/api/' + path, params)
        if not doc['success'] or not doc['data']:
            raise ValueError('Incomplete TS-BIS ' + path)
        return doc
    def save(path, doc):
        path.write_text(json.dumps(doc, ensure_ascii=False))
    folder = out / 'official'
    folder.mkdir()
    save(out / 'ts-map', read('stations/map', adminId=290))
    routes = []
    page = 0
    while True:
        data = read('routes', keyword='', adminId=290, page=page, size=20)['data']
        if data['page'] != page or not data['content']:
            raise ValueError('Invalid page')
        routes.extend(data['content'])
        page += 1
        if page == data['totalPages']:
            break
    if len(routes) != data['totalElements'] or len({r['routeId'] for r in routes}) != len(routes):
        raise ValueError('Incomplete route catalog')
    save(out / 'routes.json', routes)
    for route in routes:
        rid = route['routeId']
        if not rid.isdigit() or route['adminId'] != '290':
            raise ValueError('Not a Nonsan route')
        for kind in ['stations', 'timetables'] + (['line'] if lines else []):
            save(folder / f'_{rid}_{kind}', read(f'routes/{rid}/{kind}'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('out', type=Path)
    parser.add_argument('--lines', action='store_true', help='Collect public display line samples for local inspection')
    parser.add_argument('--tago', action='store_true', help='Compare with direct TAGO results using an approved key')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    bis(args.out, args.lines)
    if args.tago:
        tago(args.out)
