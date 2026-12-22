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

/** 로딩 막을 기다리는 까닭은 e2e/font-scale.spec.ts의 openMap. 글자 크기 줄은 언어와 상관없이 지도와 함께 붙는다 */
async function openMap(page: Page) {
  await page.goto("/");
  await expect(page.locator(".ku-font-scale")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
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
