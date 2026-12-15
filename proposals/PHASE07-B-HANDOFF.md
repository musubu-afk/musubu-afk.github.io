# MUSUBU PHASE 07-B 여행 코스

## 최종 통합 (2026-12-16, 캐시 태그 p07f) — 이 항목이 아래 기록보다 우선

- 디자인 승인 완료. main bf13181(PR #88 사진 편집 활성화, PR #89 장소 유형)까지 병합했다.
- 홈 테마: 「맛집과 카페」와 「카페」 중복을 없앴다. 등록 장소가 있고 앞 카드와 겹치지 않는 테마만 자연 → 맛집과 카페 → 역사와 문화 → 쇼핑 → 사진 순으로 보인다. 등록 장소가 1곳뿐인 테마는 자연 명소를 함께 추천한다.
- `course/data/supplement.js`: 후쿠오카 성터 = 역사, 포켓몬센터·하카타역 = 쇼핑(자연 아님). DB 값은 바꾸지 않는다.
- 추천 결과·편집: 요약에 이미 있는 지역·날짜·이동수단, 반복되던 머무는 시간 기준, 하루 시간대, 장소 추가 버튼 중복을 정리했다. 머무는 시간 기준과 실내·야외는 장소를 펼치면 보인다.
- `course/art/*.webp` 6개를 `.github/release/runtime.txt`에 등록하고 코스 모듈 태그를 p07f로 통일했다.
- DB·RLS·Auth·Storage·Edge 변경 없음. `p04b-check.mjs`는 이전 메뉴 디자인 기준이라 이번 개편 전부터 실패한다.

`codex/course-phase07b` 현재 반영 main 17ac94bade0086573645c1638d025426c117dd57. Claude의 claude/phase07a-home PR #84는 기준에 이미 병합됨. PR #53 및 Claude 브랜치 수정 금지. 운영 병합·배포·DB/RLS/Storage/Auth/Edge/플래그 변경 승인 없음. 공개 코스 공급자 미연결. 계정과 별개로 기기 로컬 일정 유지.

## PHASE 07-B 여행 코스 디자인 검수

- ZIP 5장 기준으로 홈과 4개 메뉴를 재구성했습니다. 3D로 렌더링한 무무의 손 흔들기·눈 깜빡임, 지역 배경, 메뉴 그림을 course/art 안에 두었습니다.
- 조건 선택 → 실제 계산 중 → 일정표, 카테고리 → 회전 → 결과, 내 일정 목록 → 상세 → 수정, 사용자 추천 목록 → 상세 → 복사 확인으로 분리했습니다.
- 사용자 추천은 공개 데이터가 없는 상태입니다. 외부 게시·동기화·후기 기능을 추가하지 않았습니다. 지도와 저장은 기존 모듈을 사용합니다.

## 검증

- 공통 360건, 코스 138건, 호스트 연동 7건, 브라우저 228건 통과
- Chromium 에뮬레이션 6개 폭 × 3언어 × 2지역, 320·1280px 일반 모션 연속 회전 및 당첨 위치 확인. 실기기는 미검수
- 공개 추천 상세·복사는 로컬 생성 일정으로만 검증했습니다. 경로 API를 차단했고 날씨는 429로 모의했습니다.

## 통합 보류

- main 17ac94b까지 반영했습니다. Claude 브랜치·공통 코드·운영 데이터 변경 없음
- 배포 허용 목록 변경은 별도 통합 시점까지 보류했습니다. 따라서 verify 정제 단계에서 신규 WebP 누락으로 실패합니다. 임시 목록을 사용한 별도 검증에서 기존 300개와 6개 추가 파일로 stage.py 및 archive.py 통과
- 최종 통합 시 6개 경로 허용, 캐시 태그 갱신과 재검증 필요. 디자인 승인 전 Draft 유지, main 병합 및 배포 금지

### 다음 작업

디자인 구현 커밋은 00dd83a17c3f8355b248fb8c859c16771118db40. GitHub verify의 첫 누락은 course/art/mumu.webp. 통합 승인 후 git ls-files 'course/art/*.webp'로 나오는 6개 경로를 .github/release/runtime.txt에 정렬해 추가하고 공통 진입점과 변경 모듈의 태그를 함께 확인한다. 기존 검사 스크립트는 바꾸지 않는다. 실제 스마트폰에서 배너·회전·드래그와 계정 창, 현지 GPS·길찾기, 이전 일정 복원을 확인한다.

## 진행 기록 (아래 최신 항목 우선)

- 초기 점검 완료. 승인 시안의 무무와 4개 카드 → 한 화면 추천 → 돌림판 → 편집기 및 공유 → 검증 순으로 작업. 후기 제외. 공통 index.html은 #84 변경과 겹치므로 캐시 변경 보류. 최종 통합 시 course/integration/main.js?v=p06a만 p07b로 변경할 것.
- 실행은 저장소 루트에서 python3 -m http.server 8770 --bind 127.0.0.1 후 /course/ 또는 /?view=course. node --test course/tests/*.test.mjs 및 node course/tests/integration-main.mjs, CHROMIUM=/usr/bin/chromium node course/tests/p06-check.mjs. 아직 미검증. 전체 변경 파일은 git diff --name-only origin/main...HEAD 참조.
- 신규 무무 SVG 모듈 course/mumu.js를 .github/release/runtime.txt에 추가하는 독립 패치. #84 변경 목록과 겹치지 않음. 패키징 검증 예정.
- b8e09be554343bbdc0bd383c79cb165a02a2019e 이후 메인·프로필·테마·미리보기 및 3언어 문구 적용. course/{features-ui,interface,labels}.js, course.css, index.html, integration/main.js. 실제 계정은 기존 바우처 계정 버튼이 있을 때만 연결. 추천 및 돌림판 작업 예정.
- e93e8576bb7823c9352ccd84f0bd0f8d7710ab84 이후 추천 조건 한 화면, 짧은 시간·지금 출발, 추가 조건, 동일 조건 대안, 기존 일정표·복사, 공통 restricted 필터 반영. p06-check 통과(36조합 및 API 모의). 실제 경로 미확인 시 시간 보장 불가. 다음은 돌림판.
- db7c6c6b0d6608468c7f3e5639c1aa9571d83209 이후 course/features-ui.js·interface.js 및 p07b-check.mjs. rAF 4.2초, 최대 8개 후보, 일별 지역 기록과 제외, 고정 포인터, 당첨·상세·길찾기. 320/1280 회전 실측. 미리보기에서도 제한 장소 제외하도록 liveRows 적용. 이전 메뉴 API는 보존하고 travelMenu 사용.
- fb79b5b297249ba069e910d5cd1e54da225a9436 이후 편집기·목록·기기 로컬 설명(storage.js 선택 필드), 일자 삭제 확인, 장소 필터와 당첨 일정/DAY 선택 추가. 기존 코스 단위 134/134, integration-main 7/7. 공개 추천은 아직 미연결.
- b2b1c4419c6bed1dd91177fd267edc6b48b221eb 이후 Draft https://github.com/musubu-afk/musubu-afk.github.io/pull/86. 새로 확인한 claude/phase07a-photos #85 OPEN, proposals/PHASE07-HANDOFF.md 확인. runtime.txt가 겹쳐 무무·배경을 features-ui.js에 내장하고 허용 목록을 기준과 동일하게 복원. index.html 보류 유지. 공통 변경 없음.
- e47c2d6914dfc489ac73444a881077dcb1634494 이후 공개 추천 필터·상세 지도·복사 확인 및 공개 파일 필드 제한. 당첨 카드는 일정과 DAY를 바로 선택. course/community.js, features-ui.js, interface.js, course/proposals/sharing.{mjs,sql} (오프라인 제안, ROLLBACK), tests/p07b.test.mjs. 138/138 단위 통과. 실제 공개·소유권 서버 검증과 DB 적용은 비활성. 기존 브라우저 228/228 통과.
- ce5341527c24b6caf724a588ba53ce443bee6910 이후 course/visit-adapter.js 및 의존 태그, 제한 없는 확인된 주민 운영시간만 적용. p07b-flow.mjs로 DAY 2 전달·저장·메모 복원·날짜 삭제·공개 지도/복사·후보 1/0 확인. 단위 138 통과. 다음은 패키징 및 최신 main 대조.
- 5fa3ec4c401141c16c79e0aa1e81219f54146f2e 이후 후쿠오카 일본어 통합 화면에서 X().view(row).reason 연동 및 기존 계정 대화상자 접근 확인. 프로필 상태 반영, 총 체류시간 추가. 최종 검증 및 인수인계 예정.

## 이전 구현 기록 (시안 재작업 전)

[Draft PR #86](https://github.com/musubu-afk/musubu-afk.github.io/pull/86) · 구현 SHA `b6c5ca3de894b196825404cb4761683e635f31e8`. 이후 문서 커밋은 PR head 참조. 재확인한 main은 위 기준과 동일. #84 병합 완료, #85 사진 관리는 OPEN. #85와 최종 변경 파일 교집합 없음. PHASE 07-A의 MUSUBU_EXPLORE.view, 계정 창, 분류, 사진·장소 갱신 이벤트를 재사용한다.

### 검증과 재현

- Node와 Playwright, Chromium 사용. 루트 8770 서버에서 위 명령과 아래 검사를 실행한다. preview-check는 Playwright 관리 Chromium을 요구하므로 이 환경에서는 실행 파일만 /usr/bin/chromium으로 지정했다.
- 코스 단위 138/138(기존 134 포함), integration-main 7/7, preview-check 228/228. p06-check 360·390·412·430·768·1280px × 한·일·영 × 두 지역, 5개 화면, 429·신규 승인·상세·길찾기·드래그·저장 복원 통과. 개발 단계별 검사이며 모든 검사를 문서 커밋에서 다시 실행하지 않았다.
- p07b-check 정상 모션 Chromium 기본 애니메이션. 320px 193·249 프레임, 1280px 198·178 프레임. 각각 2002.5°, 2047.5°, 1867.5°, 2047.5°에서 정지. DOM 변환, 감속, 표시 후보와 포인터 일치, 중복 제외, 새로고침 중 잠금, 초기화 확인. p07b-flow에서 모션 감소, 후보 0·1, 선택 일정 2일 차 전달, 편집·삭제·복원, 공개 샘플 지도·가져오기 확인.
- 후쿠오카 일본어 통합 화면에서 기존 계정 창 열기, 공통 설명 번역, 장소 필터, 실제 등록 이미지, 지도 마커 확인. 장소 목록·날씨·경로는 로컬 스냅숏 또는 모의 응답. 스마트폰 현장 GPS, 실계정 로그인 및 실제 경로·날씨 응답은 미검증.
- 구현 SHA에서 package.sh 공통 353/353, 299개 파일 검증 통과. 새 런타임 파일 없음. SQL·제안 어댑터·테스트는 배포 제외. 최종 런타임 변경은 course/ 안에만 있다.

```sh
COURSE_URL=http://127.0.0.1:8770/course/index.html node course/tests/preview-check.mjs
CHROMIUM=/usr/bin/chromium node course/tests/p07b-check.mjs /tmp/musubu-frames
CHROMIUM=/usr/bin/chromium node course/tests/p07b-flow.mjs
RUNNER_TEMP=$(mktemp -d) GITHUB_SHA=$(git rev-parse HEAD) bash .github/release/package.sh
```

### 이전 제한 사항

1. #85 처리 후 원격 main과 다시 비교하고, 공통 진입 태그만 별도로 갱신한 뒤 캐시·레이아웃을 확인한다. 현재 루트의 기존 태그에서는 이전 파일이 캐시될 수 있다. 운영 병합·배포는 별도 승인 후 진행한다.
2. 기기 간 동기화 없음. 기기 로컬 저장과 기존 즐겨찾기(장소 상세 경유)를 유지했다. 네이티브 공유나 공개 추천 서버는 연결하지 않았다. 사용자 추천은 운영에서 빈 상태이며 개발 전용 /course/?test=1 에서만 테스트 게시물로 복사를 검사한다. 공유용 JSON은 공개 항목만 제공하고 개인 백업 가져오기와 형식이 다르다.
3. course/proposals/는 실행하지 않는다. 실제 게시 전에 운영자 승인, 공개 범위와 작성자 검증, 장소별 공개 가능 여부 재검증, 신고·철회·삭제, 비공개 원본 차단 및 별도 격리 DB에서 계정 간 RLS 검증이 필요하다. 현재 SQL은 비공개 접수함 제안만 포함한다.
4. 짧은 추천도 운영시간·체류·경로에 따라 초과 경고가 생길 수 있다. 경로가 미확인인 경우 도착을 보장하지 않는다. 새 무무의 표정·팔·눈은 SVG와 CSS로 제작했고 일부 화면에서는 같은 자세를 재사용한다. 시안의 예시 비용·장소·작성자는 표시하지 않는다.
- c53324875420287d929bc304115f1ea52b1ad062 이후 07-A main 034c8d1 통합 후 ZIP 시안 기준 홈, 추천, 사용자 추천, 돌림판, 저장 목록과 상세 화면 분리. Blender로 손 동작과 눈 감기 10프레임 렌더. 단위 138 및 연동 7 통과. 공통 파일 미수정, 이후 course/art/*.webp 6개 허용 목록 및 캐시 태그 통합 필요. 배포 및 main 병합 금지.
- 12c0df799815c2fff37132b8fda5ba4bee6e09e7 이후 main 17ac94b 반영. 공통 파일 변경 없음. 2차 화면 검수 후 돌림판 경계와 배너 중첩을 수정하고 일정 편집기 상세 옵션을 분리. 동일 폭 캡처와 정제 검증은 별도 기록.
- 00dd83a17c3f8355b248fb8c859c16771118db40 이후 00dd83a 디자인 검수 후속 문서. 상단 통합 보류 사항 우선.
