# PHASE 07-A §9 — 장소 사진 관리 최종 승인 패키지 (보완판, 2026-12-15)

**상태: 미적용.** 운영 DB·RLS·Storage는 바꾸지 않았다. 프런트엔드(`place-photos.js`)는 운영에 배포되어 있으나 꺼져 있고 서버를 호출하지 않는다.

## 0. 결정된 운영 조건
운영자 = 사용자 본인의 기존 MUSUBU Google 계정 1개 · 장소당 8장 · 1인 하루 20장 · 사진당 1 MB · 게스트 불허 · Supabase 무료 Storage(1 GB) 안에서 운영(전체 800 MB 상한) · 유료 전환·결제 없음.

## 1. 보완 사항과 구현

| # | 요구 | 구현 (`PHASE07-PHOTOS.sql`) |
|---|---|---|
| 1 | 실제 Storage 객체 기준 용량, 등록 실패 파일 처리 | `place_photo_add`가 `storage.objects`의 실제 `metadata.size ≤ 1 MB`, `mimetype = image/jpeg`, 업로더 = 본인(`owner_id`)을 확인한 뒤에만 등록. 업로드 정책은 프로젝트 전체 사용량(`metadata.size` 합)이 800 MB를 넘지 않을 때만 허용. 등록되지 않은 업로드는 1시간 동안 장소 상한에, 24시간 동안 1인 하루 상한에 포함 → 실패 파일로 한도를 우회 불가. 운영자 목록 `admin_files_to_delete()`가 하루 지난 미등록 파일을 보여 주고 대시보드에서 삭제 |
| 2 | 동시 업로드 상한 | 장소 → 사용자 순서의 트랜잭션 잠금(`lock_place`, `lock_user`) 안에서 개수를 다시 센다. 모든 함수가 같은 순서(장소 먼저)라 교착 없음. 격리 환경에서 두 세션 동시 등록 시 장소 상한·하루 상한 모두 1건만 성공 |
| 3 | 스위치 off 시 모든 쓰기 중단 | add·remove·request·set_cover·**review·restore** RPC와 SQL Editor용 `admin_review`·`admin_restore` 모두 `photo_editing_off`로 거절. 예외는 소유자 전용 `admin_hide`(개인정보 등 긴급 숨김) 하나이며 사이트에서 호출 불가 |
| 4 | 복구 SQL이 이후 정상 변경을 덮어쓰지 않음 | `cover_writes`에 기능이 마지막으로 쓴 `image_url`을 기록. 철회는 현재 값이 그 값과 같을 때만 백업 값으로 되돌리고, 다르면 그대로 두고 `rollback_skipped`에 남김. 평상시 대표 사진 동기화도 같은 규칙(다른 곳에서 바뀐 값은 덮어쓰지 않고 `cover_conflict` 기록) |
| 5 | 운영자 관리 방법 | 아래 §4 SQL Editor 절차 |
| 6 | 삭제 사진 URL·보관 | 아래 §5 |

## 2. 권한 (서버 `auth.uid()` 기준)
- 조회: 누구나(승인·비예시 장소의 활성 사진). 추가: 로그인 회원, 게스트 불가.
- 삭제: 본인 사진 또는 운영자. 공식 사진은 운영자도 불가. 남의 사진: 사유 2–300자로 삭제 요청(중복 대기 불가) → 운영자 승인·거절.
- 대표 지정: 장소 작성자 또는 운영자(공식 장소 제외). 테이블 직접 접근 불가, Storage 수정·삭제 정책 없음.

## 3. 격리 환경 검증 — 72개 확인 통과, FAIL·ERROR 0 (`PHASE07-PHOTOS-isolated.sh`)
일회용 PostgreSQL 16, 운영 DB 미접속. 기존 52개 + 신규 20개:
- 1 MB 초과(실제 metadata)·비 JPEG·타인 업로드 객체 등록 거절, 미등록 업로드의 장소 상한 반영, 전체 용량 상한에서 업로드 거절, 운영자 목록에 미등록 파일 표시(하루 전에는 미표시)
- 스위치 off: 운영자 RPC 승인·복구 거절, SQL Editor 승인·복구 거절, 회원의 관리자 함수 호출 거절, 긴급 숨김만 동작
- 다른 곳에서 바뀐 `image_url`은 대표 변경 시 유지 + 기록, 철회 후에도 유지 + 목록화, 기능이 쓴 값은 모두 복구
- 동시성: 같은 장소 동시 등록 1건만 성공(장소 상한), 같은 사용자 두 장소 동시 등록 1건만 성공(하루 상한)

운영 Storage 사실 확인(읽기 전용, 2026-12-15): 모든 객체에 `metadata.size`·`mimetype` 존재, 전체 14개 4.08 MB, `place-photos` 공개·1 MB·JPEG, 캐시 `max-age=3600`, `storage.objects`는 `protect_delete` 트리거로 SQL 직접 삭제 차단.

## 4. 운영자 관리 방법 (Supabase SQL Editor)
| 작업 | SQL |
|---|---|
| 대기 요청 보기 | `select * from musubu_photos.admin_pending();` (장소명·사진 URL·사유·같은 사진 요청 수) |
| 승인 / 거절 | `select musubu_photos.admin_review('<request id>', true);` / `false` — 승인 시 같은 사진의 대기 요청이 모두 닫히고 사진이 숨겨짐 |
| 복구 | `select musubu_photos.admin_restore('<photo id>');` (파일이 남아 있고 장소 8장 미만일 때) |
| 긴급 숨김 | `select musubu_photos.admin_hide('<photo id>');` (스위치 off에서도 동작) |
| 지울 파일 목록 | `select * from musubu_photos.admin_files_to_delete();` |
| 파일 삭제 후 정리 | 대시보드 삭제 뒤 `select musubu_photos.admin_mark_purged();` |
| 사용량 | `select musubu_photos.admin_usage();` |

삭제된 사진 id는 `select id, place_id, url, delete_reason, deleted_at from musubu_photos.photos where deleted_at is not null order by deleted_at desc;`로 찾는다. 사이트에서 운영자 계정으로 로그인하면 수정 창의 X가 본인 사진처럼 바로 삭제로 동작한다(운영자 권한).

## 5. 삭제 사진의 공개 URL과 보관 정책
- 버킷이 **공개**이므로 숨김(소프트 삭제)된 사진은 사이트 목록·지도·상세에서 즉시 사라지지만, **URL을 이미 아는 사람은 파일이 삭제될 때까지 접근 가능**하다. 파일 이름은 추측 불가능한 UUID다.
- 파일 삭제는 SQL로 불가(`protect_delete`) → **대시보드 Storage → place-photos**에서 해당 경로를 선택해 삭제한다(Storage API를 거치므로 실제 파일 삭제). 삭제 후에도 CDN 캐시로 **최대 약 1시간** 보일 수 있다(`max-age=3600`).
- 보관 규칙(`admin_files_to_delete`가 이 기준으로 목록을 만든다):
  - 삭제 요청 승인·긴급 숨김(권리·개인정보): **당일 파일 삭제**
  - 본인이 지운 사진: **30일 보관**(복구 가능) 후 삭제
  - 미등록 업로드: **1일** 후 삭제
  - 파일이 삭제되면 `admin_mark_purged()`로 표시 → 더 이상 복구하지 않음. 기록(events)은 남는다.
- 기존 백필 사진(경로 없는 이전 업로드)은 목록에 나오지 않으며 자동 삭제되지 않는다.

## 6. 적용 절차 (승인 후, SQL Editor에서 순서대로)
1. `PHASE07-PHOTOS-backup.sql` — `places.image_url` 전체와 Storage 정책 복사.
2. `PHASE07-PHOTOS.sql` — 한 트랜잭션, 스위치 꺼진 채 생성.
3. 확인(읽기): `select musubu_photos.admin_usage();` → `enabled:false`, `active_photos` = 백필 수(조회 시점 9건 예상), `cover_conflicts: 0`. `select count(*) from public.places p join musubu_photos_backup.places_image_url b using(id) where p.image_url is distinct from b.image_url;` → 0.
4. 운영자 등록(사용자가 직접): `select id from auth.users where email = '<본인 Google 이메일>' and not is_anonymous;` → `insert into musubu_photos.moderators(user_id) values ('<그 id>');`
5. 서버 스위치: `update musubu_photos.settings set enabled = true;`
6. 사이트 플래그: `map-config.js`에 `placePhotoEditing: true` + 캐시 태그 → 별도 PR·배포 승인.
7. 실계정 검수: 본인 사진 추가·삭제, 다른 계정으로 삭제 요청 → `admin_pending`·승인·복구, 게스트 거절, 1 MB 초과 거절.

## 7. 중단·철회
- 즉시 중단: `update musubu_photos.settings set enabled = false;` — 업로드·모든 쓰기 RPC·운영자 승인·복구 중단, 조회와 긴급 숨김만 유지. 또는 사이트 플래그 제거.
- 완전 철회: `PHASE07-PHOTOS-rollback.sql` — 사진·요청·기록·cover_writes를 `musubu_photos_backup`으로 복사, 기능이 쓴 값만 `image_url` 복구, 새 스키마·함수·정책 삭제. 기존 Storage 정책·파일은 그대로. 확인: `select * from musubu_photos_backup.rollback_skipped;`
