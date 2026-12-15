# MUSUBU PHASE 07-B 여행 코스

`codex/course-phase07b` 기준 main 34fd2e7402986a0bc29184e29c57387fd35e418f. Claude의 claude/phase07a-home PR #84는 기준에 이미 병합됨. PR #53 및 Claude 브랜치 수정 금지. 운영 병합·배포·DB/RLS/Storage/Auth/Edge/플래그 변경 승인 없음. 공개 코스 공급자 미연결. 계정과 별개로 기기 로컬 일정 유지.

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
