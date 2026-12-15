@README.md

# RELEASE 02-F 운영 인수인계

[운영 배포 성공](https://github.com/musubu-afk/musubu-afk.github.io/actions/runs/49457504019) · 2118d5bb5a227632249df2081cb8fbf3f7867003 · 자동 검사 333건, 정제 파일 267개. 여행 코스의 실제 연결과 공개는 별도 승인한다.

운영 교통 엔진은 travel-route v27이다. 기존 무료 호출 제한을 공유하며 ORS Directions 계정 예산은 일 2,000회, 분당 40회다. TAGO 지연 중에도 다른 경로는 유지하고 예측 0건으로 미운행을 확정하지 않는다. 논산 제외 시간표 546건은 사용하지 않는다.

운영에는 주민 추천 상업 장소도 places에 남는다. shops에는 status·좌표·작성자 열이 없고 공개 조회 18건 전부 데모다. 이 브랜치의 publications, approved_shop_directory, approvedShopDirectory, shopCategoryEditing과 officialVisitFeed는 전부 미승인 제안이다. 코스에서 이 구조나 실제 가맹점 존재를 전제하지 않는다. 지도에 추가된 승인 대상을 사용하려면 향후 musubu:shops-loaded 시점에도 재검사한다. 등록자 입력과 공식 자료를 분리하고 미확인 요금과 시간을 무료·종일로 대체하지 않는다.

## 출발지와 현재 위치

- E의 routes/interface.js는 기존 출발지 위치 버튼과 검색 패널에서 매번 gpsLookup 동의를 받고 navigator.geolocation.getCurrentPosition으로 요청한다. routes/location.js의 fix(position, now)로 정규화한 뒤 출발지에는 {kind:'gps',lat,lng,name}만 전달한다. 입력이 바뀌면 늦은 응답은 버린다. 한 번의 주소 조회와 경로 검색 시 좌표 전송은 기존 동의 및 한도를 따른다. 주소 확인 실패 시 GPS 이름을 사용한다.
- v27은 양 끝점의 지역 범위와 승인된 목적지 UUID를 요구한다. 현재 위치 출발지에는 임의 ID를 넣지 않는다. GPS 원점을 외부에 기록할 수 있는 FOSSGIS는 private_origin 후 별도 동의를 얻어야 한다. 코스 어댑터가 이 동의를 전달할 수 없으면 해당 공급자 호출을 보류한다.
- fix()는 {lat,lng,accuracy,at,heading} 또는 null을 반환한다. accuracy는 m, at은 Unix ms, heading은 움직이는 경우 기기가 제공한 북쪽 기준 각도다. 100m 초과와 15초 초과 표본은 제외한다. followMap({dlg,canvas,locate,route,mode,lang,draw,enabled})는 정리 함수 stop을 반환한다. draw(sample,follow)의 null 표본은 마커 제거다. 장치 좌표를 DB·분석 로그·코스 공유 링크에 넣지 않는다. 지도 SDK 및 타일의 일반 통신은 있을 수 있다.
- progress(route,mode).sample(fix)는 국소 계산만 한다. 1초 미만은 무시하고 비현실적인 점프를 제외한다. 실제 비대중교통 geometry의 최근접 구간까지 투영해서 남은 선 길이와 기존 소요시간 비례 추정치를 표시한다. 이탈 거리 기준은 70m와 오차 두 배 중 큰 값이며 12초 이상 이어지면 재검색을 제안한다. 화면 숨김·페이지 이동·닫기·편집·정지 시 추적을 끝낸다. 백그라운드 안내는 제공하지 않는다.
- 지하철 leg.checkpoints는 실제 운행 순서의 {lat,lng,scheduled} 배열이다. scheduled는 시간표상 Unix ms다. 환승역이 같더라도 열차 구간마다 사용자가 다시 탑승을 확인한다. GPS 오차 45m 이내, 역 반경 85m 이내에서 3초 이상 간격으로 연속 관측한 경우에만 현재 또는 바로 다음 역을 확인한다. 시간표와 GPS는 분리한다. 신호 중단 후 여러 역을 건너뛸 때는 더 엄격한 복구 규칙을 사용한다. 이는 차량 탑승·통과의 증명이 아니다. 버스 확장 시 검증된 정류장 순서와 방향을 별도 어댑터로 공급해야 한다.

## 장소와 카테고리

- window.MUSUBU_EXPLORE.places에서 status==='approved'이며 is_example이 아닌 해당 지역 장소를 읽는다. musubu:places-loaded 이벤트에서 후보를 ID로 다시 구성하고 선택 중인 항목의 상태와 카테고리를 재검사한다. 삭제·미승인 항목은 제외한다. 가맹점 shop_id는 관광지 UUID와 구분한다.
- 원본 category 열거형은 scenery, walk, photo, rest, local, other, meal, dessert, gift, stay다. 표시는 mapCategory_ 접두사의 기존 번역과 MUSUBU_DISCOVERY.group(p)를 사용한다. 검색에는 원본과 번역된 카테고리를 모두 쓴다. 자동 추천은 선택값에 우선하지 않는다.
- F의 category_manual은 별도 SQL 승인 후 편집된 항목에서만 true다. 현재 운영에는 해당 열과 RPC가 없다. 편집 기능은 MUSUBU_MAP_CONFIG.categoryEditing이 true인 경우만 활성화한다. 사용자 등록 장소 작성자는 서버의 auth.uid()로 검증하고 공식 장소는 별도 편집자 권한을 검사한다. 브라우저에서 작성자를 판단하거나 기존 데이터를 일괄 갱신하지 않는다.

## 여행 코스 시간과 경로

- A–D의 routes/course-service.js에서 편집 세션마다 createCourseRoutes({account:window.MUSUBU_ACCOUNT,maxCalls:6}) 한 개를 만든다. search, get, provider, stats, remaining을 공유한다. 실제 Edge 호출은 역 접근 보행까지 예산에 포함한다. 위치 감지 콜백에서 재검색하지 않는다.
- 요청의 region, mode, lang, origin, destination, departAt, arriveBy, avoidTolls와 취소용 signal을 전달한다. origin은 위도·경도, destination은 실제 승인 장소의 id 또는 placeId와 좌표다. 시각은 오프셋을 포함한다. departAt:null은 앞 구간 시간 미확정이다. 대중교통 provider는 출발시각이 필요하다.
- routes/course-timing.js의 courseTiming과 어댑터가 제공하는 available, 대기·도보·환승, fare, source, serviceDate, validUntil, requiresRequery 및 실패 사유를 보존한다. 미검증 시간·운임을 0으로 채우지 않는다. JR·니시테츠는 공식 안내만 연결한다. 논산 전 정류장 현행 정차시각 확보는 0/132다.
- 길찾기 내부 route.geometry는 검증된 경우 [경도,위도] 배열이다. 코스용 provider는 전체 geometry를 제공하지 않는다. 표시 권리와 구간 데이터가 없는 노선을 직선으로 그리지 않는다. 날씨는 기존 forecast({latitude,longitude,timezone})의 현지 시각을 따른다.

## 이번 변경의 연동 조건

- E의 탑승·위치 UI는 운영 중이다. F에서 등록 출처인 resident를 장소 유형으로 사용하지 않는다. 분류는 category에서 읽는다.
- 탑승과 이동 표시는 routes/boarding.js의 ride와 boardingPanel이 관리한다. 검색한 열차의 기존 ETA는 실제 탑승 근거가 아니다. 현재 노선·역 순서·방향과 탑승 시각 전후 90초 안에 후보가 하나일 때만 시각을 추정한다. 역별 상태는 동일 경로 객체의 mapProgress를 사용한다. 타이머, 지하 통신 단절 또는 경로 검색 시각으로 통과를 확정하지 않는다. 실제 운행 지연과 플랫폼은 확정할 수 없다.
- 지도 표시는 MUSUBU_MAP_PREVIEW.markerContent와 routeCard를 공유한다. 경로 미리보기의 자세히 보기는 별도 탭으로 연다. 경로 변경은 길찾기 선택 시에만 한다. 가맹점은 shop_id를 외부 길찾기에 사용하고 승인 관광지 UUID로 위장하지 않는다. Google Routes 콘텐츠는 Google 지도에서만 표시한다.
- 등록 후보는 visit/registration.js의 matchVisit를 사용한다. 지역과 이름을 정규화해 대조하고 주소가 있으면 일치 및 60m 이내, 비어 있으면 20m 이내의 유일 후보만 허용한다. 운영시간·요금·주차는 해당 시설과 범위를 같이 표시한다. 제출자 제공 visit_details는 공식 visitProfile과 분리하며 자동 일정 계산에 사용하지 않는다. visitInfoEnabled 기본값은 꺼짐이다.
- places는 등록자 및 승인된 공식 편집자, shops는 작성자 열이 없어 비게스트 편집자 명단만 허용하는 제안이다. edit_place_category와 edit_shop_category에 pid, expected, replacement를 넘긴다. replacement가 null이면 확인만 한다. 예상값 불일치 또는 권한 거부 시 로컬 값도 변경하지 않는다. category_manual은 편집된 places에만 붙는다. 상태가 승인된 실제 가맹점 데이터와 조직의 권한 운영 정책을 별도 확인한다.
- 후기 번역은 현재 화면 언어와 본문 버전 기준으로 메모리에서만 유지한다. 계정 연결은 OAuth 전후 동일 UID를 요구한다. 계정 충돌 시 프로필·즐겨찾기·바우처를 옮기지 않는다. 코스 저장 권한은 현재 서버에서 확인한 사용자 ID로 다시 검사한다.

## 최종 후보 변경

승인된 #77과 병합 후 main의 파일 트리는 adeef952eb795b392b467b3134147ab5b5a3eb21로 동일하다. course/와 #72는 수정하지 않았다.

- ride.state.arrived는 목적지 도착, exited는 직접 하차 확인이다. 환승 및 후속 도보는 exited 이후 안내한다. 신호 중단 후 건너뛴 역은 25m 이내 정확도, 같은 역 근처 6초 이상 3회 이상, 이동시간과 속도 검사 후 진행한다. 부정확하면 직접 현재 역을 확인한다. GPS와 추정 시각으로 하차를 처리하지 않는다.
- 실제 405번 TAGO에서 no_arrivals를 관측했다. 이를 결행이나 목적지 시간으로 변환하지 않는다. 지연 응답은 출발·환승 가능성을 다시 계산하고 원본을 저장하지 않는다.
- visit/catalog.js의 visitProfile에서 schedule.mode와 rules, closedWeekdays, fee.amount와 currency, scope와 extras를 함께 확인한다. confirm 또는 fee 누락은 미확인이다. 신규 장소의 visit_details는 공식 프로필보다 우선하지 않는다. 날씨 실패 시 시간표를 변경하지 않는다.

## 호출 예산과 지도

편집 세션 maxCalls 6을 공유하고 지도 이동·GPS 표본·언어 변경으로 재호출하지 않는다. 기존 서버 분당 / 24시간 / 31일 제한은 Google 20 / 100 / 1000, ORS 24 / 200 / 2000, TAGO 20 / 300 / 3000, 지오코딩 5 / 60 / 600, NAVITIME 8 / 32 / 400이다. 지도 SDK 로드는 별도다. v27은 api.heigit.org/openrouteservice/v2/directions/ 사용 중이다. 공급자 잔여량으로 서버 제한을 높이지 않는다. 실패·한도 도달 시 미지원과 정보 미확인을 명시한다.

## 배포 단계와 권한

F의 categoryEditing 및 visitInfoEnabled는 기본 비활성이다. [DB 적용과 철회 계획](proposals/PLAN.md)을 따르고 승인 전에는 신규 열이나 RPC에 의존하지 않는다. 실계정 OAuth 충돌 검수 전 프로필·보상·후기·장소 소유권을 자동 연결하지 않는다. 편집 시점의 승인 목록과 저장 시점의 소유자·공개 상태를 재확인한다. Google Cloud 무료 체험 종료 예정일 2027-03-04 이전에 장기 운영 여부를 검토한다.

## 코스 구현 시 확인할 반환값

- routes/course-timing.js의 courseTiming(route,q,{now,cache,serviceVerified,arrivalVerified})에서 불확실성을 유지한다. routes/course-service.js의 courseLeg(timing)은 status, available, mode, leaveAt, departAt, boardAt, arriveAt, totalMinutes, moveMinutes, walkMinutes, waitMinutes, transferMinutes, transfers, distanceMetres, fare, source, queriedAt, running, refresh, reason과 원래 timing을 반환한다. verified와 estimated만 available이다. needs_refresh, not_running, unknown을 구분하고 null은 0으로 바꾸지 않는다. 시간 미확정이면 후속 교통편을 확정하지 않는다.
- 지도는 원형 사진 마커 MUSUBU_MAP_PREVIEW.markerContent(p,small,on)와 routeCard(p,href,dismiss)를 재사용한다. 출처 resident는 유형이 아니다. 관광지 및 주민 추천 상업 장소은 places.id, 별도 가맹점은 shops.shop_id를 사용한다. 실제 승인 상태가 누락된 임의 가맹점은 코스 후보에서 제외한다. 현재 shops.js 18건은 데모다.
- 기존 account-auth.js의 MUSUBU_ACCOUNT.policy(), ensure(), google(mode,rewardId,expectedId)를 따른다. 인증은 사용자가 계정 패널에서 직접 시작한다. 자동 로그인·계정 이동이나 코스 조회만으로 게스트 계정을 만들지 않는다. 후기 UI는 MUSUBU_REVIEW_CARDS.list(host,rows,kind,scope)와 기존 사진 갤러리를 사용한다. 번역문을 review_text에 저장하거나 일정의 공식 사실로 사용하지 않는다.
- 공식 프로필, 등록자 제공 정보, 시간표 추정, GPS 관측, 사용자 하차 확인을 서로 대체하지 않는다. DB 권한과 제출 정보 의존성은 [별도 승인 자료](proposals/PLAN.md)를 따른다.

## PR #78 보안 검토 후 통합 조건

운영 기준은 계속 RELEASE 02-F다. #78의 최초 SQL 일괄 설치안은 보류했다. [단계별 적용안](proposals/PLAN.md)의 A~E는 검증 후보이며 운영 인터페이스로 확정되지 않았다. categoryEditing, approvedShopDirectory, shopCategoryEditing, visitInfoEnabled, officialVisitFeed는 모두 꺼져 있다.

- 승인된 places.id를 musubu:places-loaded 때 갱신한다. 주민 추천 상업 장소는 제휴·바우처 대상이 아니다. is_example·is_demo·is_test와 미승인 장소를 추천 및 일정에서 제외한다. 공개 가능한 실제 제휴 목록이 비어 있으면 빈 상태를 유지한다. 데모 대체 금지.
- 향후 명단 승인 후에만 musubu:shops-loaded에서 directory가 true인 비데모 shop_id를 별도로 취급한다. 이름·주소·좌표·분류만 사용하며 임의의 연락처·운영시간·상품 정보는 추가하지 않는다. 서버의 장소 UUID 검증을 가맹점 ID로 대체하지 않는다. 기존 경로·날씨·GPS·방문정보 계약과 호출 예산은 위와 같다.
- 분류 편집 시 expected와 revision을 함께 보내는 변경은 공통 편집기에서만 담당한다. 코스는 읽기만 수행한다. 추후 독립 개발 완료 후 최신 운영 main에서 인터페이스 검증, 별도 통합 승인과 배포 승인을 거친다.
