// Operator lookups, never route legs. Sources and licensing in tools/rail/CONNECTIONS.md.
import {metres} from './fukuoka-subway.js?v=tf1';
import {nearestRail} from './rail-hint.js?v=tf1';

// Search areas, not station entrances. Centres from landmarks.js, MLIT N02-25
// stations and the two approved place points in VERIFICATION-FUKUOKA-ROUTES.md.
const areas=[
  ['ksu',33.67149,130.447301,470],['ksu',33.67373,130.44116,300],
  ['hakata',33.59,130.42056,550],['tenjin',33.59132,130.39850,650],
  ['ohori',33.5864,130.3764,710],['tower',33.593332,130.351512,400],
  ['domestic',33.598304,130.447073,420],['international',33.586222,130.44289,450],
  ['dazaifu',33.51834,130.5312,950],['yufuin',33.2656,131.3555,1700]
];
const area=p=>areas.find(([,lat,lng,r])=>metres(p,{lat,lng})<=r)?.[0];
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const urls={
  ksu:'https://www.kyusan-u.ac.jp/guide/summary/access.html',
  kyusandai:'https://www.jrkyushu.co.jp/railway/station/1191537_1601.html',
  hakata:'https://www.jrkyushu.co.jp/railway/station/1191771_1601.html',
  jr:'https://www.jrkyushu.co.jp/railway/station/',
  yufuin:'https://www.jrkyushu.co.jp/trains/yufuinnomori/',
  // Nishitetsu's link policy permits the bus/train homepages, not arbitrary deep links.
  train:'https://www.nishitetsu.jp/train/',
  bus:'https://www.nishitetsu.jp/bus/',
  tower:'https://www.fukuokatower.co.jp/access/'
};
const labels={
  ksu:['대학 교통 안내','大学アクセス','Campus access'],
  kyusandai:['JR 규슈산업대학앞역','JR九産大前駅','JR Kyusandaimae'],
  hakata:['JR 하카타역','JR博多駅','JR Hakata'],
  jr:['JR 규슈 역 검색','JR九州 駅情報','JR Kyushu stations'],
  yufuin:['JR 유후인노모리','JR ゆふいんの森','JR Yufuin no Mori'],
  train:['니시테쓰 전철','西鉄電車','Nishitetsu trains'],
  bus:['니시테쓰 버스','西鉄バス','Nishitetsu buses'],
  tower:['타워 교통 안내','タワーへのアクセス','Tower access']
};

// With optional rail data, also find a shared line in the existing N02 station
// index. A line in common does not mean one train serves both stations.
export function fukuokaConnections(q,data){
  if(q?.mode!=='transit'||q.country!=='JP'||(q.region&&q.region!=='fukuoka')||
      !valid(q.origin)||!valid(q.destination))return null;
  const lang={ko:0,ja:1,en:2}[q.lang]??2;
  const say=(ko,ja,en)=>[ko,ja,en][lang];
  const a=area(q.origin),b=area(q.destination);
  const other=name=>a===name?b:b===name?a:null;
  const guide=(topic,note,...keys)=>({
    topic,status:'reference',valid:false,
    title:say('참고용 교통편 · 운행시각 확인 필요','交通手段の参考情報・時刻は要確認','Travel options · check the timetable'),
    note,links:keys.map(key=>({label:labels[key][lang],url:urls[key]}))
  });
  if(other('ksu')==='tenjin'){
    const note=a==='tenjin'?say(
      '대학 안내에서 텐진 중앙우체국 앞(天神中央郵便局前) 출발 21A·25A·26A를 확인하세요. 하차 정류장은 九州産業大学前입니다.',
      '大学の案内では天神中央郵便局前から21A・25A・26Aで九州産業大学前下車です。',
      'The university lists buses 21A, 25A and 26A from 天神中央郵便局前 (Tenjin Central Post Office) to 九州産業大学前.'
    ):say(
      '니시테쓰에서 九州産業大学前 또는 九州産業大学南口 출발, 天神 도착으로 검색하세요. 방향에 따라 승차장이 다를 수 있습니다.',
      '西鉄で九州産業大学前または九州産業大学南口から天神までを検索し、乗り場をご確認ください。',
      'Search Nishitetsu from 九州産業大学前 or 九州産業大学南口 to 天神 (Tenjin). Check the boarding side for your direction.'
    );
    return guide('ksu-bus',note,'ksu','bus');
  }
  const city=other('ksu');
  if(['hakata','ohori','domestic','international'].includes(city)){
    const notes=[say(
      'JR 가고시마 본선 하카타(博多)와 규슈산업대학앞(九産大前) 사이의 보통열차를 확인하세요.',
      'JR鹿児島本線の博多・九産大前間は普通列車をご確認ください。',
      'Check JR Kagoshima Main Line local trains between Hakata (博多) and Kyusandaimae (九産大前).')];
    if(city==='ohori')notes.push(say('하카타에서 지하철 공항선 오호리공원역 환승편을 확인하세요.',
      '博多で地下鉄空港線の大濠公園駅との接続をご確認ください。',
      'Check connections at Hakata with the Subway Airport Line for Ohori Park.'));
    if(['domestic','international'].includes(city))notes.push(say(
      '하카타에서 지하철 공항선과 연결됩니다. 공항역은 국내선에 있으며 국제선은 셔틀을 확인하세요.',
      '博多で地下鉄空港線に接続します。空港駅は国内線側です。国際線は連絡バスをご確認ください。',
      'Check the Subway Airport Line connection at Hakata. The airport station is at Domestic. Check the shuttle for International.'));
    return guide('ksu-jr',notes.join(' '),'ksu',a==='ksu'?'kyusandai':'hakata');
  }
  if(other('dazaifu')==='tenjin')return guide('dazaifu-train',say(
    '니시테쓰 후쿠오카(텐진)역과 다자이후역을 검색하세요. 덴진오무타선과 다자이후선은 니시테쓰 후쓰카이치(西鉄二日市)에서 만납니다. 편별 환승 여부를 확인하세요.',
    '西鉄福岡（天神）と太宰府で検索し、天神大牟田線と太宰府線の接続駅、西鉄二日市での乗り換えの有無をご確認ください。',
    'Search Nishitetsu Fukuoka (Tenjin) and Dazaifu. Check whether to change between the Tenjin Omuta and Dazaifu lines at Nishitetsu Futsukaichi.'
  ),'train');
  if(['hakata','tenjin','international'].includes(other('yufuin')))return guide('yufuin',say(
    '하카타역 특급 유후인노모리(ゆふいんの森)는 전석 지정석입니다. 기본운임과 지정석 특급요금을 확인하세요. 고속버스 유후인호(ゆふいん号)도 예약이 필요합니다.',
    '博多駅発着の特急ゆふいんの森は全車指定席です。乗車券と指定席特急券をご確認ください。高速バスゆふいん号も予約が必要です。',
    'JR Yufuin no Mori at Hakata requires a reserved seat. Check the base fare and reserved limited express charge. The Yufuin highway bus (ゆふいん号) also requires booking.'
  ),'yufuin','bus');
  if(['hakata','international'].includes(other('dazaifu')))return guide('tabito',say(
    '니시테쓰 다자이후 라이너 버스 旅人의 승차장과 방향별 승하차 제한을 확인하세요.',
    '西鉄の太宰府ライナーバス「旅人」の乗り場と方向別の乗降制限をご確認ください。',
    'Check stops and boarding restrictions by direction for the Nishitetsu Dazaifu Liner Bus (旅人).'
  ),'bus');
  if(['hakata','tenjin'].includes(other('international'))){
    const name=other('international')==='hakata'?'Airport Bus · 博多駅（筑紫口）':'Airport Express · 西鉄天神高速バスターミナル';
    return guide('intl-bus',name+say('에서 국제선 버스 승차장을 확인하세요.','と福岡空港国際線の乗り場をご確認ください。','. Check the bus stops for the international terminal.'),'bus');
  }
  if(['hakata','tenjin'].includes(other('tower'))){
    const lines=other('tower')==='hakata'?'306':'W1 · 302';
    return guide('tower-bus',say(
      '니시테쓰 '+lines+'번과 후쿠오카 타워 남쪽 입구(福岡タワー南口) 정류장을 확인하세요.',
      '西鉄バス '+lines+' と福岡タワー南口の停留所をご確認ください。',
      'Check Nishitetsu '+lines+' and the Fukuoka Tower South stop (福岡タワー南口).'
    ),'tower','bus');
  }
  if(data?.stations){
    const to=nearestRail(data,q.destination);
    for(const from of nearestRail(data,q.origin)){
      const end=to.find(s=>s.operator===from.operator&&s.name!==from.name&&s.lines.some(l=>from.lines.includes(l)));
      if(!end)continue;
      const line=from.lines.find(l=>end.lines.includes(l));
      const lookup=from.name+' ↔ '+end.name+' · '+line;
      return guide('shared-line',lookup+say('에서 두 역에 정차하는 편과 환승 여부를 확인하세요.',
        'の停車駅と乗り換えの有無をご確認ください。','. Check stopping patterns and any changes.'),from.operator==='JR九州'?'jr':'train');
    }
  }
  return null;
}
