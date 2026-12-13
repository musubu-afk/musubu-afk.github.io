# 여행 코스 플래너 — 통합 안내 (PHASE 03-B)

- 기준: 03-A 커밋 2ed1a59(PR #68, 미병합) 위에 03-B 커밋을 더한 브랜치 `claude/travel-course-advanced`.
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
| `index.html` | 독립 미리보기(`noindex`, 스냅샷, Supabase 키 없음, `?test=1`일 때만 시험 데이터) | 캐시 태그 `c3` |
| `tests/` | `node --test course/tests/*.test.mjs`(69개), 브라우저 점검 `tests/preview-check.mjs` | p0·fixes·p2 추가 |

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
- 반환 객체: `state`, `adapter`, `ctx`, `setLanguage(lang)`, `refreshPlaces()`, `create`, `update`, `destroy()`.

### 4-2. 신규 장소 자동 반영
- `createContext(source)`의 `source`가 함수이면 `ctx.refresh()` 때마다 다시 읽는다. 플래너는 코스를 만들 때와 저장한 코스를 열 때 `refresh()`를 부른다.
- 장소 목록이 바뀌는 시점(Supabase 재조회, Realtime 등)에 `planner.refreshPlaces()`를 부르면 화면도 갱신된다.
- 등록 조건(`places.js` `eligibility`): status가 있으면 `approved`(스냅샷처럼 승인 행만 받은 경우 status 생략 허용), 활성, 예시 아님, 공식 또는 주민 등록(주민 등록은 `includeUserPlaces`일 때만), 지역 nonsan/fukuoka, 좌표 있음(없으면 `unroutable`로 분리하고 추천하지 않음).
- 중복(25 m 이내, 또는 300 m 이내 + 이름이 같음)은 공식을 먼저, 그다음 오래된 행을 남긴다. 저장된 코스가 병합된 id를 가리키면 남은 장소로 연결된다.
- 코드·DB 변경 없이 운영 DB에 승인된 새 장소가 다음 조회부터 후보가 된다. `author_id`·방문자 필드는 읽지 않는다.

### 4-3. 홈 메뉴
- `index.html`·`screens.js`는 공통 파일이라 바꾸지 않았다. 메뉴 항목 하나(기존 `data-screen` 규칙)와 화면 컨테이너 하나를 추가하고, 화면이 처음 열릴 때 4-1을 실행한다(지연 로드).
- CSS는 `course/course.css?v=c3`. 모든 규칙이 `.course-planner` 안이다. 기본 요소 규칙은 `:where()`로 특이도를 낮춰 기존 사이트 스타일과 다투지 않는다.

### 4-4. 지도
- `mountMap`이 없으면 번호 핀 개요(타일·선 없음)만 그린다. 통합 시 기존 지도 객체를 재사용해 마커를 놓는다. 선은 `CourseLeg.geometry`가 있을 때만, 직선 연결 금지.
- `pickPoint`가 없으면 「지도에서 선택」 버튼을 숨긴다. 현재 위치 권한은 자동으로 묻지 않는다.

### 4-5. 다국어
- 문구는 `course/labels.js` ko/ja/en(테스트가 키 누락과 ja/en의 한글 혼입을 검사). `i18n.js`에 합치지 않아도 동작한다.
- `document.addEventListener('musubu:languagechange', e => planner.setLanguage(e.detail.lang))`. 계획과 계산 결과는 유지되고 다시 조회하지 않는다.

### 4-6. 계정 저장(현재 범위 밖)
- 지금은 `localStorage`만 쓴다: `musubu.course.v1.index`, `.plan.<id>`, `.draft`. 계획 버전 2(`PLAN_VERSION`), 버전 없는 저장본은 1로 보고 이전한다. 더 새로운 버전은 거부한다.
- 저장 대상은 계획 입력뿐(`sanitizePlan` 화이트리스트: 장소 id, 사용자 지점 ≤10개, 비용 입력 등). 교통 응답·시각·운임·위치 기록은 저장하지 않는다.
- 계정 저장이 필요하면 `courses(id uuid, owner uuid, plan jsonb, created_at, updated_at)` + 소유자만 읽기/쓰기 RLS를 제안한다. 운영 DB 변경은 별도 승인 후.

## 5. 데이터 원칙
- 정류지는 등록·승인된 장소만. 유후인은 근교라 꼭 갈 곳으로 고른 경우만.
- 머무는 시간 근거: 공식 / 출처 자료 / 계산 추정 / MUSUBU 기준(「공식 아님」) / 사용자 / 없음.
- 비용: 모르는 금액은 0원으로 더하지 않고 「≥ 금액 + 미확인 n건」으로 보인다. 어린이 요금은 자료에 있을 때만, 환율 변환 없음. 선택 항목은 합계에서 뺀다.
- 가맹점: `is_demo === false`(값 없음은 미확인), 승인, 좌표 있음일 때만. 현재 `shops.js` 18곳은 모두 데모라 영역을 숨긴다.
- 방문정보 확인(관촉사·쌍계사·선샤인랜드): 2026-12-13 공식 페이지 접속 실패(DNS)로 값은 바꾸지 않고 `data/supplement.js` `research`에 기록만 했다.
- 일출·일몰은 천문 계산값(지형·날씨 미반영)이다. 탄소 수치는 근거가 없어 표시하지 않는다.

## 6. 최종 통합 테스트(통합 PR에서)
1. `node --test tests/*.test.mjs routes/*.test.mjs`, `node --test tests/*.test.cjs`, `node --test course/tests/*.test.mjs`.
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
| PR #68(03-A) | 같은 `course/` | 이 브랜치가 03-A를 포함하므로 #68 대신 이 PR을 검토 |
