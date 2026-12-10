// 사용자 검수 1차: endpoint search as a dropdown under the active input (design agreed with the user).
// A row: type icon · name (+ kind and address) · small map-preview icon. The kind comes only from data the place
// already carries (landmark type, station list entry, MUSUBU place category, Geoapify category/result type); when
// none of these says what the place is, the row shows a plain pin. Nothing is guessed from the name.
const ns='http://www.w3.org/2000/svg';
export const PLACE_KINDS=['train','subway','airport','hotel','university','attraction','park','shop','bus','address','user','place'];
const LANDMARK={hotel:'hotel',university:'university',airport:'airport',park:'park',subwayStation:'subway',railStation:'train',landmark:'attraction'};
// MUSUBU places: residents' picks are user places; official ones by their category.
const CATEGORY={scenery:'park',local:'attraction',rest:'attraction',meal:'shop'};
export function placeKind(p){
  if(!p)return 'place';
  if(p.landmark)return LANDMARK[p.type]||'place';
  if(p.stationType)return p.stationType;
  if(p.names)return 'train';
  if(p.musubu)return p.resident?'user':CATEGORY[p.category]||'place';
  const c=String(p.category||'');
  if(/^public_transport\.bus/.test(c))return 'bus';
  if(/^public_transport\.subway/.test(c))return 'subway';
  if(/^public_transport\.(train|light_rail|monorail|tram)|^railway/.test(c))return 'train';
  if(/^airport/.test(c))return 'airport';
  if(/^accommodation/.test(c))return 'hotel';
  if(/^education\.(university|college)/.test(c))return 'university';
  if(/^(leisure\.park|natural|national_park|beach)/.test(c))return 'park';
  if(/^(tourism|heritage|religion|entertainment\.(museum|zoo|aquarium|culture))/.test(c))return 'attraction';
  if(/^(commercial|catering)/.test(c))return 'shop';
  if(['building','street','postcode'].includes(p.resultType))return 'address';
  return 'place';
}
const PATHS={
  train:'M7 3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM4 10h16M8 17l-2.5 4M16 17l2.5 4M8 14h.5m7 0h.5',
  subway:'M12 3c4.4 0 8 1.2 8 4v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7c0-2.8 3.6-4 8-4zM4 11h16M8 18l-2 3m12-3 2 3M8.5 14.5h.5m6 0h.5M9.5 7h5',
  airport:'M10.5 21l1.5-1 1.5 1v-2.5L12 17v-4.5l8 3v-2l-8-5V4a1 1 0 0 0-2 0v4.5l-8 5v2l8-3V17l-1.5 1.5z',
  hotel:'M3 18V7m0 7h18v4m0-4v-2a3 3 0 0 0-3-3h-7v5M7 11.5a1.5 1.5 0 1 0 0-.01',
  university:'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6',
  attraction:'M5 21V4m0 1h11l-2 3.5 2 3.5H5',
  park:'M12 21v-5m0 0c-3.9 0-6-2.3-6-5a5 5 0 0 1 3-4.6A3 3 0 0 1 15 6a4.8 4.8 0 0 1 3 5c0 2.7-2.1 5-6 5z',
  shop:'M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M5.5 12v8h13v-8M10 20v-4.5h4V20',
  bus:'M6 3h12a2 2 0 0 1 2 2v11H4V5a2 2 0 0 1 2-2zM4 10h16M7 16v3m10-3v3M7.5 13h.5m8 0h.5',
  address:'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  user:'M12 21s7-6 7-11.5a7 7 0 0 0-14 0C5 15 12 21 12 21zM12 7.5a2 2 0 1 0 0 .01M9 13.5c.7-1.3 1.8-2 3-2s2.3.7 3 2',
  place:'M12 21s7-6 7-11.5a7 7 0 0 0-14 0C5 15 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'
};
export function kindIcon(kind){
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  svg.setAttribute('class','travel-kind-icon');svg.dataset.kind=kind;
  const p=document.createElementNS(ns,'path');p.setAttribute('d',PATHS[kind]||PATHS.place);svg.append(p);return svg;
}
// Small line icons for the dropdown header and the preview button.
const UI={
  search:'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm4.5 10.5L20 20',
  locate:'M12 3v3m0 12v3M3 12h3m12 0h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  pick:'M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  preview:'M3.5 6.5 9 4l6 2.5 5.5-2.5v13L15 19.5 9 17l-5.5 2.5zM9 4v13m6-10.5v13'
};
export function uiIcon(name){
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('class','travel-ui-icon');
  const p=document.createElementNS(ns,'path');p.setAttribute('d',UI[name]);svg.append(p);return svg;
}
// Where the dropdown goes: under the field (or above it when there is clearly more room there), at most 360 px tall,
// inside the window. Returns fixed-position coordinates for the panel.
export function dropdownPlace(field,{innerWidth,innerHeight},{max=360,gap=4,margin=8}={}){
  const below=innerHeight-field.bottom-gap-margin,above=field.top-gap-margin;
  const up=below<220&&above>below;
  const height=Math.max(140,Math.min(max,up?above:below));
  const width=Math.max(280,field.width);
  const left=Math.max(margin,Math.min(field.left,innerWidth-width-margin));
  return up?{up:true,left,width,maxHeight:height,bottom:innerHeight-field.top+gap}:{up:false,left,width,maxHeight:height,top:field.bottom+gap};
}
