import { expect, test, type Locator, type Page } from "@playwright/test";
import { mapPlace } from "./support/mapPlace";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-25-favorites-design.md

const MOBILE = { width: 375, height: 667 };
const WEB = { width: 1280, height: 800 };
const SIZES = [
  ["모바일", MOBILE],
  ["PC", WEB],
] as const;

type MockOptions = NonNullable<Parameters<typeof installMockBackend>[1]>;

/** PC에서는 메뉴를 접어야 즐겨찾기가 나온다 */
async function openMap(
  page: Page,
  size: { width: number; height: number },
  options: MockOptions = {},
) {
  const state = await installMockBackend(page, {
    expandMapMenu: false,
    ...options,
  });
  await page.setViewportSize(size);
  await page.goto("/");
  await ready(page);
  return state;
}

async function ready(page: Page) {
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
  await expect(
    page.locator(".leaflet-overlay-pane path.leaflet-interactive"),
  ).not.toHaveCount(0);
}

/** 중앙도서관(건물 1)과 그 엘리베이터, 건물이 없는 중앙광장 경사로, 지금은 없는 시설 */
async function seed(
  page: Page,
  buildings: unknown[] = [{ id: 1, name: "중앙도서관" }],
  facilities: string[] = ["f-building", "f-installed", "gone"],
) {
  await page.addInitScript(
    ([buildings, facilities]) => {
      if (localStorage.getItem("ku_favorites") !== null) return;
      localStorage.setItem("ku_favorites", JSON.stringify(buildings));
      localStorage.setItem("ku_facility_favorites", JSON.stringify(facilities));
    },
    [buildings, facilities] as const,
  );
}

const menuButton = (page: Page, name: RegExp) =>
  page
    .getByRole("navigation", { name: /지도 메뉴|Map menu/ })
    .getByRole("button", { name });
const quick = (page: Page, name: string) =>
  page.locator(".ku-quick-bar").getByRole("button", { name });
const popup = (page: Page) => page.locator(".leaflet-popup-content");
const list = (page: Page) => page.locator("#map-favorites-panel");
const star = (scope: Locator) =>
  scope.getByRole("button", { name: /즐겨찾기$/ });

async function openElevator(page: Page) {
  await quick(page, "엘리베이터").click();
  await menuButton(page, /^목록/).click();
  await page
    .locator(".ku-map-browse-list button", { hasText: "중앙 엘리베이터" })
    .click();
  await expect(popup(page)).toContainText("중앙 엘리베이터");
  await expect(popup(page)).toBeFocused();
}

test.describe("시설 담기", () => {
  for (const [name, size] of SIZES)
    test(`${name}: 정보창에서 담으면 지도는 그대로이고 새로 고쳐도 남는다`, async ({
      page,
    }) => {
      await openMap(page, size);
      await openElevator(page);
      const before = [await mapPlace(page), await popup(page).boundingBox()];
      await star(popup(page)).click();
      await expect(star(popup(page))).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".ku-toast")).toContainText(
        "이 브라우저에 저장돼요",
      );
      // Leaflet이 정보창 자리로 지도를 옮기면 0.25초 안에 움직인다
      await page.waitForTimeout(300);
      expect([await mapPlace(page), await popup(page).boundingBox()]).toEqual(
        before,
      );

      await page.reload();
      await ready(page);
      await menuButton(page, /^즐겨찾기 \(1\)/).click();
      await expect(list(page)).toContainText("중앙도서관");
      await expect(list(page)).toContainText("1층 엘리베이터");
    });

  for (const fontScale of ["100", "150"] as const)
    test(`글자 ${fontScale}%: ☆는 44px이고 정보창 닫기와 겹치지 않는다`, async ({
      page,
    }) => {
      await openMap(page, MOBILE, { fontScale });
      await openElevator(page);
      const box = (await star(popup(page)).boundingBox())!;
      const close = (await page
        .locator(".leaflet-popup-close-button")
        .boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const apart =
        box.x + box.width <= close.x ||
        close.x + close.width <= box.x ||
        close.y + close.height <= box.y;
      expect(apart).toBe(true);
    });

  test("건물 상세에서 시설을 담으면 건물도 담기고, 건물을 빼면 시설도 함께 빠진다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await menuButton(page, /^검색/).click();
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByRole("option").first().click();
    const panel = page.locator(".ku-side-panel");
    const card = (name: string) =>
      panel.locator(".ku-facility-card", { hasText: name });
    await star(card("중앙 엘리베이터")).click();
    const building = panel.getByRole("button", { name: "즐겨찾기 해제" });
    await expect(building).toHaveAttribute("aria-pressed", "true");
    // 지도에 나오지 않는 시설은 담아도 볼 곳이 없다
    await expect(card("북측 진입로")).toContainText("미설치");
    await expect(star(card("북측 진입로"))).toHaveCount(0);

    await building.click();
    await expect(star(card("중앙 엘리베이터"))).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.locator(".ku-toast")).toContainText(
      "중앙도서관의 시설 1곳도 함께 뺐어요",
    );
  });
});

test.describe("목록", () => {
  test("시설은 건물 아래에, 독립 시설은 따로 나오고 별이 붙은 줄만 센다", async ({
    page,
  }) => {
    await seed(page);
    await openMap(page, MOBILE);
    await menuButton(page, /^즐겨찾기 \(2\)/).click();
    await expect(list(page)).toContainText("즐겨찾기 (2)");
    await expect(list(page).locator(".ku-favorite-row")).toHaveText([
      "중앙도서관",
      "1층 엘리베이터",
      "중앙광장 경사로",
    ]);
    await expect(
      list(page).locator(".ku-favorite-row .lucide-corner-down-right"),
    ).toHaveCount(1);

    await list(page).getByRole("button", { name: "1층 엘리베이터" }).click();
    await expect(popup(page)).toContainText("중앙 엘리베이터");
    await menuButton(page, /^즐겨찾기/).click();
    await list(page).getByRole("button", { name: "중앙도서관" }).click();
    await expect(
      page.getByRole("complementary", { name: "중앙도서관 접근성 정보" }),
    ).toBeVisible();
  });

  test("영어에서는 건물 이름도 영어다", async ({ page }) => {
    await seed(page);
    await page.addInitScript(() => localStorage.setItem("ku_map_lang", "en"));
    await openMap(page, MOBILE);
    await menuButton(page, /^Favorites/).click();
    await expect(list(page).locator(".ku-favorite-row").first()).toHaveText(
      "Central Library",
    );
  });

  test("시설 정보를 받지 못해도 건물은 나오고 담은 것을 지우지 않는다", async ({
    page,
  }) => {
    await seed(page);
    await installMockBackend(page, { expandMapMenu: false });
    await page.route("**/api/facilities", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    await page.setViewportSize(MOBILE);
    await page.goto("/");
    await menuButton(page, /^즐겨찾기/).click();
    await expect(list(page).locator(".ku-favorite-row")).toHaveText([
      "중앙도서관",
    ]);
    expect(
      await page.evaluate(() => localStorage.getItem("ku_facility_favorites")),
    ).toBe('["f-building","f-installed","gone"]');
  });
});
