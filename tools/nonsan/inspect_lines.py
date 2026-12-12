"""Check the published TS-BIS polylines locally, without routing via map providers."""
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import sys


def dist(x, y):
    return math.hypot((x[0]-y[0])*90000, (x[1]-y[1])*111000)


def project(stop, a, b):
    """Distance to a source line segment, and position along it for order checks."""
    dx, dy = (b[0]-a[0])*90000, (b[1]-a[1])*111000
    x, y = (stop[0]-a[0])*90000, (stop[1]-a[1])*111000
    fraction = max(0, min(1, (x*dx+y*dy)/(dx*dx+dy*dy)))
    return math.hypot(x-dx*fraction, y-dy*fraction), fraction


def locate(stops, path, tolerance=60):
    # Test stop order on the actual polyline. Never connect a stop to the path.
    cuts = []
    for stop in stops:
        previous = cuts[-1] if cuts else -1
        best = None
        for i in range(max(0, int(previous)), len(path)-1):
            distance, fraction = project(stop, path[i], path[i+1])
            position = i + fraction
            if position <= previous:
                continue
            if distance > tolerance:
                if best:
                    break
                continue
            if not best or distance < best[0]:
                best = distance, position
        if not best:
            return None
        cuts.append(best[1])
    return cuts


def inspect(folder):
    catalog = json.loads((folder / 'catalog.json').read_text())
    lines = json.loads((folder / 'local-lines.json').read_text())
    status = Counter()
    screened = {}
    gaps = []
    summary = ['노선번호,노선ID,기점,회차,종점,정차기록,방향패턴,요일별기록,원본형상중복점제외,형상1차검사']
    def name(key):
        return '"' + catalog['stops'][key][0].replace('"','""') + '"'
    for rid, route in catalog['routes'].items():
        xy = lines[rid]
        if sha256(json.dumps(xy).encode()).hexdigest() != route['shape']['sha256']:
            raise ValueError('Mismatched shape ' + rid)
        status['source'] += 1
        reasons = []
        if any(stop in catalog['conflicts'] for stop in route['stops']):
            reasons.append('stopConflict')
        long_edges = [(i,round(dist(a,b))) for i,(a,b) in enumerate(zip(xy,xy[1:])) if dist(a,b) > 1000]
        if long_edges:
            gaps.extend(dict(routeId=rid, number=route['number'], vertex=i, gapM=m) for i,m in long_edges)
            reasons.append('longEdgeReview')
        cuts = locate([catalog['stops'][stop][1:] for stop in route['stops']], xy)
        if not cuts:
            reasons.append('alignmentReview')
        if not reasons:
            status['passedScreen'] += 1
            screened[rid] = {'positions':cuts, 'shape':xy}
        status.update(reasons)
        turn = route['turn']
        ids = route['stops']
        summary.append(','.join(map(str,[route['number'],rid,name(ids[0]),name(ids[turn]) if turn else '',
                                         name(ids[-1]),len(ids),2 if turn else 1,len(route['hours']),len(xy),
                                         '+'.join(reasons) or 'screened'])))
    (folder/'local-gaps.json').write_text(json.dumps(gaps, indent=2))
    (folder/'local-screened.json').write_text(json.dumps(screened, separators=(',',':')))
    (folder/'routes.csv').write_text('\n'.join(summary)+'\n', encoding='utf-8-sig')
    print(dict(status))


if __name__ == '__main__':
    inspect(Path(sys.argv[1]))
