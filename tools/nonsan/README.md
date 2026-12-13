# 논산 버스 데이터와 독립 경로 탐색

2026-12-12 KST 검토. 이 문서는 #63 기초 조사와 독립 모듈의 사용법이다. [통합 검토서](INTEGRATION.md)에 후속 검증과 화면 연결을 기록했다. 이 브랜치의 데이터만으로는 **정류장 순서에 따른 직행 및 환승 후보**까지 제공한다. 구체적인 운행일과 승하차 시각을 검증한 운행편이 없어 실제 도착시각을 약속하지 않는다. 공개 노선 목록 등재, 특정일 운행, 특정 차량의 실시간 도착은 각각 별개다.

## 근거와 범위

- [한국교통안전공단 TS-BIS](https://www.tsbis.kr/search) 충청남도 논산시 노선 현황 7페이지와 정류장 지도에서 관할 코드 290을 확인했다. [공단 버스 노선 및 시간표 정보](https://www.data.go.kr/data/15150451/fileData.do) 2026년 7월 파일과 노선 ID 132개 및 요일별 기록 205개가 전부 일치했다. 일반형시내버스 130개와 일반형농어촌버스 501-1·809 두 개다. 다른 지역에서 들어오는 모든 버스까지 포함하는 수치는 아니다.
- [국토교통부 전국 버스정류장 위치정보](https://www.data.go.kr/data/15067528/fileData.do) 2026-11-09 버전의 도시코드 34060 행 1,288개 중 TSB 1,279개, GGB 미정차 9개다. [전국버스정류소표준데이터](https://www.data.go.kr/data/15096280/standard.do)와 달리 이 파일은 ID와 도시코드로 직접 조인할 수 있다. TS-BIS 관할 1,317개 중 38개는 이 대조군에 없다.
- 경유 정류장 8,029회, 고유 ID 1,520개(관내 1,271, 관외 249). 관할 내 미경유 46개까지 등록부는 총 1,566개다. 경유 좌표 1,520개 중 TSB290000235·254는 위치 차이가 각각 약 113m·68m이고 254는 명칭도 달라 승하차와 환승에서 제외한다. 나머지 1,518개(99.87%)도 전수 현장 검증을 의미하지 않는다.
- TS-BIS 노선별 기종점, 중간 회차점, 방향 필드, 정차 순번을 검사했다. 회차 83개를 양방향으로 분리하고 단일 순서 49개(순환 13개 포함)를 유지해 패턴은 215개다. 순환 종점 너머 계속 승차와 종점 회차를 통한 직통은 추정하지 않는다. [TAGO 기반 공개 재게시 목록](https://tagobus.com/city/34060) 132개의 정류장 ID 순서와도 일치했다. 이번 전수 대조에서 운영 키로 TAGO API를 직접 호출하지 않았다.
- [논산시 노선안내](https://www.nonsan.go.kr/kor/html/sub05/0507040202.html) 강경부터 국방대까지 10개 표의 명시 번호 123개 중 122개가 일치한다. TS 쪽에만 있는 번호는 305-1, 311-1, 403-1, 404-1, 404-2, 404-3, 408-2, 501-1, 503-1, 708-1이다. 시청 표에는 802-3이 있다. 표의 생략·분기·개편 여부를 공지와 운송사 운행계획으로 확인하기 전 폐지나 신설로 판정하지 않는다.
- [국방대](https://www.nonsan.go.kr/kor/html/sub05/0507040211.html) 314번 22시 05분과 공단 22시 10분의 불일치, [양촌](https://www.nonsan.go.kr/kor/html/sub05/0507040210.html)과 국방대 표의 06시 318-1·318 표기 차이, [802 주말 보건소 미경유](https://www.nonsan.go.kr/kor/html/sub05/0507040209.html)는 municipal.json의 hold로 격리한다. 408-3 공휴일 회차 시각은 공란이다. 주말·공휴일별 개편 공지를 모두 확인한 상태가 아니다.
- [행복버스](https://www.nonsan.go.kr/kor/html/sub05/05070902.html) DRT-1~5는 별도 서비스로 표 첫 행의 시각만 보관한다. 차량 8대를 노선 수에 더하지 않는다. 예약 조건과 운행일이 확인될 때까지 정기 노선으로 검색하지 않는다. [시내 기본요금](https://www.nonsan.go.kr/kor/html/sub05/05070401.html)은 성인 현금 1,600원·카드 1,500원 등으로 기록했다. 하차 태그, 관내, 타 노선, 60분 이내 1회 등 조건이 있고 시계외 구간도 있어 엔진은 운임을 자동 확정하지 않는다.

[노선별 점검표](../../routes/data/nonsan/routes.csv)와 [카탈로그](../../routes/data/nonsan/catalog.json)를 같이 본다. stops 값은 이름·경도·위도, routes 키는 TSB와 공단 ID를 합친 문자열이다. stops 순서와 turn은 0부터 센다. hours는 요일 구분, 운행 횟수, 기점 첫·막차, 종점 첫·막차, 최소·최대 배차분 순이다. null은 미확인이다. 매일 91행, 평일 41행, 토요일 41행, 공휴일 32행이다. [시청 자료](../../.github/review/nonsan/municipal.json)는 표별 노선 색인, 일부 기종점 출발표 및 국방대 경유시각, 특수 운행, 운임과 충돌 근거를 분리한다. 승객이 모든 정류장에서 이용할 수 있는 운행편별 시각표 확보율은 0/132다.

## 사용 방법

```js
import {createNetwork} from './routes/nonsan-network.js';
import {createNonsanPlanner} from './routes/nonsan-transit.js';
import {calculateRoute} from './routes/service.js';

const data = await fetch('./routes/data/nonsan/catalog.json').then(r => r.json());
const net = createNetwork(data);
const query = {region:'nonsan', mode:'transit', origin, destination,
  departureTime:new Date().toISOString(), sort:'earliest'};
const search = createNonsanPlanner(data, {external:calculateRoute});
const result = await search({...query, offline:true});
if (!result.ok) console.log(result.reference);
```

- 기존 장소 객체의 id·lat·lng를 그대로 전달한다. 특정 정류장으로 고정할 때만 stopId를 준다. nearby의 800m는 후보 필터이며 도보거리로 표시하면 안 된다. match에 number, 선택적 routeId와 count, board와 alight를 전달한다. 정류장 ID 또는 이름과 45m 이내 위치의 조합을 요구하고 방향·정차 수까지 유일한 경우에만 채택한다. reference의 1회 환승은 같은 ID 또는 검증된 단방향 보행 연결만 허용한다.
- terminalHours(routeId, dayClass)는 검증한 한국 운행일 분류만 받는다. 단말 첫·막차를 중간 정류장에 대입하지 않는다. 분쟁 노선은 null이다.
- PR #53의 bus-gtfs.js, bus-route.js, bus-reference.js, build_gtfs_bus.py와 테스트에서 운행일 필터와 시간순 연결 탐색(CSA) 구조를 검토했다. 논산용으로 독립 구현했다. 일본 운임, 배차 규칙, 추산 보행시간은 가져오지 않았다.
- 향후 검증된 trips, walks, transferS를 생성자에 전달한다. [테스트](../../routes/nonsan-transit.test.mjs)의 합성 시각은 운영용으로 사용할 수 없다. trip은 id, pattern(노선ID/방향 인덱스), source, verified, service, calls를 갖는다. service는 ISO 날짜 start/end, weekdays(일요일 0), 예외 add/remove를 사용한다. calls는 order, stopId, arrival/departure(한국 운행일 자정부터 초, 24시 이후 허용), 선택적 pickup/dropoff로 구성한다. 전날 심야와 오늘·내일 출발을 검사한다. 편별 출처·유효기간·정차 순번과 묶어 검수한 데이터만 주입한다.
- walk는 from, to, distanceM, durationS, source, verified가 필요하다. 접근·환승·이탈에 검증된 ORS 등 단방향 보행 결과만 주입한다. 환승 여유 기본값 60초는 조정 가능한 검색 가정이다. planScheduled는 최대 2회 환승, recommended와 earliest는 대기 포함 도착 우선, transfers와 walk는 환승 수와 도보거리 우선이다. durationS에는 대기가 들어가고 movementS와 게이지의 legs에는 실제 이동만 들어간다. 운영 추천 알고리즘은 변경하지 않았다.
- 기본은 외부 성공 응답 우선이다. localFirst는 검증된 편이 있을 때 외부 호출을 생략한다. offline은 외부 호출을 전부 막는다. 오류·한도·장애 시 시간표가 없으면 ok가 false이고 참고 후보만 반환한다. ORS 미수신 시 보행 연결을 창작하지 않고 TAGO 미수신 시 실시간을 표시하지 않는다. 동일 진행 요청만 공유하고 취소 가능한 요청은 독립 처리한다. 자동 재시도, 영구 경로 캐시, Google 좌표의 데이터베이스 편입은 없다.
- TS-BIS 원본 형상은 132개를 로컬 검사했다. 링크·순서와 각 정류장 60m 이내 투영은 모두 통과했다. 중복점 제외 76,305점 중 인접점 간격이 1km를 넘는 노선 30개와 좌표 충돌 209번을 보류해 101개(76.52%)가 1차 통과했다. 원본 재배포와 각 지도 표시 허용 범위를 확인하기 전에는 해시와 검사 결과만 공유한다. publishedSection으로 원본 선 위에서만 잘라 trip.sections의 from/to 순번, geometry, source, verified, displayAllowed를 제공한다. 보행 geometry도 별도 표시 허용이 있어야 한다. 실제 좌표가 부족하면 그리지 않는다. 네이버·Google 지도 실사용 전 출처와 라이선스를 재확인한다.

## 재현과 갱신

Python 3.10+ 표준 라이브러리와 Node 22 이상을 사용한다. 작업 디렉터리는 저장소 밖에 새로 만든다. 공공데이터포털에서 공단 시간표와 전국 위치정보 CSV를 각각 내려받아 인자로 준다. 날짜에는 실제 확인일을 쓴다.

```sh
python -B tools/nonsan/collect.py ../nonsan-raw --lines
python -B tools/nonsan/build.py ../nonsan-raw ../timetable.csv ../stops.csv ../nonsan-review \
  --checked 2026-12-12 --lines --previous routes/data/nonsan/catalog.json
python -B tools/nonsan/inspect_lines.py ../nonsan-review
python -B -m unittest discover -s tools/nonsan
node --test routes/*.test.mjs tests/*.test.mjs tests/*.test.cjs
node tools/nonsan/check.mjs
```

1. TS-BIS는 공개 조회 화면의 형식에 의존한다. 접근 조건·형식·일일 허용량을 확인하고 갱신할 때만 사용한다. 요청 사이에 1초를 두고 실패하면 중단한다. 노선별 정류장·시간표·형상 조회는 132개 기준 목록과 등록부 포함 404회다. 형상을 제외하면 두 명령에서 --lines를 빼고 inspect_lines 단계를 생략한다. 해당 결과를 기존 형상 해시가 포함된 버전 위에 덮어쓰지 않는다.
2. 직접 TAGO 대조가 필요하면 신뢰할 수 있는 별도 빌드 환경에 이미 승인된 TAGO_API_KEY가 있는 경우에만 collect.py에 --tago를 추가한다. [국토교통부 (TAGO) 버스노선정보](https://www.data.go.kr/data/15098529/openapi.do) 노선 목록과 경유 정류장 권한이 필요하다. 최소 133회이며 운영 Edge의 비밀키를 꺼내지 않는다. 추가 교차 대조용 [버스노선별 경유정류장](https://www.data.go.kr/data/15142031/openapi.do)과 [버스도착정보](https://www.data.go.kr/data/15098530/openapi.do)는 정류장별 확정 시간표를 대체하지 않는다. 사용 권한이 없을 때만 해당 페이지의 활용신청을 검토한다.
3. 시청 표·개편 공지·사업자 운행계획을 다시 대조해 municipal.json과 hold를 검토한다. 자동 빌드는 중복, 기종점, 회차, 순서, 방향, 시각, 공단 파일 불일치 시 차단한다. 누락 ID는 폐지 검토 대상으로만 둔다. changes.json의 추가·누락·시각·정류장·충돌 변경을 확인한다. 데이터 날짜와 변경 근거, 테스트의 스냅샷 수치도 함께 검토한다. 오류 시 기존 파일은 유지된다. 새 후보 중 검증된 catalog.json과 routes.csv만 별도 PR로 승격한다. local-lines.json, local-screened.json, 응답 원문과 인증키는 커밋하지 않는다.
4. 논산시 교통 담당 부서와 운송사에는 적용일·폐지/분기·운행일 예외·행복버스 예약 조건, 운행편 ID와 승하차 허용 여부, 정류장별 도착·출발표를 요청한다. 한국교통안전공단 모빌리티연구처(054-459-7432)에는 회차점 대응, 정류장 기준시각과 노선 형상 이용범위를 문의할 수 있다. 문의는 발송하지 않았다.

## 검증 기록

800m 반경 후보에서 논산역과 경상학관 강당 각각 탑정호 북쪽 입구 방면 419·419-1·422, 논산역에서 개태사 303-2·305·303, 관촉사 401 등, 돈암서원 306 등, 선샤인랜드 216, 쌍계사 406-1이 나왔다. 경상학관 강당에서 개태사는 직행이 없고 내동2지구에서 804를 타고 시외버스터미널에서 303-2로 바꾸는 경우 등 후보 3개다. 실제 보행 연결과 환승 시각은 미검증이다. check.mjs에서 8개 조합을 순환한 로컬 100회는 약 1.2초, 외부 호출 0회였다.

PR #62 검토 시 관찰한 외부 응답의 노선명·승하차명 조합 14건 중 8건만 위치·이름·순서·정차 수가 유일하게 일치했다. 이 표본을 전체 일치율로 사용하지 않는다. 307번 디지털프라자는 신풍리보다 뒤에 있다. 303-2는 디지털프라자가 없고 천호리는 두 정류장이다. 409번 신교1리는 회차 이후다. 모두 자동 연결을 강행하지 않는다. 419번 건양대학교.와야리에서 탑정호까지 공단 형상 101점과 북쪽 입구까지 기존 ORS 도보 20점을 로컬 routePaths로 확인했다. 실선과 점선이 분리됐다. 운행시각은 모의이며 지도 공급자 실서비스나 실시간 차량을 검증한 결과가 아니다.

## 하루 100회 운영 검토

내부 요청 예약은 실패를 포함할 수 있어 실제 청구량과 구분한다. 개별 사용량 및 운영 집계는 공개 자료에 넣지 않는다.

| 공급자 | 내부 1분 / 24시간 / 31일 |
|---|---:|
| Google Routes | 20 / 100 / 1,000 |
| ORS | 24 / 200 / 2,000 |
| TAGO | 20 / 300 / 3,000 |
| FOSSGIS | 8 / 80 / 800 |

사용자당 Google·ORS·FOSSGIS 합산 24시간 50회와 공급자별 분당 8회, 짧은 재호출 제한도 있다. FOSSGIS는 전체 3초 간격도 적용된다. [Google 공개 가격표](https://developers.google.com/maps/billing-and-pricing/pricing) Compute Routes의 월별 무료 건수는 Essentials 10,000, Pro 5,000, Enterprise 1,000으로 다르다. [ORS 플랜](https://openrouteservice.org/plans/) Standard 공개 기준 Directions 하루 2,000건·분당 40건과 TAGO 개발계정 안내량은 운영 계정의 잔여량이 아니다. 실제 SKU와 키별 계약·승인량, 외부 429 발생 원인은 공급자 콘솔 확인이 필요하다.

31일 3,100회에 매번 각각 1회씩 호출하는 가정에서도 다른 트래픽을 제외하고 Google 2,100회, ORS 1,100회, TAGO 100회를 절약해야 한다. 실제 TAGO는 경유 조회와 자동 갱신이 추가된다. 현 단계는 한도 유지가 적절하다. 먼저 정적 정류장 색인, 진행 요청 공유, 검증된 운행편 우선 검색, 선택한 후보의 누락 보행만 조회하는 방식으로 줄인다. 그래도 단일 공급자 1회/검색이 필요하면 무료 잔여량과 기존 서비스 수요가 충분할 때만 해당 공급자의 31일 한도 3,100 이상과 사용자 합산 한도를 별도 승인 대상으로 검토한다. 한도·결제·배포 설정을 바꾸지 않았다.
