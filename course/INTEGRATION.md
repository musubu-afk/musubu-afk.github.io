# 여행 코스 플래너 — 통합 안내 (PHASE 04)

- 기준: 03-B 커밋 8d307c6(PR #69, 미병합) 위에 03-C 커밋을 더한 브랜치 `claude/course-final-ux`. 03-A·03-B 작업을 모두 포함한다.
- 03-C: 여행 코스 홈(시안 A·B)과 5개 기능(추천·산책·랜덤 돌림판·나만의 여행 코스·사용자 추천 코스), PR #70 코스 서비스 연결 검증, 장소 동일성·교통 캐시 오류 수정, Leaflet 지도 어댑터. 자세한 내용은 [8장](#8-phase-03-c)을 본다.
- PHASE 04: 03-C(be2fcd6, PR #72)에서 이어 받은 브랜치 `claude/course-phase04`. 홈 시안 A·B 개선 + C안(혼합), 추천 이유, 산책 실제/추정 구분, 돌림판 반복 최소화·상세, 일자 이동, 사용자 코스 검색·정렬, main(2118d5b) 연동 어댑터. 자세한 내용은 [9장](#9-phase-04)을 본다.
- 이 브랜치는 `course/` 아래 파일만 바꾼다. 기존 파일(`index.html`, `screens.js`, `routes/`, `visit/`, `i18n.js`, `shops.js`, `tests/`, Supabase DB·Edge Function, Pages/Actions)은 바꾸지 않았다.
- **현재 상태: 실제 길찾기 엔진이 연결되지 않았다.** 미리보기는 교통 시간을 「알 수 없음」 또는 시험 데이터(TEST 표시)로만 보여 준다. 엔진 연결(4-1) 전에는 운영용 일정 자동 생성이 완성되었다고 볼 수 없다.

## 1. 모듈 구조

| 파일 | 역할 | 03-B |
|---|---|---|
| `constraints.js` | 시간 모델(여행 첫날 00:00부터의 분), KST/JST 변환, 운영시간 판정 `fitVisit` | 마감·입장 마감 시각 반환 |
| `visit-adapter.js` | 장소 행 + `visit/catalog.js` → `VisitInfo` | 다국어 이름, 테마 근거, 입장료 |
| `places.js` | 장소 등록부: 승인·활성·예시 아님·지역 확인, 중복 병합, 좌표 없는 장소 분리 | 신규 |
| `data/supplement.js` | 목적 태그·야외 여부·MUSUBU 기준 머무는 시간, 조사 기록 | 관촉사·쌍계사·선샤인랜드 조사 기록 |
| `data/anchors.js` | 출발·종료 후보 | — |
| `data/places-snapshot.json` | **미리보기·테스트 전용** 장소 스냅샷(2026-12-13) | — |
| `recommendations.js` | 후보 점수·선정. 10가지 추천 유형, 목적 필터, 입장료 상한, 비 오는 날 | 확장 |
| `optimizer.js` | 방문 순서, 여러 날 분배 | — |
| `route-adapter.js` | `CourseLeg` 표준, 캐시·예산·중복 제거·취소, `calculateRoute`·`courseTiming` 변환 | 재작성 |
| `itinerary.js` | 계획 → 시간표, 편집 연산, 충돌·경고, 4가지 상태 | 확장 |
| `fixes.js` | 충돌별 해결안, 적용 전후 비교(`previewFix`) | 신규 |
| `planner.js` | 조건 → 계획, `createContext(source)` | 확장 |
| `solar.js` | 일출·일몰(NOAA 천문 계산식, 네트워크 없음) | 신규 |
| `weather.js` | `visit/weather.js` 결과 형태 → 하루 요약, MUSUBU 날씨 기준 | 신규 |
| `budget.js` | 비용 4분류(확정·추정·직접 입력·미확인), 인원·어린이·차량·하루별·예산 상한 | 재작성 |
| `merchants.js` | 실제 가맹점만 식사·휴식 후보로(현재 0곳 → 숨김) | 신규 |
| `storage.js` | `localStorage` 저장, v1→v2 이전, 손상 항목, 내보내기·가져오기 | 확장 |
| `labels.js` | 한국어·일본어·영어 | `more` 묶음 추가 |
| `interface.js`, `course.css` | 모바일 우선 UI(요약·확인할 점·일정/지도/비용 탭, PC 2단) | 재작성 |
| `index.html` | 독립 미리보기(`noindex`, 스냅샷, Supabase 키 없음, `?test=1`일 때만 시험 데이터) | 캐시 태그 `c4`, `?hub=b`, `?screen=`, `?map=leaflet`, `?engine=pr70` |
| `features-ui.js` | **03-C** 홈(시안 A·B)·산책·돌림판·나만의 코스 시작·장소 검색·사용자 추천 코스 화면 | 신규 |
| `walk.js` | **03-C** 산책 후보(직선거리는 선정에만)·계획·확인된 도보 합계 | 신규 |
| `roulette.js` | **03-C** 돌림판 후보·균등 선택·착지 각도·다녀온 곳(브라우저 저장) | 신규 |
| `community.js` | **03-C** 사용자 추천 코스 화이트리스트·가져오기·공유 초안(로컬) | 신규 |
| `integration/leaflet-map.js` | **03-C** 기존 Leaflet 지도에 번호 마커·선택 강조·실제 형상 선만 | 신규 |
| `tests/` | `node --test course/tests/*.test.mjs`(99개), 브라우저 점검 `tests/preview-check.mjs`(228개), PR #70 결합 시나리오 `tests/integration70.mjs` | p0c·p1c·map 추가 |

기존 코드 참조는 읽기 전용 import 세 곳뿐이다(`tests/support.test.mjs`가 검사).
- `../visit/planning.js?v=journey-poi1`, `../visit/catalog.js?v=fukuoka-access1`, `../../routes/landmarks.js?v=air1`
- 통합 시 기존 파일의 `?v=`가 바뀌면 이 세 곳도 맞춘다.

## 2. 이동(교통) 표준

요청(어댑터가 `when`을 붙임):
```
{region:'nonsan'|'fukuoka', mode:'transit'|'car'|'walk'|'bike', lang,
 origin:{placeId|null, lat, lng, name}, destination:{...}, departAt: ISO | null}
when = 'now'(departAt ≤ 지금+5분) | 'future' | null(시각 무관 이동)
```
응답 `CourseLeg`(`route-adapter.js` `unknownLeg` 참고):
```
status, available, mode, when, searchAt, leaveAt, boardAt, arriveAt,
totalMinutes(= arriveAt − searchAt, 출발 전 대기 포함), moveMinutes, walkMinutes,
waitMinutes(= 출발 전 대기 + 경로 안 대기), preWaitMinutes, transferWaitMinutes, transferWalkMinutes,
transfers, distanceMetres, fare, vehicleCosts, source:{provider, kind, label, mock},
serviceDate, validUntil, queriedAt, realtime, running, refresh, reason
```

### 상태
| status | 의미 | 시간 사용 |
|---|---|---|
| `verified` | 운행·도착 모두 확인(실시간 예측만으로는 아님, `courseTiming.valid === true`) | 예 |
| `scheduled` | 공식 시간표(후쿠오카 지하철, 공항 연결버스 게시 시각) | 예 |
| `provider` | 경로 공급자 시간표(Google Routes 등) | 예 |
| `estimated` | 자동차·도보·자전거 소요 추정, 평균값 | 예 |
| `reference` | 참고용(시각 없음) | 아니오 |
| `unknown` | 엔진 미연결·조회 실패·출발 시각 없음 | 아니오 |
| `not_running` | 운행 없음 | 아니오 |
| `needs_refresh` | 출발 시각 경과, 다시 확인 필요 | 아니오 |

- 시간을 쓰지 못하는 구간 뒤의 시각은 비운다. 직선거리로 시간을 만들지 않는다.
- 경로 안 대기 = 구간 전체 − (도보 + 승차 시각 차이로 계산한 탑승 시간). 환승 대기를 두 번 세지 않는다.
- 이전 도착보다 이른 `leaveAt`은 `departBeforeReady`(필수 확인)다.

### 캐시 정책(`DEFAULT_POLICY`)
- 자동차·도보·자전거: 같은 지점 쌍은 시각과 무관하게 5분 재사용.
- 대중교통 키는 **분 단위 정확 시각**이다(03-A의 15분 묶음 폐지: 같은 15분 안의 다른 버스를 섞지 않음).
- 저장된 대중교통 결과는 `T0 ≤ T ≤ leaveAt`, `leaveAt > 지금`, 10분 이내, 실시간 결과가 180초 이내일 때만 다시 쓴다(`reusable`).
- 저장 대상은 공식 시간표·시험 데이터뿐이다. 실시간 예측과 공급자 결과는 저장하지 않는다.
- `departAt`이 없는 대중교통은 호출하지 않고 `departure_unknown`으로 둔다.
- 진행 중인 같은 요청은 한 번만 보내고(`stats.shared`), `signal`로 취소한다.

### 호출 예산
- `maxCalls`(기본 24/페이지)와 수단별 `maxCallsByMode`. 넘으면 호출하지 않고 `budget_exceeded`(`stats.overBudget`).
- `adapter.stats`: calls, hits, shared, blocked, overBudget, skipped, byMode.
- 머무는 시간·식사·휴식 편집은 이동 구간을 다시 묻지 않는다(지점 쌍과 시각이 같으면 캐시).

### 현재 엔진과의 호환
- `fromRouteResult(r, request, {timing})`: `routes/service.js` `calculateRoute()` 결과(`ok, provider, distanceM, durationS, fare, currency, transfers, arrivalAt, leaveAt, legs[{mode,durationS,departAt,arriveAt,walkS,role}], timing, live, queriedAt, reason`)를 변환한다.
- `fromCourseTiming(t, route, request)`: PR #67(`codex/nonsan-transit-final`, ec8f856)의 `routes/course-timing.js` `courseTiming()` 결과를 매핑한다. `valid === true`만 verified, 그 밖은 공식 출처면 scheduled, 아니면 provider. `recheck`·`requiresRequery`면 needs_refresh.
- `routesServiceProvider(calculateRoute, {courseTiming, timingCache})`: 위 둘을 묶은 공급자 함수. `routes/service.js`는 엔진 전체를 불러오므로 코스 코드가 정적으로 import하지 않고 통합 때 주입한다.

### 길찾기 작업 완료 후 바꿀 것
1. 실패 사유(`reason`) 이름이 확정되면 `fromRouteResult`의 `not_running` 목록을 맞춘다.
2. `courseTiming` 필드 이름이 PR #67 병합 때 바뀌면 `fromCourseTiming`만 고친다(`tests/p0.test.mjs`의 매핑 테스트를 함께 갱신).
3. 경로 형상(`geometry`)은 아직 쓰지 않는다. 지도 연결 때 `CourseLeg.geometry`를 추가하고, 있을 때만 선을 그린다.
4. `maxCalls`·`maxCallsByMode`를 운영 한도에 맞춘다(기존 Edge 한도를 올리지 않는다).

## 3. 일정 상태와 충돌

| 상태 | 조건 |
|---|---|
| 검토 필요(`review`) | 필수 충돌 하나 이상: 휴무일, 입장 마감 이후, 운영 중 폐장, 운행 없음, 이전 도착보다 이른 출발, 종료 시각 초과 등 |
| 초안(`draft`) | 시간을 쓸 수 없는 구간, 구간 문제, 하루 시작 불명 |
| 검증된 일정(`verified`) | 모든 구간 verified + 출발지 있음 + 검증 방해 경고 없음 |
| 조건부 추천(`conditional`) | 그 밖(시간은 모두 있으나 시간표·추정 포함) |

- 해결안(`fixes.js`): 다른 장소로 바꾸기, 다른 날로 옮기기, 앞당기기, 일찍 출발, 머무는 시간 줄이기, 종료 늦추기, 다시 검색, 자동차로 바꾸기, 식사·휴식 넣기, 실내 장소로 바꾸기, 빼기.
- 꼭 갈 곳을 빼거나 바꾸는 해결안은 동의 체크 후에만 적용된다. 모든 해결안은 적용 전후 비교표(종료 시각·상태·충돌 수·빠지는/들어오는 장소)를 먼저 보여 준다.
- 날씨 기준(MUSUBU 기준, 공식 아님): 08–20시 강수확률 60% 이상 또는 1 mm 이상, 풍속 36 km/h 이상, 뇌우 코드 95 이상, 33℃ 이상, 0℃ 이하. 예보가 하루를 다 덮지 않으면 쓰지 않는다.

## 4. 통합 절차(제안 — 승인 후 별도 PR)

### 4-1. 길찾기 엔진 연결

**PR #70 병합 후(권장, 03-C에서 결합 검증 완료)** — 코스 서비스 하나를 그대로 넘긴다. 바깥 예산·캐시를 한 겹 더 두지 않는다.
```js
import {mountCoursePlanner} from './course/interface.js?v=c4';
import {createCourseRoutes} from './routes/course-service.js?v=<태그>';
const routes = createCourseRoutes({account: window.MUSUBU_ACCOUNT, maxCalls: 6}); // 화면(편집 세션)마다 하나
const planner = mountCoursePlanner(el, {routes, /* 아래 옵션 동일 */});
// 내부: courseServiceAdapter(routes) = createRouteAdapter({provider: routes.provider, maxCalls: Infinity}),
//       adapter.stats.edge === routes.stats, adapter.remaining === routes.remaining
```
- COURSE.md 「03-B 연결」(`options.provider = routes.provider`)과 같은 결과이며, 03-C는 Edge 예산을 `routes` 하나로만 센다.
- 03-C 어댑터 보완: 대중교통 캐시 키는 초 단위 출발 시각(같은 분의 다른 초를 공유하지 않음), 검색 중 출발해 버린 차량은 공유·저장하지 않고 `needs_refresh`, 한 호출자의 취소는 다른 호출자에 영향 없음(모두 취소될 때만 요청 중단), `leg.validUntil`이 있으면 그 시각까지만 재사용.

**PR #70 없이(03-B 방식)**
```js
// course/ 밖 파일(승인 필요)에서
import {mountCoursePlanner} from './course/interface.js?v=c3';
import {routesServiceProvider} from './course/route-adapter.js?v=c3';
const {calculateRoute} = await import('./routes/service.js?v=<현재 태그>');
const {courseTiming} = await import('./routes/course-timing.js?v=<태그>'); // PR #67 병합 후
const planner = mountCoursePlanner(el, {
  places: () => window.MUSUBU_EXPLORE.places,       // 함수로 넘기면 새 승인 장소가 자동 반영
  shops: window.MUSUBU_SHOPS,                       // 현재 18곳 모두 데모 → 가맹점 영역 숨김
  lang: document.documentElement.lang,
  provider: routesServiceProvider((q, o) => calculateRoute(q, {...o /* 기존 화면과 같은 account·walk */}), {courseTiming}),
  production: true, banner: false, assetBase: '',
  weather: date => /* visit/weather.js 결과 → course/weather.js fromVisitForecast */ null,
  pickPoint: () => /* 기존 지도 「지도에서 선택」 재사용 → {lat,lng,name} */ null,
  mountMap: container => /* 기존 지도 객체 재사용 → {update({pins, selected, onSelect}), destroy()} */ null,
  onOpenPlace: id => { const p = window.MUSUBU_EXPLORE.places.find(x => x.id === id); if (p) { window.MUSUBU_EXPLORE.choose(p); window.MUSUBU_EXPLORE.openDetail(); } },
  onDirections: id => { const p = window.MUSUBU_EXPLORE.places.find(x => x.id === id); if (p) window.MUSUBU_OPEN_INTERNAL_DIRECTIONS?.(p); },
  onOpenShop: (id, kind) => {/* 실제 가맹점 상세 */}
});
```
- 반환 객체: `state`, `adapter`, `ctx`, `go(screen)`, `setLanguage(lang)`, `refreshPlaces()`, `create`, `update`, `destroy()`.
- 03-C 옵션: `hub: 'a'|'b'`(최종 시안 선택 후 고정, `designSwitch`는 검토용이므로 운영에서 끈다), `screen`(첫 화면, 기본 `hub`), `communityCourses`(배열 또는 함수, 8-4), `locate({region})`(「현재 위치」 버튼을 눌렀을 때만 호출. 없으면 `navigator.geolocation`을 그때 1회), `pickPoint({region})`, `visitedStore`.

### 4-2. 신규 장소 자동 반영
- `createContext(source)`의 `source`가 함수이면 `ctx.refresh()` 때마다 다시 읽는다. 플래너는 코스를 만들 때와 저장한 코스를 열 때 `refresh()`를 부른다.
- 장소 목록이 바뀌는 시점(Supabase 재조회, Realtime 등)에 `planner.refreshPlaces()`를 부르면 화면도 갱신된다.
- 등록 조건(`places.js` `eligibility`): status가 있으면 `approved`(스냅샷처럼 승인 행만 받은 경우 status 생략 허용), 활성, 예시 아님, 공식 또는 주민 등록(주민 등록은 `includeUserPlaces`일 때만), 지역 nonsan/fukuoka, 좌표 있음(없으면 `unroutable`로 분리하고 추천하지 않음).
- 중복은 (1) 같은 id, (2) 데이터에 기록된 관계(`same_place_id`·`duplicate_of`·`same_as`), (3) 300 m 이내 + 한·일·영·원어 이름 중 하나가 같음(정규화 2자 이상)일 때만 병합한다. 거리만으로는 병합하지 않으며(03-C), 25 m 이내의 서로 다른 이름은 `nearby` 목록으로만 알려 검토하게 한다. 병합 시 공식을 먼저, 그다음 오래된 행을 남긴다. 저장된 코스가 병합된 id를 가리키면 남은 장소로 연결된다.
- 코드·DB 변경 없이 운영 DB에 승인된 새 장소가 다음 조회부터 후보가 된다. `author_id`·방문자 필드는 읽지 않는다.

### 4-3. 홈 메뉴
- 여행 코스 화면은 자체 홈(5개 기능)에서 시작한다. 사이트 메뉴는 이 화면 하나만 연다.
- `index.html`·`screens.js`는 공통 파일이라 바꾸지 않았다. 메뉴 항목 하나(기존 `data-screen` 규칙)와 화면 컨테이너 하나를 추가하고, 화면이 처음 열릴 때 4-1을 실행한다(지연 로드).
- CSS는 `course/course.css?v=c4`. 모든 규칙이 `.course-planner` 안이다. 기본 요소 규칙은 `:where()`로 특이도를 낮춰 기존 사이트 스타일과 다투지 않는다.

### 4-4. 지도
- `mountMap`이 없으면 번호 핀 개요(타일·선 없음)만 그린다.
- 03-C `integration/leaflet-map.js`: `mountMap: createLeafletCourseMap({L: window.L, map: <기존 지도 객체>})` — 기존 지도에는 레이어 묶음 하나만 더하고 닫을 때 지운다(지도·타일 새로 만들지 않음). 코스 패널 안에 따로 그리려면 `tiles: {url, attribution, maxZoom}`에 `map-config.js`의 현재 값을 넘긴다. 마커 CSS는 `LEAFLET_COURSE_CSS`.
- 선은 `CourseLeg.geometry`(`[[lat,lng],…]`, 엔진 형상)가 있을 때만 그린다(`routeLines`). 현재 PR #70 `provider`는 형상을 주지 않으므로 선이 없다. 형상을 넘기려면 PR #70 쪽에서 `geometry`를 CourseLeg에 담는 변경이 필요하다(공통 파일 → 별도 승인).
- `pickPoint`가 없으면 「지도에서 선택」 버튼을 숨긴다. 현재 위치 권한은 자동으로 묻지 않는다.

### 4-5. 다국어
- 문구는 `course/labels.js` ko/ja/en(테스트가 키 누락과 ja/en의 한글 혼입을 검사). `i18n.js`에 합치지 않아도 동작한다.
- `document.addEventListener('musubu:languagechange', e => planner.setLanguage(e.detail.lang))`. 계획과 계산 결과는 유지되고 다시 조회하지 않는다.

### 4-6. 계정 저장(현재 범위 밖)
- 지금은 `localStorage`만 쓴다: `musubu.course.v1.index`, `.plan.<id>`, `.draft`. 계획 버전 2(`PLAN_VERSION`), 버전 없는 저장본은 1로 보고 이전한다. 더 새로운 버전은 거부한다.
- 저장 대상은 계획 입력뿐(`sanitizePlan` 화이트리스트: 장소 id, 사용자 지점 ≤10개, 비용 입력 등). 교통 응답·시각·운임·위치 기록은 저장하지 않는다.
- 계정 저장이 필요하면 `courses(id uuid, owner uuid, plan jsonb, created_at, updated_at)` + 소유자만 읽기/쓰기 RLS를 제안한다. 운영 DB 변경은 별도 승인 후.
- 03-C 추가 키: `musubu.course.v1.visited`(돌림판 「다녀왔어요」, 장소 id 최대 500개). 계획에 `kind`(recommend/walk/custom), `from`(사용자 추천 코스 id), `options.walk`, 방문 항목 `stayBasis:'walk'`가 저장된다.

## 5. 데이터 원칙
- 정류지는 등록·승인된 장소만. 유후인은 근교라 꼭 갈 곳으로 고른 경우만.
- 머무는 시간 근거: 공식 / 출처 자료 / 계산 추정 / MUSUBU 기준(「공식 아님」) / 사용자 / 없음.
- 비용: 모르는 금액은 0원으로 더하지 않고 「≥ 금액 + 미확인 n건」으로 보인다. 어린이 요금은 자료에 있을 때만, 환율 변환 없음. 선택 항목은 합계에서 뺀다.
- 가맹점: `is_demo === false`(값 없음은 미확인), 승인, 좌표 있음일 때만. 현재 `shops.js` 18곳은 모두 데모라 영역을 숨긴다.
- 방문정보 확인(관촉사·쌍계사·선샤인랜드): 2026-12-13 공식 페이지 접속 실패(DNS)로 값은 바꾸지 않고 `data/supplement.js` `research`에 기록만 했다.
- 일출·일몰은 천문 계산값(지형·날씨 미반영)이다. 탄소 수치는 근거가 없어 표시하지 않는다.

## 6. 최종 통합 테스트(통합 PR에서)
1. `node --test tests/*.test.mjs routes/*.test.mjs`, `node --test tests/*.test.cjs`, `node --test course/tests/*.test.mjs`, `node course/tests/integration70.mjs`(PR #70 결합 트리), `node tools/transit/check-course.mjs <checkout>`.
2. 실제 엔진으로 논산 자동차(ORS) 2구간: 시간 계산, 머무는 시간 변경 시 추가 호출 0회.
3. 논산 대중교통 1구간: `provider`/`needs_refresh`, 운임 확인/미확인 분리, 같은 15분 안 다른 버스가 섞이지 않음.
4. 후쿠오카 지하철 1구간: `scheduled`, JST 시각.
5. `adapter.stats`로 호출 수가 예산 안인지 확인.
6. 새 장소를 승인한 뒤 `refreshPlaces()`로 후보에 나타나는지.
7. 언어 전환 시 재조회 없음, 실제 스마트폰 1회 확인(지금까지는 브라우저 에뮬레이션만).

## 7. 예상 충돌 영역
| 영역 | 이유 | 대응 |
|---|---|---|
| `visit/catalog.js`, `visit/planning.js` | 열린 PR이 `visit/` 수정 | 어댑터가 필드 부재를 견딤. 병합 후 `?v=` 태그·테스트 재실행 |
| `routes/service.js` 결과, PR #67 `courseTiming` | 길찾기 엔진 개발 진행 중 | `fromRouteResult`·`fromCourseTiming`만 수정 |
| `routes/landmarks.js` id | 랜드마크 id 변경 | `data/anchors.js` 갱신 |
| `index.html`, `screens.js`, `i18n.js` | 메뉴·화면·언어 공통 파일 | 통합 PR에서만 수정 |
| `localStorage` 키 | 공용 키 존재 | 코스는 `musubu.course.v1.*`만 쓴다 |
| PR #68(03-A), PR #69(03-B) | 같은 `course/` | 이 브랜치가 둘 다 포함하므로 이 PR을 검토(#68·#69는 닫아도 됨, 사용자 결정) |
| PR #70, #71(GPT) | `routes/`, `tools/transit/`, `tests/` | 겹치는 파일 없음(03-C에서 확인). #70의 `check-course.mjs`·COURSE.md가 03-B 연결을 설명하며 03-C에서도 그대로 통과 |

## 8. PHASE 03-C

### 8-1. 화면 구조
`state.screen`: `hub` → `recommend` / `walk` / `roulette` / `custom` / `community`. 다섯 기능은 서로 다른 화면이며, 일정·지도·비용·저장·충돌 해결은 기존 공통 모듈(`interface.js`)을 함께 쓴다. 계획의 `kind`가 어느 화면에 보일지를 정한다(저장본에 `kind`가 없으면 추천 코스).

| 기능 | 입력 | 결과 |
|---|---|---|
| 추천 코스 | 날짜·기간(칩)·이동수단·목적. 나머지(코스 성격·시간·출발/종료/숙소·강도·꼭 갈 곳·인원·입장료 상한)는 「세부 설정」 | 기존 추천 엔진 그대로 |
| 산책 코스 | 출발: 등록 장소·역 / 지도에서 선택 / 현재 위치(버튼) · 시간 30–120분 · 거리 1–5 km · 자연/역사/사진 · 출발지로 돌아오기 | 도보 계획. 후보는 직선거리×1.35로만 고르고, 실제 거리·시간은 엔진 도보 구간이 모두 확인될 때만 보인다 |
| 랜덤 돌림판 | 지역·유형·뺄 곳·다녀온 곳 빼기 | 등록·승인·좌표 있는 장소만(유후인 같은 근교 제외). 결과 카드에서 나만의 코스에 담기·상세·길찾기 |
| 나만의 여행 코스 | 지역·날짜·일수(1–3)·이동수단 → 빈 코스 | 다국어 이름 검색, 날짜별 담기, 머무는 시간·식사·휴식, 「순서 최적화 제안」(전후 비교 후 적용) |
| 사용자 추천 코스 | 공개 코스 목록(호스트 제공) | 미리보기, 「가져와서 편집」. 지금은 서버 테이블이 없어 빈 상태. `?test=1`에서만 TEST 표시 예시 |

- 추천·산책 결과의 「내 코스로 편집」은 같은 계획을 `kind:'custom'`으로 바꿔 나만의 코스 화면에서 연다.
- 홈 시안: A = 사진 히어로 + 기능 타일 4개 + 최근 코스 + 지역 관광지 띠, B = 목록형(첫 항목 사진). 두 시안 모두 같은 모듈(`features-ui.js` `hub()`)이다. 최종 선택 후 `hub` 옵션을 고정한다.
- 일본어에서는 루트에 `cp-theme-ja`(사이트 일본어 테마의 남색·코랄)를 붙인다.

### 8-2. 실제 데이터에서 보이는 한계(가짜로 채우지 않음)
- 논산 공식 장소 8곳은 서로 수 km 떨어져 있어 1–5 km 산책 범위 안에 두 곳 이상이 들어오는 경우가 거의 없다. 이때 「이 거리 안에는 등록 관광지가 없습니다」로 안내한다.
- 후쿠오카는 승인 공식 장소가 오호리공원·유후인(근교) 2곳이라 돌림판은 「2곳 이상 필요」로 안내한다. 스냅샷의 주민 추천 2곳은 예시 행(`example`)이라 제외된다.
- 영어 장소명이 데이터에 없어 영어 UI에서는 원래 이름을 보인다(자동 번역하지 않음).

### 8-3. PR #70 결합 검증(로컬 임시 트리, GPT 파일은 이 PR에 넣지 않음)
결합 트리 = `git archive c60b021` + 이 브랜치의 `course/`. NOW = 2026-12-14T23:00Z.

| 시나리오 | 결과 |
|---|---|
| 하카타→오호리 지하철 | conditional · 출발 09:00 · 승차 09:03 · 도착 09:24 JST · 260엔(어린이 130) · 성인2+어린이1 = 650엔 · Edge 0회 |
| 공항 국제선→오호리(셔틀+지하철) | 간격 셔틀이라 승차 시각 null · 도착 09:50 · 환승 1 · 300엔 |
| 今宿(TEST 지점)→오호리 | 출발 전 대기 30분 · 도착 10:18 · 환승 1 · 520엔 |
| 논산 버스 | 예산 0 → draft(`budget`), 다음 구간 `departure_unknown`, 시각을 만들지 않음 |
| 자동차·도보·자전거(가짜 ORS 1500 s) | 25분 · leaveAt 없음(도로는 이동 분만) · 자동차 연료비 추정 |
| 여러 곳·출발지 복귀 | 복귀 구간이 도착 뒤 출발 |
| 정보 없는 구간(규슈산업대) | `subway_none` → draft |
| 예산 소진 | 공급자 호출 0회 |
| 취소 | 취소된 일정만 `aborted`, 같은 요청을 공유한 다른 일정은 정상 |
| 출발 시각 변경 | 09:00 → 10:33, 이전 결과 재사용 없음 |
| 미리보기 UI(`?engine=pr70`, 390·1280 에뮬레이션) | 「24분 · 09:03 승차 · 운임 ¥260 · 어린이 ¥130 · 추정」, 외부 요청 0건 |

### 8-4. 사용자 추천 코스 서버 구조(제안, 운영 DB 미변경)
```sql
-- 제안만. 적용은 별도 승인 후 마이그레이션으로.
create table public.shared_courses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id),          -- 공개 조회에는 내보내지 않음
  title text not null check (char_length(btrim(title)) between 2 and 60),
  description text check (char_length(description) <= 400),
  region text not null check (region in ('nonsan','fukuoka')),
  days smallint not null check (days between 1 and 5),
  mode text not null check (mode in ('transit','car','walk','bike')),
  purposes text[] not null default '{}',
  stops jsonb not null,                                    -- [{placeId uuid, day int}] 장소 id만
  author_name text check (char_length(author_name) <= 30),
  status text not null default 'pending' check (status in ('pending','published','hidden')),
  created_at timestamptz not null default now(), reviewed_at timestamptz
);
alter table public.shared_courses enable row level security;
-- anon: status='published'만, owner를 뺀 뷰로 조회. 로그인 사용자: 자기 행 INSERT(status는 pending 고정), 자기 pending 행 UPDATE/DELETE.
-- 공개 전환(published)은 운영자만. stops의 placeId는 승인된 places만 허용(트리거로 검사).
```
- 계정(로그인)이 아직 없으므로 공유 버튼은 비활성이고, 「JSON으로 저장」만 로컬 파일로 내보낸다.
- 화면은 `sanitizeCommunityCourse` 화이트리스트만 쓰며 `owner`·`author_id`·방문자 필드를 읽지 않는다. `test: true` 행은 TEST 배지로만 보인다.

### 8-5. 통합 후 남은 작업(GPT 통합 이후)
1. PR #70 병합 → 4-1 「PR #70 병합 후」 코드로 연결, `?v=` 태그 정리.
2. 홈 메뉴·화면 컨테이너 추가(공통 파일, 승인 후), 시안 A/B 중 하나로 `hub` 고정, `designSwitch: false`.
3. 기존 Leaflet 지도 객체로 `createLeafletCourseMap` 연결, 「지도에서 선택」 재사용.
4. `visit/weather.js` 예보 → `weather` 옵션(오늘·내일만, 이후 날짜는 예보를 만들지 않음).
5. 사용자 추천 코스 테이블·RLS(8-4) 승인 시 `communityCourses`를 Supabase 조회로 교체.
6. 실제 스마트폰 확인(지금까지 브라우저 에뮬레이션만).

## 9. PHASE 04

### 9-1. 범위와 상태
- 브랜치 `claude/course-phase04`(be2fcd6에서 시작). `course/` 밖 파일은 바꾸지 않았다(`git diff --name-only be2fcd6`).
- main 2118d5b(RELEASE 02-F, PR #77 병합)를 읽기 전용으로 확인했다. `routes/course-service.js`·`routes/course-timing.js`는 PR #70(c60b021)과 같다.
- **아직 공통 화면에 연결하지 않았다.** 연결은 Astra의 인수인계 문서가 온 뒤 별도 PR에서 한다(9-5).
- **최종 홈 디자인은 미정.** A(사진 중심)·B(실용 목록)·C(혼합)를 모두 두고 `compare.html`에서 비교한다. 사용자 확인 후 `hub`를 하나로 고정한다.

### 9-2. 새 모듈
| 파일 | 역할 |
|---|---|
| `reasons.js` | 추천 이유(`must·purpose·story·indoorRain·open·free·near`)와 주의(`hoursUnknown·hoursConflict·closedSomeDay·feeUnknown·outdoorRain·outdoorWind·userRegistered`)를 기존 점수에서 **설명만** 만든다. 점수는 바꾸지 않는다. `near`는 출발지가 있을 때만(5 km). 저장은 `plan.why`(코드 문자열, 장소 40개·장소당 12개 이내). |
| `walk.js` `walkHops`/`walkEstimate` | 구간마다 `basis: 'route'`(엔진이 거리·시간을 준 경우)와 `'straight'`(직선, **보행 거리 아님**)를 나눈다. 하나라도 직선이면 경로 합계는 null(「확인 불가」). |
| `roulette.js` `freshPool`/`pickFresh` | 최근 뽑힌 장소를 피하되 후보를 최소 2곳 남긴다. 후보가 부족하면 장소를 만들지 않고 「후보 부족」. |
| `community.js` `findCourses` | NFKC 검색(제목·설명·장소 다국어 이름), 정렬 `recent·places·days`(안정 정렬). |
| `integration/host.js` | main 서비스를 코스 옵션으로 바꾸는 어댑터(9-3). |
| `compare.html` | 언어·지역별 A/B/C를 모바일 390×844 + PC 1280×800(축소)으로 나란히 보여 준다. |

### 9-3. `createHostOptions()` — 공통 페이지에서 부를 코드(초안)
```js
import {mountCoursePlanner} from './course/interface.js?v=p04';
import {createHostOptions} from './course/integration/host.js?v=p04';
import {createCourseRoutes} from './routes/course-service.js';
import {geoOptions, fix} from './routes/location.js';
const options = createHostOptions({
  explore: () => window.MUSUBU_EXPLORE,          // explore.js가 select한 승인 장소 행
  shops,                                          // merchants.js 판정: 데모 업체는 일정에 들어가지 않음
  routes: createCourseRoutes({account: window.MUSUBU_ACCOUNT, maxCalls: 6}), // main 기본값. Edge 호출 예산은 course-service가 관리
  weather,                                        // visit/weather.js 예보(오늘·내일만)
  geolocation: navigator.geolocation, geo: {options: geoOptions, fix},  // 버튼을 눌렀을 때만 1회
  map: {L: window.L, map: existingLeafletMap, photos: true, preview: true},
  account: {signedIn: false},                     // 표시용. 공유 게시는 테이블·RLS 승인 전까지 꺼 둠
  open: {place: id => openPlaceDetail(id), directions: req => openDirections(req), shop: (id, kind) => openShop(id, kind)},
  lang: currentLang, hub: 'a'                     // hub는 사용자 확정안으로 교체
});
const planner = mountCoursePlanner(container, options);
```
- `coursePlaces()`는 `status`가 approved(또는 없음)인 행만, `PLACE_FIELDS` 14개만 남긴다. `author_id`·방문자 필드는 버린다. `translations`는 ko/ja/en 이름만.
- `locateOnce()`는 main `fix()`를 그대로 써서 정확도 100 m 초과·15초 이전 위치를 버린다(값을 복사하지 않고 import). 자동 요청 없음.
- `directionsRequest()`는 `{source:'course', region, mode, destination:{placeId,lat,lng,name}, origin}`만 넘긴다. 코스 쪽 추정 시간은 넘기지 않는다. 길찾기 화면이 받는 형식은 **Astra 확인 필요**.
- 지도: `createLeafletCourseMap({photos, preview, labels})`. 사진 원형 마커(44 px, 순번 배지)와 미리보기 카드(사진·이름·시각·「상세」 버튼). 이미지 URL은 https·상대 경로만. 옵션을 주지 않으면 03-C 동작과 같다.

### 9-4. main 결합 모의 테스트(`tests/integration-main.mjs`, 로컬 임시 트리 전용)
`git archive origin/main` + 이 브랜치 `course/`로 만든 트리에서 실행한다. 실제 API 호출 없음(가짜 fetch).
- explore 22개 필드 → `coursePlaces` 통과, 비밀 필드 제거.
- `createCourseRoutes` 지하철 구간(운임 ¥260), 예산 밖 호출 0.
- 산책: 엔진 없이 직선 구간만 → 경로 합계 null.
- 추천 이유 생성, `locateOnce` + main `fix`(500 m 위치 거부), host 옵션과 길찾기 요청.

### 9-5. Astra 인수인계 후 통합 절차(별도 PR, 승인 후)
1. 인수인계 문서로 확인: 장소 select 필드, 02-F 카테고리 10종(`scenery·walk·photo·rest·local·other·meal·dessert·gift·stay`), 기능 플래그, 길찾기 화면이 받는 요청 형식, 지도 객체 접근 방법.
2. 공통 `index.html`/`screens.js`에 코스 화면 컨테이너와 메뉴 추가(공통 파일 — 이 PR 범위 밖).
3. 9-3 코드로 연결, `designSwitch:false`, `hub` 고정, `?v=` 태그 정리.
4. 결합 트리 테스트 전부 + `tests/p04-check.mjs`를 공통 페이지 URL로 다시 실행.
5. 실제 스마트폰(iOS Safari·Android Chrome)에서 위치 권한·터치·하단 시트 확인.

### 9-6. 남은 한계
- 실제 길찾기·날씨·현재 위치는 연결 전이라 미리보기에서는 「알 수 없음」 또는 TEST 데이터.
- 사진은 탑정호·돈암서원만 있다. 나머지는 테마 아이콘 자리표시(다른 장소 사진을 쓰지 않음). 영어 장소명 데이터 없음.
- 후쿠오카 승인 장소가 적어(오호리공원, 유후인은 권역 밖) 돌림판이 「후보 부족」을 보인다. 장소를 임의로 추가하지 않는다.
- 사용자 추천 코스는 개발용 TEST 데이터만. 운영 테이블·RLS·인증은 별도 승인 항목(8-4).
- 검증은 Chromium 에뮬레이션(6폭×3언어)이며 실제 기기 확인이 아니다.

## 10. PHASE 04-B — 일본 발표 중심 최종 디자인(C안)

### 10-1. 범위와 상태
- 브랜치 `claude/course-phase04`, PR #79 위에 이어서 작업(기준 252cf1f). `course/` 밖 파일은 바꾸지 않았다.
- main은 작업 중 e1c41db(PR #78 병합)로 바뀌었다. 코스가 쓰는 인터페이스(`places` 승인 행 select, `musubu:places-loaded`, `MUSUBU_EXPLORE.places`, `musubu:regionchange`, `musubu:languagechange`)는 그대로다. 새 필드 `category_version`은 `PLACE_FIELDS` 화이트리스트에서 걸러진다.
- **운영 화면에는 아직 연결하지 않았다.** 미리보기(`course/index.html`, `compare.html`)만 바뀐다.
- 9-6의 「후쿠오카 후보 부족」은 12-13 이후 승인된 주민 장소 10곳으로 해소되었다(돌림판 10곳).

### 10-2. 메뉴와 화면
| 순서 | key | ko | ja | en | 여는 화면 |
|---|---|---|---|---|---|
| 1 | `course` | 코스 | 観光コース | Courses | `recommend`(같은 화면 안에서 추천 코스 ↔ 산책 코스 전환) |
| 2 | `community` | 사용자 추천 | みんなのおすすめコース | Community Picks | `community` |
| 3 | `roulette` | 돌림판 | ルーレット | Roulette | `roulette` |
| 4 | `custom` | 나만의 여행코스 | 自分だけの旅行プラン | My Travel Plan | `custom` |

- `features-ui.js`의 `MENU`·`MENU_SCREEN`·`COURSE_KINDS`가 순서를 고정한다(테스트가 확인). 추천·산책 알고리즘과 기존 5개 화면은 그대로이며 진입 경로만 바뀌었다.
- 홈 C: 사진 배너(설명만, 버튼 없음) + 같은 크기의 2×2 메뉴(선 아이콘, 번호, 개수 배지) + 장소 카드 가로 스크롤과 「전체 보기」. 모바일 360~430 폭에서 4개 메뉴가 첫 화면 안에 들어온다. 720~899 폭은 배너·메뉴만 나란히, 장소 카드는 전체 폭. 900 이상은 배너 | 메뉴, 아래 장소 6개.
- 입력 단계화: 추천 코스 = ① 언제 ② 어떻게 이동 ③ 무엇을, 산책 = ① 어디서 ② 얼마나 ③ 테마. 나머지 조건은 「조건 더 보기」로 접힌다.
- A/B 시안은 개발 비교용으로 남겨 둔다(`?hub=a|b&switch=1`). 운영 기본은 C.

### 10-3. 지역·언어
- `region` 옵션이 없으면 **후쿠오카**로 연다. 지역 순서는 후쿠오카 → 논산. 방문자가 고른 지역만 넘긴다(`createHostOptions({region})`, 알 수 없는 값은 무시).
- 언어는 호스트 값을 그대로 따른다. 일본어 전용 색 테마는 `jaTheme: true`일 때만(기본은 MUSUBU 녹색).
- 공식 일본어 이름이 없는 주민 등록 장소는 등록 원문 이름을 그대로 쓴다(번역·작명하지 않음).

### 10-4. 승인 장소 자동 반영 — `connectHost(planner)`
```js
import {mountCoursePlanner} from './course/interface.js?v=p04b';
import {createHostOptions, connectHost} from './course/integration/host.js?v=p04b';
const planner = mountCoursePlanner(container, createHostOptions({explore: () => window.MUSUBU_EXPLORE, region: chosenRegionOrNull, lang, ...}));
const off = connectHost(planner);   // 화면을 내릴 때 off()
```
- `musubu:places-loaded` → `refreshPlaces()`: 승인 목록을 다시 읽고 개수 배지·장소 카드·돌림판을 갱신한다. 열려 있던 상세·돌림판 결과가 사라진 장소면 닫고, 일정에서 빠진 장소가 있으면 다시 계산하며 알린다.
- `musubu:regionchange` → `setRegion()`, `musubu:languagechange` → `setLanguage()`.
- 새 장소가 승인되면 코드 수정이나 새 스냅샷 없이 다음 `places-loaded`에서 나타난다. 대기(pending)·예시·철회(rejected) 행은 들어오지 않는다.
- `includeUserPlaces: true`가 기본: 승인된 주민 등록 장소도 코스 후보다. 같은 이름 300 m 이내는 하나로 합친다(공식 오호리공원 + 주민 오호리공원).

### 10-5. 주민 추천 음식점·카페
- 주민 등록 장소 중 category `meal`·`dessert`는 장소 검색에서 「현지인 추천 식사·카페」로 따로 보이며 **방문지**로 추가된다. MUSUBU 가맹점(쿠폰·제휴)으로 바꾸지 않는다. 실제 가맹점은 기존처럼 식사·휴식으로 추가된다.

### 10-6. 2026-12-15 읽기 전용 확인(SELECT만, 04:23:58Z)
| 지역 | 공식 | 주민(승인, 예시 아님) | 예시 | 코스 후보 | 돌림판 |
|---|---|---|---|---|---|
| 후쿠오카 | 2(오호리공원, 유후인=권역 밖) | 10 | 2(제외) | 11(주민 오호리공원 병합) | 10(유후인 제외) |
| 논산 | 8 | 1 | 0 | 9 | — |

- `data/places-snapshot.json`은 미리보기·테스트 전용(23행, 작성자·방문자·검토 필드 없음). 운영은 explore.js 목록을 쓴다. 12-13 스냅샷 대비: 후쿠오카 주민 장소 10곳 신규, 논산 관촉사·쌍계사·개태사에 사진 URL 추가.
- 팀 검토 필요(데이터를 고치지 않고 기록만): 「이자카야」 사진 없음·category `scenery`(음식점으로 보임), 「포켓몬센터」·「하카타 역」 좌표 동일, 「다치바나 기숙사」(숙소 성격, category `rest`) 관광 후보 적합성, 주민 「오호리공원」은 공식 장소와 중복.

### 10-7. 테스트
- `node --test course/tests/*.test.mjs` 122개(04-B `p04b.test.mjs` 8개 추가).
- 브라우저(Chromium 에뮬레이션, 실제 기기 아님): `p04b-check.mjs` 527개, `p04-check.mjs` 1476개, `preview-check.mjs` 228개.
  - `p04-check`: 새 장소 가로 스크롤(`.cp-spots`)을 스크롤 영역 예외에 추가(스크롤 여부는 p04b-check가 따로 확인).
  - `preview-check`: 논산·A안·공식 장소만을 전제로 한 시나리오는 `region=nonsan`, `hub=a&switch=1`, `residents=0`을 URL에 명시. 메뉴 이름 기대값 「나만의 여행 코스」→「나만의 여행코스」(§7 지정). 샌드박스가 막는 `devin.aks.ac.kr` 사진 요청만 1×1 이미지로 대체.
- main e1c41db 결합 트리: `tests/*.test.mjs routes/*.test.mjs` 315, `tests/*.test.cjs` 24, `integration-main.mjs` 7(호스트 이벤트 확인 추가).

### 10-8. Astra 작업 이후 통합 순서(별도 PR, 승인 후)
1. 공통 메뉴에 코스 화면 컨테이너 추가(`index.html`/`screens.js` — 이 PR 범위 밖).
2. 10-4 코드로 마운트 + `connectHost`. `region`은 방문자가 고른 경우만, 홈에서 논산으로 들어오면 `'nonsan'`.
3. `createCourseRoutes()`·`courseTiming`, 기존 지도 객체(사진 마커), 장소 상세·운영시간/요금(`visit_details` 플래그가 켜진 뒤), 날씨, 실제 가맹점, 계정(공유 코스 테이블·RLS 승인 후) 순으로 연결.
4. 결합 트리 테스트 + 공통 페이지 URL로 p04/p04b/preview-check 재실행, 실제 iOS Safari·Android Chrome 확인.

## 11. PHASE 04-C — 운영 홈페이지 통합(통합 Draft PR)

- 진입: `browse-ui.js`에 view `course`(메뉴 버튼 `data-phase-menu="course"`, 아이콘 calendar, 제목 「여행 코스 / 旅行コース / Travel courses」). `?view=course` 복원, 뒤로 가기 → 홈, 지역·언어 전환 시 course 화면 유지(screenchange 가드). `index.html`의 `#courseScreen`과 모듈 `course/integration/main.js?v=c04` 하나만 추가.
- 마운트: 첫 진입 때 한 번만 `createHostOptions()` → `mountCoursePlanner()` → `connectHost(planner)`. production, banner·designSwitch·languageSwitch 끔(홈페이지 언어 메뉴만 사용). course.css는 첫 진입 때만 불러옴.
- 장소: `MUSUBU_EXPLORE.places` → `liveRows()`(approved·유효 id·좌표, example/demo/test/삭제 제외) → `withPageNames()`(현재 언어의 `X.view(p).name`, 메모리만). `musubu:places-loaded`마다 다시 읽음. 재진입 때 `X.load()` 1회(이벤트 핸들러 안에서는 호출하지 않음). 스냅샷 미사용.
- 상세: `X.choose(row,false)` + `X.openDetail()`(최신 원본 행). 길찾기: `MUSUBU_OPEN_INTERNAL_DIRECTIONS(row)`. 코스의 출발지·이동수단은 전달하지 않음.
- 경로: 페이지당 `createCourseRoutes({account: MUSUBU_ACCOUNT, maxCalls: 6})` 1개. 실패 사유는 문구로 표시(원시 코드 노출 안 함). 경로선은 실제 geometry가 있을 때만(현재 없음 → 그리지 않음).
- 지도: 코스 전용 Leaflet 지도 1개를 코스 지도 패널이 처음 보일 때 생성(사이트 `MUSUBU_MAP_CONFIG.tileUrl`·출처). 기존 `X.map`(#storyMap)은 등록·탐색 핸들러와 마커가 얽혀 있어 옮기거나 레이어를 더하지 않고 그대로 둠. 정류 마커는 `MUSUBU_MAP_PREVIEW.markerContent(row)` + 번호 배지.
- 위치: 버튼을 눌렀을 때만 `getCurrentPosition` 1회 + `geoOptions`/`fix()`(100 m·15 초 초과 거부). watch 없음. 기기 좌표(`points.here`)는 저장·공유하지 않음(storage.js `sanitizePlan`), 현재 세션 메모리에서만 사용.
- 날씨: 지역 중심 좌표로 `forecast()` 1회/지역(Asia/Tokyo, Asia/Seoul). 실패 시 미확인.
- 가맹점 0, 커뮤니티 `[]`(준비 중). DB·RLS·Edge·플래그 변경 없음.
- 배포 목록: `course/` 중 런타임 27개만 `.github/release/runtime.txt`에 추가(미리보기 HTML·비교 화면·스냅샷·테스트·문서 제외).
