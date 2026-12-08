"""Build routes/data/fukuoka-subway.json from official Fukuoka City Subway open data.

Inputs (download from the official pages; not stored in this repository):
  --kh    kukohakozaki_timetable.xls  (福岡市交通局 空港線・箱崎線 時刻表)
  --nk    nanakuma_timetable.xlsx     (福岡市交通局 七隈線 時刻表)
  --st    stations.csv (BODIK 福岡市地下鉄駅一覧, CP932)
  --zones zones.json   (区間表: 令和8年4月1日 運賃表 PDF の区分を読み取ったもの)
  --n02   N02-25_RailroadSection.geojson (国土数値情報 鉄道データ)
  --hol   syukujitsu.csv (内閣府 国民の祝日)
Run: python3 -I tools/subway/build_fukuoka_subway.py --kh ... --out routes/data/fukuoka-subway.json
"""
import argparse, csv, datetime as dt, hashlib, io, json, math, re, sys

STATIONS = [
  # code, ja, en, line
  ('K01','姪浜','Meinohama'),('K02','室見','Muromi'),('K03','藤崎','Fujisaki'),('K04','西新','Nishijin'),
  ('K05','唐人町','Tojinmachi'),('K06','大濠公園','Ohori Park'),('K07','赤坂','Akasaka'),('K08','天神','Tenjin'),
  ('K09','中洲川端','Nakasu-Kawabata'),('K10','祇園','Gion'),('K11','博多','Hakata'),('K12','東比恵','Higashi-Hie'),
  ('K13','福岡空港','Fukuoka Airport'),
  ('H02','呉服町','Gofukumachi'),('H03','千代県庁口','Chiyo-Kenchoguchi'),('H04','馬出九大病院前','Maidashi-Kyudaibyoinmae'),
  ('H05','箱崎宮前','Hakozaki-Miyamae'),('H06','箱崎九大前','Hakozaki-Kyudaimae'),('H07','貝塚','Kaizuka'),
  ('N17','櫛田神社前','Kushida Shrine'),('N16','天神南','Tenjin-minami'),('N15','渡辺通','Watanabe-dori'),
  ('N14','薬院','Yakuin'),('N13','薬院大通','Yakuin-odori'),('N12','桜坂','Sakurazaka'),('N11','六本松','Ropponmatsu'),
  ('N10','別府','Befu'),('N09','茶山','Chayama'),('N08','金山','Kanayama'),('N07','七隈','Nanakuma'),
  ('N06','福大前','Fukuoka University'),('N05','梅林','Umebayashi'),('N04','野芥','Noke'),('N03','賀茂','Kamo'),
  ('N02','次郎丸','Jiromaru'),('N01','橋本','Hashimoto'),
]
# Hakata (K11/N18) and Nakasu-Kawabata (K09/H01) are single stations shared by two lines.
EXTRA_CODES = {'博多': ['K11','N18'], '中洲川端': ['K09','H01']}
LINES = {
  'airport':  {'ja':'空港線','en':'Airport Line','color':'#F08300','n02':'1号線(空港線)',
               'order':['姪浜','室見','藤崎','西新','唐人町','大濠公園','赤坂','天神','中洲川端','祇園','博多','東比恵','福岡空港']},
  'hakozaki': {'ja':'箱崎線','en':'Hakozaki Line','color':'#0071BC','n02':'2号線(箱崎線)',
               'order':['中洲川端','呉服町','千代県庁口','馬出九大病院前','箱崎宮前','箱崎九大前','貝塚']},
  'nanakuma': {'ja':'七隈線','en':'Nanakuma Line','color':'#00A650','n02':'3号線(七隈線)',
               'order':['橋本','次郎丸','賀茂','野芥','梅林','福大前','七隈','金山','茶山','別府','六本松','桜坂','薬院大通','薬院','渡辺通','天神南','櫛田神社前','博多']},
}
DAYS = {'平日':'weekday','土曜':'saturday','休日':'holiday'}
NAMES = [s[1] for s in STATIONS]
IDX = {n:i for i,n in enumerate(NAMES)}

def clean(name):
  return re.sub(r'\(福岡県\)|（福岡県）','',str(name or '')).strip()

def seconds(v, book=None):
  if v is None or v == '': return None
  if isinstance(v, float) or isinstance(v, int):
    s = round(float(v)*86400)
  elif isinstance(v, dt.timedelta):
    s = round(v.total_seconds())
  elif isinstance(v, dt.datetime):
    # openpyxl maps serials < 60 with the 1900 leap-year rule: serial 1 == 1900-01-01
    epoch = dt.datetime(1899,12,31) if v < dt.datetime(1900,3,1) else dt.datetime(1899,12,30)
    s = round((v - epoch).total_seconds())
  elif isinstance(v, dt.time):
    s = v.hour*3600+v.minute*60+v.second
  else:
    raise ValueError('unexpected cell %r' % (v,))
  if s < 4*3600: s += 86400   # after-midnight service belongs to the previous service day
  if not 4*3600 <= s < 27*3600: raise ValueError('time out of service day %r -> %d' % (v, s))
  return s

def rows_of(sheet):
  """Yield sheets as list of rows (lists)."""
  return sheet

def parse_blocks(rows, title):
  trips = []
  r = 0
  while r < len(rows):
    if clean(rows[r][0]) == '始発':
      origin, dest, through = rows[r], rows[r+1], rows[r+2]
      body = []
      k = r+3
      while k < len(rows) and clean(rows[k][0]) not in ('', '始発') and not str(rows[k][0]).startswith('('):
        body.append(rows[k]); k += 1
      for c in range(2, len(origin)):
        if origin[c] in (None, ''): continue
        stops = []
        for row in body:
          v = row[c] if c < len(row) else None
          if v in (None, ''): continue
          if isinstance(v, str):
            raise ValueError('%s: text cell %r at %s col %d' % (title, v, row[0], c))
          name = clean(row[0]); kind = clean(row[1]); t = seconds(v)
          if name not in IDX: raise ValueError('%s: unknown station %r' % (title, name))
          if stops and stops[-1][0] == IDX[name]:
            if kind == '発': stops[-1][2] = t
            else: raise ValueError('%s: duplicate arrival %s' % (title, name))
          else:
            stops.append([IDX[name], t, t])
        if len(stops) < 2: raise ValueError('%s: short trip col %d' % (title, c))
        last = None
        for s in stops:
          if s[2] < s[1] or (last is not None and s[1] < last):
            raise ValueError('%s: time not monotonic col %d at %s' % (title, c, NAMES[s[0]]))
          last = s[2]
        trips.append({'origin':clean(origin[c]),'headsign':clean(dest[c]),
                      'through': through[c] not in (None,'') ,'stops':stops})
      r = k
    else:
      r += 1
  return trips

def line_of(trip):
  names = [NAMES[s[0]] for s in trip['stops']]
  for key, line in LINES.items():
    if all(n in line['order'] for n in names): return key
  # 箱崎線 ⇔ 空港線 through trains
  return 'airport+hakozaki'

def split_line_hops(stops):
  """Assign each hop to a line so fares / colours / geometry are per line."""
  hops = []
  for a, b in zip(stops, stops[1:]):
    na, nb = NAMES[a[0]], NAMES[b[0]]
    key = next(k for k,l in LINES.items() if na in l['order'] and nb in l['order']
               and abs(l['order'].index(na)-l['order'].index(nb)) == 1)
    hops.append(key)
  return hops

def load_xls(path):
  import xlrd
  book = xlrd.open_workbook(path)
  return [(s.name, [[s.cell_value(r,c) for c in range(s.ncols)] for r in range(s.nrows)]) for s in book.sheets()]

def load_xlsx(path):
  import openpyxl
  wb = openpyxl.load_workbook(path, data_only=True)
  return [(s.title, [list(r) for r in s.iter_rows(values_only=True)]) for s in wb.worksheets]

def day_of(title):
  for k, v in DAYS.items():
    if k in title: return v
  raise ValueError('day type? %r' % title)

def haversine(a, b):
  R=6371000; la1,lo1=map(math.radians,a); la2,lo2=map(math.radians,b)
  h=math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
  return 2*R*math.asin(math.sqrt(h))

def chain(segments):
  """Join N02 LineStrings that share end points into one ordered polyline."""
  segs = [[tuple(p) for p in s] for s in segments]
  key = lambda p: (round(p[0],5), round(p[1],5))
  line = segs.pop(0)
  while segs:
    for i, s in enumerate(segs):
      if key(s[0]) == key(line[-1]): line += s[1:]; break
      if key(s[-1]) == key(line[-1]): line += list(reversed(s))[1:]; break
      if key(s[-1]) == key(line[0]): line = s[:-1] + line; break
      if key(s[0]) == key(line[0]): line = list(reversed(s))[:-1] + line; break
    else:
      raise ValueError('N02 segments do not form one line (%d left)' % len(segs))
    segs.pop(i)
  return line

def project(line, point):
  """Index position (float vertex index) of the nearest point on a polyline."""
  best = (1e18, 0.0)
  for i in range(len(line)-1):
    (x1,y1),(x2,y2) = line[i], line[i+1]
    px, py = point[1], point[0]
    dx, dy = x2-x1, y2-y1
    L = dx*dx+dy*dy
    t = 0 if L == 0 else max(0,min(1,((px-x1)*dx+(py-y1)*dy)/L))
    qx, qy = x1+t*dx, y1+t*dy
    d = haversine((py,px),(qy,qx))
    if d < best[0]: best = (d, i+t)
  return best

def main():
  ap = argparse.ArgumentParser()
  for a in ('kh','nk','st','zones','n02','n02st','hol','out'): ap.add_argument('--'+a, required=True)
  ap.add_argument('--kh-date', default='2026-04-01'); ap.add_argument('--nk-date', default='2026-11-21')
  o = ap.parse_args()
  sha = lambda p: hashlib.sha256(open(p,'rb').read()).hexdigest()

  # stations
  coords = {}
  with open(o.st, encoding='cp932') as f:
    for row in csv.DictReader(f):
      m = re.match(r'福岡市地下鉄\s*(.+?)駅', row['名称'].replace('　',' '))
      coords[m.group(1)] = (float(row['緯度']), float(row['経度']))
  missing = [n for n in NAMES if n not in coords]
  if missing: raise SystemExit('stations missing: %s' % missing)

  # trips
  sheets = [(t, r, 'kh') for t, r in load_xls(o.kh)] + [(t, r, 'nk') for t, r in load_xlsx(o.nk)]
  patterns, pkey, days = [], {}, {}
  counts = {}
  for title, rows, src in sheets:
    day = day_of(title)
    for trip in parse_blocks(rows, title):
      seq = tuple(s[0] for s in trip['stops'])
      hops = split_line_hops(trip['stops'])
      k = (seq, trip['headsign'])
      if k not in pkey:
        pkey[k] = len(patterns)
        patterns.append({'s': list(seq), 'h': trip['headsign'], 'l': hops})
      times = []
      for s in trip['stops']: times += [s[1], s[2]]
      base = times[0]
      # compact: base + deltas of [arr0?, dep0, arr1, dep1, ...]; arr0 == dep0 always
      delta = [b - a for a, b in zip(times[1:], times[2:])]
      days.setdefault(day, []).append([pkey[k], base] + delta)
      counts[(src, day)] = counts.get((src, day), 0) + 1
  for v in days.values(): v.sort(key=lambda t: t[1])

  # zones / fares
  z = json.load(open(o.zones, encoding='utf-8'))
  zn = z['names']; zones = []
  for a in NAMES:
    zones.append([0 if a == b else z['zones'].get('%d,%d' % (zn.index(a), zn.index(b))) or z['zones'].get('%d,%d' % (zn.index(b), zn.index(a))) for b in NAMES])
  if any(v is None for r in zones for v in r): raise SystemExit('zone gap')

  # geometry
  g = json.load(open(o.n02, encoding='utf-8'))
  gs = json.load(open(o.n02st, encoding='utf-8'))
  platform = {}
  for f in gs['features']:
    pr = f['properties']
    if pr.get('N02_004') != '福岡市': continue
    c = f['geometry']['coordinates']
    platform[(pr['N02_003'], pr['N02_005'])] = (sum(p[1] for p in c)/len(c), sum(p[0] for p in c)/len(c))
  shapes = {}
  for key, line in LINES.items():
    segs = [f['geometry']['coordinates'] for f in g['features']
            if f['properties'].get('N02_004') == '福岡市' and f['properties'].get('N02_003') == line['n02']]
    pts = chain(segs)
    first = coords[line['order'][0]]
    if haversine((pts[0][1],pts[0][0]), first) > haversine((pts[-1][1],pts[-1][0]), first): pts.reverse()
    at = []
    for n in line['order']:
      ref = platform.get((line['n02'], n))
      if not ref: raise SystemExit('%s: N02 station %s missing' % (key, n))
      if haversine(ref, coords[n]) > 300: raise SystemExit('%s: %s N02 vs city point %dm' % (key, n, haversine(ref, coords[n])))
      d, pos = project(pts, ref)
      if d > 60: raise SystemExit('%s: station %s %dm from N02 line' % (key, n, d))
      at.append(round(pos, 3))
    if at != sorted(at): raise SystemExit('%s: station order differs from N02 shape' % key)
    shapes[key] = {'p': [[round(y,5), round(x,5)] for x, y in pts], 'at': at,
                   'platform': [[round(platform[(line['n02'], n)][0],5), round(platform[(line['n02'], n)][1],5)] for n in line['order']]}

  # calendar: holidays (official CSV) for the years covered
  hol = []
  with open(o.hol, encoding='cp932') as f:
    for row in csv.reader(f):
      if re.match(r'\d{4}/', row[0]):
        y, m, d = map(int, row[0].split('/'))
        if y >= 2026: hol.append('%04d-%02d-%02d' % (y, m, d))

  out = {
    'version': 1,
    'generated': dt.date.today().isoformat(),
    'validFrom': {'airport': o.kh_date, 'hakozaki': o.kh_date, 'nanakuma': o.nk_date},
    'holidaysThrough': max(hol),
    'stations': [{'code': EXTRA_CODES.get(n, [c]), 'ja': n, 'en': e, 'lat': coords[n][0], 'lng': coords[n][1],
                  'lines': [k for k, l in LINES.items() if n in l['order']]} for c, n, e in STATIONS],
    'lines': {k: {'ja': l['ja'], 'en': l['en'], 'color': l['color'], 'order': [IDX[n] for n in l['order']]} for k, l in LINES.items()},
    'patterns': patterns,
    'trips': days,
    'fares': {'adult': [210, 260, 300, 340, 360, 380], 'child': [110, 130, 150, 170, 180, 190], 'zones': zones,
              'effective': '2026-04-01'},
    'shapes': shapes,
    'holidays': hol,
    'sources': {
      'timetableAirportHakozaki': {'url': 'https://subway.city.fukuoka.lg.jp/subway/about/data/kukohakozaki_timetable.xls', 'sha256': sha(o.kh)},
      'timetableNanakuma': {'url': 'https://subway.city.fukuoka.lg.jp/subway/about/data/nanakuma_timetable.xlsx', 'sha256': sha(o.nk)},
      'stations': {'sha256': sha(o.st)},
      'fares': {'url': 'https://subway.city.fukuoka.lg.jp/fare/pdf/renrakuA4Side.pdf'},
      'shapes': {'url': 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html', 'sha256': sha(o.n02)},
      'holidays': {'url': 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv'},
    },
  }
  json.dump(out, open(o.out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
  print('trips', {f'{s}/{d}': n for (s, d), n in sorted(counts.items())}, 'patterns', len(patterns),
        'shape points', {k: len(v['p']) for k, v in shapes.items()})

if __name__ == '__main__':
  main()
