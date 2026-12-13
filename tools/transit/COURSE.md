# PHASE 03 여행 코스 연동 안내

2026-12-14 · [검증 결과](FINAL.md) · [서비스](../../routes/course-service.js) · [시간 계산](../../routes/course-timing.js)

## 연결 방법

코스 편집 세션마다 서비스 한 개를 만든다. **03-A 전용**으로 Claude 브랜치 `2ed1a59`의 `computeItinerary(plan, ctx, adapter, {signal})` 세 번째 인수에 이 객체를 **직접** 넣는다. 기존 `createRouteAdapter`로 다시 감싸면 15분 단위 키로 서로 다른 출발편이 섞이고 제공자 응답이 별도 캐시에 들어간다. 코스 엔진과 화면은 이 PR에서 수정하지 않았다.

브라우저 모듈에서 아래처럼 호출한다. 예시는 정적 자료만 사용하는 하카타역 출발 검색이다. 날짜가 지난 뒤에는 유효한 미래 날짜로 바꾼다.

```js
import {createCourseRoutes, shortlist} from '/routes/course-service.js'
const routes = createCourseRoutes({maxCalls: 0})
const controller = new AbortController()
const request = {
  region: 'fukuoka', mode: 'transit', lang: 'ko',
  origin: {lat: 33.589995, lng: 130.42056},
  destination: {lat: 33.586, lng: 130.376},
  departAt: '2026-12-15T09:00:00+09:00',
  arriveBy: '2026-12-15T10:00:00+09:00'
}
const timing = await routes.search(request, {signal: controller.signal})
console.log(timing.verification, timing.boardAt, timing.arrivalAt, timing.reason)
```

03-A 코스 실행 예시다. 실제 UI에서는 이전 실행을 취소하고 최신 실행의 결과만 표시한다. `ctx`는 Claude의 `createContext(places)` 결과다.

```js
import {computeItinerary} from '/course/itinerary.js'
import {createCourseRoutes} from '/routes/course-service.js'
const adapter = createCourseRoutes({account: window.MUSUBU_ACCOUNT, maxCalls: 6})
export async function compute(plan, ctx, signal) {
  const itinerary = await computeItinerary(plan, ctx, adapter, {signal})
  return {itinerary, remaining: adapter.remaining}
}
```

- `search(request, {signal})`은 공통 시간정보, `get(request, {signal})`은 Claude 호환 CourseLeg를 반환한다. 하나의 검색에서는 둘 중 하나만 부른다. `get` 결과의 `timing`에 원래 정보가 있다. 기존 화면의 지도·단계가 필요할 때는 [calculateRoute](../../routes/service.js)를 유지한다.
- `region`은 nonsan(Asia/Seoul) 또는 fukuoka(Asia/Tokyo), `mode`는 transit, car, walk와 후쿠오카 한정 bike다. 버스·지하철 환승, 공항 셔틀은 transit에 포함된다. `lang`은 ko(기본)·ja·en이다. 한 번에 두 지점을 받는다.
- 양 끝은 숫자 lat/lng와 선택적 name, kind, placeId 또는 id다. 외부 Edge 요청 목적지에는 해당 승인 장소의 UUID와 좌표가 필요하다. 입구와 주차장은 기존 접근점 판정을 따른다. 다른 장소 ID를 빌리거나 GPS 출발지 속성을 제거하지 않는다. 장소가 미등록인 숙소·역은 외부 조회를 거절한다. 자체 시간표는 좌표만으로도 검색할 수 있다.
- `departAt` 또는 기존 `departureTime`과 선택 `arriveBy`에 시간대를 포함한 ISO 문자열을 넣는다. 생략하면 지금부터 검색하고 대중교통 요청에만 90초 여유를 둔다. `departAt:null`은 앞 구간 미확인으로 처리한다. 과거 출발, 잘못된 날짜, 마감 역전, via, 지역 밖, 미확인 입구 등은 전송 전에 차단한다. `request.signal`도 받는다.

## PHASE 03-B 연결

후속 `claude/travel-course-advanced`의 `8d307c6`은 출발시각을 leaveAt으로 읽고 공식 운임과 제공기관 운임을 구분한다. 이 버전은 **options.provider에 서비스의 provider 함수**를 넣는다. 이 함수는 컴포넌트가 만드는 03-B 어댑터의 입력이다. 화면 밖에서 실행할 때는 아래 예시처럼 한 번 감싼다. 03-A에서 쓰던 15분 단위 키는 03-B에서 사라졌다.

```js
import {createCourseRoutes} from '/routes/course-service.js'
import {createRouteAdapter} from '/course/route-adapter.js'
import {computeItinerary} from '/course/itinerary.js'
const routes = createCourseRoutes({maxCalls: 6})
const adapter = createRouteAdapter({provider: routes.provider, production: true})
export const compute = (plan, ctx, signal) => computeItinerary(plan, ctx, adapter, {signal})
```

- 03-B의 바깥 예산은 공급자 함수 호출 수, `routes.stats.calls`는 실제 Edge 전송 수다. 화면의 재계산은 바깥 캐시를 무효화한다. ORS 페이지 캐시는 자체 만료를 따른다.
- 대중교통은 출발 전 대기를 온전한 분까지만 허용하고 도착은 분 단위로 올린다. 실제 초 단위 시각은 공통 search 결과에서 확인한다. 03-B가 도로 구간을 출발시각과 무관하게 재사용하므로 provider는 차량·보행·자전거에 절대시각을 남기지 않고 이동 분을 반환한다. 시각과 총시간을 모두 원하면 search를 사용한다.
- 공식 시간표 구간은 scheduled, Google 예정은 provider, 역내 이동 등 추정이 들어간 여정은 estimated, 참고는 reference다. 확정 여부는 valid가 결정한다. 공식 성인·어린이 운임은 1인 기준, 차량 연료비는 차량당 추정치다. 여행 코스 예산에서 택시·주차·통행료·대여비 미확인을 더하지 않는다.
- 이번에 03-B의 실제 computeItinerary와 computeBudget을 분리한 사본에서 실행했다. 하카타→오호리의 출발 전 대기와 도착 분, 성인 2명·어린이 1명 운임 650엔, 같은 조건 재계산 시 캐시 적중, 규슈산업대 미확인 전파 중단을 확인했다. 코스 UI 주입과 실계정 다구간은 미검증이다.

## 시간과 비용

|필드|해석|
|---|---|
|searchAt, leaveAt, boardAt, arrivalAt|검색 기준, 출발, 첫 승차, 최종 도착. ISO 시각을 timeZone으로 변환해 표시한다. 간격만 있는 첫 셔틀은 승차시각이 null이다.|
|durationS, movementS, walkS, waitS|기준부터 도착까지 초, 탑승·도보 이동 합, 그중 도보, 출발 전 및 도중 대기. 도보에는 역 안 이동 추정도 포함된다.|
|transferWalkS, transferWaitS, transferS, transfers|차량 사이 보행과 대기, 두 값의 합, 환승 횟수. 전체에 다시 더하지 않는다.|
|arriveBy, meetsDeadline|제시된 후보 중 마감 안에 도착하는 가장 늦은 출발을 선택한다. 전 노선 역방향 막차 탐색은 지원하지 않는다.|
|distanceM, fare, currency, estimatedCosts|m, 확인된 합계 한 번, KRW 또는 JPY. 요금 미확인은 null, 무료는 0이다. 연료비·적용 지역 택시비·대여비는 가정과 함께 별도 추정이다.|
|source, sources, queriedAt, checkedAt|공급자 식별자, 관련 기관·출처, 조회 시점, 자료 확인일 또는 응답 기준 시각. 정적 버스도 기존 지하철 카드 식별자를 공유하므로 sources를 병기한다.|
|serviceDate, serviceDays, validFrom, validTo, calendarThrough|운행일·구간 운행일, 확인 가능한 유효 구간과 달력 범위. 종료일이 null이어도 무기한 유효하다고 보지 않는다.|
|verification, valid, requiresRequery, unknown, warnings, reason|검증 수준, 확정 가능 여부, 재검색 지시, 확인이 부족한 필드, 경고 및 거절 사유.|

승하차 순서와 이동시간이 맞으면 첫 승차에서 접근 도보를 빼고 마지막 하차에 이탈 도보를 더할 수 있다. 환승 전 하차·도보와 다음 승차의 순서를 검사한다. 자동차·도보·자전거는 ORS 또는 FOSSGIS의 양수 소요시간을 출발에 더한다. 정체·배차·실제 도착은 보장되지 않는다. Claude 호환 필드에서는 departAt, arriveAt과 올림한 분을 반환한다. 분 단위 값을 개별 합산하는 대신 ISO 시각으로 일정과 체류시간을 연결한다.

|verification|코스 처리|
|---|---|
|verified|운행 및 도착을 독립 검증했고 추정·경고가 없는 경우만 valid. 어댑터는 두 검증 플래그를 자동 지정하지 않는다.|
|scheduled|시간표·제공기관 예정. 03-A가 scheduled를 확정으로 취급하므로 바깥 status는 estimated, 원래 판정은 timing에 보존한다.|
|estimated|보행·역내 이동·간격 또는 도로 소요시간 추정 포함. 조건부 일정이다.|
|reference|과거 자료·특별운행 미확인 등 참고 전용. 다음 시간 전파를 멈춘다.|
|unknown|공급자 장애·예산·경로 미확인·평균 철도시간 등. 초안으로 남긴다.|
|not_running|명시적인 운행 없음. 검색 실패나 TAGO 빈 응답만으로 판정하지 않는다.|
|recheck|출발을 놓쳤거나 마감 초과. status는 needs_refresh, available은 false다. 진단용 timing의 과거 도착값을 후속 일정에 쓰지 않는다.|

## 호출 관리와 인수 검사

먼저 `shortlist(origin, candidates, 4)`로 지역과 직선거리 기준 후보를 줄인다. 거리는 정렬용이다. 선택한 연속 구간만 계획 순으로 조회한다. 기본 예산은 세션당 Edge 6회로 정했다. 내부 역 접근 ORS도 차감하고 직렬로 최소 1.1초 간격을 둔다. 서버의 제공자별 예약량과는 별도다. 0이면 자체 엔진만 이용한다. 인증·한도 거절 후 외부 전송을 중지한다. `stats.calls/remaining/shared/cached`로 확인한다. 동시 동일 검색은 공유하고 지정 대중교통 시각을 구분한다. ORS만 페이지 메모리에 최장 5분·30건 유지한다. Google 등 여정 결과를 스토리지나 코스 DB에 복사하지 않는다. 제공자별 표시·귀속 조건은 [운영 문서](../../routes/OPERATIONS.md)를 따른다.

```sh
for ref in 2ed1a59 8d307c6; do
  sample=$(mktemp -d)
  git archive "$ref" course routes/landmarks.js visit shops.js | tar -x -C "$sample"
  node tools/transit/check-course.mjs "$sample"
  (cd "$sample" && node --test course/tests/*.test.mjs)
done
node --test routes/course-service.test.mjs routes/transit-integration.test.mjs
```

Claude 원본 사본의 하카타→오호리는 conditional, 규슈산업대→오호리는 draft, 외부 호출 0회를 확인했다. 합류 시 다일 일정·숙소·등록 입구·예산 소진·동시 취소·마감 초과·막차 후·연말·0엔·한국어/일본어/영어·도보/자동차/자전거를 양쪽 UI에서 재검사한다. 코스 화면과 계정의 실제 다구간 실행은 아직 미검증이다.
