# PHASE 05 → Astra 인수인계 (PR #83)

Claude는 PHASE 05 이후 `course/`를 수정하지 않는다. PR #82(PHASE 06)와 겹치는 파일은 `course/integration/main.js` 하나다.

## 1. 날씨 (`course/integration/main.js`, PR #81 대체)
- `askWeather(r)`: 지역별 페이지당 1회만 `visit/weather.js forecast()` 호출(`asked[r]`). 실패·429는 재요청하지 않고 `weatherBy[r]=null` → 「날씨 미확인」.
- 마운트 직후 **코스 폼 지역**(`planner.state.form.region`)만 조회한다. 홈페이지 지역 선조회·양 지역 선조회는 없다.
- 코스 화면 안 클릭(지역 칩) 뒤 `queueMicrotask(formWeather)`, `musubu:regionchange` 때도 같은 함수. `weather(date)` 안에서도 `askWeather(r)`를 한 번 더 부른다(캐시라 추가 호출 없음).
- PHASE 06에서 지역 선택 구조가 바뀌면 「선택 지역이 바뀌는 시점에 askWeather(새 지역)」만 유지하면 된다. 캐시 태그 `course/integration/main.js?v=p05a`.

## 2. 장소 필터 (`place-scope.js`, explore.js `load()`)
- `MUSUBU_PLACE_SCOPE.apply(rows)`: explore.js가 places를 받을 때 한 번 거친다. 따라서 `MUSUBU_EXPLORE.places`·`musubu:places-loaded`를 읽는 코스 후보·룰렛·산책·맞춤에는 이미 적용된다.
- 유후인 `15450b80-c5a8-404f-9a23-3fd57acedae0`(region fukuoka)은 id + region이 모두 맞을 때만 제외. DB 원본은 그대로.
- `showBanner(b)`: 축제 배너 `yufuin`(fukuoka)만 홈 배너에서 숨김(phase-three.js). `travel-banners.js` 데이터는 그대로.
- 코스에서 places를 직접 DB에서 다시 읽는다면 같은 `apply()`를 거쳐야 한다.

## 3. 다국어
- `place-scope.js local`: 공식 명칭이 확인된 5곳(大濠公園, 博多駅, 福岡城跡, ポケモンセンターフクオカ, スターバックス コーヒー 福岡大濠公園店)의 **비어 있는** `translations[lang].name`만 메모리에서 채움. 원문·기존 번역은 덮어쓰지 않는다. 이름 표시는 기존대로 `MUSUBU_EXPLORE.view(p)`.
- 미확인(원문 유지): 미마츠 커피 본점, 다치바나 기숙사, 이자카야 Enya, 주민 작성 본문. 번역 API 없음.
- '기타' 카테고리 라벨(`mapCategory_other`)에서 💡 제거(ko·ja·en).

## 4. 지도·위치
- `user-location.js`: `MUSUBU_USER_LOCATION.attach(leafletMap)` → `{start, stop, watching, following, last, on(fn)}`. 지도당 watch 1개, 파란 점(`.p5-user-dot`)+정확도 원, 사용자가 팬하면 따라가기 중지, `start()` 재호출 시 재중심, 지도 크기 0·탭 숨김·pagehide에 종료. 서버 전송·저장 없음. 코스 지도에서 현재 위치를 보이려면 이 모듈을 재사용할 수 있다(코스 Leaflet 지도에 attach).
- 길찾기 추적(`routes/location.js followMap`): 지도 위 상태 칩만, 남은 거리·시간은 `dlg`의 `musubu:follow-progress` 이벤트 `{meters, minutes, off}`(null이면 숨김) → viewer 단계 패널.
- 카드·상세의 원형 마커와 `MUSUBU_MAP_PREVIEW.markerContent/routeCard`는 변경 없음.
- 이동수단 줄: 모든 폭에서 3칸 + 넷째 페이징(`routes/mobile-directions.css`, `routes/mode-strip.js`). 엔진 변경 없음.

## 5. 표시 규칙
- 카드·상세의 출처 배지(`.phase-origin`)는 CSS로 숨김(데이터 유지). 카테고리는 `.phase-category-chip`/`.p5-tag` → 초록 `#텍스트`.
- 데모 가맹점: 카드 하단 회색 `.p5-card-note` 「가상 가맹점」. 주민 추천 맛집은 가맹점·제휴로 표시하지 않는다.
- 사진 추가·삭제: `proposals/PHASE05-PHOTOS.md` 적용안만(발표 이후로 보류, 미적용).
