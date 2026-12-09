# MUSUBU — 논산 QR 관광 데모

공개 주소: https://musubu-afk.github.io/

QR → 일본어 이야기 감상 → 카테고리 → 업체 상세 → 익명 후기 저장 → 데모 바우처.

## 구성
- `index.html`: 기존 녹색 화면·내장 일본어 MP3·QR 링크·바우처, 접근성 있는 상세 dialog.
- `app.js`, `shops.css`: 모바일 Bottom Sheet / PC 중앙 패널, 리뷰·실시간 처리.
- `shops.js`: 카테고리별 2곳, 총 6개 가상 업체. 실제 API가 아닌 발표용 데이터.
- `demo-shop.html`: 공식 사이트 버튼으로 새 탭에 열리는 가상 소개 페이지. 실제 업체가 아님을 표시.
- `vendor/supabase.js`: Supabase JS 2.117.2 고정 버전, 외부 CDN 없이 제공.
- `database/schema.sql`, `database/seed.sql`: 적용한 DB 구조 및 가상 업체 데이터 기록.
- `qr.html`: 기존 QR 유지. GitHub Pages 배포 workflow 유지.

## Supabase
서울 리전 Free 프로젝트: `fzynbjgkictmlmuxfldl`.
프런트엔드는 publishable key만 사용. 관리자 키를 사용하지 않음.

- `shops`: shop_id, name, category, image_url, address, business_hours, phone, products, external_url, map_url, description, is_demo.
- `reviews`: id(UUID), shop_id(FK), rating(1–5), review_text(공백 제외 최소 2자·최대 500자), created_at(DB 시각), request_id(중복 요청 방지 UUID).
- 두 테이블 RLS 활성화. anon은 SELECT, reviews의 shop_id/rating/review_text/request_id만 INSERT 가능. UPDATE/DELETE 불가. 업체 INSERT 불가. id/created_at 임의 지정 불가.
- `shop_review_stats()`는 SECURITY INVOKER로 전체 후기 개수·평균 계산. anon에만 실행 권한 부여.
- reviews를 supabase_realtime publication에 추가. 선택한 업체의 INSERT만 구독, 닫으면 연결 해제. 구독 완료·재연결 시 DB를 다시 조회해 누락 보정.
- 화면에는 최신 후기 20개만 전송. 후기 본문은 textContent로 표시해 HTML 실행을 막음.
- DB 저장 결과의 실제 id가 확인된 뒤에만 바우처 활성화. 전송 실패·유효성 오류는 발급하지 않음.
- 바우처는 현재 페이지 세션의 발표용 UI 상태이며 실제 금전 가치, 본인 인증, 영구 사용 이력은 없음.

## 운영 범위
소규모 발표·테스트를 위한 Free 구성. 요금제 업그레이드/유료 서비스는 사용하지 않음. 무료 한도 초과 시 무제한 운영을 보장하지 않으며 프로젝트가 비활성 상태가 되면 발표 전 대시보드에서 확인이 필요함.
공개 익명 등록 특성상 악의적 대량 등록 방어는 별도 서비스 운영 단계에서 추가해야 함. 개인정보를 후기에 적지 않도록 안내함.
가상 주소·전화번호·가격이며 지도는 논산 지역 검색. 사진은 Unsplash 참고 이미지, 로드 실패 시 로컬 대체 이미지 표시.

## 재현
`npm ci --ignore-scripts` 다음 `npm run build:vendor`. 사이트는 별도 서버 없이 정적 파일로 동작.
DB SQL은 이미 적용되어 있으므로 기존 프로젝트에 중복 실행하지 않음. DB 설정을 바꾸면 SQL 기록과 클라이언트 데이터도 함께 관리.

## 한국어 / 日本語 (2026-09-30)

- 기본 한국어. 언어 우선순위는 유효한 `?lang=ko|ja` → `localStorage['musubu.language']` → `ko`입니다.
- `i18n.js`의 `translations.ko`, `translations.ja`에서 UI/오류/안내 문구를 관리합니다. `shopTranslations`는 기존 shop_id에 대응하는 일본어 설명과 메뉴명입니다. 상호명과 사용자 리뷰 원문은 변경하지 않습니다.
- 언어 변경은 페이지를 다시 불러오지 않습니다. `<html lang>` 및 `lang-ko/theme-ko`, `lang-ja/theme-ja` 클래스를 바꾸고 `musubu:languagechange` 이벤트로 동적 화면을 갱신합니다. 작성 중인 후기, 선택 별점, 활성 Realtime 채널과 발급 바우처는 유지됩니다.
- `themes.css`는 기존 한국어 녹색 테마를 유지하고 일본어에서 코랄/핑크/남색 테마를 적용합니다. 모바일 Bottom Sheet, 일본어 줄바꿈, 터치 버튼, reduced-motion 설정을 지원합니다.
- 동일한 기존 Supabase 프로젝트, reviews 테이블, shop_id 및 RLS를 사용합니다. 별도 DB나 유료 번역 API, 추가 서버는 없습니다.
- 일본어 발표 URL: https://musubu-afk.github.io/?lang=ja
- 한국어 발표 URL: https://musubu-afk.github.io/?lang=ko
- `qr.html`에서 두 언어 QR을 표시하고 SVG로 저장할 수 있습니다. QR 이미지는 로컬 자산이며 외부 QR API에 의존하지 않습니다.
- `audio.js`는 기존 페이지에 포함된 일본어 MP3를 그대로 재생하고 상태 문구를 번역합니다. 브라우저 기본 오디오 컨트롤의 언어는 브라우저/운영체제 설정을 따릅니다.

## 참여형 지도 · 2026-10-27

- `explore.js`, `explore.css`: Leaflet 지도, 미리보기, 기존 이야기 dialog, 좋아요, 지도 위치 선택과 추천 폼.
- `map-config.js`: 지도 타일 제공자와 지역 기본 설정. 지역 중심·범위는 `tour_regions`에서 갱신. 신규 지역은 지역 버튼/콘텐츠 준비도 함께 필요.
- Leaflet 1.9.4는 로컬 vendor 파일로 고정. OSM 표준 타일은 현지 지명을 사용하므로 일본은 일본어 지명, 한국은 한국어 지명을 표시. UI는 기존 i18n.js ko/ja 사전을 이용.
- Google Maps는 현재 사용하지 않으며 지도 API 키·결제 설정 불필요. OSM 서버 정책을 준수하고, 오프라인 저장/대량 선로딩 없이 브라우저 캐시를 사용. 소규모 데모용이며 SLA/무제한 트래픽을 보장하지 않음. 트래픽이 늘면 map-config.js의 타일 제공자와 저작권 표시를 교체.
- `tour_regions`: 지역명, 지도 중심, 확대 수준, 제출 허용 범위.
- `places`: 위치, 지역, 이름/유형/이유/팁/언어, 상태, 원래 이야기 연결, 번역, 향후 사진/음성/산책길 확장 필드. 기존 공식 이야기4곳 + 가상 추천4곳. 유후인은 오이타 근교 여행으로 명시.
- `place_likes`: 장소 + 익명 브라우저 UUID 복합 PK, DB 저장 시각. public에는 장소별 합계만 사용하며 visitor_id/author_id는 조회 권한을 주지 않음.
- 위 세 테이블 RLS 활성화. anon은 승인된 장소만 조회하고 허용된 필드만 INSERT. 2026-10-28부터 신규 등록 status는 기본 approved이며 브라우저에서 지정/수정/삭제 불가. 좋아요는 승인된 장소에만 INSERT 가능. 집계 함수는 security invoker.
- 익명 UUID는 localStorage에 보관, 같은 브라우저에서 장소당 1회. 인증된 본인 확인이 아니므로 저장소 초기화/다른 기기/의도적인 헤더 변경까지 막는 장치는 아님. 공개 운영에서는 인증·요청 제한을 추가할 것.
- 주민 추천 본문은 작성 원문을 그대로 textContent로 표시. 사용자 사진 업로드·관리자 웹 UI·신고·산책 경로 그리기는 2/3차 범위. 현재 사용자의 GPS를 수집하지 않음.
- 신규 장소는 즉시 공개합니다. 삭제 승인 방법은 아래 2026-10-28 운영 안내를 따릅니다. 변경 전 pending 데이터는 임의 승인하지 않고 보존했습니다.
- 기존 reviews/shops, 실시간 후기, 사진4개, MP3 8개는 변경하지 않음. 쿠폰은 기존 후기 저장 성공 조건을 사용하며 상점 위로 이동. 후쿠오카 상점·쿠폰은 기존대로 준비 중.
- 테이블 SQL은 이미 원격에 적용됨. `database/places.sql`과 `places-seed.sql`은 재현 기록이며 운영 DB에 중복 실행하지 않음.

## 화면 전환·즉시 공개·삭제 검토 (2026-10-28)

- `screens.js`: story / shops / review 중 선택한 화면만 표시. 뒤로/앞으로, 직접 링크, 지역 전환과 기존 voucher 링크 지원. 상단 메뉴는 스크롤 대신 화면 전환.
- 지도 클릭 → 임시 빨간 핀 표시 → 위치 확인 → ‘이 위치로 작성하기’ → 주소와 내용 작성 → 즉시 공개. 아직 제출하지 않은 핀은 DB에 저장하지 않습니다.
- `places.address`: 작성자가 입력한 주소를 저장하고 상세정보에 표시. 좌표는 지도 배치용으로만 사용. 주소 조회는 Geoapify로 연결되어 있습니다. 입력 주소의 정확성을 보증하거나 사용자 원문을 자동 번역하지 않습니다. 기존 주소 없는 장소에는 ‘주소 미등록’을 표시합니다.
- `place_deletion_requests`: place_id, reason, requester_id, status(pending/approved/rejected), created_at, reviewed_at. 익명은 요청 INSERT만 가능. 요청 목록/요청자 ID 조회와 승인 UPDATE 불가.
- `database/place-publishing.sql`은 적용된 변경 기록입니다. 기존 운영 DB에 다시 실행하지 마세요.

### 팀원 삭제 승인 방법

1. Supabase의 `fzynbjgkictmlmuxfldl` 프로젝트를 엽니다.
2. **Table Editor → public → place_deletion_requests**를 선택합니다.
3. `status = pending`으로 필터합니다. `place_id`로 places 테이블의 장소명·주소·내용을 대조하고 reason을 확인합니다.
4. 삭제에 동의하면 요청 행의 `status`를 **approved**로 변경하고 저장합니다.
5. DB 트리거가 해당 places.status를 rejected로 바꾸고 reviewed_at을 기록합니다. 다음 장소 조회부터 공개 지도에 표시되지 않습니다.
6. 삭제하지 않을 경우 요청의 status를 **rejected**로 변경합니다. 원래 장소는 그대로 공개됩니다.

영구 삭제가 아닌 공개 중단 방식이므로 원본/요청 이력이 남습니다. 실수 승인 시 팀 관리자가 places.status를 approved로 복구할 수 있습니다. 승인 요청 status만 되돌리는 것은 장소를 자동 복구하지 않습니다. 팀원에게 이 Supabase 프로젝트의 DB 수정 권한이 있어야 합니다. GitHub 협업 권한과 Supabase 권한은 별개입니다. 관리자 비밀키를 팀 메신저나 사이트 코드에 공유하지 마세요.

주소 자동 조회를 위한 공개 Edge Function은 자동 승인 검토에서 거절되어 배포하지 않았습니다. 관련 임시 DB 캐시/제한 테이블도 제거했습니다. 관리자 키는 프런트엔드에 포함되지 않습니다.


## 주소 자동 조회 (2026-10-28 후속 적용)
- `geocoding.js`: Geoapify 브라우저용 키로 직접 역지오코딩. Allowed origins를 MUSUBU 도메인으로 제한. 관리자 DB 권한은 사용하지 않음.
- 지도 이동/핀 변경만으로는 API 호출하지 않고, ‘이 위치로 작성하기’에서 호출. 같은 좌표·언어는 현재 페이지 메모리 캐시 재사용.
- 한국어/일본어 lang 적용. 10초 제한, 오류 시 수동 입력. 새 위치 선택/창 닫기/지역 변경 시 이전 요청 취소. 직접 입력한 값은 비동기 응답이 덮어쓰지 않음.
- 실제 API 검증: MUSUBU Origin HTTP200, 다른 Origin HTTP401. 공개 페이지에서 논산 한국어 및 후쿠오카 일본어 주소 자동 입력 확인. 주소는 가까운 도로/건물 기준일 수 있으므로 제출 전 확인·수정 필요.
- 기존 Supabase 스키마/리뷰/사진/음성 변경 없음. 기존 address 필드로 저장.

## 길찾기 개발 인수인계

### 프로젝트 구조와 운영

| 위치 | 역할 |
|---|---|
| `index.html`, `map-explorer.js`, `map-explorer.css` | GitHub Pages 정적 사이트와 기존 지도보기 카드. 길찾기 카드에서 `.m4-card` 계열 스타일을 재사용한다. |
| `routes/interface.js`, `routes/viewer.js`, `routes/routes.css` | 길찾기 입력과 경로 검색, PC 3단 패널과 모바일 하단 패널, 이동 단계 및 주차장. |
| `routes/map-provider.js`, `routes/route-map-style.js`, `routes/{naver-map,google-map,map}.js` | 지도 공급자 선택, 경로선과 장소 카드의 공통 규칙, 공급자별 지도 화면. |
| `routes/live-arrivals.js`, `routes/stops.js` | 활성 경로의 TAGO 도착정보 90초 자동 조회, 경유 정류장 펼치기와 위치 강조. |
| `visit/` | 공식 관광지 데이터, 주차장 안내, 운영시간·날씨·현지 당일 추천 방문시간. [방문정보 안내](visit/README.md) |
| `supabase/functions/travel-route/`, `supabase/migrations/` | 프로젝트 `musubu-tour-demo`에서 경로·교통 API 요청, 인증, 공급자별 호출 한도 관리. |

논산 자동차·도보는 네이버 지도를 우선 사용하고, 현재 경로 계산의 기본 공급자는 openrouteservice다. Google Routes 대중교통 결과는 Google 지도에 표시한다. 후쿠오카의 지도는 Google을 우선 사용한다. SDK 로딩과 허용된 대체 지도는 `routes/map-provider.js`와 뷰어에서 관리한다. 지도 SDK 및 데이터의 필수 출처는 화면에 표시한다.

Supabase 환경변수의 이름은 `ORS_API_KEY`, `GOOGLE_ROUTES_API_KEY`, `GOOGLE_MAPS_BROWSER_KEY`, `TAGO_API_KEY`다. 운영에 필요한 `SUPABASE_URL`과 `SUPABASE_SERVICE_ROLE_KEY`는 Edge 환경에서 사용한다. 네이버 브라우저 SDK는 `map-config.js`의 기존 공개 클라이언트 ID와 허용 도메인을 사용한다. 문서·로그·클라이언트에는 서버용 키 원문을 기록하지 않는다.

### 디자인 및 데이터 기준

- 선택 경로만 표시한다. 경로선은 `#7FBF90`, 윤곽선은 `#5FA674`다. 실선의 흰색 화살표는 진행 방향과 화면상의 간격을 따르며, 대중교통의 도보 구간은 점선으로 표시한다. 자동차와 도보 지도에는 중간 시간 라벨과 점을 추가하지 않는다.
- 장소 카드는 지도 왼쪽 아래에 하나만 연다. 사진의 원본과 사용조건을 확인하고, 주차장 사진이 없으면 P를 사용한다. 일반 승하차·경유 정류장은 실제 좌표를 강조한다. 장소 상세 링크를 열 때 현재 경로가 남아 있어야 한다. 논산역 사진의 저작자·라이선스·변경 정보는 장소 유형 옆 정보 아이콘에서 읽을 수 있다.
- 길찾기 지도는 확대 14 이상에서 승인된 지역 장소와 확인된 역·등록 주차장 중 화면 가까이에 있는 마커를 최대 12개 표시한다. 기존 출발·도착·정류장·주차 마커 주변은 제외한다. 등록 장소에는 MUSUBU 카드가 열리며 Google 기본 POI는 Google의 정보창을 사용한다. 네이버 지도상 일반 POI의 식별자는 지도 클릭 이벤트에서 제공되지 않는다. Geoapify는 기존 주소 및 주차장 검색에 사용한다.
- 대중교통 추천은 실제 이용 가능 시각과 최종 도착을 고려한다. 표시 이동시간은 대기를 제외한다. 다음 날 일정과 실제 차량 예측을 구분한다. TAGO 정류장 목록의 숫자는 승차 정류장을 제외하고 하차 정류장을 포함한다. 검증 전에는 정류장 목록으로 표시하며, 검증 후 확인된 순서를 쓴다.
- 탑정호 차량 목적지는 북문2주차장, 도보·대중교통 목적지는 출렁다리 북쪽 입구다. Google의 하차 후 보행 형상이 부족하면 ORS 도보를 별도 화면에서 확인한다. 두 여정의 거리·시간과 출처는 각각 표시한다.
- 경로 변경 시 이전 마커·카드·요청을 정리한다. 논산·후쿠오카의 기존 지도 및 방문·주차·상세 기능과 한국어·일본어·영어를 유지한다.

### 확인된 운영 데이터와 후속 범위

- TAGO 419번 `TSB290000151`은 논산역에서 탑정호까지 승하차 포함 26곳, 승차 후 25번째에서 하차한다. 409번 `TSB290000134`는 논산역에서 신교1리까지 16곳, 승차 후 15번째에서 하차한다. 307번 `TSB290000072`는 Google과 TAGO의 승하차 순서 불일치가 남아 있다. 종점을 넘어 동일 차량이 운행한다는 근거가 확보되면 검토한다.
- TAGO 도착정보가 정상 응답해도 예측 목록은 비어 있을 수 있다. 실제 차량 예측이 있는 경우에만 남은 시간 또는 정류장 수를 표시한다. 운영 검증에는 노선·승차 정류장·현지 시각을 기록한다.
- 향후 후쿠오카 작업에는 일본 버스·철도 경유지, 실시간 도착정보, 자전거 경로 및 대여·반납 장소 검토가 포함된다. 공급자·노선 범위와 최신성, 표시 조건, 비용을 먼저 확인한다.

### 5단계 통합 최적화 (2026-12-08)

- 언어를 바꿔도 길찾기 결과를 유지한다. `visit/interface.js`가 바꾸기 직전 `mountRoutes`의 `snapshot()`(입력, 이동수단, 응답, 열린 화면, 펼친 단계)을 받아 새 언어로 다시 그린다. 경로 공급자는 다시 호출하지 않는다. 공급자가 준 역·노선 이름은 처음 검색한 언어로 남으며, 새 언어 결과가 필요하면 다시 검색한다.
- `routes/route-cache.js`: openrouteservice 자동차·도보·자전거 결과만 현재 페이지 메모리에 5분간 보관한다. 대중교통(Google, TAGO, NAVITIME)과 오류는 보관하지 않는다. 같은 조건의 진행 중 요청은 이동수단과 관계없이 한 번만 보낸다. 보관된 결과에는 ‘새로 검색’ 버튼을 표시한다. 저장소·DB에는 쓰지 않는다.
- ORS 단계는 `street`와 `instruction`을 함께 받아 화면 언어로 고른다. 두 필드가 없는 이전 응답은 `labelLang`으로 구분한다.
- 목적지 주변 주차장 검색 결과(`geocoding.js`)는 같은 페이지에서 10분간 다시 쓴다. 기기 위치의 주소 조회는 보관하지 않는다.

### 후쿠오카 지하철 길찾기 (2026-12-08, 6단계)

- 후쿠오카 대중교통은 브라우저에서 `routes/fukuoka-subway.js`가 공식 시간표로 계산한다. NAVITIME·Google을 부르지 않으며 `JP_TRANSIT_PROVIDER` 값과 무관하다. 추천 경로의 출발·도착 도보만 ORS로 확인한다(보통 2회, 역이 바뀌면 최대 4회, 같은 페이지 5분 재사용).
- `routes/data/fukuoka-subway.json`은 `tools/subway/build_fukuoka_subway.py`로 만든다. 입력: 福岡市交通局 시간표 Excel 2종(공항·하코자키선 2026-04-01, 나나쿠마선 2026-11-21 개정), BODIK 역 목록, 2026-04-01 공식 운임표 구간, 国土数値情報 N02-25 선로·역, 内閣府 공휴일 CSV. 원본 파일은 저장소에 넣지 않고 URL과 SHA-256을 JSON `sources`에 기록한다.
- 시간표가 바뀌면 새 파일로 스크립트를 다시 실행하고 `validFrom`과 `labels.js`의 `subwayTimetable` 문구, `?v=` 버전을 함께 바꾼다. 역 게시 시간표 PDF와의 대조 결과는 6단계 보고서에 있다.
- 범위: 空港線·箱崎線·七隈線만. 실시간 정보, JR·니시테츠·버스는 없다. 도보·환승·역 안 이동 시간은 추정치로 표시한다. 연말연시·오봉·공휴일 데이터 범위 밖 날짜는 경고를 낸다.
- 운임은 공식 운임표의 구간(1~6구) 금액만 쓴다. 天神↔天神南 도보 환승 경로는 만들지 않는다(별도 승차로 운임 합산 규칙).
- 출처 표시: 福岡市交通局, BODIK, 国土数値情報(加工). 화면 하단 출처 영역에 링크한다.

### 공항 연결버스·JR/니시테츠 안내 (2026-12-08, 7단계)

- 국제선 터미널(`lm-fukuoka-airport-international`, 지점은 국제선 1층 연결버스 승차장 쪽 출입문 A3)과 국내선 터미널을 따로 검색한다. 「후쿠오카공항·福岡空港·Fukuoka Airport」는 두 곳을 모두 보여 주고, 「국제선/国際線/international」은 국제선만 보여 준다.
- `routes/airport-shuttle.js`: 福岡空港 공식 「国内線・国際線連絡バス」 시간표(https://www.fukuoka-airport.jp/access/bus2.html, 2024-12-03 시행)의 6시·19~23시 발차 시각, 7~19시 5~6분 간격. 무료(0엔). 승차 약 10분과 국내선 터미널 안 이동 3분은 공식 수치가 없는 MUSUBU 추정치다. 경로 형상이 없으므로 지도에 선을 그리지 않고 승·하차 지점만 표시한다.
- `routes/subway-route.js`: 출발지나 도착지가 국제선 터미널(300 m 이내)이면 연결버스 + 국내선 터미널 출발/도착 지하철 경로를 만든다. 반대쪽이 국내선 터미널·福岡空港駅(400 m 이내)이면 연결버스만 쓴다. 시간표가 바뀌면 `DEPARTURES`와 `SHUTTLE_SOURCE.checked`, `labels.js`의 `shuttleBasis`, `?v=` 버전을 함께 바꾼다.
- `routes/rail-hint.js`, `routes/data/fukuoka-rail-stations.json`(`tools/rail/build_fukuoka_rail_stations.py`로 N02-25 역 데이터에서 생성): 출발지·도착지에서 직선 1 km 이내의 JR 규슈(재래선)·니시테츠 역을 안내만 한다. JR·니시테츠 시간표·운임은 이용 조건이 확인된 공개 데이터가 없어 계산하지 않는다. Google 지도 링크(출발·도착 좌표 전달)는 「JR·버스 포함」으로 표시한다.

### 시간·환승·역명 표시 (2026-12-09, 7.1단계)

- 대중교통 카드의 큰 숫자는 대기를 포함한 총 소요시간이다. `summary.js`의 `journeyTimes()`가 출발 시각(지하철 `leaveAt`, Google은 첫 승차 시각 − 앞 도보)과 도착 시각을 같은 기준으로 계산하고, 이동 + 대기 = 총(표시 분 단위)을 맞춘다. 시각을 알 수 없거나 합이 맞지 않으면(NAVITIME 평균 등) 기존처럼 이동시간만 표시하며 총 시간을 만들지 않는다.
- 국제선 출발 셔틀: 시각이 게시된 시간대(6시·19~23시)는 버스 출발 시각, 5~6분 간격 시간대는 검색 시각을 출발 기준으로 한다(최대 6분 대기 포함, 「늦어도 HH:MM 출발(추정)」으로 표시).
- 환승: `tripTransfers()`는 전체 여정의 차량 간 환승(셔틀 포함, 도보 제외)이며 정렬 「최소 환승」에도 쓴다. 엔진의 `transfers`(지하철 내 환승)는 바꾸지 않는다.
- 역·노선명: `routes/transit-names.js`. 한국어는 운영사가 공개한 한국어명만 사용(福岡市交通局 한국어 노선도, JR九州 한국어 博多역 페이지)하고 일본어를 괄호로 병기한다. 공개된 한국어명이 없는 역(예: 九産大前)은 일본어만 표시한다. 시간표 데이터 역 순서가 바뀌면 `SUBWAY_STATIONS`도 맞춘다(테스트가 확인).
- 지도 마커: `mapPins()`가 같은 지점(40 m 이내)의 연속 단계(예: 국제선 출발 + 셔틀 승차)를 한 마커로 합치고 대중교통에 단계 번호를 붙인다. 좌표는 바꾸지 않는다. 겹쳐서 배치할 수 없는 정류장 라벨은 숨기고 점은 남긴다.
- 경로가 1개면 정렬 탭을 표시하지 않는다. 거리를 모르는 경로가 있으면 「최단 거리」 정렬을 표시하지 않고 거리 자리에 「—」를 쓰지 않는다.
- JR·니시테츠 카드: 지하철 결과가 없을 때 가까운 역(직선 거리, 도보 거리 아님) + 현재 출발·도착 좌표의 Google 지도 버튼 + 공식 사이트를 하나의 카드로 보여 준다.

### 테스트와 배포

1. `node --test tests/*.test.mjs routes/*.test.mjs`로 자동 테스트를 실행한다.
2. 실제 브라우저에서 논산역 → 탑정호 자동차·도보·대중교통, 주차장 및 정류장 클릭, 지도 확대·축소, 패널과 상세보기 복귀를 확인한다. 후쿠오카에서도 Google 지도의 기존 동작을 확인한다. 검증 호출은 설정된 한도를 지키며 최소화한다.
3. 정적 CSS와 JS가 변경되면 관련 import 및 시작 파일의 버전을 함께 맞춘다. `main` 커밋 이후 GitHub Pages의 배포 완료와 공개 사이트에서 제공하는 최신 파일을 확인한다.
4. Edge 소스에 변경이 있는 경우에만 Supabase의 운영 `travel-route`와 로컬 코드를 비교해 배포한다. v19는 함수에서 요청 인증을 처리하며, 기존 호출 한도와 권한을 유지한다.
