import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-10-27-map-menu-design.md

const PHONES = [{ width: 360, height: 780 }];

function menuNav(page: Page) {
  return page.getByRole("navigation", { name: "지도 메뉴" });
}

function menuButton(page: Page, name: string | RegExp) {
  return menuNav(page).getByRole("button", {
    name,
    exact: typeof name === "string",
  });
}

async function seedCollapsed(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem("ku_menu_collapsed", "true"),
  );
}

async function seedFavorites(page: Page, count = 1) {
  const favorites =
    count === 1
      ? [{ id: 1, name: "중앙도서관", name_en: "Central Library" }]
      : Array.from({ length: count }, (_, index) => ({
          id: index + 1,
          name: `건물 ${index + 1}`,
          name_en: `Building ${index + 1}`,
        }));
  await page.addInitScript(
    (value) => localStorage.setItem("ku_favorites", value),
    JSON.stringify(favorites),
  );
}

async function accessibleNames(buttons: Locator) {
  return buttons.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("aria-label") ?? ""),
  );
}

/** 마커·폴리곤·팝업이 아닌 지도 바닥을 누른다 */
async function clickEmptyMap(page: Page, x: number, y: number) {
  const hit = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      if (!element?.closest(".leaflet-container")) return "지도 밖";
      if (
        element.closest(
          ".leaflet-interactive, .leaflet-marker-icon, .leaflet-popup",
        )
      )
        return "지도 위 요소";
      return "지도";
    },
    { x, y },
  );
  expect(hit, `(${x}, ${y})는 빈 지도여야 한다`).toBe("지도");
  await page.mouse.click(x, y);
}

async function expectTouchTarget(target: Locator, label: string) {
  const box = await target.boundingBox();
  expect(box, label).not.toBeNull();
  expect(box!.width, label).toBeGreaterThanOrEqual(44);
  expect(box!.height, label).toBeGreaterThanOrEqual(44);
}

test.describe("공개 지도 메뉴 — 웹 접기·펼치기", () => {
  test("처음 방문은 접혀 있고, 펼치면 새로 고쳐도 펼쳐져 있으며, 다시 접을 수 있다", async ({
    page,
  }) => {
    await installMockBackend(page, { expandMapMenu: false });
    await page.goto("/");
    await expect(menuNav(page)).toBeVisible();
    const names = await accessibleNames(menuNav(page).getByRole("button"));
    expect(names.map((name) => name.replace(/ \(\d+\)$/, ""))).toEqual([
      "메뉴 펼치기",
      "검색",
      "필터",
      "즐겨찾기",
      "목록",
      "다크모드",
    ]);
    await expect(page.locator(".ku-search-control")).toHaveCount(0);
    await expect(page.locator(".ku-filter-panel")).toHaveCount(0);
    await expect(page.locator(".ku-map-browse-trigger")).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("ku_menu_collapsed")),
    ).toBeNull();

    await menuButton(page, "메뉴 펼치기").click();
    await expect(page.locator(".ku-filter-panel")).toBeVisible();
    await expect(page.locator(".ku-map-browse-trigger")).toBeVisible();
    await expect(menuNav(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "메뉴 접기" })).toBeFocused();
    expect(
      await page.evaluate(() => localStorage.getItem("ku_menu_collapsed")),
    ).toBe("false");

    await page.reload();
    await expect(page.locator(".ku-filter-panel")).toBeVisible();
    await expect(menuNav(page)).toHaveCount(0);

    await page.getByRole("button", { name: "메뉴 접기" }).click();
    await expect(menuNav(page)).toBeVisible();
    await expect(menuButton(page, "메뉴 펼치기")).toBeFocused();
    await expect(page.locator(".ku-filter-panel")).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("ku_menu_collapsed")),
    ).toBe("true");
  });
});

test.describe("공개 지도 메뉴 — 웹 접힌 줄", () => {
  test.beforeEach(async ({ page }) => {
    await seedCollapsed(page);
  });

  test("필터를 바꿔도 열린 채이고, 지도를 끌면 남고 누르면 닫히며, 다시 열면 접은 절이 접힌 채다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.goto("/");

    await menuButton(page, "필터").click();
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /경사로/ })
      .click();
    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toBeVisible();
    await expect(page.locator("#map-filter-panel")).toBeVisible();
    await expect(menuButton(page, "필터 (1)")).toBeVisible();
    await page
      .getByRole("button", { name: "배리어프리 시설", exact: true })
      .click();

    await page.mouse.move(1000, 420);
    await page.mouse.down();
    await page.mouse.move(920, 380, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator("#map-filter-panel")).toBeVisible();

    await clickEmptyMap(page, 1150, 300);
    await expect(page.locator("#map-filter-panel")).toHaveCount(0);

    await menuButton(page, "필터 (1)").click();
    await expect(
      page.getByRole("button", { name: "배리어프리 시설" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  test("검색·즐겨찾기·목록에서 고르면 닫고 그 자리로 가며 초점은 명소면 정보창, 건물이면 줄 버튼으로 가고 검색어는 남는다", async ({
    page,
  }) => {
    await seedFavorites(page);
    await installMockBackend(page);
    await page.goto("/");

    await menuButton(page, "검색").click();
    const input = page.getByPlaceholder("건물 검색...");
    await input.fill("다람쥐길");
    await page.locator('.ku-search-result[data-kind="landmark"]').click();
    await expect(page.locator("#map-search-panel")).toHaveCount(0);
    // 명소는 정보창까지 열려 초점이 그리 간다(docs/specs/2026-12-22-ux-improvements-design.md 5.1)
    await expect(page.locator(".leaflet-popup-content")).toBeFocused();
    await menuButton(page, "검색").click();
    await expect(input).toHaveValue("다람쥐길");

    await menuButton(page, /^즐겨찾기/).click();
    await page
      .locator("#map-favorites-panel")
      .getByText("중앙도서관", { exact: true })
      .click();
    await expect(
      page.getByRole("complementary", { name: "중앙도서관 접근성 정보" }),
    ).toBeVisible();
    await expect(page.locator("#map-favorites-panel")).toHaveCount(0);
    await expect(menuButton(page, /^즐겨찾기/)).toBeFocused();
    // 상세가 열려도 줄은 남는다(멘토링 설계 6.2)
    await expect(menuNav(page)).toBeVisible();

    await menuButton(page, /^목록/).click();
    await page.getByRole("button", { name: /다람쥐길.*지도 보기/ }).click();
    await expect(page.locator("#map-browse-panel")).toHaveCount(0);
    await expect(page.locator(".leaflet-popup-content")).toBeFocused();
  });
});

test.describe("공개 지도 메뉴 — 모바일", () => {
  for (const size of PHONES) {
    test(`${size.width}×${size.height}: 아래 줄과 패널이 화면 안에 들고, 조작이 44px 이상이며, 지도 버튼·출처가 줄 위에 있다`, async ({
      page,
    }) => {
      await seedFavorites(page);
      await installMockBackend(page);
      await page.setViewportSize(size);
      await page.goto("/");

      const bar = page.locator(".ku-menu-nav--bar");
      // 이름은 기다리지 않고 한 번에 읽는다. 지도가 늦게 불려 오므로 줄이 그려진 뒤에 읽는다
      await expect(bar).toBeVisible();
      const buttons = bar.getByRole("button");
      const names = await accessibleNames(buttons);
      expect(names.map((name) => name.replace(/ \(\d+\)$/, ""))).toEqual([
        "검색",
        "필터",
        "즐겨찾기",
        "목록",
        "다크모드",
      ]);
      for (const button of await buttons.all()) {
        await expectTouchTarget(button, "줄 버튼");
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(box.y + box.height).toBeLessThanOrEqual(size.height + 0.5);
      }
      const barBox = (await bar.boundingBox())!;
      expect(
        Math.abs(barBox.y + barBox.height - size.height),
      ).toBeLessThanOrEqual(0.5);
      for (const selector of [".ku-attribution", ".ku-map-actions"]) {
        const box = (await page.locator(selector).boundingBox())!;
        expect(box.y + box.height, selector).toBeLessThanOrEqual(barBox.y);
      }
      const language = page.locator(".ku-language-trigger");
      await expect(language).toBeVisible();
      const languageBox = (await language.boundingBox())!;
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(size.width);

      for (const name of ["필터", /^즐겨찾기/, /^목록/]) {
        await menuButton(page, name).click();
        const panel = page.locator(".ku-menu-panel");
        await expect(panel).toBeVisible();
        const box = (await panel.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(barBox.y);
        expect(box.y).toBeGreaterThanOrEqual(
          languageBox.y + languageBox.height,
        );
        // 패널이 열린 동안 지도 버튼 열은 숨는다
        await expect(
          page.getByRole("button", { name: "현 위치" }),
        ).toBeHidden();
        for (const control of await panel.getByRole("button").all())
          await expectTouchTarget(control, "패널 안 조작");
        await menuButton(page, name).click();
        await expect(panel).toHaveCount(0);
      }
    });
  }
});
