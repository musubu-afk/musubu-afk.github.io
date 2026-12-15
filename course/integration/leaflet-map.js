// Course map for the host page's Leaflet (vendor/leaflet 1.9.4, map-config.js tiles). Plugs into
// mountCoursePlanner({mountMap}). Nothing here loads Leaflet or tiles by itself: the host passes its
// `L`, and either its existing map object (`map`, reused: only a layer group is added and removed) or
// the tile settings it already uses (`tiles: {url, attribution, maxZoom}`) for a map in the course panel.
//
// Drawn: numbered stop markers (S/E for start and end), the selected stop highlighted, and a line ONLY
// for a leg that carries real route geometry (leg.geometry: [[lat, lng], …] from the route engine).
// Straight lines between stops are never drawn. Text goes through textContent (no HTML from data).
//
// PHASE 04 (opt-in, for the RELEASE 02-F map look): photos: true draws a round photo marker with the
// stop number as a badge (pin.image from the registered place; no photo → the numbered marker), and
// preview: true opens a small card (photo, name, time) on marker click with a button that selects the
// stop in the timeline. Both read only the pin data the planner already passes. marker(pin, selected) → element
// lets the host draw a stop with its own marker (PHASE 04-C: MUSUBU_MAP_PREVIEW.markerContent + number badge).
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

export function createLeafletCourseMap({L, map = null, tiles = null, doc = globalThis.document, fitPadding = [28, 28],
  photos = false, preview = false, labels = {open: '일정에서 보기'}, marker = null} = {}) {
  if (!L) throw new Error('Leaflet (L) is required');
  return function mountMap(container) {
    let own = null, layer = null, last = null;
    // A hidden mobile panel may become visible just by widening the viewport.
    // Leaflet needs an initial view before its own resize listener can help.
    let pendingFit = null;
    const resize = typeof ResizeObserver === 'function' && !map ? new ResizeObserver(() => {
      if (!own || !container.clientWidth || !container.clientHeight) return;
      own.invalidateSize?.();
      pendingFit?.();
    }) : null;
    const target = () => {
      if (map) return map;
      if (!own) {
        if (!tiles?.url) throw new Error('tiles.url is required when no map object is passed');
        resize?.observe(container);
        own = L.map(container, {zoomControl: true, attributionControl: true});
        L.tileLayer(tiles.url, {maxZoom: tiles.maxZoom || 19, attribution: tiles.attribution || ''}).addTo(own);
      }
      return own;
    };
    const safeImage = u => typeof u === 'string' && /^(https:\/\/|\.{0,2}\/|assets\/)[^\s"'<>()]+$/.test(u) ? u : null;
    const icon = (pin, selected) => {
      // PHASE 04-C: the host's own marker (main's round photo marker) for a stop; null → the course marker.
      const own = marker && pin.kind === 'visit' ? marker(pin, selected) : null;
      if (own) return L.divIcon({html: own, className: 'cp-lm-wrap cp-lm-host', iconSize: [52, 52], iconAnchor: [26, 26]});
      const el = doc.createElement('span');
      el.className = 'cp-lm ' + (KIND_CLASS[pin.kind] || '') + (selected ? ' sel' : '') + (pin.issue ? ' bad' : '');
      const img = photos && pin.kind === 'visit' ? safeImage(pin.image) : null;
      if (!img) {
        el.textContent = pin.label;
        return L.divIcon({html: el, className: 'cp-lm-wrap', iconSize: [30, 30], iconAnchor: [15, 15]});
      }
      el.className += ' cp-lm-photo';
      const pic = doc.createElement('img'), badge = doc.createElement('b');
      pic.src = img; pic.alt = ''; badge.textContent = pin.label;
      el.append(pic, badge);
      return L.divIcon({html: el, className: 'cp-lm-wrap', iconSize: [44, 44], iconAnchor: [22, 22]});
    };
    // Preview card: DOM nodes with textContent only.
    const card = (pin, onSelect) => {
      const box = doc.createElement('div'); box.className = 'cp-lm-card';
      const img = safeImage(pin.image);
      if (img) { const pic = doc.createElement('img'); pic.src = img; pic.alt = ''; box.append(pic); }
      const name = doc.createElement('b'); name.textContent = pin.label + ' ' + (pin.name || ''); box.append(name);
      if (pin.time) { const t = doc.createElement('small'); t.textContent = pin.time; box.append(t); }
      if (pin.uid && onSelect) {
        const btn = doc.createElement('button'); btn.type = 'button'; btn.textContent = labels.open;
        btn.addEventListener('click', () => onSelect(pin.uid)); box.append(btn);
      }
      return box;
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
          if (preview && p.kind === 'visit' && mk.bindPopup) mk.bindPopup(card(p, onSelect), {closeButton: true, autoPan: true, className: 'cp-lm-popup'});
          else if (p.uid && onSelect) mk.on('click', () => onSelect(p.uid));
          mk.addTo(layer); markers.push(mk);
        }
        layer.addTo(m);
        // Fit only when the set of stops changes (not on every selection), so the visitor's zoom stays.
        // PHASE 04-C: a hidden panel (mobile tab) has no size; fit once it is shown (the next update).
        const key = pins.map(p => p.kind + p.point?.lat + ',' + p.point?.lng).join('|');
        const shown = !own || !('clientWidth' in container) || (container.clientWidth > 0 && container.clientHeight > 0);
        if (own && shown) own.invalidateSize?.();
        pendingFit = () => {
          pendingFit = null;
          if (key && key !== last && markers.length) {
            const pts = pins.filter(p => Number.isFinite(p.point?.lat)).map(p => [p.point.lat, p.point.lng]);
            pts.length === 1 ? m.setView(pts[0], Math.max(m.getZoom?.() || 0, 14)) : m.fitBounds(pts, {padding: fitPadding});
          }
          last = key;
          const stop = selected && pins.find(x => x.uid === selected);
          if (stop && m.getBounds && !m.getBounds().contains([stop.point.lat, stop.point.lng])) m.panTo([stop.point.lat, stop.point.lng]);
        };
        if (shown) pendingFit();
        // The panel may have just become visible; re-measure once (skipped if destroyed meanwhile).
        if (own) { const mine = own; setTimeout(() => { if (own === mine) mine.invalidateSize?.(); }, 0); }
      },
      destroy() { resize?.disconnect(); pendingFit = null; layer?.remove(); layer = null; own?.remove(); own = null; }
    };
  };
}

// Marker styles (scoped; the host includes them once or copies them into its own CSS).
export const LEAFLET_COURSE_CSS = `.cp-lm-wrap{background:none;border:0}
.cp-lm{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#0e5c49;color:#fff;font:800 13px/1 system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.cp-lm.cp-lm-start,.cp-lm.cp-lm-end{background:#fff;color:#0e5c49;border-color:#0e5c49}
.cp-lm.sel{transform:scale(1.25);background:#f1b84b;color:#16231e}
.cp-lm.bad{box-shadow:0 0 0 3px #b3261e}
.cp-lm.cp-lm-photo{position:relative;width:44px;height:44px;padding:0;background:#fff;border-width:3px}
.cp-lm-photo img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.cp-lm-photo b{position:absolute;right:-6px;bottom:-6px;min-width:20px;height:20px;border-radius:10px;background:#0e5c49;color:#fff;font:800 11px/20px system-ui,sans-serif;text-align:center;border:2px solid #fff}
.cp-lm.cp-lm-photo.sel{background:#f1b84b}
.cp-lm-card{display:grid;gap:4px;width:180px;font:13px/1.4 system-ui,sans-serif}
.cp-lm-card img{width:100%;height:96px;object-fit:cover;border-radius:8px}
.cp-lm-card button{min-height:36px;border:0;border-radius:999px;background:#0e5c49;color:#fff;font-weight:700;cursor:pointer}`;
