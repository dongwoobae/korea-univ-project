# UX PR 1 — 모바일 첫 화면 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. 단계는 체크박스로 따라간다.

**Goal:** 접속하자마자 상단 줄에서 배리어프리 시설을 한 번 눌러 켜고, 한 손가락으로 확대·축소하고, 정보창을 가림 없이 본다.

**Architecture:** 판단은 순수 함수(보일 종류, 빈 목록의 까닭, 정보창 여백)로 빼고 `Map.tsx`는 상태를 이어 주기만 한다. 상단 줄은 Leaflet
컨테이너 밖의 새 구성 요소이고 필터와 같은 `activeTypes`를 쓴다. 자리는 `map-ui.css`가 `data-layout`으로 정한다.

**Tech Stack:** Next.js 16.5.3, React 19.2, react-leaflet 5, Leaflet 1.9.4, vitest, Playwright

**Spec:** `docs/specs/2026-12-22-ux-improvements-design.md` 1~4장, 8장의 "확대·축소 이름", 10장의 PR 1, 11장의 PR 1

## Global Constraints

- 기준 화면 375×667과 375×550. 누르는 곳은 44px 이상.
- 상단 줄: 모바일 왼쪽 16px ~ 언어 버튼 왼쪽 8px. 웹 위 20px, 왼쪽 메뉴·패널·검색 상자 끝 + 12px ~ 언어 상자 − 12px. 웹에서 폭 240px 미만이면 숨김.
- 지도 버튼(모바일): 56×44px, 간격 6px. 차례 확대·축소 → 글자 크기 → 현 위치 → 위성 → 경사도 → 명소 → 피드백.
- 모바일 세로 배치 높이 540px 미만이면 피드백, 490px 미만이면 위성까지 숨김. 확대·축소는 숨기지 않는다. 웹은 높이 620px 이하에서 확대·축소를 숨기고
  간격 8px.
- 정보창 여백: 모바일 위 72 · 아래 100 · 왼쪽 12 · 오른쪽 80(가로 12). 웹 위 72 · 아래 20.
- 오류 배너 위 72px. DB 마이그레이션 없음. 관리자 화면은 바꾸지 않는다.
- 문구(ko / en / zh): 배리어프리 시설 / Accessible facilities / 无障碍设施, 명소 / Sights / 景点, 확대·축소 / Zoom in·Zoom out / 放大·缩小.

## Review Focus

1. 상단 줄 버튼 **사이 틈**에서 밀기 — 줄이 움직이고 지도는 그대로여야 한다(Task 3).
2. 시설 API가 실패하거나 늦음 — 없는 버튼을 누르라고 하지 않고 다시 시도를 보인다(Task 2).
3. 768~1024px 웹에서 펼친 채 상세를 열고 닫음 — 줄이 사라졌다 돌아온다(Task 3).
4. 지도 오른쪽 끝의 정보창과 낮은 가로 화면의 사진 정보창 — 닫기가 눌린다(Task 5).
5. 글자 150%와 영어 — 상단 줄이 한 줄이고 필터·버튼 이름이 넘치지 않는다(Task 3·4, `font-scale`의 기존 단언).

---

### Task 1: 순수 규칙

**Files:** Modify `src/components/map/mapMenu.ts`(+`.test.ts`). Create `src/components/map/firstScreen.ts`, `src/components/map/firstScreen.test.ts`

**Interfaces — Produces:**

- `activeFilterCount({ activeCampuses, activeTypes })` — `showLandmarks`를 뺀다.
- `quickFacilityTypes(types: FacilityType[], facilities: MapFacility[]): FacilityType[]` — 시설이 있는 종류만, 받은 차례 그대로.
- `type BrowseEmptyReason = "loading" | "error" | "none" | "outside"`,
  `browseEmptyReason({ facilities, facilityTypes, anyActive }: { facilities: SourceStatus; facilityTypes: SourceStatus; anyActive: boolean })`
- `popupInsets({ kind, layout, detailOpen, size }): { top; right; bottom; left }` — `kind`는 `"portrait" | "landscape" | "web"`.

- [ ] 실패하는 시험: 0곳인 종류를 빼고 차례를 지킨다. 빈 목록은 실패 > 받는 중 > 선택 없음 > 화면 밖 순서로 정한다. `popupInsets`는 세로 80, 가로 12,
      웹 접힘 96 · 펼침 356, 상세가 열린 웹의 오른쪽이 340px 더 넓다. `activeFilterCount`의 명소 단언은 지운다.
- [ ] `npx vitest run src/components/map` 실패 확인 → 구현 → 통과 → 커밋

### Task 2: 필터·명소·빈 목록

**Files:** Create `src/components/map/FacilityChip.tsx`. Modify `FilterPanel.tsx`, `Map.tsx`, `MapBrowseList.tsx`, `iconography.tsx`, `translations.ts`,
`map-ui.css`. Test: 새 `e2e/first-screen.spec.ts`와 10.3의 기존 시험

**Interfaces — Produces:** `Chip({ active, color, onClick, className?, children })`(`aria-pressed`), `FacilityChip({ type, active, onToggle })`,
`MapBrowsePanel`·`MapBrowseList`의 `empty: { text: string; onRetry?: () => void }`

- [ ] E2E: 필터가 두 칸 다 펼쳐 시작하고 시설이 위다. 체크박스가 없고 안내 줄이 있다. 375×667에서 필터 패널이 스크롤되지 않는다. 첫 화면에 명소가 없고 지도 버튼
      "명소"와 명소 검색이 켠다. 펼친 웹의 목록 버튼에 0이 없다. 시설 API 실패면 목록에 "다시 시도"가 있고 누르면 "위쪽 버튼이나 필터에서…"로 바뀐다.
      펼친 웹 1024×600에서 필터가 목록 버튼·로고를 덮지 않는다.
- [ ] 구현: `showLandmarks` 초깃값 `false`, `filterSections` 둘 다 `true`, 경사도 다음에 명소 버튼, `handleSearchLandmark`에서 명소 켜기, 필터 최대 높이
      `calc(100dvh - 258px)`(위 98 + 목록 버튼 위 160)
- [ ] 기존 시험을 새 시작 상태에 맞춘다. 칩은 `#map-filter-panel` 안에서 찾는다 → 통과 → 커밋

### Task 3: 상단 시설 줄

**Files:** Create `src/components/map/FacilityQuickBar.tsx`. Modify `Map.tsx`, `map-ui.css`. Test `e2e/first-screen.spec.ts`

**Interfaces — Consumes:** `quickFacilityTypes`, `FacilityChip`. **Produces:** `.ku-quick-bar`(자리, 폭 컨테이너)와 `.ku-quick-bar-track`(`role="group"`, 스크롤)

- [ ] E2E: 줄 ↔ 필터 양방향, 0곳인 종류는 줄에 없고 필터에 있음, 네 화면 × ko·en에서 언어 버튼·버튼 열과 겹치지 않음, 글자 150% 한 줄, 틈에서 시작한 터치
      밀기가 줄만 움직임, 끝까지 밀면 마지막 버튼이 보임, 검색 패널·상세가 열린 동안 없음, 1280×800 접힘·펼침에서 밀 것이 없음, 768×800·1024×768 펼침에서
      상세를 열면 없고 닫으면 돌아옴
- [ ] 구현: 모바일은 `(bar && (상세 || 검색 패널))`이면 그리지 않는다. 웹 숨김은 `container-type: inline-size`와 `@container (max-width: 239px)`
- [ ] 통과 → 커밋

### Task 4: 지도 버튼 열

**Files:** Modify `Map.tsx`, `FeedbackButton.tsx`, `map-ui.css`, `translations.ts`. Test `e2e/first-screen.spec.ts`, `map-button-labels` · `font-scale` · `mobile-fixes` ·
`building-label-emphasis`

- [ ] E2E: 375×550 · 375×530 · 375×480 · 740×360에서 확대·축소가 보이고 눌러 배율이 바뀐다. 530에는 피드백이, 480에는 위성도 없다. 가로에서 버튼 줄이 출처 표기와
      겹치지 않는다. 영어 이름이 `Zoom in`이다. 1024×640에는 확대가 있고 1024×600에는 없으며 언어 상자에 닿지 않는다.
- [ ] 구현 → 기존 차례·높이 단언 갱신 → 통과 → 커밋

### Task 5: 정보창과 오류 배너

**Files:** Create `src/components/map/PopupInsets.tsx`. Modify `FacilityMarkers.tsx`, `LandmarkMarkers.tsx`, `SlopeLayer.tsx`, `MapErrorBanner.tsx`, `Map.tsx`, `map-ui.css`

**Interfaces — Consumes:** `popupInsets`. **Produces:** `POPUP_AUTO_PAN`(두 `Popup` 옵션. react-leaflet이 바뀐 옵션을 반영하지 않아 읽을 때마다 계산하는
접근자다), `PopupInsets({ layout, detailOpen, onOpenChange })`(지도 안에서 최대 높이 변수를 맞추고 열림을 알린다)

- [ ] E2E: 375×550에서 오른쪽 끝 시설과 사진 명소, 740×360에서 사진 명소의 정보창이 상단 줄·아래 메뉴·버튼과 겹치지 않고 닫기가 눌린다. 가로에서는 그동안 버튼 줄이 없다.
      오류 배너는 상단 줄 아래다.
- [ ] 구현 → 통과 → 커밋

### Task 6: 문서와 전체 확인

- [ ] 11장의 PR 1 항목에 날짜와 이 설계의 장을 적는다. 구현하며 달라진 규칙은 설계에 고친다.
- [ ] 바뀐 이름·값을 역추적한다(`git grep`).
- [ ] `npm run lint`, `typecheck`, `format:check`, `test`, 전체 `test:e2e`
- [ ] 이 계획은 PR을 병합할 때 `git rm`한다.
