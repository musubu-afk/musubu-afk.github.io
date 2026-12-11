# 논산 대중교통 도보 경로 검토

이 브랜치는 u23을 기반으로 한다. 공식 관광지 상세를 기준으로, 개발 서버 또는 로컬 브라우저에서 `?nonsanWalkReview=1`을 추가하면 논산 Google 대중교통 상세의 검증된 도보 구간을 확인할 수 있다. 단독 병합 시에는 먼저 #61을 통합한 뒤 이 변경분을 검토한다.

## A. TAGO 정류장과 ORS 도보

- [TAGO 노선 조회](https://www.data.go.kr/data/15098529/openapi.do)와 [정류장 위치 CSV](https://www.data.go.kr/data/15067528/fileData.do)를 사용했다. 420번은 [정류장 순서](https://tagobus.com/route/34060/TSB290000153)와 CSV의 정류장 ID를 대조했다. 저장소에는 공개 정류장 ID·좌표와 확인된 노선 방향만 기록한다.
- Google 탑승·하차 정류장 위치는 브라우저에서만 동일 여부를 검사한다. ORS에는 독립 데이터의 좌표만 전달한다. 정류장 방향이 모호한 경우, GPS·일반 주소·직접 지정 핀 출발, 확인되지 않은 입구에는 점선을 만들어 붙이지 않는다.
- 실제 표시 대상은 상세 경로선이 없는 선택 경로의 도보 구간이다. 경로당 최대 4회, 사용자가 연 경로만 순차 조회한다. 기존 ORS 메모리 캐시와 인증·호출 한도를 사용하고, 다른 경로 선택·닫기·편집 시 이전 요청과 오버레이를 제거한다.
- 탑승이나 환승에 필요한 시간이 확보되지 않으면 해당 점선을 그리지 않는다. ORS 추정시간이 Google 시간과 크게 다르면 별도 추정이라고 안내한다. ETA, 버스 방향, 순위, 기존 시간표 및 소요시간은 Google 응답 그대로다.
- [Maps JavaScript의 폴리라인](https://developers.google.com/maps/documentation/javascript/shapes#polyline), [Google 약관 3.2.3](https://cloud.google.com/maps-platform/terms), [Routes 정책](https://developers.google.com/maps/documentation/routes/policies), [ORS 결과 라이선스 안내](https://ask.openrouteservice.org/t/free-plan-in-an-app-with-a-paid-tier-license-cc-by-sa-4-0-personal-data-and-attribution-questions/8079), [OSM 저작권](https://www.openstreetmap.org/copyright)을 확인했다. Google 버스는 Google 지도에만 남고 ORS 도보는 별도 계층과 귀속 표시를 갖는다. 실제 계약의 청구 지역 및 이 결합 방식에 대한 공급자 확인을 거쳐 운영 전환 여부를 판단한다.

## 실제 브라우저 결과

| 대표 경로 | 결과 |
| --- | --- |
| 논산역 → 탑정호 북쪽 입구, 402 → 420 | Google 버스 실선과 함께 탑승 전 4점, 환승 33점, 하차 후 90점의 실제 ORS 점선이 같은 지도에 표시됐다. ORS는 약 48초·13분 20초·30분 23초였다. 하차 후 Google 안내 약 26분 19초와 약 4분 차이가 있었으며, 기존 08:20 도착 예정은 그대로 표시됐다. 대안을 선택하면 이전 오버레이가 제거됐다. |
| 경상학관 강당 → 탑정호 북쪽 입구, 419 | 모바일에서 탑승 전 ORS 7점 점선이 표시됐다. 이 검증의 하차 후 호출은 기존 ORS 한도에 걸려 생략됐다. 정류장과 북쪽 입구를 이용한 동일 하차 구간 자체는 #61 데이터 확인에서 ORS 20점으로 조회됐다. |
| 논산역 → 개태사, 303-2 | Google의 디지털프라자 승차와 천호리 하차 조합을 TAGO에서 단일 방향으로 확인하지 못했다. 새 ORS 호출이나 추정선 없이 미확인 안내만 표시됐다. |
| 논산역 → 탑정호 북쪽 입구 추천 307 | Google의 디지털프라자 승차 위치·방향과 최신 TAGO 노선 순서가 일치하지 않았다. 검증된 시외버스터미널 승차 구간과 섞어 표시하지 않는다. |

Chromium PC·모바일의 Google 실응답을 사용했다. 시간 비교는 공급자 응답의 일정과 소요시간 기준이며, 실시간 현장 통행 상태를 확인한 것은 아니다. 자동 테스트 247개에서 실선 데이터 보존, 임의 좌표 제외, 환승 여유 부족 시 거부를 포함해 검증했다.

## B. Google 응답 비교

운영 Edge는 `GEO_JSON_LINESTRING`과 step polyline을 요청하며 `polylineQuality` 미지정은 [OVERVIEW](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes)다. 비교한 실제 Google TRANSIT 결과에는 도보 단계당 좌표 2개가 돌아왔다. 인코딩 전환은 좌표의 표현 형식을 바꾼다. HIGH_QUALITY는 문서상 더 상세하나 한국의 해당 도보 단계가 실제로 개선되는지는 확인이 필요하다.

별도 테스트 프로젝트에서 허용된 키와 예산이 확보되면 같은 출발지·목적지·출발시각으로 OVERVIEW/GEO_JSON, HIGH_QUALITY/GEO_JSON, HIGH_QUALITY/ENCODED를 각 1회 비교한다. 필드 마스크에는 `routes.polyline,routes.legs.polyline,routes.legs.steps.polyline,routes.legs.steps.startLocation,routes.legs.steps.endLocation,routes.legs.steps.travelMode`를 사용하고 각 WALK 단계의 좌표 수와 시작·종료 불일치를 비교한다. Google [커버리지 표](https://developers.google.com/maps/coverage)의 한국 보행 항목은 미지원이다. 이 문서상 상태와 Compute Routes WALK의 실제 응답을 구별한다. 운영 Edge의 Google 키로 새 요청 모드를 호출하는 경로는 열려 있지 않고, 이 브랜치에서는 키·비용 설정을 변경하지 않는다.

## C. ODsay

- [현행 Basic 공지](https://lab.odsay.com/community/noticeView?seq=370) 기준 2026-08-20부터 30건/일, 사용기간 제한 없음이다. [앱 등록 가이드](https://lab.odsay.com/guide/guide)에 따라 계정 생성, 애플리케이션 등록, Basic/테스트 플랫폼 및 허용 도메인 등록 후 키를 발급한다. 가이드상 무료는 국문이다.
- `searchPubTransPathT`로 대중교통 결과와 `mapObj`를 확인하고, [`loadLane`](https://lab.odsay.com/guide/sustainReference)으로 버스 노선 형상을 확인한다. 도보 선형은 [`searchWalkPathV2`](https://lab.odsay.com/guide/releaseReference?platform=web)의 상품 포함 여부와 실제 응답을 별도 확인한다. `loadLane` 데이터만으로 보행 선형을 얻는 것으로 간주하지 않는다.
- 대표 OD 및 환승 쌍을 검색하고 419·307·409·303-2·802·420의 노선 반환 여부, 동일 정류장 방향, 날짜·시간, 도보 선형, 대안 수와 ETA를 Google과 비교한다. 외부 지도 선택이 가능하다는 공개 소개와 실제 계약의 데이터 저장·표시 권한을 구별한다. 미발급 키로 실노선 지원을 확인할 수 없으며, 다국어·호출량·추가 호출과 기존 실시간 안내 통합이 제약이다.

## D. TMAP

- [대중교통 API](https://transit.tmapmobility.com/docs/routes)의 도보 `steps[].linestring`을 검토하고, [별도 보행자 경로 API](https://tmap-skopenapi.readme.io/reference/%EB%B3%B4%ED%96%89%EC%9E%90-%EA%B2%BD%EB%A1%9C%EC%95%88%EB%82%B4)의 상품을 구분한다. [약관](https://transit.tmapmobility.com/terms)상 상세 무료체험은 10건/일이며 결과는 저장 후 24시간 이상 사용할 수 없다.
- [발급 가이드](https://transit.tmapmobility.com/guide)에 따라 SK open API 계정, 프로젝트와 앱 등록, 무료체험 상품에서 발급된 `appKey`를 사용한다. 논산 6개 노선과 Google·네이버 지도에서의 구체적 결합 권한은 키 테스트와 TMAP 확인이 필요하다. 유료 구매·공급자 변경은 포함하지 않는다.

## E. 자체 데이터

공개 TAGO의 정류장·노선 순서는 확보할 수 있다. 운행일 조건·배차/시간표 및 노선별 실제 도로 형상, 환승 가능성을 검증한 후 자체 경로 계산과 공급자 정책을 따로 검토한다. 정류장 좌표를 직선으로 잇는 방식은 시각화 대상에서 제외한다.
