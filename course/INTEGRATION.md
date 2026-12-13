# 여행 코스 플래너 — 통합 안내 (PHASE 03-A)

기준 커밋: `main` 9a729fc (2026-12-13, PR #60 병합 직후). 브랜치 `claude/travel-course-planner`.
이 브랜치는 `course/` 아래 새 파일만 추가했다. 기존 파일(`index.html`, `routes/`, `visit/`, `i18n.js`, `tests/`, Supabase, Edge Function)은 바꾸지 않았다.

## 1. 모듈 구조

| 파일 | 역할 | 외부 의존 |
|---|---|---|
| `constraints.js` | 시간 모델(여행 첫날 00:00부터의 분), KST/JST ISO 변환(Intl), 자정 넘김, 운영시간 판정 `fitVisit` | `visit/planning.js` (읽기) |
| `visit-adapter.js` | 장소 행 + `visit/catalog.js` → `VisitInfo`(이름·좌표·운영시간·요금·머무는 시간 근거) | `visit/catalog.js` (읽기) |
| `data/supplement.js` | 카탈로그에 없는 목적 태그·야외 여부·MUSUBU 기준 머무는 시간, 조사 기록 `research[]` | 없음 |
| `data/anchors.js` | 출발·종료 후보(논산역·하카타역 + 후쿠오카 랜드마크 5곳) | `routes/landmarks.js` (읽기) |
| `data/places-snapshot.json` | **미리보기·테스트 전용** 장소 스냅샷(2026-12-13) | 없음 |
| `recommendations.js` | 후보 점수·선정(꼭 갈 곳, 휴무, 근교 제외, 목적, 압축도) | — |
| `optimizer.js` | 방문 순서(7곳 이하 전수 탐색, 그 이상 최근접+2-opt), 여러 날 분배 | — |
| `route-adapter.js` | 코스 내부 이동 표준 `CourseLeg`, 호출 예산·중복 제거·캐시·취소, `calculateRoute` 변환기 | 없음(주입식) |
| `itinerary.js` | 계획(입력) → 시간표 계산, 편집 연산, 상태 판정 | — |
| `planner.js` | 조건 → 계획 생성, `createContext(places)` | — |
| `budget.js` | 확인 금액 합계와 미확인 항목 분리(KRW/JPY, 환율 없음) | — |
| `storage.js` | `localStorage` `musubu.course.v1.*` 저장·복제·내보내기·가져오기 | — |
| `labels.js` | 한국어·일본어·영어 문구 | — |
| `interface.js` | `mountCoursePlanner(root, options)` UI | 위 모듈 |
| `course.css` | `.course-planner` 범위 스타일 | — |
| `index.html` | 독립 미리보기(`noindex`, 개발 배너, 스냅샷 사용, Supabase 키 없음) | `../shops.js` (읽기) |
| `tests/` | `node --test course/tests/*.test.mjs`, 브라우저 점검 `tests/preview-check.mjs` | — |

기존 코드 참조는 모두 읽기 전용 import다. import 지정자는 기존 사이트와 같은 버전 태그를 써서 모듈이 두 번 로드되지 않게 했다.
- `../visit/planning.js?v=journey-poi1`, `../visit/catalog.js?v=fukuoka-access1`, `../../routes/landmarks.js?v=air1`
- 통합 시 기존 파일의 `?v=`가 바뀌면 이 세 곳도 맞춘다(`tests/support.test.mjs`가 허용 경로만 검사).

## 2. 이동(교통) 입력·출력 표준

요청 `CourseLegRequest`:
```
{region:'nonsan'|'fukuoka', mode:'transit'|'car'|'walk'|'bike', lang,
 origin:{placeId|null, lat, lng, name}, destination:{...}, departAt: ISO(+09:00) | null}
```
응답 `CourseLeg`(`route-adapter.js` 머리말):
```
status: verified | scheduled | estimated | unknown | not_running | needs_refresh
available, mode, departAt, boardAt, arriveAt,
totalMinutes, moveMinutes, walkMinutes, waitMinutes, transferMinutes, transfers,
fare:{amount,currency}|null (모르면 null, 0 아님), source:{provider,label,mock}, queriedAt, running, refresh, reason
```
- 사용 가능한 시간은 `verified`·`scheduled`·`estimated`뿐이다. 그 밖의 상태는 그 날의 이후 시각을 비운다(직선거리로 시간을 만들지 않음).
- 대중교통 `departAt`이 이전 도착보다 이르면 `departBeforeReady` → 초안.
- 일정 상태: 모든 구간 `verified/scheduled` + 확인할 점 없음 → 검증된 일정. 시간은 모두 있으나 추정 포함 → 조건부 추천 일정. 시간 없는 구간 존재 → 교통정보 확인이 필요한 초안.

### 현재 엔진과의 호환
- `fromRouteResult(r, request)`는 main 9a729fc의 `routes/service.js` `calculateRoute()` 결과 필드(`ok, provider, distanceM, durationS, fare, currency, transfers, arrivalAt, leaveAt, legs[{mode,durationS,departAt,arriveAt,walkS,role}], timing, live, queriedAt, reason`)를 변환한다.
- 상태 매핑: `ok:false` + `no_service|not_running|no_route_time` → `not_running`, 다른 실패 → `unknown`; `live:true` → `verified`; 시각 있는 승차 + `timing!=='average'` → `scheduled`; 그 외 → `estimated`; 승차 시각 경과 또는 조회 30분 경과 → `needs_refresh`.
- `routes/service.js`는 `subway-route.js` 등 엔진 전체를 불러오므로 코스 코드가 정적으로 import하지 않는다. 통합 시 주입한다.

### 길찾기 작업 완료 후 바꿀 것
1. 실패 사유(`reason`) 이름이 확정되면 `fromRouteResult`의 `not_running` 목록을 맞춘다.
2. 실시간·시간표 구분 필드가 바뀌면(`live`, `timing`) 상태 매핑을 맞춘다.
3. 경로 형상(`geometry`)은 아직 코스에서 쓰지 않는다. 지도 연결 때 `CourseLeg`에 `geometry`를 추가한다.
4. 호출 예산 `maxCalls`(기본 24/페이지)를 운영 한도에 맞춰 조정한다. 자동차·도보·자전거는 시각과 무관한 캐시 키, 대중교통은 15분 단위 키다.

## 3. 통합 절차(제안 — 승인 후 별도 PR)

### 3-1. 길찾기 엔진 연결
```js
// 예: visit/interface.js 또는 새 진입 파일에서 (course/ 밖 — 승인 필요)
import {mountCoursePlanner} from './course/interface.js?v=c1';
import {routesServiceProvider} from './course/route-adapter.js';
const {calculateRoute} = await import('./routes/service.js?v=<현재 태그>');
mountCoursePlanner(el, {
  places: window.MUSUBU_EXPLORE.places,          // 승인 장소만 사용(planner가 다시 거름)
  shops: window.MUSUBU_SHOPS,                    // 현재 18곳 모두 데모 → 확정 경유지로 쓰지 않음
  lang: document.documentElement.lang,
  provider: routesServiceProvider((q, o) => calculateRoute(q, {...o, account: /* 기존 인증 */ undefined})),
  production: true, banner: false, assetBase: '',
  onOpenPlace: id => { const p = window.MUSUBU_EXPLORE.places.find(x => x.id === id); if (p) { window.MUSUBU_EXPLORE.choose(p); window.MUSUBU_EXPLORE.openDetail(); } },
  onDirections: id => { const p = window.MUSUBU_EXPLORE.places.find(x => x.id === id); if (p) window.MUSUBU_OPEN_INTERNAL_DIRECTIONS?.(p); }
});
```
- `calculateRoute`의 두 번째 인자(`account`, `walk`)는 현재 길찾기 화면이 넘기는 값과 같게 넘긴다.

### 3-2. 홈 메뉴 추가
- `index.html`·`screens.js`는 공통 파일이라 이 브랜치에서 바꾸지 않았다. 메뉴 항목 하나(`data-screen="course"` 등 기존 규칙)와 화면 컨테이너 하나를 추가하고, 화면이 처음 열릴 때 3-1을 실행한다(지연 로드, 다른 화면 성능 영향 없음).
- CSS는 `course/course.css`를 화면이 열릴 때 `<link>`로 붙이거나 `index.html`에 추가한다. 모든 규칙이 `.course-planner` 안으로 제한되어 있다.

### 3-3. 지도
- 현재 `.cp-map`은 번호 핀 위치 개요만 그린다(지도 타일·선 없음). 통합 시 `[data-course-map]` 요소에 기존 지도 객체를 재사용해 마커를 놓고, 경로선은 `CourseLeg.geometry`가 있을 때만 그린다. 직선 연결 금지.

### 3-4. 다국어
- 문구는 `course/labels.js`에 ko/ja/en 동일 키(테스트로 검사). `i18n.js`에 합치지 않아도 동작한다.
- 사이트 언어 전환과 묶을 때: `document.addEventListener('musubu:languagechange', e => planner.setLanguage(e.detail.lang))`. 계획과 계산 결과는 유지되고 다시 조회하지 않는다.

### 3-5. 향후 DB 저장(현재 범위 밖)
- 지금은 브라우저 `localStorage`만 쓴다(`musubu.course.v1.index`, `.plan.<id>`, `.draft`). 저장 대상은 계획 입력뿐(`sanitizePlan` 화이트리스트)이며 교통 응답·시각·운임은 저장하지 않는다.
- 계정 저장이 필요하면 `courses(id uuid, owner uuid, plan jsonb, created_at, updated_at)` + 소유자만 읽기/쓰기 RLS를 제안한다. 운영 DB 변경은 별도 승인 후.

## 4. 데이터 원칙
- 코스 정류지는 등록·승인된 장소만(`places` 승인 + 예시 아님). 주민 등록 장소는 옵션(`includeUserPlaces`)일 때만.
- 머무는 시간 근거: 공식(`official`) / 출처 자료(`sourced`) / 계산 추정(`estimate`) / MUSUBU 기준(`musubu`, 화면에 「공식 아님」) / 사용자(`user`) / 없음(`unknown`).
- 유후인은 오이타현(근교)이라 꼭 갈 곳으로 고른 경우만 넣는다.
- 상점: 현재 `shops.js` 18곳 모두 `is_demo:true` → 「데모(가상) 상점」으로만 보이고 일정에 넣지 않는다. 실제 가맹점은 위치·영업시간 확인 후에만 정류지 후보가 된다.
- 탄소 수치는 검증 가능한 근거가 없어 표시하지 않는다.

## 5. 최종 통합 테스트(통합 PR에서)
1. `node --test tests/*.test.mjs routes/*.test.mjs`, `node --test tests/*.test.cjs`, `node --test course/tests/*.test.mjs`.
2. 실제 엔진으로 논산 자동차(ORS) 2구간: 시간 계산, 머무는 시간 변경 시 추가 호출 0회(캐시) 확인.
3. 논산 대중교통 1구간: `scheduled`/`needs_refresh` 표시, 운임 확인/미확인 분리.
4. 후쿠오카 지하철 1구간: 시간표 기준 `scheduled`, JST 시각.
5. 호출 수가 `maxCalls`를 넘지 않는지(`adapter.stats`).
6. 언어 전환 시 재조회 없음, 모바일 하단 패널·지도와 겹침 없음, 실제 스마트폰 1회 확인.

## 6. 예상 충돌 영역
| 영역 | 이유 | 대응 |
|---|---|---|
| `visit/catalog.js`, `visit/planning.js` | 열린 PR #61·#64–67이 `visit/` 수정 | 어댑터가 필드 부재를 견딤(`schedule` 없으면 unknown). 병합 후 `?v=` 태그와 테스트 재실행 |
| `routes/service.js` 결과 형태 | 길찾기 엔진 개발 진행 중 | `fromRouteResult`만 수정 |
| `routes/landmarks.js` id | 랜드마크 id 변경 시 출발지 목록 누락 | `data/anchors.js` KEEP 목록 갱신 |
| `index.html`, `screens.js`, `i18n.js` | 메뉴·화면·언어 공통 파일 | 통합 PR에서만 수정 |
| `localStorage` 키 | `musubu.language` 등 공용 키 | 코스는 `musubu.course.v1.*`만 쓰고 공용 키는 읽기만 |
