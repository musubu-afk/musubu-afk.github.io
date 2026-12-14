"""Extract published stop calls only. Source and licence travel with the result."""
import csv
import hashlib
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile

source = Path(sys.argv[1])
with ZipFile(source) as archive:
    def read(name):
        with archive.open(name+'.txt') as f:
            return list(csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig')))
    info, = read('feed_info')
    assert info['feed_publisher_name'] == '福岡県太宰府市'
    fare, = read('fare_attributes')
    assert (fare['currency_type'], fare['price']) == ('JPY', '200')
    stops = {s['stop_id']: dict(name=s['stop_name'],lat=float(s['stop_lat']),lng=float(s['stop_lon'])) for s in read('stops')}
    weekly = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday']
    services = {s['service_id']: dict(days=[i for i,d in enumerate(weekly) if s[d]=='1'],
                start=s['start_date'],end=s['end_date'],remove=[]) for s in read('calendar')}
    for e in read('calendar_dates'):
        assert e['exception_type']=='2'
        services[e['service_id']]['remove'].append(e['date'])
    trips = {t['trip_id']: dict(line=t['route_id'],service=t['service_id'],calls=[]) for t in read('trips')}

    def clock(value):
        h,m,s = map(int,value.split(':'))
        assert h in range(24) and m in range(60) and s==0
        return f'{h:02}:{m:02}'

    for row in read('stop_times'):
        calls = trips[row['trip_id']]['calls']
        assert int(row['stop_sequence'])==len(calls)+1 and row['timepoint']=='1'
        assert row['stop_id'] in stops
        a,d=clock(row['arrival_time']),clock(row['departure_time'])
        assert a<=d and (not calls or calls[-1][2]<=a)
        calls.append([row['stop_id'],a,d,row['pickup_type']=='0',row['drop_off_type']=='0'])
    assert len(stops)==46 and len({t['line'] for t in trips.values()})==3
    data=dict(source='太宰府市 まほろば号 GTFS-JP (加工)',url='https://gtfs-data.jp/search?target_feed=dazaifucity*DazaifuCityCommunityBus',
              licence='CC BY 4.0',sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
              version=info['feed_version'],validFrom=info['feed_start_date'],validTo=info['feed_end_date'],
              fareJPY=int(fare['price']),stops=stops,services=services,trips=list(trips.values()))
    Path(sys.argv[2]).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(len(stops),len(trips),sum(len(t['calls']) for t in trips.values()))
