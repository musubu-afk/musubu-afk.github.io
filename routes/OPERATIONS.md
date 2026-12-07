# MUSUBU 경로 안내 운영 메모 · 2026-12-02

## 2026-12-03 운영 설정

관광지의 교통·주차 안내에서 길찾기를 펼쳐 검색한다. 경로 예약과 공급자 호출은 사용자의 검색 시점에 이뤄진다. 아래의 이전 단계 기록은 당시 설정이다.

| 용도 | 운영 공급자 | 최근 24시간 / 31일 상한 |
|---|---|---|
| 자동차·도보 | HeiGIT ORS Directions | 200 / 2,000 |
| 대중교통 | Google Routes computeRoutes | 100 / 1,000 |
| 국내 버스 보완 | 국토교통부 TAGO | 300 / 3,000 |
| 주소·주차장 | Geoapify | 60 / 600 |

도로·대중교통 검색은 한 계정당 최근 24시간 합계 50회다. 서버는 기관별 요청을 예약한 후 전송한다. Google Maps JavaScript의 로드는 별도이며 Supabase 한도로 직접 제한되지 않는다. 대중교통 상세에서만 Google 지도를 불러오고 같은 문서의 지도 객체를 재사용한다. 공급자 계정의 무료 체험 만료일·잔액은 운영자가 해당 대시보드에서 관리한다.

논산 대중교통은 Google 시간표를 사용한다. TAGO는 노선 ID, 승하차 위치와 정류장 순서가 일치한 경우에만 실시간 도착정보를 조회한다. 논산 도착정보 도시 목록 조회는 성공했고 노선 조회는 인증 거절을 반환했다. 후쿠오카 경로가 없을 때는 외부 지도로 연결한다. ORS 자동차 경로가 공원 안 대표 좌표에 닿지 않을 때는 인근 주차장 검색이 가능하다. 요금 추정의 차량·연비·기준 유가는 `routes/estimates.js`에 있고 사용자 화면에서 출처를 열 수 있다.

복구 시 이 작업의 프런트엔드 커밋을 되돌리고 배포 전 travel-route 함수 버전 10의 소스를 복원한다. 조회 제한은 20261202010059의 함수 정의를 적용하면 된다.

## 이전 단계 운영 기록


## 공개 서비스

관광지 상세 → 가는 방법 → 출발지 → 교통수단 → 경로 찾기. 등록 장소와 역은 기기 안에서 검색한다. ‘주소 검색’은 등록 목록을 먼저 확인하고, 일치하는 곳이 없을 때만 기존 지역 제한 Geoapify 검색을 한 번 실행한다. 결과를 선택한 뒤 경로를 조회한다. 텍스트를 그대로 제출하면 외부 지도로 전달한다. 현재 위치를 누르면 브라우저가 위치 사용 동의를 받는다. 현재 위치 주소는 동의 후 Geoapify에서 조회한다. FOSSGIS가 요청 URL을 기록한다는 안내에 별도로 동의한 경우에만 해당 서버에서 GPS 출발 경로를 계산한다. 주변 주차장은 전체화면 자동차 지도에서 직접 검색하며 Geoapify가 제공하는 1km 반경 내 결과를 표시한다. 외부 지도 링크는 누를 때 열린다.

공통 모듈 `routes/service.js`의 `calculateRoute({origin,destination,mode,region,country,departureTime,lang,via}, {account,signal})`을 코스 화면에서도 호출할 수 있다. 점은 `{id,lat,lng,name,kind}`, GPS는 `kind:'gps'`, 목적지는 승인된 places의 ID와 등록 좌표를 사용한다. 해당 좌표 인근의 이동 가능한 도로까지 안내한다. 도보·자동차는 중간 지점 최대 3곳, 대중교통은 두 지점 간 검색을 지원한다. 시간은 초, 거리는 m, 지도 좌표는 GeoJSON [경도,위도], 출발 시각은 시간대 포함 ISO 형식이다. 요금·통화·도착시각·환승이 불명확하면 null이다. `legs`에는 제공된 구간·승하차명·시간·거리만 담는다. 이동시간과 기존 `visitProfile(place).duration.minutes`는 독립 값이다. Matrix·방문 순서 최적화 및 자동 다구간 호출은 다음 단계다.

## 공급자 설정

비밀 값은 [MUSUBU Edge Function Secrets](https://supabase.com/dashboard/project/fzynbjgkictmlmuxfldl/functions/secrets)에만 입력한다. 로그인·약관 동의는 해당 서비스 소유자 계정으로 진행한다. 프로젝트 주소가 필요한 신청에는 https://musubu-afk.github.io/ 를 사용한다. 공개 사이트와 채팅에 키를 붙여넣지 않는다.

| 용도 | 발급·조건 | 활성화 및 확인 |
| --- | --- | --- |
| 도보·자동차 우선 제공 | [HeiGIT](https://api.heigit.org/) Signup → 무료 Standard → Dashboard의 API key. Directions 공개 기준 2,000/일·40/분, Matrix 500/일·40/분. 개인 대시보드 잔여량 우선. 2026년 기존 호스트 감축·종료, 새 주소에서 Authorization 헤더 사용. | `ORS_API_KEY`. 유료 계약 불필요. 키가 있으면 다음 요청부터 우선 사용. Directions만 호출. 주소 등록이나 카드 입력 요구가 나타나면 중단. [이전 공지](https://heigit.org/changes-in-the-openrouteservice-universe/) · [공식 예제](https://playground.heigit.org/) · [플랜](https://account.heigit.org/info/plans) |
| 키 없는 도보·자동차 | [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html), 대학 비영리 소량 대화형 검색. 인증·결제수단 없음. 운영기관 최대 1회/초. 지도 기여자, 경로 제공처, 지도 수정 링크 표시. 기관이 요청 URL을 기록한다. | ORS 키가 없을 때만 선택. 키가 있는 공급자의 실패를 다른 서버에 자동 재시도하지 않는다. 기관 서버 상태나 지역 보행로 누락 시 외부 지도 사용. |
| 한국 대중교통 | [ODsay Basic](https://lab.odsay.com/contact/contact) 회원가입 → 내 애플리케이션 → Server 플랫폼 → 실제 서버 공인 IP 등록 → Server key. 기간 제한 없이 일 30회. Flex는 종량제. 기본 한국어 결과를 원문 표시. [한도 변경](https://lab.odsay.com/community/noticeView?seq=370) · [서버 등록 안내](https://lab.odsay.com/community/faq) | `ODSAY_API_KEY`. 고정 송신 IP가 없는 Edge 환경은 등록 가능한 무료 방식이 확인될 때까지 외부 지도 사용. 임의 IP나 브라우저 키 사용 금지. Basic 카드 요구 여부는 실제 신청 단계 미검증. 앱의 호출 현황 확인. 시내 경로만 지원, 도시간 복합 형식은 보류. |
| 한국 실시간 도착 | [공공데이터포털 TAGO](https://www.data.go.kr/data/15098530/openapi.do) 로그인 → 버스도착정보 활용신청 → 개발계정(무료) → 디코딩 일반인증키. 개발 트래픽 10,000, 승인 상세 조건 확인. | `TAGO_API_KEY`. 도시코드 조회 → 실제 정류장·노선·진행방향 검증 → `arrivals.js`의 ODsay 정류장ID+노선ID에 대응하는 TAGO 도시·정류장·노선 ID 등록. 값이 모두 검증된 경우에만 사용자 요청으로 도착 예정 목록·조회시각 표시. 논산 매핑은 현재 0개. |
| 일본 대중교통 | [NAVITIME](https://api-sdk.navitime.co.jp/api/market/) → RapidAPI → Route(totalnavi) → **Basic $0, 월 500회 hard limit**. SBI의 Basic은 유료. 구매일부터 한 달. RapidAPI 구독 화면의 한도 확인. [RapidAPI 요금 안내](https://docs.rapidapi.com/v1.0/docs/plans-pricing)에 따르면 유료 등급이 있는 Freemium 상품은 무료 등급도 카드 등록이 필요하다. 사용자 승인 전 구독 중단. | 승인된 무료 구독의 `X-RapidAPI-Key`를 Supabase Secret `NAVITIME_RAPIDAPI_KEY`로 등록(2026-12 등록 완료). 도착지는 places DB 지점(300m 이내)이어야 호출. 평균 열차 검색·도보, 일본어 고유명과 요약만 표시. 버스 시간표·열차 시간표 옵션 미신청. 버스·실시간·운행보장 없음. Leaflet에 NAVITIME 선형 미표시. 응답 저장·번역·캐싱 없음. [사양](https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html) · [약관 제4·5조](https://api-sdk.navitime.co.jp/api/specs/description/rapid_tou.html) |
| 주소 검색 | 기존 Geoapify 웹사이트 출처 제한 공개 키와 기존 지역 범위 검색 함수를 재사용. 신규 자격증명 없음. [무료 3,000 credits/일, 최대 5회/초](https://www.geoapify.com/pricing/). 기존 지도 기능과 계정 한도 공유. | 서버에서 신규 경로 화면의 조회권을 예약한 뒤 사용자가 누른 검색에만 호출. 다른 화면의 사용량은 Geoapify 대시보드에서 확인. |

## 한도와 데이터

서버는 기존 게스트·연결 계정 토큰을 Supabase Auth에서 확인한다. 좌표 범위·입력 크기(4KB)·교통수단·승인된 목적지를 검증한다. 사용자 URL을 공급자 주소로 사용하지 않는다. 예약 함수는 service_role만 실행하며 공급자별 직렬화로 무료 한도를 넘는 동시 예약을 막는다. SQL 실패도 차단한다. 실패한 외부 요청에도 이미 예약한 슬롯을 반환하지 않는다.

| 공급자 | 최근 1분 | 최근 24시간 | 최근 31일 |
| --- | ---: | ---: | ---: |
| ORS Directions | 12 | 160 | 2,000 |
| OSRM | 8 | 80 | 800 |
| ODsay | 5 | 24 | 450 |
| TAGO | 8 | 100 | 900 |
| NAVITIME | 8 | 32 | 400 |

NAVITIME(후쿠오카 철도·지하철, 2026-12-07 승인): 31일 400 · 24시간 32 · 분당 8 · 서비스 전체 초당 1 · 방문자(익명 계정)별 24시간 6회. `reserve_travel_route`와 `navitime_visitor_searches`(거절 문구 구분용 조회)는 service_role만 실행한다. 도착지는 places의 `official` 장소이며 서버가 DB 좌표를 목적지로 보낸다(요청 좌표가 300m 넘게 떨어지면 호출하지 않음). Edge 환경변수 `JP_TRANSIT_PROVIDER`: 비어 있거나 `navitime`=NAVITIME, `google`=이전 Google Routes, `off`=외부 길찾기만. 대시보드 Edge Functions → Secrets에서 바꾸면 재배포 없이 적용된다.
| 주소 검색 | 5 | 60 | 600 |

사용자·공급자별 4초 간격, 분당 3회·24시간 16회. OSRM은 서비스 전체에서 최소 3초 간격. 31일 이동 한도로 공급자의 결제일·날짜 경계까지 포함한다. 전용 키의 다른 소비자가 있으면 해당 공급자 잔여량이 먼저 소진될 수 있다. 제공기관 오류 시 외부 길찾기를 제공한다. 예약 기록에는 공급자·시각·사용자 ID만 포함한다. 다음 예약 때 24시간 경과 ID를 비우고 31일 경과 기록을 삭제한다. 좌표·검색어·이동경로·응답은 MUSUBU DB나 브라우저 저장소에 저장하지 않는다. 공급자의 운영 로그는 해당 기관 정책을 따른다.

## 작업 범위와 복구

### 공개 사이트 검수

기능 배포 [PR #22](https://github.com/musubu-afk/musubu-afk.github.io/pull/22), [Pages 실행](https://github.com/musubu-afk/musubu-afk.github.io/actions/runs/46784509732). 비어 있는 후기나 장소를 생성하지 않고 실제 승인 지점을 조회했다.

| 출발 → 도착 (MUSUBU 등록 지점) | 수단 | 도로망 거리 | 예상 이동시간 |
| --- | --- | ---: | ---: |
| 논산역 → 탑정호 | 자동차 | 9.03 km | 15분 |
| 논산역 → 돈암서원 | 자동차 | 8.67 km | 12분 |
| 관촉사 → 돈암서원 | 도보 | 7.95 km | 107분 |
| 하카타역 → 오호리공원 | 도보 | 5.23 km | 70분 |
| 유후인역 → 유후인 등록 지점 | 도보 | 0.46 km | 7분 |

실제 제공자는 FOSSGIS OSRM이었다. 도보와 자동차 예상시간은 화면에서 분 단위로 올림한다. 한국어·일본어를 360·390·430·768·1280·1920px 뷰포트에 나눠 검수했다. 단계별 지도 확대, 경로선 그리기, 접힌 패널의 경로 호출 0회, 주소 검색 결과 선택지 2개, 위치 거부 대안, 지역·관광지 전환 시 초기화, 잘못된 요청 거절(400), 미설정 한국·일본 대중교통의 외부 연결을 확인했다. 사전 검수에서 사용자 한도 도달 후 외부 연결도 확인했다. 공급자별 변환 자동 테스트 5건은 예제 응답으로 실행했으며 대중교통 실측은 미완료다.

기준 main `0495e8bcf668b21d85791658cff88b3c31570332`. 프런트엔드 롤백은 이 기능 PR의 병합 커밋을 revert한다. 서버 중지는 travel-route 함수만 비활성화/삭제한다. 해당 기능 폐기 시에만 예약 함수 `public.reserve_travel_route(text,uuid)`, 테이블 `musubu_routing.reservations`, 빈 스키마 `musubu_routing` 순으로 제거한다. 기존 장소·날씨·계정·쿠폰 테이블은 복구 대상에 포함되지 않는다.

출발역 확인 자료는 [논산역](https://www.wikidata.org/wiki/Q623739), [하카타역](https://www.wikidata.org/wiki/Q137752767), [유후인역](https://www.openstreetmap.org/node/11889150036), [후쿠오카공항역](https://www.openstreetmap.org/node/7712171234)이다. 오호리공원·유후인·탑정호는 등록된 관광 대표 지점으로 계산한다. 개별 출입구나 주차장까지의 경로로 해석하지 않는다. 규슈산업대학교는 승인된 목적지 목록에 없어 운영 경로 테스트 대상에서 제외했다.
