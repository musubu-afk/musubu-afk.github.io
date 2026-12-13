import {parkingProfile} from './parking.js?v=u23';
const words = (ko, ja, en) => ({ko, ja, en});
const source = (url, fields, checked='2026-12-01') => ({url, fields, checked});
const province = 'https://tour.chungnam.go.kr/prog/trsrcn/kor/sub02_01_02/view.do?trsrcnNo=';
const wonFree = {currency: 'KRW', amount: 0};
const city = 'https://www.nonsan.go.kr';
const tourism = 'https://access.visitkorea.or.kr/ms/detail.do?cotId=';
const always = {mode: 'always', closedWeekdays: []};

// Keys are the approved places' stable IDs. Coordinates come from the live place row.
// Each source lists only the fields it supports. Missing facts remain unknown.
export const sites = {
  '96403b1b-e074-412f-8f9a-eb3cc8864b97': {
    name: '탑정호', type: 'bridge',
    scope: words('출렁다리 기준', '吊り橋の利用案内', 'Suspension bridge'),
    schedule: {mode:'scheduled', closedWeekdays:[], rules:[
      {months:[3,4,5,9,10], open:'09:00', close:'18:00', lastEntry:'17:30'},
      {months:[6,7,8], open:'09:00', close:'20:00', lastEntry:'19:30'},
      {months:[11,12,1,2], open:'09:00', close:'17:00', lastEntry:'16:30'}
    ]}, fee:wonFree,
    duration:{minutes:90, activity:words('출렁다리와 수변 산책로 둘러보기','吊り橋と湖畔の遊歩道を巡る','Explore the suspension bridge and lakeside trail'), scope: words('출렁다리를 지나는 수변덱 왕복', '吊り橋を経由する湖畔デッキ往復', 'Round trip on the lakeside deck via the bridge')},
    address:'충청남도 논산시 부적면 신풍리 769',
    parking:words('북문2주차장 부적면 신풍리 824 · 남문주차장 가야곡면 종연리 148-4',
      '北門第2駐車場（부적면 신풍리 824）、南門駐車場（가야곡면 종연리 148-4）。',
      'North Gate lot 2: 824 Sinpung-ri, Bujeok-myeon. South Gate lot: 148-4 Jongyeon-ri, Gayagok-myeon.'),
    // TAGO arrival nodes in travel order: 419 via Konyang/Waya-ri and 307 via the military museum.
    // ORS walking estimates to the same north entrance as routes/access-points.js, checked 2026-12-12.
    transitStops:[
      {line:words('419번 버스','419番バス','Bus 419'),name:words('탑정호 정류장','タプチョンホ停留所','Tapjeongho stop'),walkMinutes:12,walk:{provider:'ors',stopId:'TSB290000880',lat:36.177102,lng:127.1593501,distanceM:961.4,durationS:692.2,bridge:true}},
      {line:words('307번 버스','307番バス','Bus 307'),name:words('신풍리 정류장','シンプンリ停留所','Sinpung-ri stop'),walkMinutes:28,walk:{provider:'ors',stopId:'TSB290000586',lat:36.188667,lng:127.174923,distanceM:2335,durationS:1681.2}}
    ],
    parkingLots:[
      {name:words('북문2주차장','北門第2駐車場','North Gate lot 2'),address:'부적면 신풍리 824'},
      {name:words('남문주차장','南門駐車場','South Gate lot'),address:'가야곡면 종연리 148-4'}
    ],
    transit:words('419번 탑정호 정류장, 307번 신풍리 정류장. 출발 전 노선과 배차시간을 확인해 주세요.',
      '419番はタプチョンホ、307番はシンプンリで下車。運行時刻は出発前にご確認ください。',
      'Bus 419 stops at Tapjeongho, and bus 307 at Sinpung-ri. Check current departures before travelling.'),
    note:words('비나 강풍으로 통행이 제한될 수 있어요.', '雨や強風で通行が制限される場合があります。', 'Access may be restricted in rain or strong winds.'),
    sources:[source('https://nlms.nonsan.go.kr/tapjeong/html/sub02/020101.html',['scope','schedule','fee','note']),
      source('https://nlms.nonsan.go.kr/tapjeong/html/sub02/0202.html',['parking','transit'],'2026-12-02'),
      source('https://www.data.go.kr/data/15098529/openapi.do',['transitStops:stopId','transitStops:coordinates'],'2026-12-12'),
      source('https://openrouteservice.org/',['transitStops:walkDistance','transitStops:walkMinutes'],'2026-12-12'),
      source('https://www.openstreetmap.org/node/9054780178',['transitStops:destination'],'2026-12-12'),
      source('https://korean.visitkorea.or.kr/detail/rem_detail.do?cotid=12e1ebe1-d066-4cc6-aca9-b5589b8e541f',['duration']),
      source('https://english.visitkorea.or.kr/svc/contents/contentsView.do?menuSn=351&vcontsId=34223',['address'])]
  },
  '5b0d517c-6abd-44be-bc44-9dbfcd0a25a3': {
    name:'돈암서원', type:'heritage', schedule:{mode:'confirm'}, fee:wonFree,
    duration:{minutes:30, activity:words('서원 건물과 마당 둘러보기','書院の建物と中庭を見学する','Explore the academy buildings and courtyard')}, address:'충청남도 논산시 연산면 임3길 26-14',
    parking:words('무료 주차 · 장애인 주차구역 있음', '無料駐車場・障がい者用区画あり', 'Free parking with accessible spaces'),
    note:words('충남관광은 09:00–18:00, 한국관광공사는 상시 개방으로 안내해요. 명절 휴무 안내도 달라 방문 전 확인해 주세요.', '忠清南道の案内は9時〜18時、韓国観光公社の案内は常時開放です。祝祭日の休業にも異なる記載があります。','The province lists 09:00–18:00; a Korea Tourism Organization guide lists unrestricted access. Holiday notices also differ.'),
    sources:[source(tourism+'7d53be1b-821e-44c6-bfac-344be7c2fa81',['schedule:conflict','parking','address']),
      source('https://english.visitkorea.or.kr/svc/contents/contentsView.do?vcontsId=61966',['schedule:conflict','duration','fee','parking']),
      source('https://tour.chungnam.go.kr/prog/trsrcn/kor/sub02_01_01/view.do?trsrcnNo=38',['schedule:conflict'],'2026-12-02')]
  },
  'eabd6699-3528-42f6-865a-fb583cab7a2e': {
    name:'온빛자연휴양림',type:'walk',schedule:always,fee:wonFree,address:'충청남도 논산시 벌곡면 황룡재로 480-113',
    sources:[source('https://ganggyeong.nonsan.go.kr/tour/html/sub02/020407.html',['schedule','fee','address'])]
  },
  '2887ef08-b1a8-4ac4-94fc-c4e742d22337': {
    name:'선샤인랜드',type:'heritage',
    scope:words('1950 낭만스튜디오 일반 관람', '1950浪漫スタジオの一般見学', '1950 Romantic Studio general admission'),
    schedule:{mode:'scheduled',closedWeekdays:[3],rules:[{open:'10:00',close:'18:00'}]},fee:wonFree,
    note:words('시설 보수 시 휴관해요. 선샤인스튜디오는 별도 유료 시설이에요.','整備時は休館します。サンシャインスタジオは別の有料施設です。','Closed during maintenance. Sunshine Studio has separate paid admission.'),
    parking:words('무료 · 밀리터리체험관 정문 제1주차장 또는 선샤인스튜디오 매표소 앞 제2주차장', '無料。第1駐車場は体験館正門、第2駐車場はサンシャインスタジオ券売所前。','Free lots at the military experience center entrance and the Sunshine Studio ticket office.'),
    address:'충청남도 논산시 연무읍 봉황로 102',
    sources:[source('https://nonsan.go.kr/sunshine/html/sub02/0202.html',['schedule','parking','note']),
      source('https://nlms.nonsan.go.kr/sunshine/html/sub04/0406.html',['scope','fee']),
      source('https://tour.chungnam.go.kr/prog/trsrcn/kor/sub02_01_02/view.do?trsrcnNo=335',['address'])]
  },
  '312e55ba-196c-4bc1-ad86-5f5bc5328cf3': {
    name:'관촉사',type:'heritage',schedule:{mode:'confirm'}, address:'충청남도 논산시 관촉로1번길 25',
    note:words('공식 자료의 개방 시각과 휴무 안내가 달라 방문 전 확인이 필요해요.', '公式資料で開門時刻・休業日の案内が異なります。事前にご確認ください。','Official guides differ on opening times and closing days. Check before visiting.'),
    sources:[source(tourism+'762e3ac7-eb0b-408b-bde0-2e3c417672de',['address','schedule:conflict']),
      source('https://chinese.nonsan.go.kr/tour/html/sub01/010431.html',['schedule:conflict']),
      source(province+'34',['schedule:conflict','fee:conflict'],'2026-12-02')]
  },
  'd6d73807-2a85-43d4-b148-72ad484f0d36': {
    name:'개태사',type:'heritage',address:'충청남도 논산시 연산면 계백로 2614-11',
    schedule:{mode:'scheduled',rules:[{open:'09:00',close:'17:00'}]},fee:wonFree,
    parking:words('주차 가능','駐車場あり','Parking available'),
    sources:[source('https://nlms.nonsan.go.kr/tour/html/sub02/020207.html',['address']),
      source('https://tour.chungnam.go.kr/prog/trsrcn/kor/sub02_01_01/view.do?trsrcnNo=343',['schedule','fee','parking'],'2026-12-02')]
  },
  'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58': {
    name:'쌍계사',type:'heritage',address:'충청남도 논산시 양촌면 중산길 192',
    schedule:{mode:'daylight',closedWeekdays:[]},fee:wonFree,
    sources:[source(city+'/site/tour/html/sub02/020206.html',['address']),
      source(province+'364',['schedule','fee'],'2026-12-02')]
  },
  'ff718453-06a2-494b-930c-23d4b6a68e6a': {
    name:'견훤왕릉',type:'heritage',address:'충청남도 논산시 연무읍 왕릉로 148-12',
    schedule:always,fee:wonFree,parking:words('주차 가능','駐車場あり','Parking available'),
    sources:[source(city+'/tour/html/sub02/0201.html?mng_no=165&mode=V',['address']),
      source(province+'372',['schedule','fee','parking'],'2026-12-02')]
  },
  'ceb3134d-f2f8-4203-b3ac-4df8a935edd0': {
    name:'大濠公園',type:'walk',schedule:always,scope:words('호수 산책로', '池の周回園路', 'Lakeside path'),
    address:'福岡市中央区大濠公園1-2',
    duration:{minutes:30, basis:'planning-estimate', distanceMetres:2000, paceKmh:4,
      activity:words('호수 주변을 천천히 산책하기','池の周りをゆっくり散策する','Take a leisurely walk around the lake'),
      scope:words('호수 한 바퀴 약 2km · 시속 4km, 휴식 제외 추정', '池の周回約2km・時速4km、休憩を除く試算', 'Estimated for a 2 km circuit at 4 km/h without stops')},
    fee:{currency:'JPY',amount:0,extras:[
      {label:words('일본정원 개인 일반','日本庭園・一般（個人）','Japanese Garden, individual adult'),amount:250},
      {label:words('일본정원 6~14세','日本庭園・6〜14歳','Japanese Garden, ages 6–14'),amount:120}
    ]},
    transitStops:[
      {line:words('공항선','空港線','Airport Line'),name:words('오호리코엔역','大濠公園駅','Ohorikoen Station'),walkMinutes:7},
      {line:words('공항선','空港線','Airport Line'),name:words('도진마치역','唐人町駅','Tojinmachi Station'),walkMinutes:7}
    ],
    transit:words('공항선 오호리코엔역 또는 도진마치역에서 도보 약 7분', '空港線の大濠公園駅・唐人町駅から徒歩約7分。','About 7 minutes on foot from Ohorikoen or Tojinmachi on the Airport Line.'),
    parking:words('공원 북쪽 유료 주차장. 승용차 첫 2시간 220엔, 이후 30분마다 170엔.', '北側の有料駐車場。普通車は最初の2時間220円、以降30分ごとに170円。','Paid north lot. Cars cost ¥220 for the first 2 hours, then ¥170 per 30 minutes.'),
    sources:[source('https://www.pref.fukuoka.lg.jp/contents/kenkoen3.html',['scope','fee']),
      source('https://www.ohorikouen.jp/access/',['transit','parking'],'2026-12-11'),source('https://www.ohoriteien.jp/en/',['fee.extras']),
      source('https://tsubasa.ana.co.jp/travel/dom/fukuoka202501/fukuokaguide-original01/',['schedule']),
      source('https://www.city.fukuoka.lg.jp/keizai/kankou/shisei/documents/11_guidebook.pdf#page=24',['duration.distanceMetres']),
      source('https://www.crossroadfukuoka.jp/spot/12492',['address'])]
  },
  '15450b80-c5a8-404f-9a23-3fd57acedae0': {
    name:'由布院', type:'walk',schedule:{mode:'confirm'},
    scope:words('오이타현 유후인 일대', '大分県・由布院エリア','Yufuin area, Oita Prefecture'),
    note:words('온천과 상점은 시설마다 운영시간과 요금이 달라요.', '温泉・店舗ごとに営業時間や料金が異なります。','Hours and fees vary by bathhouse and shop.'),
    transit:words('JR 유후인역에서 출발해 유노츠보 거리와 긴린코로 이어지는 시내 산책 코스를 이용할 수 있어요.', 'JR由布院駅から湯の坪街道・金鱗湖を巡る街歩きコースがあります。','Start the town walk at JR Yufuin Station for Yunotsubo Street and Lake Kinrin.'),
    sources:[source('https://www.city.yufu.oita.jp/uploads/files/guidebooks/guidebook_2025_en.pdf',['scope','transit'])]
  }
};

export function visitProfile(place) {
  const official = place.kind === 'official' && !place.is_example && sites[place.id];
  const zones = {nonsan:'Asia/Seoul', fukuoka:'Asia/Tokyo'};
  const parkingInfo=official?parkingProfile(place.id):null;
  return {name:place.name, ...(official || {}), ...(parkingInfo?{parkingInfo,parkingLots:parkingInfo.lots||[],sources:[...(official.sources||[]),...parkingInfo.sources]}:{}), id:place.id, region:place.region, timezone:zones[place.region],
    latitude:place.latitude, longitude:place.longitude};
}
