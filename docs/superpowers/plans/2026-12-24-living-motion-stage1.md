# 움직이는 화면 1단계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 디자인 규칙의 움직임 금지를 풀고, 공통 움직임과 첫 화면·요약 화면의 새 배치를 넣는다.

**Architecture:** 움직임은 거의 CSS로 하고 `@media (prefers-reduced-motion: no-preference)` 안에만 둔다. 그래서 "동작 줄이기" 사용자와 기존 E2E(`reducedMotion: "reduce"`)는 끝 모습을 바로 본다. 새 CSS·JS는 화면 조각(screenKit)과 함께 받아 첫 화면 예산(97KB)을 건드리지 않는다.

**Tech Stack:** React 19, CSS(@property, keyframes), Web Animations API, Playwright

**Spec:** docs/superpowers/specs/2026-12-24-living-motion-design.md

**실행 방법:** 사용자가 "1단계 진행"을 이미 승인했고 저장소 규칙이 메인의 직접 구현을 정해 두어, 계획 검토를 따로 기다리지 않고 메인이 이 세션에서 구현한다.

## Global Constraints
- 움직임 하나의 길이+지연은 600ms 이하, `infinite` 금지, `prefers-reduced-motion: no-preference` 안에서만.
- 움직이는 속성은 transform·opacity(+색 전환)만. 세어 올라가는 숫자는 `--count`.
- 골드·진영·승패·라인 색의 뜻 유지, 그라데이션·그림자·음수 여백 금지, 간격 척도 유지.
- 첫 화면 brotli 97KB, 우리 코드 18KB 이하. 라이브러리 추가 없음.
- 390px 가로 넘침 0, 누르는 영역 44px, "로그인 없이 팀 짜기"가 390×844에서 스크롤 없이 보임.
- DOM 글자는 늘 끝값이다. 움직이는 숫자는 화면 읽기 프로그램에 읽히지 않는다.

## Review Focus
- 메뉴를 빠르게 연달아 누름 → 표시가 마지막 칸에 정확히 멈춘다(Task 2).
- 랭킹에 든 사람이 0~1명인 모임 → 1위 자리만 보이거나 구역이 비지 않는다(Task 4).
- 아주 긴 이름의 1위 → 줄바꿈되고 390px에서 넘치지 않는다(Task 4).
- 승률이 없는 값("-") → 숫자로 세지 않고 글자 그대로 둔다(Task 2).
- "다시 섞기"를 연달아 누름 → 사람이 사라지거나 겹치지 않고 10명이 그대로다(Task 3).

### Task 1: 규칙·검사·dev:web
**Files:** Modify `CLAUDE.md`(4·6절), `src/web/styles/01-tokens.css`, `scripts/design-audit.mjs`, `vite.config.ts`
**Produces:** 토큰 `--motion-move: 240ms`, `--motion-enter: 420ms`, `--ease-out`, `--text-display: 3rem`; 검사 옵션 `--dir <폴더>`
- [x] 검사에 넣을 나쁜 예(동작 줄이기 밖의 animation, 700ms, infinite, width 전환)를 임시 폴더에 만들고 `--dir`로 돌려 지금은 구분하지 못함을 확인
- [x] 검사 수정: 위 넷은 실패, `no-preference` 안의 240ms transform 전환과 420ms+지연 180ms 애니메이션은 통과
- [x] 프록시를 `/api/`로 좁히고 `npm run dev:web`에서 예시 모임이 뜨는지 확인
- [x] 커밋

### Task 2: 공통 움직임
**Files:** Create `src/web/styles/17-motion.css`, `src/web/navSlide.ts`, `src/web/countUp.tsx`; Modify `src/web/screenKit.tsx`, `src/web/main.tsx`, `src/web/styles/04-surfaces.css`, `vite.config.ts`; Test `e2e/motion.spec.ts`
**Produces:** `CountUp(props: { value: number; suffix?: string })`, 클래스 `.rise`(차례로 등장, `--i` 순번), `.lift`(떠오름), `.grow-x`(막대 차오름)
- [x] E2E를 먼저 쓴다: 메뉴를 누르면 `::before` 애니메이션이 하나 돌고 끝나면 0개, 연달아 눌러도 마지막 칸이 `aria-current`, `reduce`에서는 애니메이션 0개, 숫자의 DOM 글자는 처음부터 끝값
- [x] 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 3: 첫 화면
**Files:** Create `src/web/screens/TeamSplitDemo.tsx`, `src/web/styles/18-team-split.css`; Modify `src/web/screens/Intro.tsx`, `src/web/styles/07c-intro-members.css`
**Produces:** `TeamSplitDemo()`: 이름 10개가 모여 있다가 화면에 들어오면 두 팀 자리로 흩어진다. [다시 섞기]로 다시 볼 수 있다.
- [x] E2E: 이름 10개가 늘 서로 다름, 세 번 연달아 눌러도 10개, `listitem` 4개 유지, 390px 넘침 0
- [x] 구현 → 통과 확인 → 커밋

### Task 4: 요약 화면
**Files:** Modify `src/web/screens/Dashboard.tsx`, `src/web/matchCard.tsx`, `src/web/screenKit.tsx`(KpiStrip), `styles/06a·07b·12`
- [x] E2E: 1위 승률 글자가 목록 데이터와 같음, 1위 이름이 20자여도 390px 넘침 0, `.dash-rank-list .rank-person` 순서 유지
- [x] 점수와 1위 승률을 48px로, 바깥 상자 테두리를 빼고 구분선만 → 통과 확인 → 커밋

### Task 5: 마무리 확인
- [x] 동시에 실행: typecheck, lint, test, build+check:bundle, audit:design. E2E는 서버 하나를 함께 쓰므로 한 줄로 돌린다.
- [x] 390×844·768×1024·1440×900, 다크·라이트 화면을 눈으로 확인
- [x] `docs/구현현황/` 마지막 파일, `배포-이어하기.txt` 갱신 → 커밋·push. 배포는 묻는다.

**결과:** 로그인이 필요한 E2E만 남았다(esbuild.exe가 사라져 로컬 서버가 뜨지 않음). 전광판·요약 스타일은 용량 예산 때문에 07b·12가 아니라 새 `19-dashboard.css`에 있다.
