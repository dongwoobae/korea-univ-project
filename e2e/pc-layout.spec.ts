import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import { mapPlace } from "./support/mapPlace";

// 설계: docs/specs/2026-12-27-pc-layout-design.md

const WEB = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 667 };

type MockOptions = NonNullable<Parameters<typeof installMockBackend>[1]>;

async function openMap(
  page: Page,
  size: { width: number; height: number },
  {
    lang,
    edit,
    ...options
  }: MockOptions & {
    lang?: "ko" | "en" | "zh";
    edit?: (state: MockState) => void;
  } = {},
) {
  const state = await installMockBackend(page, options);
  // 같은 건물의 다른 엘리베이터와 묶이면 핀이 없다
  state.facilities = state.facilities.filter(
    ({ id }) => id !== "f-building-untranslated",
  );
  edit?.(state);
  if (lang)
    await page.addInitScript(
      (value) => localStorage.setItem("ku_map_lang", value),
      lang,
    );
  await page.setViewportSize(size);
  await page.goto("/");
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
  await expect(page.locator(".ku-map-actions")).toBeVisible();
  return state;
}

const bar = (page: Page) => page.locator(".ku-quick-bar-track");
const panel = (page: Page) => page.locator(".ku-home-panel");
const tile = (page: Page, code: string) =>
  panel(page).locator(`[data-code="${code}"]`);
const popup = (page: Page) => page.locator(".leaflet-popup-content");
const pin = (page: Page, id: string) =>
  page.getByTestId(`facility-marker-${id}`);
const collapse = (page: Page) =>
  page.getByRole("button", { name: "메뉴 접기" }).click();

async function rect(target: Locator) {
  const { x, y, width, height } = (await target.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height };
}

/** 네 캠퍼스의 점선 경계를 모두 담는 화면 자리 */
const campus = (page: Page) =>
  page.locator('path[stroke-dasharray="5 4"]').evaluateAll((paths) => {
    // 화면 밖으로 다 나간 도형은 크기 없는 상자로 엉뚱한 자리에 남는다
    const boxes = paths
      .map((path) => path.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    return {
      count: boxes.length,
      left: Math.min(...boxes.map(({ left }) => left)),
      right: Math.max(...boxes.map(({ right }) => right)),
      top: Math.min(...boxes.map(({ top }) => top)),
      bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
    };
  });

/** 지도가 멈출 때까지 기다린다 */
async function settled(page: Page) {
  let previous = "";
  await expect
    .poll(
      async () => {
        // 건물이 화면 밖이면 도형의 자리가 바뀌지 않아 지도 판의 자리도 본다
        const now = JSON.stringify([
          await mapPlace(page),
          await page
            .locator(".leaflet-map-pane")
            .evaluate((pane) => (pane as HTMLElement).style.transform),
        ]);
        const same = now === previous;
        previous = now;
        return same;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

test.describe("상단 시설 줄", () => {
  test("패널을 펼치면 없고 접으면 나오며, 켠 시설이 이어진다", async ({
    page,
  }) => {
    await openMap(page, WEB);
    await expect(panel(page)).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await tile(page, "ramp").click();
    const place = await mapPlace(page);
    await collapse(page);
    const pill = bar(page).locator('[data-code="ramp"]');
    await expect(pill).toHaveAttribute("aria-pressed", "true");
    await pill.click();
    await page.getByRole("button", { name: "메뉴 펼치기" }).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(tile(page, "ramp")).toHaveAttribute("aria-pressed", "false");
    // 접고 펼 때 지도는 그대로다
    expect(await mapPlace(page)).toEqual(place);
  });

  test("즐겨찾기만 보는 중 띠는 패널을 펼쳐도 남아 끝낼 수 있다", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "ku_favorites",
        JSON.stringify([{ id: 1, name: "중앙도서관" }]),
      ),
    );
    await openMap(page, WEB, { expandMapMenu: false });
    await page
      .locator(".ku-menu-nav")
      .getByRole("button", { name: /^즐겨찾기/ })
      .click();
    await page.getByRole("button", { name: "즐겨찾기만 보기" }).click();
    await page.getByRole("button", { name: "메뉴 펼치기" }).click();
    const only = page.locator(".ku-favorites-only");
    await expect(only).toBeVisible();
    expect((await rect(only)).left).toBeGreaterThan(
      (await rect(panel(page))).right,
    );
    await page.getByRole("button", { name: "즐겨찾기만 보기 끝내기" }).click();
    await expect(only).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
  });

  test("없는 시설 안내를 닫으면 초점이 패널의 그 칸으로 간다", async ({
    page,
  }) => {
    await openMap(page, WEB, {
      edit: (state) =>
        state.facilityTypes.push({
          ...state.facilityTypes[0],
          code: "student_lounge",
          label: "장애학생 휴게실",
          sort_order: 9,
        }),
    });
    await tile(page, "student_lounge").click();
    const card = page.locator(".ku-missing-notice");
    expect((await rect(card)).left).toBeGreaterThan(
      (await rect(panel(page))).right,
    );
    await card.getByRole("button", { name: "닫기" }).click();
    await expect(tile(page, "student_lounge")).toBeFocused();
  });
});

test.describe("지도의 가운데", () => {
  for (const [width, height] of [
    [1280, 800],
    [1920, 1080],
    [900, 700],
    [768, 1024],
  ])
    test(`${width}×${height}: 네 캠퍼스가 패널과 버튼 사이의 가운데에 다 보이고, 끌어도 되돌아가지 않는다`, async ({
      page,
    }) => {
      await openMap(page, { width, height });
      await expect.poll(async () => (await campus(page)).count).toBe(4);
      const first = await campus(page);
      const left = (await rect(panel(page))).right;
      const right = (await rect(page.locator(".ku-map-actions"))).left;
      expect(first.left).toBeGreaterThan(left);
      expect(first.right).toBeLessThan(right);
      expect(first.top).toBeGreaterThanOrEqual(0);
      expect(first.bottom).toBeLessThanOrEqual(height);
      expect(
        Math.abs((first.left + first.right) / 2 - (left + right) / 2),
      ).toBeLessThan(16);

      // 첫 화면은 이동 범위의 끝이 아니다. 놓아도 그 자리다
      const x = (first.left + first.right) / 2;
      await page.mouse.move(x, height - 30);
      await page.mouse.down();
      await page.mouse.move(x - 40, height - 30, { steps: 8 });
      await page.waitForTimeout(250);
      await page.mouse.up();
      await settled(page);
      expect((await campus(page)).left).toBeCloseTo(first.left - 40, -1);
    });

  test("접은 채로 열면 상단 시설 줄 아래에 놓인다", async ({ page }) => {
    await openMap(page, WEB, { expandMapMenu: false });
    await expect.poll(async () => (await campus(page)).count).toBe(4);
    const { top, bottom } = await campus(page);
    expect(top).toBeGreaterThan(
      (await rect(bar(page).locator("button").first())).bottom,
    );
    expect(bottom).toBeLessThanOrEqual(WEB.height);
  });

  test("창 크기를 바꿔도 보던 가운데를 지킨다", async ({ page }) => {
    await openMap(page, WEB);
    await expect.poll(async () => (await campus(page)).count).toBe(4);
    const fromCentre = async (width: number, height: number) => {
      const { left, right, top, bottom } = await campus(page);
      return [(left + right - width) / 2, (top + bottom - height) / 2].map(
        Math.round,
      );
    };
    const before = await fromCentre(1280, 800);
    for (const [width, height] of [
      [1920, 1080],
      [1000, 760],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      // Leaflet은 크기가 바뀐 뒤 0.2초쯤 지나 이동 범위를 다시 본다
      await page.waitForTimeout(500);
      await settled(page);
      const after = await fromCentre(width, height);
      expect(Math.abs(after[0] - before[0]), `${width}px`).toBeLessThan(3);
      expect(Math.abs(after[1] - before[1]), `${width}px`).toBeLessThan(3);
    }
  });

  /** 고른 핀이 비어 있는 자리의 가로 가운데에 있는지 */
  async function expectCentred(
    page: Page,
    target: Locator,
    left: number,
    right: number,
  ) {
    await settled(page);
    const box = await rect(target);
    expect(
      Math.abs((box.left + box.right) / 2 - (left + right) / 2),
      `핀 ${box.left} · 자리 ${left}~${right}`,
    ).toBeLessThan(6);
  }

  test("목록과 검색에서 고르면 핀이 비어 있는 자리의 가운데에 오고, 상세가 열려 있으면 상세도 비킨다", async ({
    page,
  }) => {
    await openMap(page, { width: 1440, height: 900 });
    await tile(page, "elevator").click();
    await page.locator(".ku-results-row").click();
    await expect(popup(page)).toBeVisible();
    await expectCentred(page, pin(page, "f-building"), 340, 1340);

    await page.keyboard.press("Escape");
    await page.getByRole("combobox").fill("중앙도서관");
    await page.getByRole("option").first().click();
    await expect(page.locator(".ku-side-panel")).toBeVisible();
    await settled(page);
    const building = page
      .locator(".leaflet-overlay-pane path.leaflet-interactive")
      .first();
    await expectCentred(page, building, 340, 1000);

    await page.getByRole("combobox").fill("중앙광장 경사로");
    await page.getByRole("option").first().click();
    await expect(popup(page)).toBeVisible();
    await expectCentred(page, pin(page, "f-installed"), 340, 1000);
    await expect(popup(page)).toHaveCount(1);
  });

  test("묶음을 누르고 현 위치로 가도 같은 자리의 가운데다", async ({
    page,
  }) => {
    await openMap(page, WEB, {
      currentLocation: {
        latitude: 37.5894,
        longitude: 127.0322,
        accuracy: 10,
      },
      edit: (state) =>
        state.facilities.push({
          ...state.facilities.find(({ id }) => id === "f-installed"),
          id: "f-near",
          lat: 37.5894,
          lng: 127.03245,
        }),
    });
    await tile(page, "ramp").click();
    await page.getByTestId("facility-marker-cluster").click();
    await expect(pin(page, "f-near")).toBeVisible();
    await settled(page);
    const [a, b] = [
      await rect(pin(page, "f-installed")),
      await rect(pin(page, "f-near")),
    ];
    expect(
      Math.abs((a.left + a.right + b.left + b.right) / 4 - (340 + 1180) / 2),
    ).toBeLessThan(6);

    await page.getByRole("button", { name: "현 위치" }).click();
    await expect(page.locator(".ku-user-location")).toBeVisible();
    await expectCentred(page, page.locator(".ku-user-location"), 340, 1180);
  });

  test("정보창을 연 채 모바일 폭을 오가도 이동 범위가 그 화면의 것이다", async ({
    page,
  }) => {
    await openMap(page, WEB);
    await tile(page, "elevator").click();
    await page.locator(".ku-results-row").click();
    await expect(popup(page)).toBeVisible();
    await page.setViewportSize(MOBILE);
    await expect(page.locator(".ku-menu-nav--bar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(0);
    // 모바일의 서쪽 끝은 127.018이다. 그 너머로 끌면 되돌아온다
    const zoomOut = page.getByRole("button", { name: "축소" });
    for (let step = 0; step < 2; step += 1) {
      await zoomOut.click();
      await settled(page);
    }
    for (let step = 0; step < 6; step += 1) {
      await page.mouse.move(60, 300);
      await page.mouse.down();
      await page.mouse.move(300, 300, { steps: 5 });
      await page.mouse.up();
      await settled(page);
    }
    // 확대 16에서 캠퍼스 서쪽 끝(127.02377)은 범위 끝에서 269px이다
    expect((await campus(page)).left).toBeCloseTo(269, -1);
  });
});

test.describe("모양과 글자", () => {
  const fontSize = (target: Locator) =>
    target.evaluate((element) =>
      parseFloat(getComputedStyle(element).fontSize),
    );
  const radius = (target: Locator) =>
    target.evaluate((element) => getComputedStyle(element).borderTopLeftRadius);

  test("큰 상자와 버튼은 8px이고, 모달과 정보창도 같다", async ({ page }) => {
    await openMap(page, WEB);
    for (const selector of [
      ".ku-home-panel",
      ".ku-language",
      ".ku-attribution",
      ".ku-map-zoom",
      ".ku-map-action--slope",
      ".ku-map-action--primary",
      ".ku-facility-tile >> nth=0",
    ])
      expect(await radius(page.locator(selector)), selector).toBe("8px");
    await tile(page, "elevator").click();
    await page.locator(".ku-results-row").click();
    await expect(popup(page)).toBeVisible();
    expect(await radius(page.locator(".leaflet-popup-content-wrapper"))).toBe(
      "8px",
    );
    await page.getByTitle("피드백 보내기").click();
    expect(await radius(page.locator(".ku-feedback-modal"))).toBe("8px");
    await page.setViewportSize(MOBILE);
    await expect(page.locator(".ku-menu-nav--bar")).toBeAttached();
    expect(await radius(page.locator(".ku-feedback-modal"))).toBe("0px");
    expect(await radius(page.locator(".leaflet-popup-content-wrapper"))).toBe(
      "0px",
    );
  });

  test("가로로 눕힌 휴대폰에는 PC 모양이 걸리지 않는다", async ({ page }) => {
    await openMap(page, { width: 844, height: 390 });
    expect(await radius(page.locator(".ku-map-action--primary"))).toBe("0px");
    await expect(page.locator(".ku-map-group")).toHaveCount(0);
    expect(await fontSize(page.locator(".ku-map-action-label").first())).toBe(
      9,
    );
  });

  test("오른쪽 버튼은 차례 그대로 다섯 묶음이다", async ({ page }) => {
    await openMap(page, WEB);
    const groups = await page
      .locator(".ku-map-actions > *")
      .evaluateAll((items) =>
        items.map((item) =>
          (item.matches("button")
            ? [item]
            : [...item.querySelectorAll("button")]
          ).map((button) => button.getAttribute("aria-label")),
        ),
      );
    expect(groups).toEqual([
      ["확대", "축소"],
      ["경사도"],
      ["현 위치", "위성 지도로 전환", "명소"],
      ["다크모드", "글자 크기"],
      ["피드백 보내기"],
    ]);
    // 글자 크기 칸이 묶음에 잘리지 않는다
    await page.getByRole("button", { name: "글자 크기" }).click();
    const slider = page.getByRole("slider");
    await expect(slider).toBeFocused();
    const { left, top } = await rect(slider);
    expect(
      await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.matches("input"),
        [left + 20, top + 10],
      ),
    ).toBe(true);
  });

  for (const lang of ["ko", "en", "zh"] as const)
    for (const [width, height, fontScale, theme] of [
      [1280, 800, "100", undefined],
      [1024, 600, "150", "dark"],
      [768, 700, "150", undefined],
    ] as const)
      test(`${lang} ${width}×${height} 글자 ${fontScale}%: 가장 작은 글자가 12px이고 버튼이 잘리거나 겹치지 않는다`, async ({
        page,
      }) => {
        await openMap(
          page,
          { width, height },
          {
            lang,
            fontScale,
            theme,
            edit: (state) =>
              state.facilityTypes.push({
                ...state.facilityTypes[0],
                code: "restroom",
                sort_order: 9,
              }),
          },
        );
        await tile(page, "elevator").click();
        const small = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".ku-map-shell *")]
            .filter(
              (element) =>
                element.getClientRects().length > 0 &&
                !element.closest(".leaflet-container") &&
                [...element.childNodes].some(
                  (node) => node.nodeType === 3 && node.textContent?.trim(),
                ) &&
                parseFloat(getComputedStyle(element).fontSize) < 12,
            )
            .map((element) => element.className),
        );
        expect(small).toEqual([]);

        const buttons = page.locator(".ku-map-actions button:visible");
        const boxes = await Promise.all((await buttons.all()).map(rect));
        const language = await rect(page.locator(".ku-language"));
        const home = await rect(panel(page));
        for (const box of boxes) {
          expect(box.right - box.left).toBeGreaterThanOrEqual(44);
          expect(box.bottom - box.top).toBeGreaterThanOrEqual(43.9);
          expect(box.top).toBeGreaterThanOrEqual(language.bottom);
          expect(box.left).toBeGreaterThan(home.right);
        }
        for (const [index, box] of boxes.slice(1).entries())
          expect(box.top).toBeGreaterThanOrEqual(boxes[index].bottom - 1.5);
        const cut = await page
          .locator(
            ".ku-map-action-label, .ku-facility-tile, .ku-campus-chip, .ku-filter-heading",
          )
          .evaluateAll((items) =>
            items
              .filter((item) => item.scrollWidth > item.clientWidth + 1)
              .map((item) => item.textContent),
          );
        expect(cut).toEqual([]);
        // 낱말 가운데에서 줄이 바뀌지 않는다("Restroo/m")
        const broken = await panel(page)
          .locator(".ku-facility-tile > span:not(.ku-type-check)")
          .evaluateAll((items) =>
            items
              .filter((item) => {
                const line = parseFloat(getComputedStyle(item).lineHeight);
                const lines = Math.round(
                  item.getBoundingClientRect().height / line,
                );
                return lines > item.textContent!.split(" ").length;
              })
              .map((item) => item.textContent),
          );
        expect(broken).toEqual([]);
      });

  test("패널과 줄의 폭이 정보창이 비킬 자리와 맞는다", async ({ page }) => {
    await openMap(page, WEB, { lang: "en" });
    // firstScreen.ts의 WEB_LEFT·WEB_RIGHT
    expect(340 - (await rect(panel(page))).right).toBe(18);
    // 버튼 열의 폭은 글꼴에 따라 달라 간격을 정확히 재지 않고 정보창 자리와 겹치지 않는지만 본다
    const actions = await rect(page.locator(".ku-map-actions"));
    expect(actions.left - (1280 - 100)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Collapse menu" }).click();
    const rail = await rect(page.locator(".ku-menu-nav--rail"));
    expect(102 - rail.right).toBe(12);
    const first = await rect(bar(page).locator("button").first());
    expect(first.left - rail.right).toBe(12);
    await page
      .locator(".ku-menu-nav")
      .getByRole("button", { name: "Filters" })
      .click();
    const menu = await rect(page.locator(".ku-menu-panel"));
    expect(menu.left).toBeGreaterThan(rail.right);
    expect(
      (await rect(bar(page).locator("button").first())).left - menu.right,
    ).toBe(12);
  });

  test("접힌 줄의 이름이 잘리지 않는다", async ({ page }) => {
    for (const lang of ["ko", "en", "zh"] as const) {
      await openMap(page, WEB, { expandMapMenu: false, theme: "dark", lang });
      const labels = page.locator(".ku-menu-nav--rail .ku-menu-label");
      expect(await fontSize(labels.first())).toBe(12);
      expect(
        await labels.evaluateAll((items) =>
          items
            .filter((item) => item.scrollWidth > item.clientWidth)
            .map((item) => item.textContent),
        ),
      ).toEqual([]);
    }
  });
});
