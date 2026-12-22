import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-10-28-mobile-fixes-design.md 7.1

const LANDSCAPE = [{ width: 740, height: 360 }];

function menuNav(page: Page) {
  return page.getByRole("navigation", { name: "지도 메뉴" });
}

function menuButton(page: Page, name: string | RegExp) {
  return menuNav(page).getByRole("button", {
    name,
    exact: typeof name === "string",
  });
}

/** check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean) {
  const button = page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "경사도", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

/** 로딩 막을 기다리는 까닭은 e2e/font-scale.spec.ts의 openMap. 글자 크기 줄은 언어와 상관없이 지도와 함께 붙는다 */
async function openMap(page: Page) {
  await page.goto("/");
  await expect(page.locator(".ku-font-scale")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

async function seedFavorite(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem(
      "ku_favorites",
      JSON.stringify([
        { id: 1, name: "중앙도서관", name_en: "Central Library" },
      ]),
    ),
  );
}

async function openLibrary(page: Page) {
  await menuButton(page, "검색").click();
  await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
  await page.getByRole("option").filter({ hasText: "중앙도서관" }).click();
  await expect(page.locator(".ku-side-panel")).toHaveAttribute(
    "data-visible",
    "true",
  );
}

async function openFavoriteLibrary(page: Page) {
  await menuButton(page, /^즐겨찾기/).click();
  await page.locator(".ku-favorite-row", { hasText: "중앙도서관" }).click();
  await expect(page.locator(".ku-side-panel")).toHaveAttribute(
    "data-visible",
    "true",
  );
}

function visibleActionNames(page: Page) {
  return page
    .locator(".ku-map-actions button")
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => element.getAttribute("aria-label")),
    );
}

async function settledBox(locator: Locator) {
  let previous: string | undefined;
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await locator.boundingBox());
        const settled = current === previous && current !== "null";
        previous = current;
        return settled;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return (await locator.boundingBox())!;
}

test.describe("가로 좁은 화면(설계 1.2)", () => {
  for (const viewport of LANDSCAPE) {
    const size = `${viewport.width}×${viewport.height}`;

    test(`${size}: 상세는 화면 높이의 오른쪽 옆 패널이고 손잡이가 없으며 언어 상자가 비킨다`, async ({
      page,
    }) => {
      await installMockBackend(page, { expandMapMenu: false });
      await page.setViewportSize(viewport);
      await openMap(page);
      await openLibrary(page);
      const panel = await settledBox(page.locator(".ku-side-panel"));
      expect(
        Math.abs(panel.x + panel.width - viewport.width),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(panel.height - viewport.height)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(panel.width - Math.min(360, viewport.width / 2)),
      ).toBeLessThanOrEqual(1);
      await expect(page.locator(".ku-side-handle")).toBeHidden();
      const language = await settledBox(page.locator(".ku-language-trigger"));
      expect(language.x + language.width).toBeLessThanOrEqual(panel.x);
    });
  }
});

test.describe("경사도 버튼(설계 2장)", () => {
  const PLACES = [
    {
      name: "세로 좁은 화면",
      viewport: { width: 390, height: 844 },
      expandMapMenu: true,
    },
  ];
  for (const place of PLACES) {
    test(`${place.name}: 위성 바로 다음에 있고 누르면 선과 범례가 켜지며 다시 누르면 꺼진다`, async ({
      page,
    }) => {
      await installMockBackend(page, { expandMapMenu: place.expandMapMenu });
      await page.setViewportSize(place.viewport);
      await openMap(page);
      const names = await visibleActionNames(page);
      const satellite = names.indexOf("위성 지도로 전환");
      expect(satellite, names.join(", ")).toBeGreaterThanOrEqual(0);
      expect(names[satellite + 1], names.join(", ")).toBe("경사도");

      const legend = page.locator(".ku-slope-legend");
      // 목 경로 1(3°)은 기본 범례 첫 구간 색으로 그려진다
      const line = page.locator('.leaflet-overlay-pane path[stroke="#8BC34A"]');
      await expect(legend).toHaveCount(0);
      await setSlope(page, true);
      await expect(legend).toBeVisible();
      await expect(line).toHaveCount(1);
      await setSlope(page, false);
      await expect(legend).toHaveCount(0);
      await expect(line).toHaveCount(0);
    });
  }
});

test.describe("MOB-09 검색·즐겨찾기로 고른 건물", () => {
  const PLACES = [
    {
      name: "세로 360×780",
      viewport: { width: 360, height: 780 },
      edge: "top",
    },
    {
      name: "가로 740×360",
      viewport: { width: 740, height: 360 },
      edge: "left",
    },
  ];
  const PICKS = [
    { name: "검색", open: openLibrary },
    { name: "즐겨찾기", open: openFavoriteLibrary },
  ];
  for (const place of PLACES) {
    for (const pick of PICKS) {
      test(`${place.name} ${pick.name}: 선택된 이름이 상세에 가리지 않는다`, async ({
        page,
      }) => {
        await seedFavorite(page);
        await installMockBackend(page, { expandMapMenu: false });
        await page.setViewportSize(place.viewport);
        await openMap(page);
        await pick.open(page);
        const panel = await settledBox(page.locator(".ku-side-panel"));
        const label = await settledBox(
          page.locator(".ku-building-label--selected"),
        );
        if (place.edge === "top")
          expect(label.y + label.height / 2).toBeLessThan(panel.y);
        else expect(label.x + label.width / 2).toBeLessThan(panel.x);
      });
    }
  }
});
