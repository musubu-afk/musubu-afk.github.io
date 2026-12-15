# PHASE 07-A §9 — 장소 사진 추가·삭제 승인 패키지

**상태: 미적용.** 운영 DB·RLS·Storage 정책은 바꾸지 않았다. 아래 SQL은 사용자 승인 후 Supabase SQL Editor에서 순서대로 실행한다. `supabase db push`는 쓰지 않는다.

## 1. 무엇이 바뀌나

| 구분 | 내용 | 기존 영향 |
|---|---|---|
| 스키마 `musubu_photos` (비공개) | `settings`(서버 스위치 `enabled=false`, 장소당 8장, 1인 일 20장), `moderators`, `photos`, `removal_requests`, `events` | 없음. 기존 테이블·정책 변경 없음 |
| RLS | 새 테이블 5개 모두 RLS on, 정책·권한 0개. 함수로만 접근 | — |
| 공개 RPC (SECURITY DEFINER, `search_path=''`) | `place_photo_list`, `_add`, `_remove`, `_request_removal`, `_set_cover`, 운영자 전용 `_review`, `_requests`, `_restore` | 새 함수만 추가 |
| Storage | INSERT 정책 1개 `musubu_place_photo_member_insert`: 로그인 회원(게스트 제외)만 `places/{승인 장소}/{본인 uid}/{uuid}.jpg`에 올림. 버킷 설정(공개·1 MB·JPEG)은 그대로 | 기존 `musubu_place_photo_insert`·읽기 정책 유지. **UPDATE·DELETE 정책은 추가하지 않음** |
| `places.image_url` | 대표 사진이 바뀔 때만 `sync_cover()`가 맞춘다. 목록·지도·홈·코스는 계속 `image_url`을 읽는다 | 백필은 현재 값을 그대로 대표로 등록(값 변화 없음) |
| 백필 | 버킷에 있는 현재 `image_url`을 대표 사진 행으로 등록. 공식 장소는 `is_protected`. 작성자는 실제 auth 사용자일 때만 연결 | 이력·복구 가능 |

## 2. 권한 규칙 (모두 서버에서 `auth.uid()`로 판단)

- 조회: 누구나, 승인된 비예시 장소의 활성 사진만.
- 추가: 로그인 회원(익명 게스트 불가), 스위치 on, 장소당 상한·일일 상한 이내. Storage 객체가 실제로 있어야 행을 만든다.
- 삭제(X): 본인이 올린 사진 또는 운영자. 공식 사진은 운영자도 삭제 불가.
- 삭제 요청: 다른 사람의 사진. 사유 2–300자, 같은 사진 중복 대기 요청 불가. 운영자가 승인하면 삭제(소프트), 거절하면 유지.
- 대표 지정: 장소 작성자 또는 운영자. 공식 장소 대표는 이 기능으로 바꾸지 않는다.
- 삭제는 `deleted_at`을 남기는 소프트 삭제다. Storage 파일은 지우지 않는다(이력·복구). 운영자 `place_photo_restore`로 되돌린다.
- 대표를 지우면 다음 사진이 대표가 되고 `image_url`이 따라간다. 이전 값은 `events`에 남는다.

## 3. 프런트엔드 (`place-photos.js`, 이미 배포 가능·기본 꺼짐)

- 켜는 조건 두 가지가 모두 필요: `map-config.js`의 `placePhotoEditing: true` **그리고** DB `musubu_photos.settings.enabled = true`. 둘 중 하나라도 꺼지면 수정 창에 현재 사진만 읽기 전용으로 보이고 「아직 열리지 않았어요」를 표시한다. 현재 운영은 둘 다 꺼짐이며 RPC를 호출하지 않는다.
- 수정 창 맨 위 「등록 사진」: 썸네일 + X(서버가 허용한 동작에 따라 삭제 또는 삭제 요청·사유 입력), 되돌리기, 대표 배지·「대표로」, 「공식 사진」 잠금, 사진 추가(여러 장, 미리보기, JPEG 재인코딩 긴 변 1600 px·1 MB 이하), 「사진 변경 저장」·「변경 취소」, 진행률, 성공·일부 실패·실패·로그인 필요 안내(ko/ja/en).
- 저장 순서: 삭제 → 삭제 요청 → 업로드(+`place_photo_add`) → 대표 지정. 각 단계 실패는 따로 기록하고, 저장 뒤 항상 서버 목록을 다시 읽는다. 서버가 거절한 삭제는 화면에서 지워지지 않는다. 업로드 실패 시 기존 사진은 그대로다.
- 저장 성공 후 `MUSUBU_EXPLORE.load()`로 목록·지도·홈을 갱신하고 `musubu:place-photos`로 열린 상세를 다시 그린다. 상세 갤러리는 활성 사진 전체(대표 먼저)를 보인다.
- 후기 사진(`review-photos.js`, `reviews` 경로)은 별개이며 건드리지 않는다.

## 4. 적용 순서 (승인 후)

1. `proposals/PHASE07-PHOTOS-backup.sql` — `musubu_photos_backup`에 `places(id,image_url)`와 `storage.objects` 정책 정의 복사.
2. `proposals/PHASE07-PHOTOS.sql` — 한 트랜잭션. 스위치는 꺼진 채 생성된다.
3. 확인(읽기만):
   - `select public.place_photo_list('<승인 장소 id>')` → `enabled:false`, 사진 목록 확인.
   - `select count(*) from musubu_photos.photos` = 버킷 `image_url` 백필 수(2026-12-15 조회 기준 주민 승인 장소 9건).
   - `places.image_url` 변화 0건(backup과 비교).
4. 운영자 등록: `insert into musubu_photos.moderators(user_id) values ('<운영자 auth uid>')` — 팀이 정한 실제 Google 로그인 계정만.
5. 서버 스위치: `update musubu_photos.settings set enabled=true;`
6. 프런트 플래그: `map-config.js`에 `placePhotoEditing: true` 추가, 캐시 태그 갱신, 별도 PR·배포 승인.
7. 실제 계정으로 검수: 본인 사진 추가·삭제, 다른 계정 사진 삭제 요청, 운영자 승인·복구, 게스트 계정 거절.

## 5. 끄기·되돌리기

- 즉시 끄기: `update musubu_photos.settings set enabled=false;` (업로드 정책·모든 쓰기 RPC가 막힌다. 조회는 유지.) 또는 프런트 플래그 제거.
- 완전 철회: `proposals/PHASE07-PHOTOS-rollback.sql` — 사진·요청·이력을 `musubu_photos_backup`으로 복사, 바뀐 `image_url`만 백업 값으로 복구, 새 정책·함수·스키마 삭제. 기존 Storage 정책은 그대로.

## 6. 격리 환경 검증 (`proposals/PHASE07-PHOTOS-isolated.sh`)

일회용 PostgreSQL 16 클러스터에 `auth.uid()`·`storage.objects`(RLS·기존 정책 재현)·장소 6건·사용자 4명(게스트/작성자/회원/운영자)을 만들고 백업 → 적용 → 시나리오 → 철회를 실행한다. **52개 확인 모두 통과, FAIL·ERROR 0** (2026-12-15). 주요 항목:

- 스위치 off: 업로드·삭제·대표 지정 모두 거절, 회원이 테이블 직접 조회 불가.
- 게스트: 업로드·추가 불가. 다른 사용자 폴더·예시 장소 업로드 불가. 업로드 객체 없이 행 추가 불가.
- 다른 사람 사진 삭제 거절 → 요청만 가능, 1자 사유·중복 요청 거절.
- 대표 삭제 시 다음 사진 승격, `image_url` 동기화, 운영자 복구로 원래 대표 회복.
- 공식 사진은 운영자도 삭제 불가. 회원의 Storage delete/update는 효과 없음.
- 장소당 상한 초과 업로드 거절, 이력 기록.
- 철회 후 `image_url` 전부 복구, 스키마·새 정책 제거, 기존 정책 유지, 이력 백업 유지.

실행: `sudo bash proposals/PHASE07-PHOTOS-isolated.sh` (PostgreSQL 16 필요, 운영 DB에 접속하지 않음).

## 7. 승인 시 결정할 것

1. 운영자 계정 목록(누가 삭제 요청을 검토하나).
2. 장소당 8장·1인 일 20장 상한 유지 여부.
3. 게스트(익명 로그인) 업로드 불허 유지 여부 — 현재 안은 불허.
4. 기존 정책 `musubu_place_photo_insert`(신규 장소 등록 때 쓰는 방문자 폴더 업로드)는 그대로 둔다. 정리하려면 별도 승인.
5. 무료 한도: Supabase Free Storage 1 GB 안에서 운영. 사진 1장 ≤ 1 MB, 상한으로 증가를 제한한다. 유료 플랜·외부 저장소는 쓰지 않는다.
