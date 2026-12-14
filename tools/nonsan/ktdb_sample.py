"""Read the 202503 KTDB release only into the local historical audit (stdout pipe)."""
from collections import defaultdict
from hashlib import sha256
from zipfile import ZipFile
from io import BytesIO
import json
import sys
import openpyxl
from gtfs_review import rows, seconds

DIGEST = '3fc975a32da73ac3ac111025786562ac2e6c654ad595a58ec7ae4609327444a8'


def sample(path):
    digest = sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024*1024), b''):
            digest.update(block)
    if digest.hexdigest() != DIGEST:
        raise ValueError('Different release. Review scope, identifiers and calendar before use.')
    with ZipFile(path) as z:
        wb = openpyxl.load_workbook(BytesIO(z.read('202503_GTFS_route세부정보.xlsx')), read_only=True)
        ids = {row[0] for row in wb['유형'].values if row[5] == '논산'}
        wb.close()
        lines = {r['route_id']:r['route_short_name'] for r in rows(z,'routes') if r['route_id'] in ids}
        trips = {t['trip_id']:t['route_id'] for t in rows(z,'trips') if t['route_id'] in ids}
        # This release has a fixed ASCII, unquoted stop_times schema. Stream the national table.
        keys = {k.encode() for k in trips}
        calls = defaultdict(list)
        with z.open('202503_GTFS_DataSet/stop_times.txt') as source:
            next(source)
            for line in source:
                if line.partition(b',')[0] not in keys:
                    continue
                tid,a,b,s,i,p,d,x = line.decode().strip().split(',')
                calls[tid].append([s,int(i),seconds(a),seconds(b),p,d,x])
        needed = {x[0] for run in calls.values() for x in run}
        stops = {s['stop_id']:[s['stop_name'],float(s['stop_lon']),float(s['stop_lat'])]
                 for s in rows(z,'stops') if s['stop_id'] in needed}
        if lines.keys() != ids or trips.keys() != calls.keys() or stops.keys() != needed:
            raise ValueError('Incomplete archive')
        return dict(lines=lines,trips=trips,calls=calls,stops=stops)


if __name__ == '__main__':
    json.dump(sample(sys.argv[1]),sys.stdout,ensure_ascii=False)
