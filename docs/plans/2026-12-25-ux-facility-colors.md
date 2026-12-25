# 시설 색 버튼·경사도 버튼 이동·묶음 색 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. 단계는 체크박스로 따라간다.

**Goal:** 켠 시설을 버튼과 지도에서 같은 색으로 알아보고, 경사도를 시설과 섞이지 않는 자리에서 켠다.

**Architecture:** 색은 `facility_types.color` 하나에서 나온다. 버튼은 그 값을 CSS 변수로 받아 `map-ui.css`가 밝은 화면과 다크의 농도를 정하고, 묶음은 순수
함수가 색과 아이콘을 고른다. 경사도 버튼은 새 구성 요소로 빼 모바일과 웹이 같은 자리에 쓴다.

**Tech Stack:** Next.js 16.5.3, React 19.2, react-leaflet 5, Leaflet 1.9.4, vitest, Playwright

**Spec:** `docs/specs/2026-12-24-ux-remaining-design.md` 1~3장

## Global Constraints

- 기준 화면 375×667과 1280×800, 밝은 화면과 다크. 누르는 곳은 44px 이상.
- 켜진 버튼 글자 대비 4.5:1 이상. 밝은 화면 바탕 6%, 다크 글자 50% · 바탕 16%.
- 섞인 묶음 `#475569`, 어두운 지도 `#64748B`.
- 하단 필터 탭·"전체 선택"·캠퍼스 버튼·명소 묶음은 바꾸지 않는다. DB 마이그레이션 없음. 관리자 화면은 바꾸지 않는다.
- 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 안내를 본다(`AGENTS.md`).
- 커밋 메시지에 `Co-Authored-By`를 넣지 않는다.

## Review Focus

1. 다크에서 시설을 모두 켬 — 글자가 다 읽힌다(Task 1).
2. 글자 150%와 영어 이름 — ✓가 이름을 덮지 않고 상단 줄에서 잘리지 않는다(Task 1).
3. 시설 종류를 받지 못함 — 상단 줄이 없어도 경사도 버튼은 남는다(Task 2).
4. 375×480과 568×320 — 버튼이 하나 늘어도 언어 버튼·출처 표기와 겹치지 않는다(Task 2).
5. 모르는 종류 코드끼리 묶임 — 대체 색으로 그리고 깨지지 않는다(Task 3).

---

### Task 1: 시설 버튼 색과 ✓

**Files:** Modify `src/components/map/FacilityChip.tsx`, `src/components/map/map-ui.css`(541~602). Test `e2e/first-screen.spec.ts`, `e2e/theme.spec.ts`,
`e2e/font-scale.spec.ts`

**Interfaces — Produces:** `FacilityChip`의 `type`이 `color`와 `icon`도 받는다. 버튼에 `--ku-type-color` 인라인 변수, 켜졌을 때만
`<span className="ku-type-check" aria-hidden="true">`.

- [ ] 실패하는 E2E(`first-screen.spec.ts`, 375×667):

  ```ts
  const ramp = quickBar(page).getByRole("button", { name: "경사로" });
  await expect(ramp.locator(".ku-type-check")).toHaveCount(0);
  await ramp.click();
  await quickBar(page).getByRole("button", { name: "엘리베이터" }).click();
  await expect(ramp).toHaveCSS("border-top-color", "rgb(178, 86, 23)");
  await expect(
    quickBar(page).getByRole("button", { name: "엘리베이터" }),
  ).toHaveCSS("border-top-color", "rgb(45, 95, 176)");
  const check = await rect(ramp.locator(".ku-type-check"));
  const track = await rect(page.locator(".ku-quick-bar-track"));
  expect(check.top).toBeGreaterThanOrEqual(track.top);
  ```

  필터를 연 뒤 같은 두 칸도 같은 색 테두리와 ✓를 갖는다.

- [ ] 실패하는 E2E(`theme.spec.ts`): 다크와 밝은 화면에서 시설을 모두 켜고 `lowContrast`를 `.ku-menu-panel`과 `.ku-quick-bar`에 돌려 빈 배열이다.
- [ ] E2E(`font-scale.spec.ts`): 영어 150%에서 켠 상단 버튼의 `.ku-type-check`와 이름 `span`의 사각형이 겹치지 않는다.
- [ ] `npx playwright test first-screen theme font-scale` 실패 확인
- [ ] 구현: `facilityStyleOf([type], type.code).color`를 변수로 넘긴다(잘못된 색은 회색으로 떨어진다). ✓는 `lucide-react`의 `Check`, 지름 14px.
      상단 버튼은 위 −5px · 오른쪽 −3px(줄의 위 여백 6px 안), 필터 칸은 안쪽 위·오른쪽 5px. 글자·테두리·아이콘 색은
      `--ku-type-fg`(밝은 화면은 `--ku-type-color`, 다크는 `color-mix(in srgb, var(--ku-type-color) 50%, #fff)`), 켜진 바탕은
      `color-mix(in srgb, var(--ku-type-fg) 6%, var(--ku-surface))`, 다크 16%. 꺼진 필터 칸은 `--ku-surface` 바탕에 `--ku-border` 테두리.
      ✓ 안의 색은 밝은 화면 흰색, 다크 `#1c1917`.
- [ ] 통과 확인 → 커밋 `feat: 시설 버튼을 지도 아이콘과 같은 색으로 켠다`

### Task 2: 경사도 버튼 이동

**Files:** Create `src/components/map/SlopeButton.tsx`. Modify `Map.tsx`(상단 줄의 `slope` 값, 버튼 열), `FacilityQuickBar.tsx`, `map-ui.css`. Test
`e2e/first-screen.spec.ts`, `e2e/font-scale.spec.ts`

**Interfaces — Produces:** `SlopeButton({ active, onToggle }: { active: boolean; onToggle: () => void })`, 클래스 `ku-map-action--slope`.
`FacilityQuickBar`에서 `slope`를 뺀다.

- [ ] 실패하는 E2E:
  - `first-screen.spec.ts`의 모바일 버튼 이름과 `font-scale.spec.ts`의 `MOBILE_NAMES`를
    `["확대", "축소", "경사도", "글자 크기", "현 위치", "피드백 보내기"]`로 바꾼다. 375×480과 568×320의 겹침 단언은 그대로 돈다.
  - 375×667에서 상단 줄 버튼은 6개이고 "경사도"가 없다. 1280×800에서 버튼 열의 앞 셋은 확대, 축소, 경사도다.
  - 필터 창의 "경사도 표시"를 켜면 `mapButton(page, "경사도")`의 `aria-pressed`가 `true`이고, 버튼을 누르면 스위치도 꺼진다.
  - 시설 종류 요청이 실패하면 상단 줄은 없고 "경사도" 버튼은 보인다.
  - `font-scale.spec.ts`의 `setSlope`가 `.ku-map-actions`에서 찾는다.
- [ ] `npx playwright test first-screen font-scale` 실패 확인
- [ ] 구현: 확대·축소 묶음 바로 뒤, `isMobile` 조건 밖에 둔다. `title`과 `aria-label`은 지금처럼 `t("slopeToggle")`. 아이콘은 `SlopeLineIcon`에
      `<linearGradient>`를 자식으로 넣고 `DEFAULT_SLOPE_BANDS`의 색을 고르게 펼친다. 켜지면 `--ku-accent` 바탕에 흰 선과 글자.
- [ ] `npx playwright test first-screen font-scale public-map theme` 통과 확인 → 커밋 `feat: 경사도 버튼을 확대·축소 아래로 옮긴다`

### Task 3: 묶음 색

**Files:** Modify `src/lib/facilityStyleCatalog.ts`(+`.test.ts`), `src/components/map/FacilityMarkers.tsx`, `src/lib/mapIcons.ts`(+`.test.ts`),
`map-ui.css`(1287~1303). Test `e2e/after-pick.spec.ts`

**Interfaces — Produces:** `facilityGroupStyle(types, codes: readonly (string | null | undefined)[]): FacilityStyle`,
`MIXED_FACILITY_STYLE: FacilityStyle = { icon: "accessibility", color: "var(--ku-cluster-mixed)" }`

- [ ] 실패하는 단위 시험:

  ```ts
  expect(facilityGroupStyle(types, ["ramp", "ramp"])).toEqual({
    icon: "trending-up",
    color: "#B25617",
  });
  expect(facilityGroupStyle(types, ["ramp", "odd_icon"])).toEqual(
    MIXED_FACILITY_STYLE,
  );
  expect(facilityGroupStyle(types, ["unknown", "unknown"])).toEqual(
    FALLBACK_FACILITY_STYLE,
  );
  ```

- [ ] 실패하는 E2E: 엘리베이터와 경사로가 섞인 묶음의 바탕은 `rgb(71, 85, 105)`, 다크는 `rgb(100, 116, 139)`. 경사로를 하나 더 가까이 두고 경사로만 켜면
      `rgb(178, 86, 23)`이고 안에 `.lucide-trending-up`이 있다.
- [ ] `npx vitest run src/lib/facilityStyleCatalog.test.ts`와 `npx playwright test after-pick` 실패 확인
- [ ] 구현: `facilityClusterIcon(style, count)`. 캐시 키에 아이콘과 색을 넣는다. `--ku-cluster-mixed`는 `.ku-map-shell`에 두고
      `[data-dark-map="true"]`에서 바꾼다. 쓰지 않게 된 `FACILITY_CLUSTER_ICON_SVG`와 그 시험을 지운다.
- [ ] 통과 확인 → 커밋 `feat: 묶음을 시설 색으로, 섞이면 회색으로 그린다`

### Task 4: 문서와 마지막 확인

**Files:** Modify `docs/specs/2026-12-23-ux-mockup-match-design.md`(머리에 갱신 표: 켜진 색, 상단 줄 맨 앞 경사도, 모바일 버튼 열)

- [ ] `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npx playwright test --workers=2` 모두 통과
- [ ] 운영 데이터로 375×667과 1280×800의 밝은 화면·다크를 찍어 요청 그림 1·2와 견준다
- [ ] 이 계획 문서를 지우고 커밋
