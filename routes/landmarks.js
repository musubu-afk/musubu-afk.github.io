// Fixed trip endpoints in Fukuoka that are not registered MUSUBU places (no DB row is added).
// Each coordinate was checked against two independent sources (2026-12-08), listed in `sources`:
//   ISJ  = 国土交通省 位置参照情報 (街区レベル) 2025, the block of the official address
//   OSM  = OpenStreetMap object (© OpenStreetMap contributors, ODbL)
//   N02  = 国土数値情報 鉄道データ N02-25 (CC BY 4.0), BODIK = 福岡市地下鉄駅一覧 (CC BY)
// `point` says what the coordinate stands for; large areas use one representative point.
// Names: the place's official spelling (ja / en). Korean uses an official Korean name where one is
// published, otherwise the official English or Japanese name; `aliases` are accepted as typed input only.
export const landmarks=[
  {id:'lm-nest-hotel-hakata',region:'fukuoka',type:'hotel',lat:33.591597,lng:130.415971,
    names:['NEST HOTEL HAKATA STATION (ネストホテル博多駅前)','ネストホテル博多駅前','NEST HOTEL HAKATA STATION'],
    aliases:['네스트호텔','네스트 호텔','네스트호텔 하카타','nest hotel','nesthotel','nest hotel hakata','ネストホテル','ネストホテル博多'],
    address:'福岡県福岡市博多区博多駅前2-11-27',point:'block',official:'https://www.nesthotel.co.jp/hakata/',
    // Only one coordinate source could be read (Geoapify finds no match for the address; the hotel's own map link
    // could not be opened from the build environment). The point is the official address's block and agrees with
    // the hotel's published "博多駅から徒歩5分" (about 450 m from JR Hakata). Shown as block-level in the report.
    sources:['ISJ 博多駅前二丁目11 (33.591597,130.415971) from the official address','Official site: 博多駅から徒歩5分 (distance check only)']},
  {id:'lm-kyushu-sangyo-university',region:'fukuoka',type:'university',lat:33.67149,lng:130.447301,
    names:['규슈산업대학 (九州産業大学)','九州産業大学','Kyushu Sangyo University'],
    aliases:['규슈산업대학교','규슈산업대학','규슈 산업대학','큐슈산업대학','九産大','kyusan'],
    address:'福岡県福岡市東区松香台2-3-1',point:'block',official:'https://www.kyusan-u.ac.jp/guide/summary/access.html',
    sources:['ISJ 松香台二丁目3 (33.671490,130.447301)','OSM relation 9947421 九州産業大学 (campus contains the point)']},
  {id:'lm-kyusandaimae-station',region:'fukuoka',type:'railStation',lat:33.67373,lng:130.441155,
    names:['규슈산업대학앞역 (九産大前駅, JR)','九産大前駅（JR）','Kyusandaimae Station (JR)'],
    aliases:['九産大前','큐산다이마에','규산다이마에','kyusandaimae','규슈산업대학앞'],
    address:'福岡県福岡市東区',point:'station',official:'https://www.jrkyushu.co.jp/',
    sources:['N02-25 鹿児島線 九産大前 (33.673730,130.441155)','OSM node 253129924 九産大前 (33.673841,130.441064)']},
  {id:'lm-tenjin-subway',region:'fukuoka',type:'subwayStation',lat:33.59132167,lng:130.39850167,
    names:['텐진역 (天神駅, 지하철 K08)','天神駅（地下鉄 K08）','Tenjin Station (Subway K08)'],
    aliases:['텐진역','덴진역','天神駅','tenjin station'],address:'福岡県福岡市中央区天神2丁目',point:'station',
    sources:['BODIK 福岡市地下鉄駅一覧 天神駅','N02-25 空港線 天神 (33.591260,130.398630)']},
  {id:'lm-tenjin-minami-subway',region:'fukuoka',type:'subwayStation',lat:33.58872667,lng:130.40281,
    names:['텐진미나미역 (天神南駅, 지하철 N16)','天神南駅（地下鉄 N16）','Tenjin-minami Station (Subway N16)'],
    aliases:['텐진미나미','덴진미나미','天神南','tenjin-minami','tenjinminami'],address:'福岡県福岡市中央区渡辺通5丁目',point:'station',
    sources:['BODIK 福岡市地下鉄駅一覧 天神南駅','N02-25 七隈線 天神南 (33.588275,130.402112)']},
  {id:'lm-fukuoka-airport-domestic',region:'fukuoka',type:'airport',lat:33.598304,lng:130.447073,
    names:['후쿠오카 공항 국내선 터미널','福岡空港 国内線旅客ターミナル','Fukuoka Airport Domestic Terminal'],
    aliases:['후쿠오카공항 국내선 터미널','후쿠오카공항 국내선','후쿠오카 공항 국내선','국내선','국내선 터미널','福岡空港国内線ターミナル','福岡空港国内線','国内線ターミナル','国内線',
      'fukuoka airport domestic','fukuoka airport domestic terminal','후쿠오카공항','福岡空港','fukuoka airport'],
    address:'福岡県福岡市博多区大字下臼井',point:'building',official:'https://www.fukuoka-airport.jp/',
    sources:['OSM way 849071715 福岡空港国内線ターミナル (centroid)','BODIK 福岡空港駅 (33.597105,130.447871, 140 m, station under the terminal)']},
  // The international terminal is a separate building about 1.5 km south of the domestic terminal and has no subway
  // station: the free inter-terminal shuttle (airport-shuttle.js) links it to the domestic terminal / 福岡空港駅.
  // The point is the landside shuttle stop in front of the building (where arrivals leave and the shuttle departs).
  {id:'lm-fukuoka-airport-international',region:'fukuoka',type:'airport',lat:33.586222,lng:130.44289,
    names:['후쿠오카 공항 국제선 터미널','福岡空港 国際線旅客ターミナル','Fukuoka Airport International Terminal'],
    aliases:['후쿠오카공항 국제선 터미널','후쿠오카공항 국제선','후쿠오카 공항 국제선','국제선','국제선 터미널','福岡空港国際線ターミナル','福岡空港国際線',
      '国際線ターミナル','国際線','fukuoka airport international','fukuoka airport international terminal','후쿠오카공항','福岡空港','fukuoka airport'],
    address:'福岡県福岡市博多区大字青木739',point:'entrance',official:'https://www.fukuoka-airport.jp/access/bus2.html',
    sources:['OSM way 164790583 福岡空港 国際線ターミナル (building centroid 33.585062,130.444706)',
      'Wikidata Q142138484 福岡空港国際線旅客ターミナルビル (33.585131,130.444174, 812-0851 福岡市博多区大字青木739)',
      'Point: OSM node 12712686602 "Door A3 for transfer bus to Domestic Terminal and Fukuoka Subway" (landside, 210 m from the centroid)']},
  {id:'lm-fukuoka-tower',region:'fukuoka',type:'landmark',lat:33.593332,lng:130.351512,
    names:['후쿠오카 타워','福岡タワー','Fukuoka Tower'],aliases:['후쿠오카타워','fukuoka tower'],
    address:'福岡県福岡市早良区百道浜2-3-26',point:'building',official:'https://www.fukuokatower.co.jp/',
    sources:['OSM way 772670439 福岡タワー','ISJ 百道浜二丁目3 (33.592805,130.351593, 60 m)']},
  {id:'lm-maizuru-park',region:'fukuoka',type:'park',lat:33.584403,lng:130.382296,
    names:['마이즈루공원 (후쿠오카성터)','舞鶴公園','Maizuru Park'],aliases:['마이즈루 공원','후쿠오카성','福岡城','fukuoka castle','maizuru'],
    address:'福岡県福岡市中央区城内1',point:'area',
    sources:['OSM way 345642780 舞鶴公園 (centroid)','ISJ 城内1 (33.588642,130.384807, inside the park area)']},
  {id:'lm-momochi-seaside-park',region:'fukuoka',type:'park',lat:33.594385,lng:130.351123,
    names:['시사이드 모모치 해변공원','シーサイドももち海浜公園','Momochi Seaside Park'],aliases:['모모치해변','모모치 해변','모모치','ももち浜','momochi','seaside momochi'],
    address:'福岡県福岡市早良区百道浜2丁目',point:'area',
    sources:['OSM way 900420523 シーサイドももち海浜公園 (centroid)','ISJ 百道浜二丁目 (blocks 3 and 902 are on the beach front)']},
];

// Order local matches so the place whose name the visitor typed comes first: exact name, then a name that
// starts with it, then a name that contains it, and last a match found only in the address.
const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s・·.()（）-]/g,'');
export function rankLocal(list,query){
  const q=norm(query);
  const score=p=>{
    const names=[p.name,...(p.names||[]),...(p.aliases||[])].map(norm).filter(Boolean);
    if(names.some(n=>n===q))return 0;
    if(names.some(n=>n.startsWith(q)))return 1;
    if(names.some(n=>n.includes(q)))return 2;
    return 3;
  };
  return list.map((p,i)=>({p,i,s:score(p)})).sort((a,b)=>a.s-b.s||a.i-b.i).map(x=>x.p);
}
