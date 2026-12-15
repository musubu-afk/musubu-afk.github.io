// Course-only supplement to visit/catalog.js (which is not modified). Keyed by the same place UUIDs.
// Nothing here overrides an official or sourced value from the catalog; it only fills gaps, and
// every filled value says what it is:
//   stay.basis 'musubu' = MUSUBU planning default, NOT an official recommendation (shown as such).
// research[] records what was checked for this course work and why nothing new was adopted.
const w = (ko, ja, en) => ({ko, ja, en});
const CHECKED = '2026-12-13';

export const supplement = {
  // 탑정호 — catalog: seasonal hours, last entry, free, 90 min (KTO, deck round trip)
  '96403b1b-e074-412f-8f9a-eb3cc8864b97': {themes: ['nature', 'photo', 'family', 'friends'], outdoor: true},
  // 돈암서원 — catalog: 30 min (KTO), hours conflict
  '5b0d517c-6abd-44be-bc44-9dbfcd0a25a3': {themes: ['history', 'family'], outdoor: true},
  '312e55ba-196c-4bc1-ad86-5f5bc5328cf3': {themes: ['history', 'photo'], outdoor: true,
    stay: {minutes: 60, basis: 'musubu', note: w('경내와 석조미륵보살입상 관람 기준 MUSUBU 기본값', '境内と石造弥勒菩薩立像の見学を想定したMUSUBUの目安', 'MUSUBU default for the temple grounds and the stone Maitreya')}},
  'd6d73807-2a85-43d4-b148-72ad484f0d36': {themes: ['history'], outdoor: true,
    stay: {minutes: 45, basis: 'musubu', note: w('경내 관람 기준 MUSUBU 기본값', '境内見学を想定したMUSUBUの目安', 'MUSUBU default for the temple grounds')}},
  'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58': {themes: ['history', 'nature'], outdoor: true,
    stay: {minutes: 60, basis: 'musubu', note: w('경내 관람 기준 MUSUBU 기본값', '境内見学を想定したMUSUBUの目安', 'MUSUBU default for the temple grounds')}},
  'ff718453-06a2-494b-930c-23d4b6a68e6a': {themes: ['history'], outdoor: true,
    stay: {minutes: 30, basis: 'musubu', note: w('왕릉 참배로 왕복 기준 MUSUBU 기본값', '王陵への参道往復を想定したMUSUBUの目安', 'MUSUBU default for the path to the tomb and back')}},
  'eabd6699-3528-42f6-865a-fb583cab7a2e': {themes: ['nature', 'family'], outdoor: true,
    stay: {minutes: 90, basis: 'musubu', note: w('숲길 일부 산책 기준 MUSUBU 기본값', '森の散策路の一部を歩く想定のMUSUBUの目安', 'MUSUBU default for a partial forest walk')}},
  '2887ef08-b1a8-4ac4-94fc-c4e742d22337': {themes: ['history', 'photo', 'family', 'friends'], outdoor: false,
    stay: {minutes: 60, basis: 'musubu', note: w('1950 낭만스튜디오 일반 관람 기준 MUSUBU 기본값', '1950浪漫スタジオの一般見学を想定したMUSUBUの目安', 'MUSUBU default for the 1950 studio general visit')}},
  // 오호리공원 — catalog: 30 min planning estimate from the city's 2 km figure at 4 km/h
  'ceb3134d-f2f8-4203-b3ac-4df8a935edd0': {themes: ['nature', 'photo', 'family', 'friends'], outdoor: true},
  // 후쿠오카 성터 — nationally designated historic site (国史跡 福岡城跡); the registration category is only 'scenery'.
  '0c42e25e-819e-413b-8459-33ddea9d4964': {themes: ['history', 'photo', 'nature'], outdoor: true},
  // 포켓몬센터 — a shop inside JR博多シティ: shopping, not nature. 하카타역 — a station building, not nature.
  '62b84ee7-5274-4188-ab5d-d5943f4fceb7': {themes: ['shopping', 'family', 'friends'], outdoor: false},
  'b83d5804-a0b9-4632-b2b9-86804b996a6c': {themes: ['shopping', 'photo'], outdoor: null},
  // 유후인 — Oita Prefecture, ~100 km from Fukuoka city: never auto-added to a Fukuoka day plan.
  '15450b80-c5a8-404f-9a23-3fd57acedae0': {themes: ['nature', 'food', 'friends'], outdoor: true, outOfArea: true,
    stay: {minutes: 180, basis: 'musubu', note: w('역~유노츠보 거리~긴린코 산책 기준 MUSUBU 기본값(이동 제외)', '駅〜湯の坪街道〜金鱗湖の散策を想定したMUSUBUの目安（移動を除く）', 'MUSUBU default for station → Yunotsubo street → Lake Kinrin (travel excluded)')}}
};

// Default stay for places with nothing in catalog or supplement (e.g. approved user places).
export const DEFAULT_STAY = {minutes: 45, basis: 'musubu', note: w('정보가 없어 MUSUBU 기본값 사용', '情報がないためMUSUBUの目安を使用', 'No data; MUSUBU default used')};

// What was checked on CHECKED for this work. Secondary aggregators are recorded but not adopted.
export const research = [
  {place: '2887ef08-b1a8-4ac4-94fc-c4e742d22337', checked: CHECKED, field: 'schedule',
    finding: '여행 정보 집계 사이트 일부가 10:00–17:30 또는 10:00–17:00로 안내. 운영기관 페이지(catalog: 10:00–18:00·수 휴무)와 다름.',
    adopted: false, reason: '운영기관 자료 우선. 2차 자료 불일치는 「방문 전 확인」 안내로만 사용.',
    urls: ['https://www.ktriptips.com/kor/tourspot/2606192', 'https://mom-mom.net/travel/places/69e5798af058e1dd25d43b05']},
  {place: '2887ef08-b1a8-4ac4-94fc-c4e742d22337', checked: CHECKED, field: 'stay', finding: '공식 권장 관람 소요시간 자료 없음.', adopted: false,
    reason: 'MUSUBU 기본값(60분, basis musubu)으로만 계획에 사용.', urls: []},
  {place: '312e55ba-196c-4bc1-ad86-5f5bc5328cf3', checked: CHECKED, field: 'schedule,fee',
    finding: '집계 사이트(관광공사 데이터 인용)는 08:00–20:00·연중무휴, 입장료는 사이트마다 다름(유료 2,000원/1,500원, 기사 「무료」).',
    adopted: false, reason: 'catalog의 공식 자료 충돌 상태(confirm) 유지. 요금은 미확인으로 계산(0원 처리 안 함).',
    urls: ['https://www.ktriptips.com/kor/tourspot/125905', 'https://www.ktriptips.com/eng/tourspot/799844']},
  {place: '15450b80-c5a8-404f-9a23-3fd57acedae0', checked: CHECKED, field: 'stay',
    finding: '여행 매체는 역~유노츠보~긴린코 3~4시간, 역→긴린코 도보 10~20분으로 안내. 유후시 관광협회 공식 수치는 찾지 못함.',
    adopted: false, reason: 'MUSUBU 기본값 180분(basis musubu)으로만 사용. 오이타현이라 후쿠오카 당일 일정에 자동 포함하지 않음.',
    urls: ['https://travel.rakuten.co.jp/mytrip/howto/yufuin-guide', 'https://rurubu.jp/andmore/spot/80040989']},
  // PHASE 03-B §10 (2026-12-13): official pages for 관촉사, 쌍계사, 선샤인랜드 could not be fetched from
  // the work environment (DNS failure for nonsan.go.kr, nlms.nonsan.go.kr, tour.chungnam.go.kr,
  // access.visitkorea.or.kr). No value was changed; the catalog states stay as they are.
  ...['312e55ba-196c-4bc1-ad86-5f5bc5328cf3', 'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58', '2887ef08-b1a8-4ac4-94fc-c4e742d22337'].map(place => ({
    place, checked: '2026-12-13', field: 'schedule,fee,stay',
    finding: '공식 페이지 재확인 시도 — 작업 환경의 네트워크에서 접속 불가(DNS 조회 실패).',
    adopted: false, reason: '확인하지 못한 값은 바꾸지 않음. 관촉사 충돌(confirm)·쌍계사 일출~일몰(daylight)·선샤인랜드 운영기관 시간 유지.',
    urls: ['https://www.nonsan.go.kr', 'https://nlms.nonsan.go.kr', 'https://tour.chungnam.go.kr']}))
];
