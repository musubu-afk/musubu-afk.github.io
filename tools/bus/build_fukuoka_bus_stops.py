"""Build routes/data/fukuoka-bus-stops-2022.json: bus stops of Fukuoka City and the bus systems (系統) that stop there.

Input (download from the official page; not stored in this repository):
  P11-22_40.geojson  国土数値情報 バス停留所データ (P11, 2022年度版, 福岡県), from P11-22_40_SHP.zip
  https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-2022.html  (オープンデータ CC BY 4.0)
The data shows stops as of about August 2022 (作成時点：概ね2022年8月; the source documents vary in date). It has stop
names, positions, operators and the names of the systems that stop there. It has NO timetable, NO stop order, NO
direction and NO route line: nothing in MUSUBU computes a bus time or draws a bus line from it.
Run: python3 -I tools/bus/build_fukuoka_bus_stops.py P11-22_40.geojson routes/data/fukuoka-bus-stops-2022.json
"""
import hashlib, json, sys

BOX = (33.50, 33.72, 130.25, 130.50)  # Fukuoka City (main area)


def main(src, out):
    raw = open(src, 'rb').read()
    features = json.loads(raw)['features']
    systems, sys_ix, stops = [], {}, []
    for f in features:
        p = f['properties']
        lng, lat = f['geometry']['coordinates'][:2]
        if not (BOX[0] < lat < BOX[1] and BOX[2] < lng < BOX[3]):
            continue
        operator = p.get('P11_002') or ''
        names = []
        for k in sorted(p):
            if k.startswith('P11_003') and p[k]:
                names += [x.strip() for x in str(p[k]).split(',') if x.strip()]
        ids = []
        for name in names:
            key = operator + '|' + name
            if key not in sys_ix:
                sys_ix[key] = len(systems)
                systems.append([operator, name])
            if sys_ix[key] not in ids:
                ids.append(sys_ix[key])
        stops.append({'n': p.get('P11_001') or '', 'o': operator, 'lat': round(lat, 6), 'lng': round(lng, 6), 's': ids})
    doc = {
        'source': {'label': '国土数値情報（バス停留所データ P11 2022年度）を加工', 'licence': 'CC BY 4.0',
                   'url': 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-2022.html', 'file': 'P11-22_40.geojson',
                   'sha256': hashlib.sha256(raw).hexdigest(), 'asOf': '2022-08'},
        'note': 'Stops and the systems named at them, as of about 2022-08. No timetable, stop order, direction or route line.',
        'systems': systems,
        'stops': stops,
    }
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
        fh.write('\n')
    print(len(stops), 'stops', len(systems), 'systems')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
