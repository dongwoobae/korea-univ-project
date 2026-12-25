# 첫 방문 4단계 가이드 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. 단계는 체크박스로 따라간다.

**Goal:** 처음 온 사람이 경사도, 시설, 시설 등록 요청, 피드백이 어디 있는지 네 번 눌러 알게 한다. 모바일과 PC 모두다.

**Architecture:** 단계·비출 곳·카드 자리는 순수 함수(`guide.ts`)가 정한다. `FirstVisitGuide`는 화면을 덮는 모달 하나로, 비출 요소를 `data-guide`로 찾아 매
프레임 자리를 재고 그만큼 막을 뚫는다. 건물을 열고 닫는 것은 `useFirstVisitGuide`가 `Map.tsx`의 기존 함수를 불러 한다.

**Tech Stack:** Next.js 16.5.3, React 19.2, react-leaflet 5, Leaflet 1.9.4, vitest, Playwright

**Spec:** `docs/specs/2026-12-24-ux-remaining-design.md` 4장

## Global Constraints

- 기준 화면 375×667과 1280×800, 밝은 화면과 다크. 375×550, 568×320, 글자 150%에서도 카드의 버튼을 누를 수 있다. 누르는 곳은 44px 이상.
- 위성과 명소는 안내하지 않는다. DB 마이그레이션 없음. 관리자 화면은 바꾸지 않는다.
- 이 지도가 남긴 값(`ku_`)이 있는 브라우저에는 저절로 띄우지 않는다. 보인 때 `ku_guide_seen`을 남긴다.
- 카드에는 진행(1/4), 건너뛰기, 다음이 있고 마지막은 시작하기만 있다. Esc는 건너뛰기다. 이전 버튼은 두지 않는다.
- 막을 누르면 아무 일도 없다. 비춘 버튼도 안내 중에는 눌리지 않는다.
- 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 안내를 본다. 커밋 메시지에 `Co-Authored-By`를 넣지 않는다.

문구(ko / en / zh)

| 자리      | ko                                                                                                | en                                                                                                                        | zh                                                                       |
| --------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1 제목    | 경사도 보기                                                                                       | Check slopes                                                                                                              | 查看坡度                                                                 |
| 1 본문    | 캠퍼스 길의 경사를 법령 기준 4단계 색으로 보여줘요. 휠체어로 갈 수 있는 길인지 미리 확인하세요.   | See how steep campus paths are, in 4 colors based on legal standards. Check ahead whether a route works for a wheelchair. | 按法定标准用4种颜色显示校园道路的坡度，可提前确认轮椅能否通行。          |
| 1 막대    | 완만 / 가파름                                                                                     | Gentle / Steep                                                                                                            | 平缓 / 陡峭                                                              |
| 2 제목    | 배리어프리 시설 고르기                                                                            | Choose accessible facilities                                                                                              | 选择无障碍设施                                                           |
| 2 본문    | 화장실·엘리베이터·경사로 등을 골라 지도에 표시해요.                                               | Pick restrooms, elevators, ramps and more to show them on the map.                                                        | 选择卫生间、电梯、坡道等，在地图上显示。                                 |
| 3 제목    | 시설 등록 요청                                                                                    | Suggest a facility                                                                                                        | 申请添加设施                                                             |
| 3 본문    | 건물을 누르면 사진과 시설 정보가 나와요. 지도에 없는 시설을 발견하면 여기서 등록을 요청해 주세요. | Select a building to see its photos and facilities. If you find one that's missing from the map, suggest it here.         | 点击建筑可查看照片和设施信息。如发现地图上没有的设施，请在这里申请添加。 |
| 4 제목    | 의견 보내기                                                                                       | Send feedback                                                                                                             | 发送反馈                                                                 |
| 4 본문    | 잘못된 정보나 건의 사항은 피드백으로 보내 주세요.                                                 | Tell us about wrong information or suggestions through Feedback.                                                          | 如有错误信息或建议，请通过反馈告诉我们。                                 |
| 버튼      | 건너뛰기 / 다음 / 시작하기                                                                        | Skip / Next / Start                                                                                                       | 跳过 / 下一步 / 开始使用                                                 |
| 다시 보기 | 사용법 다시 보기                                                                                  | Show the guide again                                                                                                      | 再看一次使用指南                                                         |

## Review Focus

1. 건물 데이터를 받지 못함 — 3단계를 빼고 "1/3"로 센다. 없는 건물을 비추며 멈추지 않는다(Task 3).
2. 낮은 화면, 가로 화면, 글자 150% — 카드가 화면 안에 있고 버튼이 눌린다(Task 2).
3. "다음"을 빠르게 두 번 누름 — 3단계를 건너뛰지 않는다. 움직이는 중의 건너뛰기와 Esc는 언제나 듣고, 건물이 열린 채 남지 않는다(Task 3).
4. 안내 중 화면을 돌리거나 창 크기를 바꿈 — 비추는 자리가 따라간다(Task 2).
5. 건물 상세나 정보창을 연 채, 또는 PC 메뉴를 접은 채 "사용법 다시 보기" — 먼저 닫고 1단계부터 시작한다(Task 4).

---

### Task 1: 순수 규칙

**Files:** Create `src/components/map/guide.ts`, `src/components/map/guide.test.ts`. Rename `filterTipSeen.ts` → `guideSeen.ts`

**Interfaces — Produces:**

- `type GuideStep = "slope" | "facilities" | "request" | "feedback"`, `guideSteps({ canRequest }: { canRequest: boolean }): GuideStep[]`
- `guideTargets(step: GuideStep, layout: MenuLayout): readonly string[]` — `data-guide` 값. 첫째가 카드가 붙는 곳이다.

  | 단계         | bar(모바일)           | expanded(PC 펼침) | rail(PC 접힘)         |
  | ------------ | --------------------- | ----------------- | --------------------- |
  | `slope`      | `slope`               | `slope`           | `slope`               |
  | `facilities` | `filter`, `quick-bar` | `facilities`      | `filter`, `quick-bar` |
  | `request`    | `request`             | `request`         | `request`             |
  | `feedback`   | `feedback`            | `feedback`        | `feedback`            |

- `type Rect = { left: number; top: number; width: number; height: number }`,
  `placeGuideCard({ target, card, viewport }: { target: Rect; card: Size; viewport: Size }): { side: "left" | "right" | "below" | "above" | null; left: number; top: number; tail: number }`
  — 차례는 왼쪽, 오른쪽, 아래, 위. 대상과 14px, 화면 끝과 12px를 띄우고 다 들어가는 첫 자리다. 없으면 `side: null`이고 대상의 반대쪽 끝에 붙인다.
- `cutoutPath(viewport: Size, holes: Rect[]): string` — `evenodd`로 뚫는 SVG 경로. 구멍은 대상보다 6px 크다.
- `guideBuilding(features: BuildingFeature[]): BuildingFeature | undefined` — `GUIDE_BUILDING_ID = 744727180`(SK미래관), 없으면 지도 가운데에서 가장
  가까운 건물. 관리자가 건물을 지웠다 다시 그리면 id가 새로 생기므로(`-Date.now()`), 그때 등록 요청 안내가 말없이 사라지지 않게 대신할 건물을 둔다.
- `readGuideSeen(): boolean`, `writeGuideSeen(): void` — 지금 규칙 그대로, 키만 `ku_guide_seen`.

- [ ] 실패하는 시험: 요청을 받을 수 없으면 세 단계다. 375×667에서 카드 280×190이 경사도 버튼(317, 410, 42×42)에는 왼쪽, 필터 탭(80, 616, 67×51)에는 위,
      등록 요청 버튼(140, 355, 150×40)에는 아래에 온다. 568×320처럼 어디에도 안 들어가면 `side`가 `null`이고 카드가 화면 안이다. 구멍이 둘이면 경로에 두 칸이 있다.
      `guideBuilding`은 SK미래관을, 없으면 가까운 건물을, 비었으면 `undefined`를 준다.
- [ ] `npx vitest run src/components/map/guide.test.ts` 실패 확인 → 구현 → 통과 → 커밋 `feat: 첫 방문 가이드의 단계와 카드 자리를 함수로 둔다`

### Task 2: 가이드 화면

**Files:** Create `src/components/map/FirstVisitGuide.tsx`. Modify `translations.ts`, `map-ui.css`, `SlopeButton.tsx`, `FeedbackButton.tsx`, `MapMenuNav.tsx`,
`FilterPanel.tsx`, `FacilityQuickBar.tsx`, `SidePanelHeader.tsx`(`data-guide`만), `Map.tsx`, `e2e/support/mockBackend.ts`. Delete `FilterTip.tsx`와 그 CSS·문구.
Test: 새 `e2e/guide.spec.ts`, `e2e/first-screen.spec.ts`의 말풍선 시험 삭제

**Interfaces — Produces:** `FirstVisitGuide({ step, index, total, layout, onNext, onClose })`. `installMockBackend`의 `firstVisit`은 그대로 쓰고 기본값이
`ku_guide_seen`을 남긴다.

- [ ] 실패하는 E2E(3단계를 뺀 흐름은 Task 3에서 잇는다):
  - 375×667과 1280×800: 처음 오면 `role="dialog"`가 뜨고 "1/4"와 1단계 문구가 있다. 카드가 화면 안이고 비춘 요소와 겹치지 않는다. 2단계는 모바일이 필터 탭, PC가
    왼쪽 패널의 시설 칸 옆이다.
  - 375×550, 568×320, 360×780 영어 150%: 모든 단계에서 카드가 화면 안이고 "다음"이 `elementFromPoint`로 잡힌다.
  - 1024×600(확대·축소가 숨는 낮은 PC)과 768×900: 모든 단계에서 카드가 화면 안이고 비춘 요소와 겹치지 않는다.
  - 1280×800에서 연 뒤 375×667로 바꾸면 카드가 새 자리의 비춘 요소와 겹치지 않는다.
  - 비춘 버튼과 막을 눌러도 경사도가 켜지지 않고 안내가 남는다. Tab은 카드 안에서만 돈다. Esc로 끝난다.
  - 새로 고치면 뜨지 않는다. `ku_map_lang`만 있는 브라우저에도 뜨지 않는다.
  - 다크와 밝은 화면에서 카드에 `lowContrast`를 돌려 빈 배열이다.
- [ ] `npx playwright test guide` 실패 확인
- [ ] 구현: 지도 셸 안 `z-index: 2500`(상세 1200과 불러오는 막 2000 위, 모달 3000 아래). `useModalFocus`로 초점을 가둔다. 막은 `rgba(0, 0, 0, 0.62)`.
      비출 요소의 자리는 열린 동안 `requestAnimationFrame`마다 재고 바뀐 때만 그린다. 단계가 바뀌면 대상이 **화면 안에 보이고, `disabled`가 아니고, 두 프레임 연속 같은 자리일
      때** 카드를 보인다. 그 전에는 `opacity: 0`이다(`visibility`로 숨기면 초점을 잃는다). 1초가 지나면 있는 그대로 보이고, 대상이 없으면 구멍 없이
      화면 가운데에 둔다. 한 번 보인 카드는 그 단계 동안 숨기지 않고 따라간다. 카드가 보이기 전의 "다음"은 `aria-disabled`이고 눌러도 넘어가지 않는다.
      건너뛰기와 Esc는 언제나 듣는다. PC 2단계는 시설 칸이 패널 안에서 밀려 있을 수 있어 `scrollIntoView({ block: "nearest" })`를 부른다. 다른 단계에서는
      부르지 않는다(화면 밖에서 들어오는 상세에 부르면 지도 셸이 밀린다). 폭 280px × 글자 크기, 화면보다 크면 줄이고 넘치면 본문만 스크롤한다. 1단계 색 막대는 `DEFAULT_SLOPE_BANDS`.
      진행·제목·본문을 `aria-live="polite"`로 감싼다.
- [ ] 통과 확인 → 커밋 `feat: 첫 방문 말풍선을 네 단계 가이드로 바꾼다`

### Task 3: 건물을 열어 등록 요청 보이기

**Files:** Create `src/components/map/useFirstVisitGuide.ts`. Modify `Map.tsx`. Test `e2e/guide.spec.ts`

**Interfaces — Produces:** `useFirstVisitGuide({ ready, canRequest, openBuilding, closeBuilding }): { step: GuideStep | null; index: number; total: number; start(): void; next(): void; end(): void }`.
`openBuilding`과 `closeBuilding`은 누르는 처리기 안에서 부른다(효과에서 부르지 않는다).

- [ ] 실패하는 E2E:
  - SK미래관(id 744727180)을 더한 데이터로, 3단계에서 `.ku-side-panel`의 제목이 "SK미래관"이고 누를 수 있는 "시설 등록 요청" 버튼이 비친다. 4단계에서 패널이 없고 피드백 버튼이 비친다. "시작하기"를 누르면 안내가 사라지고 지도 가운데와
    확대가 처음과 같다. 375×667과 1280×800 모두다.
  - 3단계에서 건너뛰면 패널이 닫히고 지도가 처음 자리로 돌아온다. 2단계에서 "다음"을 누른 직후 Esc를 눌러도 같다.
  - 2단계에서 "다음"을 연달아 두 번 누르면 3단계다.
  - 1단계에서 건너뛴 직후 건물을 누르면 상세가 열려 있고 닫히지 않는다.
  - SK미래관이 없는 데이터(기본 mock)에서는 있는 건물이 열린다.
  - `/api/buildings`가 500이면 "1/3"이고 세 번째가 피드백이다.
- [ ] `npx playwright test guide` 실패 확인
- [ ] 구현: `openBuilding`은 지금 자리와 확대를 기억하고 `handleSelectById`를, `closeBuilding`은 `handleClosePanel`과 `setView(기억한 자리)`를 부른다.
      `handleClosePanel`은 열린 건물이 없어도 0.28초 뒤 닫는 타이머를 걸어, 다음에 고른 건물을 건드린다. 그래서 가이드가 연 건물일 때만 한 번 부른다.
      `canRequest`는 건물이 있고 `NEXT_PUBLIC_TURNSTILE_SITE_KEY`가 있을 때다. 단계 수는 시작할 때 정해 도중에 바뀌지 않는다.
- [ ] 통과 확인 → 커밋 `feat: 가이드가 건물을 열어 시설 등록 요청을 보여준다`

### Task 4: 사용법 다시 보기

**Files:** Modify `FilterPanel.tsx`, `FilterSheet.tsx`, `Map.tsx`, `map-ui.css`. Test `e2e/guide.spec.ts`

- [ ] 실패하는 E2E:
  - 375×667: 필터 창 맨 아래 "사용법 다시 보기"를 누르면 창이 내려가고 1단계가 뜬다. 끝나면 초점이 필터 탭으로 간다.
  - 1280×800: 펼친 패널에서는 시설 칸 아래, 접힌 메뉴에서는 필터 패널 맨 아래에 있다. 접힌 메뉴의 2단계는 필터 버튼을 비춘다.
  - 건물 상세나 정보창을 연 채 누르면 먼저 닫힌다. 낮은 PC(1024×600)에서 시설을 켜 패널을 끝까지 민 뒤 눌러도 2단계가 시설 칸을 비춘다.
  - 필터 창이 375×667에서 밀지 않고 다 보인다(`first-screen.spec.ts`의 기존 단언).
- [ ] `npx playwright test guide first-screen` 실패 확인
- [ ] 구현: 누르면 `menu.closeAndRestoreFocus()`를 먼저 불러 초점을 필터 버튼에 둔 뒤 가이드를 연다. `useModalFocus`가 그 버튼을 돌아갈 곳으로 기억한다.
      누른 버튼을 기억하면 필터 창이 내려가며 사라져 돌아갈 곳이 없다.
- [ ] 통과 확인 → 커밋 `feat: 필터에서 사용법을 다시 볼 수 있다`

### Task 5: 문서와 마지막 확인

**Files:** Modify `docs/specs/2026-12-24-ux-remaining-design.md` 4장(정한 것: 이전 버튼 없음, 3단계 생략, 막을 눌러도 안 닫힘),
`docs/specs/2026-12-23-ux-mockup-match-design.md`의 갱신 표(말풍선)

- [ ] `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npx playwright test --workers=2` 모두 통과
- [ ] 운영 데이터로 네 단계를 375×667과 1280×800에서 찍어 요청 그림 3과 견준다
- [ ] 이 계획 문서를 지우고 커밋
