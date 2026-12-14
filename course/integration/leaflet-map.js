// Course map for the host page's Leaflet (vendor/leaflet 1.9.4, map-config.js tiles). Plugs into
// mountCoursePlanner({mountMap}). Nothing here loads Leaflet or tiles by itself: the host passes its
// `L`, and either its existing map object (`map`, reused: only a layer group is added and removed) or
// the tile settings it already uses (`tiles: {url, attribution, maxZoom}`) for a map in the course panel.
//
// Drawn: numbered stop markers (S/E for start and end), the selected stop highlighted, and a line ONLY
// for a leg that carries real route geometry (leg.geometry: [[lat, lng], …] from the route engine).
// Straight lines between stops are never drawn. Text goes through textContent (no HTML from data).
const KIND_CLASS = {start: 'cp-lm-start', end: 'cp-lm-end', visit: 'cp-lm-visit'};

export function validGeometry(g) {
  return Array.isArray(g) && g.length >= 2 && g.every(p => Array.isArray(p) && p.length >= 2 &&
    Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
}

// Lines for the planner's itinerary: one per leg with real geometry, nothing for the others.
export function routeLines(itinerary) {
  const legs = [...(itinerary?.legs || []), ...(itinerary?.days || []).map(d => d.endLeg).filter(Boolean)];
  return legs.filter(l => l.leg?.available && validGeometry(l.leg.geometry))
    .map(l => ({day: l.day ?? null, item: l.item ?? null, points: l.leg.geometry.map(p => [p[0], p[1]]), status: l.leg.status}));
}

export function createLeafletCourseMap({L, map = null, tiles = null, doc = globalThis.document, fitPadding = [28, 28]} = {}) {
  if (!L) throw new Error('Leaflet (L) is required');
  return function mountMap(container) {
    let own = null, layer = null, last = null;
    const target = () => {
      if (map) return map;
      if (!own) {
        if (!tiles?.url) throw new Error('tiles.url is required when no map object is passed');
        own = L.map(container, {zoomControl: true, attributionControl: true});
        L.tileLayer(tiles.url, {maxZoom: tiles.maxZoom || 19, attribution: tiles.attribution || ''}).addTo(own);
      }
      return own;
    };
    const icon = (pin, selected) => {
      const el = doc.createElement('span');
      el.className = 'cp-lm ' + (KIND_CLASS[pin.kind] || '') + (selected ? ' sel' : '') + (pin.issue ? ' bad' : '');
      el.textContent = pin.label;
      return L.divIcon({html: el, className: 'cp-lm-wrap', iconSize: [30, 30], iconAnchor: [15, 15]});
    };
    return {
      // pins: [{kind, uid?, point:{lat,lng}, label, name, day, issue}], lines: routeLines(itinerary)
      update({pins = [], selected = null, onSelect = null, lines = []} = {}) {
        if (!map && !own && !pins.length) return; // nothing to show yet: no map is created
        const m = target();
        layer?.remove();
        layer = L.layerGroup();
        for (const ln of lines) if (validGeometry(ln.points)) L.polyline(ln.points, {color: '#7FBF90', weight: 5, opacity: .9}).addTo(layer);
        const markers = [];
        for (const p of pins) {
          if (!Number.isFinite(p.point?.lat) || !Number.isFinite(p.point?.lng)) continue;
          const mk = L.marker([p.point.lat, p.point.lng], {icon: icon(p, p.uid && p.uid === selected), title: p.label + ' ' + (p.name || ''),
            alt: p.label + ' ' + (p.name || ''), keyboard: true, zIndexOffset: p.uid && p.uid === selected ? 1000 : 0});
          if (p.uid && onSelect) mk.on('click', () => onSelect(p.uid));
          mk.addTo(layer); markers.push(mk);
        }
        layer.addTo(m);
        // Fit only when the set of stops changes (not on every selection), so the visitor's zoom stays.
        const key = pins.map(p => p.kind + p.point?.lat + ',' + p.point?.lng).join('|');
        if (key && key !== last && markers.length) {
          const pts = pins.filter(p => Number.isFinite(p.point?.lat)).map(p => [p.point.lat, p.point.lng]);
          pts.length === 1 ? m.setView(pts[0], Math.max(m.getZoom?.() || 0, 14)) : m.fitBounds(pts, {padding: fitPadding});
        }
        last = key;
        if (selected) { const p = pins.find(x => x.uid === selected); if (p && m.getBounds && !m.getBounds().contains([p.point.lat, p.point.lng])) m.panTo([p.point.lat, p.point.lng]); }
        // The panel may have just become visible; re-measure once (skipped if destroyed meanwhile).
        if (own) { const mine = own; setTimeout(() => { if (own === mine) mine.invalidateSize?.(); }, 0); }
      },
      destroy() { layer?.remove(); layer = null; own?.remove(); own = null; }
    };
  };
}

// Marker styles (scoped; the host includes them once or copies them into its own CSS).
export const LEAFLET_COURSE_CSS = `.cp-lm-wrap{background:none;border:0}
.cp-lm{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#0e5c49;color:#fff;font:800 13px/1 system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.cp-lm.cp-lm-start,.cp-lm.cp-lm-end{background:#fff;color:#0e5c49;border-color:#0e5c49}
.cp-lm.sel{transform:scale(1.25);background:#f1b84b;color:#16231e}
.cp-lm.bad{box-shadow:0 0 0 3px #b3261e}`;
