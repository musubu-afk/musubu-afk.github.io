// Start/end points that are not MUSUBU places (stations, hotels). Read-only reuse:
//  - landmarks: routes/landmarks.js (imported, not copied; verified 2026-12-08 there)
//  - stations:  the two train stations below are copied verbatim from routes/service.js `stations`
//               (that module cannot be imported here without loading the route engine).
//               If routes/service.js changes them, update or replace this list at integration.
import {landmarks} from '../../routes/landmarks.js?v=air1';

const STATIONS = [
  {id: 'Q623739', region: 'nonsan', lat: 36.207272, lng: 127.0925, names: ['논산역', '論山駅', 'Nonsan Station'], type: 'train'},
  {id: 'Q137752767', region: 'fukuoka', lat: 33.589995, lng: 130.42056, names: ['하카타역', '博多駅', 'Hakata Station'], type: 'train'}
];
const KEEP = ['lm-nest-hotel-hakata', 'lm-tenjin-subway', 'lm-kyushu-sangyo-university', 'lm-fukuoka-airport-domestic', 'lm-fukuoka-airport-international'];

export const anchors = [
  ...STATIONS.map(s => ({id: 'st:' + s.id, region: s.region, point: {lat: s.lat, lng: s.lng},
    names: {ko: s.names[0], ja: s.names[1], en: s.names[2]}, kind: 'station'})),
  ...landmarks.filter(l => KEEP.includes(l.id)).map(l => ({id: 'lm:' + l.id, region: l.region, point: {lat: l.lat, lng: l.lng},
    names: {ko: l.names[0], ja: l.names[1], en: l.names[2]}, kind: l.type}))
];
