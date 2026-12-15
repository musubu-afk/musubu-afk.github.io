# PHASE 07-A → Astra 인수인계

Claude는 PHASE 07-A에서 `course/`를 수정하지 않았다. 코스가 읽는 계약은 그대로이며, 아래는 코스 쪽에서 알아 둘 변경이다.

## 1. 바뀌지 않은 것
- `visit/catalog.js`의 `sites`(공식 관광지 방문정보)와 `visitProfile(official)` 결과는 그대로다. 코스는 계속 `sites`만 읽으면 된다.
- `MUSUBU_EXPLORE.places`, `musubu:places-loaded`, `MUSUBU_MAP_PREVIEW.markerContent/routeCard`, `MUSUBU_ACCOUNT` 계약 변경 없음.
- DB·RLS·Storage·Edge v27 변경 없음. `course/integration/main.js?v=p06a` 태그도 그대로.

## 2. 새로 생긴 것 (읽기만 권장)
- `visit/catalog.js` `community`: 주민 등록 장소의 공식 운영시간·비용(출처·확인일 2026-12-15). `schedule.mode`에 `restricted`(기숙사·대학 건물), `unidentified`(지점 미확정), `varies`(역)가 새로 있다. **자동 일정 계산에 쓰려면 `confirm`·`fee` 누락을 미확인으로 처리**하는 기존 규칙을 그대로 적용하고, `restricted`·`unidentified`는 방문 가능 시간으로 쓰지 않는다. 카페·식당 `fee.kind`는 `order`(입장료 없음·주문 비용), 상점은 `purchase`, 역은 `varies`이며 금액이 아니다 — 0원으로 바꾸지 말 것.
- `place-scope.js` `MUSUBU_PLACE_SCOPE.basis(p,lang,key)`: 번역 이름·설명의 근거(`official`/`translation`/`transliteration`/null). 코스 화면에서 이름을 보일 때 `transliteration`이면 「발음 표기 · 공식 명칭 아님」을 붙이는 것을 권장.
- 오호리공원 주민 등록 항목은 `sameAs`로 공식 항목(`ceb3134d…`)의 방문정보·주차를 쓴다. 코스 후보 중복 제거에 활용 가능.

## 3. 사진 관리 (P2, 기본 꺼짐)
- `place-photos.js`, 이벤트 `musubu:wiki-open`(수정 창 열림), `musubu:place-photos`(사진 갱신 후 상세 재렌더).
- 기능이 켜지면 대표 사진 변경 시 서버가 `places.image_url`을 대표와 맞춘다. 코스·원형 마커는 지금처럼 `image_url`만 읽으면 되고, `musubu:places-loaded` 때 다시 읽으면 반영된다.
- RPC 이름: `place_photo_list/add/remove/request_removal/set_cover/review/requests/restore` — 코스에서 호출하지 말 것(편집 전용).

## 4. 캐시 태그
- 길찾기 모바일 릴리스 묶음과 홈 스크립트는 `p07b`. 코스 쪽이 같은 파일을 import하면 태그를 맞춘다.
