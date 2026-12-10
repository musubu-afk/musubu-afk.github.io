// 사용자 검수 1.1 · Project B: official bicycle rules for places on Fukuoka bike routes.
// Only what an official page states is kept, with the page, the words it uses and the date it was read. A place
// whose rule could not be found or read stays 'unknown': nothing is inferred from OSM tags or from ORS (an ORS
// "footway" or "push" section is not a ban), and no rule is written from memory or from third-party pages.
// status: 'allowed' (riding allowed, e.g. a designated bicycle path) · 'slow' (riding allowed, give way and go slowly)
//         'push' (walk the bike: designated push section) · 'no_riding' · 'no_entry' · 'ors_push' (ORS timed it at
//         walking speed; not an official rule) · 'unknown' (no official statement found)
// shown: only rules with an official statement are shown on the route card; 'unknown' entries are kept for the
// report and for the next check, and are shown only where a route is likely to need them (Ohori centre).
// near: when the note applies — a route point within `m` metres of `at`. This is an area trigger for a note, not a
// located section: nothing is drawn on the map from it, and the note says where the rule applies.
export const BIKE_RULES=[
  {id:'ohori-outer',place:'ceb3134d-f2f8-4203-b3ac-4df8a935edd0',status:['allowed','slow'],shown:true,
    near:{at:{lat:33.5862,lng:130.3765},m:650},
    source:{url:'https://www.ohorikouen.jp/map/',quote:'自転車：外周園路（アスファルト）4.5メートル'},
    also:{url:'https://www.ohorikouen.jp/en/',quote:'People on bicycles are asked to give pedestrians the right of way, be prepared to stop immediately, and ride slowly.'},
    checked:'2026-12-10'},
  // Shown only when the route line itself passes near the middle of the pond and ORS flagged footway or push metres.
  {id:'ohori-centre',place:'ceb3134d-f2f8-4203-b3ac-4df8a935edd0',status:['unknown'],shown:true,needs:'caution',lineOnly:true,
    near:{at:{lat:33.5862,lng:130.3765},m:300},
    source:{url:'https://www.ohorikouen.jp/map/',quote:null},
    note:'The official map and English page name the island (中の島) and its bridges but give no riding, pushing or ban rule. The guide page bans cars and motorcycles only (公園内へ車・バイクの乗り入れはできません); bicycles are not named there (rechecked 2026-12-10).',
    guide:{url:'https://www.ohorikouen.jp/guide/',quote:'公園内へ車・バイクの乗り入れはできません'},
    checked:'2026-12-10'},
  {id:'tenjin-watanabe',status:['push'],shown:true,
    // 天神 station (K08, official subway data): the section starts at 天神交差点 next to it.
    near:{at:{lat:33.59132167,lng:130.39850167},m:300},
    hours:{weekday:'08:00-19:00',holiday:'10:00-19:00'},lengthM:400,penalty:false,
    // 2차 B-2: both ends are named intersections in OSM (ODbL) — 天神 node 310797965 and 渡辺通4丁目 node 358982851,
    // 441 m apart (official text: about 400 m). OSM maps only about 188 m of the west sidewalk as a footway, so the
    // section is not drawn and the route is not changed (a push-recommended sidewalk, no penalty; the roadway is open).
    ends:[{name:'天神',osm:'node/310797965',lat:33.5913537,lng:130.3988213},{name:'渡辺通4丁目',osm:'node/358982851',lat:33.5879027,lng:130.4011593}],
    drawn:false,routing:'note-only',
    source:{url:'https://www.city.fukuoka.lg.jp/shimin/seikatsuanzen/shisei/jitensya-kotsurule.html',quote:'渡辺通り西側歩道（天神交差点から渡辺通り四丁目交差点までの約400M）',updated:'2026-02-17'},
    also:{url:'https://www.city.fukuoka.lg.jp/d1w_reiki/reiki_honbun/q003RG00001245.html',quote:'告示第72号 渡辺通り西側歩道押し歩き推進区間（平成25年4月1日指定）'},
    checked:'2026-12-10'},
  // Kept for the record; not shown (no official statement on riding found).
  {id:'maizuru-castle',status:['unknown'],shown:false,note:'Maizuru Park official site (midorimachi.jp) could not be read from this environment; the 2023 event guide (city) excludes bicycles from its vehicle rule, which is not a riding rule.',
    source:{url:'https://www.city.fukuoka.lg.jp/jutaku-toshi/koenkanri/midori/documents/01_maiduru_tebiki_2023.pdf',quote:'指定された場所以外の場所へ車両（自転車を除く。）を乗り入れ'},checked:'2026-12-10'},
  {id:'ksu',status:['unknown'],shown:false,note:'No public campus bicycle rule found on official pages.',source:null,checked:'2026-12-10'},
  {id:'hakata-station',status:['unknown'],shown:false,note:'Listed by the prefectural police as a 自転車指導啓発重点地区 (guidance area), which is not a riding or push rule.',
    source:{url:'https://www.police.pref.fukuoka.jp/kotsu/kotsukikaku/anzenkyoiku/jitenshajuutenntiku.html',quote:'博多駅地区'},checked:'2026-12-10'},
  {id:'nest-hakata',status:['unknown'],shown:false,note:'Hotel area: no official rule beyond the general road rules.',source:null,checked:'2026-12-10'},
  {id:'fukuoka-airport',status:['unknown'],shown:false,note:'No riding rule for terminal roads found. Fact kept: 福岡空港駅駐輪場 (subway exit 4) 300 bicycles, 06:00–00:30, ¥100 a day.',
    source:{url:'https://www.city.fukuoka.lg.jp/hakataku/ijikanri/life/hakataku-jitensha/022.html',quote:'地下鉄空港線「福岡空港駅」4番出入口横',updated:'2024-11-01'},checked:'2026-12-10'}
];
const R=6371008.8,rad=d=>d*Math.PI/180;
const metres=(a,b)=>{const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.hypot(x,y)*R;};
const pts=r=>(r?.geometry||[]).filter(c=>Array.isArray(c)&&Number.isFinite(c[0])&&Number.isFinite(c[1])).map(([lng,lat])=>({lat,lng}));
// Rules that apply to a bike route: a route point (or an end) inside the rule's area. Shown rules only.
export function bikeRulesFor(q,r,rules=BIKE_RULES){
  if(q?.mode!=='bike')return [];
  const line=pts(r),points=[...line,q.origin,q.destination].filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng));
  const flagged=(r?.bike?.footwayM||0)>0||(r?.bike?.pushM||0)>0;
  return rules.filter(x=>x.shown&&x.near&&(x.needs!=='caution'||flagged)&&(x.lineOnly?line:points).some(p=>metres(p,x.near.at)<=x.near.m));
}
