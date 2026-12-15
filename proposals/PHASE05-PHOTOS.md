# PHASE 05 §10 — 장소 사진 추가·삭제 적용안 (미적용 · 승인 대기)

상태: **설계안만 작성. DB·Storage·RLS·클라이언트 플래그 모두 변경하지 않았다.** 아래 SQL은 실행하지 않는다.

## 1. 현재 운영 구조 (2026-12-15 읽기 전용 확인)

| 항목 | 현재 값 |
|---|---|
| `place-photos` 버킷 | public, 파일당 1 MB, `image/jpeg`만 허용, 객체 9개 · 약 2.5 MB |
| Storage 정책 | INSERT: 첫 폴더가 `x-musubu-visitor` 헤더 값일 때만 · SELECT: 전체 공개 · **UPDATE/DELETE 정책 없음** |
| `places` | 사진은 `image_url` 한 칸. `author_id`(uuid) 있음 |
| 「장소 정보 수정」 | `community.js` → `place_edits` INSERT(이름·소개·팁·주소). 익명 위키 방식이며 **사진 필드와 소유자 확인이 없다** |

따라서 「여러 장 추가 · 삭제 · 대표 사진 지정 · 소유자/관리자만 편집」은 현재 권한으로 구현할 수 없다.
브라우저에서 작성자를 판단하는 방식은 CLAUDE.md 기준에 따라 쓰지 않는다(서버 `auth.uid()`로 검증).

## 2. 제안 구조

1. 새 테이블 `place_photos(id uuid pk, place_id uuid fk → places, path text unique, is_cover bool, sort int, created_by uuid default auth.uid(), created_at timestamptz default now(), deleted_at timestamptz)`.
2. RLS
   - SELECT: `deleted_at is null` 이고 해당 place가 approved.
   - INSERT/UPDATE: `auth.uid() = places.author_id` 또는 `public.place_photo_editors`(관리자 명단)에 있는 사용자. 게스트(익명 로그인)는 기존 계정 정책(`MUSUBU_ACCOUNT.policy()`)에 따른다.
   - DELETE 없음: 삭제는 `deleted_at` 기록(소프트 삭제)으로 이력 보존.
3. RPC (security definer, search_path 고정)
   - `set_place_cover(pid uuid, photo uuid)` — 한 장소에 대표 1장만. 성공 시 `places.image_url`을 그 경로의 공개 URL로 맞춘다(기존 화면 호환).
   - `remove_place_photo(photo uuid)` — 권한 확인 후 `deleted_at` 기록, 대표였으면 다음 사진으로 교체 또는 `image_url` 유지 여부 결정.
4. Storage
   - 경로 `places/{place_id}/{uuid}.jpg`. INSERT 정책은 위 편집 권한과 같은 조건으로 추가(기존 visitor 폴더 정책은 신규 등록용으로 유지).
   - 실제 객체 삭제는 하지 않거나(무료 용량 1 GB 대비 현재 2.5 MB), 관리자 정리 작업으로만 한다.
5. 무료 한도: 1장 ≤ 1 MB(기존 버킷 제한), 장소당 최대 8장, 클라이언트에서 긴 변 1600 px JPEG 재압축(기존 등록 사진 처리와 동일). Supabase Free Storage 1 GB 안에서 운영.

## 3. 클라이언트 (플래그 `MUSUBU_MAP_CONFIG.placePhotoEditing`, 기본 false)

- 「장소 정보 수정」 안 「사진」 탭: 목록(대표 배지) · 여러 장 추가(진행률, 형식/크기 오류) · 삭제 확인창 · 대표 지정.
- 저장 직전 서버 RPC 결과만 신뢰하고, 실패하면 화면 값을 바꾸지 않는다.
- 플래그가 꺼져 있으면 지금과 같이 사진 편집 UI를 보이지 않는다.

## 4. 승인 후 순서

1. 사용자 승인 → 별도 브랜치에서 SQL을 마이그레이션 파일로 작성 → `supabase db push` 사용 금지, 승인된 SQL만 개별 적용.
2. 테스트 계정 1개로 소유자/비소유자/게스트 권한 확인 → 결과 보고.
3. 플래그 활성화는 다시 별도 승인.

## 5. 철회

`place_photos`·RPC·신규 Storage 정책 삭제. `places.image_url`은 바꾸기 전 값을 `place_photos`에 남겨 두므로 복구할 수 있다.
