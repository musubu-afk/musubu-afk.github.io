"""Build routes/data/fukuoka-rail-stations.json: JR Kyushu (conventional lines) and Nishitetsu stations around Fukuoka.

Input (download from the official page; not stored in this repository):
  N02-25_Station.geojson  国土数値情報 鉄道データ (N02, 2025), UTF-8 GeoJSON, https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html
Licence: 国土数値情報 N02 is published under CC BY 4.0 compatible terms (出典: 国土数値情報（鉄道データ）, 加工).
Only station names, operators, lines and positions are used: no timetable, fare or route of JR / Nishitetsu.
The position is the middle of the station's platform segment(s) in N02 (not an entrance).
Run: python3 -I tools/rail/build_fukuoka_rail_stations.py N02-25_Station.geojson routes/data/fukuoka-rail-stations.json
"""
import hashlib, json, sys

OPERATORS = {'九州旅客鉄道': 'JR九州', '西日本鉄道': '西鉄'}
# Conventional lines only: the shinkansen is outside the scope of a local-trip hint.
EXCLUDE_LINES = {'九州新幹線'}
BOX = (33.40, 33.80, 130.20, 130.60)  # Fukuoka City and the neighbouring towns on these lines


def main(src, out):
    raw = open(src, 'rb').read()
    features = json.loads(raw)['features']
    merged = {}
    for f in features:
        p = f['properties']
        operator, line, name = p['N02_004'], p['N02_003'], p['N02_005']
        if operator not in OPERATORS or line in EXCLUDE_LINES:
            continue
        coords = f['geometry']['coordinates']
        lat = sum(y for _, y in coords) / len(coords)
        lng = sum(x for x, _ in coords) / len(coords)
        if not (BOX[0] < lat < BOX[1] and BOX[2] < lng < BOX[3]):
            continue
        key = (OPERATORS[operator], name)
        entry = merged.setdefault(key, {'operator': OPERATORS[operator], 'name': name, 'lines': [], 'points': []})
        if line not in entry['lines']:
            entry['lines'].append(line)
        entry['points'].append((lat, lng))
    stations = []
    for entry in sorted(merged.values(), key=lambda e: (e['operator'], e['name'])):
        pts = entry.pop('points')
        entry['lat'] = round(sum(a for a, _ in pts) / len(pts), 5)
        entry['lng'] = round(sum(b for _, b in pts) / len(pts), 5)
        stations.append(entry)
    doc = {
        'source': {'label': '国土数値情報（鉄道データ N02 2025）を加工', 'url': 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html',
                   'file': 'N02-25_Station.geojson', 'sha256': hashlib.sha256(raw).hexdigest()},
        'note': 'Station names and positions only. No JR Kyushu or Nishitetsu timetable, fare or route data.',
        'stations': stations,
    }
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
        fh.write('\n')
    print(len(stations), 'stations')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
