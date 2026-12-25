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
      const places = async () => {
        const box = (await popup(page).boundingBox())!;
        return [
          ...(await mapPlace(page)),
          ...[box.x, box.y, box.width, box.height].map(Math.round),
        ];
      };
      const before = await places();
      await star(popup(page)).click();
      await expect(star(popup(page))).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".ku-toast")).toContainText(
        "이 브라우저에 저장돼요",
      );
      // Leaflet이 정보창 자리로 지도를 옮기면 0.25초 안에 움직인다
      await page.waitForTimeout(300);
      expect(await places()).toEqual(before);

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

test("건물의 시설을 받지 못하면 건물을 뺄 수 없다. 시설만 남지 않는다", async ({
  page,
}) => {
  await seed(page);
  await installMockBackend(page, { expandMapMenu: false });
  await page.route("**/rest/v1/building_facilities*", (route) =>
    route.fulfill({ status: 500, body: "{}" }),
  );
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await ready(page);
  await menuButton(page, /^즐겨찾기/).click();
  await list(page).getByRole("button", { name: "중앙도서관" }).click();
  const panel = page.locator(".ku-side-panel");
  await expect(panel).toContainText("다시 시도");
  await expect(
    panel.getByRole("button", { name: "즐겨찾기 해제" }),
  ).toBeDisabled();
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

const GRAY = "#9CA3AF";
/** 지도 데이터의 차례. 0은 중앙도서관, 1은 담지 않은 우당교양관 */
const outline = (page: Page, index: number) =>
  page.locator(".leaflet-overlay-pane path.leaflet-interactive").nth(index);
const pin = (page: Page, id: string) =>
  page.locator(`[data-testid="facility-marker-${id}"]`);
const landmarks = (page: Page) =>
  page.locator('[data-testid^="landmark-marker-"]');
const bar = (page: Page) => page.locator(".ku-favorites-only");
const exit = (page: Page) =>
  bar(page).getByRole("button", { name: "즐겨찾기만 보기 끝내기" });
const label = (page: Page, name: string) =>
  page.locator(".ku-building-label", { hasText: name });
const mapButton = (page: Page, name: string) =>
  page.locator(".ku-map-actions").getByRole("button", { name, exact: true });

/** 담지 않은 건물을 하나 더 두고 연다 */
async function openWithOther(
  page: Page,
  size: { width: number; height: number },
  options: MockOptions = {},
) {
  const state = await installMockBackend(page, {
    expandMapMenu: false,
    ...options,
  });
  const ring = [
    [127.0329, 37.5889],
    [127.0333, 37.5889],
    [127.0333, 37.5892],
    [127.0329, 37.5892],
    [127.0329, 37.5889],
  ];
  state.buildings.push({
    ...state.buildings[0],
    id: 2,
    name: "우당교양관",
    name_en: "Woodang Hall",
    geojson: {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [ring] },
      properties: {},
    },
  });
  await page.setViewportSize(size);
  await page.goto("/");
  await ready(page);
}

async function viewFavorites(page: Page) {
  await menuButton(page, /^즐겨찾기/).click();
  await list(page).getByRole("button", { name: "즐겨찾기만 보기" }).click();
  await expect(bar(page)).toContainText("즐겨찾기만 보는 중");
}

/** 담은 것만 색과 이름이 있고 나머지는 회색이다 */
async function expectOnlyFavorites(page: Page, name = "중앙도서관") {
  await expect(outline(page, 1)).toHaveAttribute("stroke", GRAY);
  await expect(outline(page, 0)).not.toHaveAttribute("stroke", GRAY);
  // 건물 층을 다시 만들면 Leaflet이 옛 이름표를 0.2초 동안 흐리며 지운다
  await expect(label(page, name)).toHaveCount(1);
  await expect(label(page, name)).toHaveCSS("visibility", "visible");
  await expect(label(page, name)).toHaveCSS("opacity", "1");
}

test.describe("즐겨찾기만 보기", () => {
  for (const [name, size] of SIZES)
    test(`${name}: 담은 것만 보이고, 끝내면 켜 둔 필터로 돌아간다`, async ({
      page,
    }) => {
      await seed(page);
      await openWithOther(page, size);
      await quick(page, "경사로").click();
      if (size === MOBILE) {
        await menuButton(page, /^필터/).click();
        await page.getByRole("switch", { name: "캠퍼스 명소" }).click();
        await page.keyboard.press("Escape");
      } else await mapButton(page, "명소").click();
      await expect(landmarks(page)).toHaveCount(1);

      await viewFavorites(page);
      await expect(list(page)).toHaveCount(0);
      await expect(page.locator(".ku-quick-bar-track")).toHaveCount(0);
      await expectOnlyFavorites(page);
      await expect(label(page, "우당교양관")).toHaveCSS("visibility", "hidden");
      await expect(pin(page, "f-building")).toBeVisible();
      await expect(pin(page, "f-installed")).toBeVisible();
      await expect(pin(page, "f-building-untranslated")).toHaveCount(0);
      await expect(landmarks(page)).toHaveCount(0);
      await expect(
        page.locator('.leaflet-overlay-pane path[stroke-dasharray="5 4"]'),
      ).toHaveCount(0);
      await expect(page.getByRole("button", { name: "안암역" })).toHaveCount(0);
      // 시설이 건물 어디에 있든 이름이 마커 위에 그려진다
      expect(
        await page.evaluate(() => {
          const layer = (name: string) =>
            Number(
              getComputedStyle(document.querySelector(`.leaflet-${name}-pane`)!)
                .zIndex,
            );
          return (
            layer("buildingLabels") > layer("marker") &&
            layer("buildingLabels") < layer("popup")
          );
        }),
      ).toBe(true);
      // 핀이 건물 가운데에 서도 이름을 가리지 않는다
      const nameBox = (await label(page, "중앙도서관").boundingBox())!;
      const pinBox = (await pin(page, "f-building").boundingBox())!;
      expect(nameBox.y).toBeGreaterThanOrEqual(pinBox.y + pinBox.height);
      // 담은 곳이 모두 화면 안이고 떠 있는 것에 가리지 않는다
      await expect
        .poll(() =>
          page.evaluate(() => {
            const targets = document.querySelectorAll(
              '[data-testid="facility-marker-f-building"], [data-testid="facility-marker-f-installed"], .ku-building-label--favorite',
            );
            return [...targets].every((target) => {
              const box = target.getBoundingClientRect();
              const covers = document.querySelectorAll(
                ".ku-favorites-only, .ku-menu-nav, .ku-map-actions button",
              );
              return (
                box.left >= 0 &&
                box.right <= innerWidth &&
                box.top >= 0 &&
                box.bottom <= innerHeight &&
                [...covers].every((cover) => {
                  const other = cover.getBoundingClientRect();
                  return (
                    box.right <= other.left ||
                    other.right <= box.left ||
                    box.bottom <= other.top ||
                    other.bottom <= box.top
                  );
                })
              );
            });
          }),
        )
        .toBe(true);

      await exit(page).click();
      await expect(bar(page)).toHaveCount(0);
      await expect(quick(page, "경사로")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(landmarks(page)).toHaveCount(1);
      await expect(pin(page, "f-building")).toHaveCount(0);
      await expect(outline(page, 1)).not.toHaveAttribute("stroke", GRAY);
    });

  test("회색 건물도 열리고, 닫으면 다시 회색이며, 경사도를 켜도 보기가 남는다", async ({
    page,
  }) => {
    await seed(page);
    await openWithOther(page, WEB);
    await viewFavorites(page);
    await outline(page, 1).click();
    const detail = page.getByRole("complementary", {
      name: "우당교양관 접근성 정보",
    });
    await expect(detail).toBeVisible();
    await expect(outline(page, 1)).not.toHaveAttribute("stroke", GRAY);
    // 모드를 바꾸면 건물 층을 새로 만든다. 새 도형도 닫을 때 돌아와야 한다
    await menuButton(page, /다크/).click();
    await expect(outline(page, 1)).not.toHaveAttribute("stroke", GRAY);
    await detail.getByRole("button", { name: "닫기" }).first().click();
    await expect(outline(page, 1)).toHaveAttribute("stroke", GRAY);

    await mapButton(page, "경사도").click();
    await expect(page.locator(".ku-slope-legend")).toBeVisible();
    await expect(bar(page)).toBeVisible();
    // 키보드로 끝내면 초점이 사라진 버튼 대신 즐겨찾기로 간다
    await exit(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".ku-slope-legend")).toHaveCount(0);
    await expect(menuButton(page, /^즐겨찾기/)).toBeFocused();
  });

  test("필터는 모두 꺼져 보이고, 하나를 켜면 보기가 끝나며 그것만 켜진다", async ({
    page,
  }) => {
    await seed(page);
    await openWithOther(page, WEB);
    await quick(page, "경사로").click();
    await viewFavorites(page);
    await menuButton(page, /^필터/).click();
    const filter = page.locator("#map-filter-panel");
    await expect(
      filter.locator(
        ":is(.ku-facility-tile, .ku-campus-chip)[aria-pressed=true]",
      ),
    ).toHaveCount(0);
    await filter.getByRole("button", { name: "엘리베이터" }).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(page.locator(".ku-quick-bar [aria-pressed=true]")).toHaveText([
      "엘리베이터",
    ]);
    await expect(outline(page, 1)).not.toHaveAttribute("stroke", GRAY);
  });

  test("검색에서 명소를 고르면 보기가 끝나고 명소가 켜진다", async ({
    page,
  }) => {
    await seed(page);
    await openWithOther(page, MOBILE);
    await viewFavorites(page);
    await menuButton(page, /^검색/).click();
    await page.getByPlaceholder("건물 검색...").fill("다람쥐길");
    await page.locator('.ku-search-result[data-kind="landmark"]').click();
    await expect(landmarks(page)).toHaveCount(1);
    await expect(bar(page)).toHaveCount(0);
  });

  test("정보창에서 마지막 하나를 빼면 보기가 끝난다", async ({ page }) => {
    await seed(page, [], ["f-installed"]);
    await openWithOther(page, MOBILE);
    await quick(page, "엘리베이터").click();
    await viewFavorites(page);
    // 한 곳뿐이어도 끝까지 다가가지 않는다
    await expect(mapButton(page, "확대")).toHaveAttribute(
      "aria-disabled",
      "false",
    );
    await pin(page, "f-installed").click();
    await star(popup(page)).focus();
    await page.keyboard.press("Enter");
    await expect(bar(page)).toHaveCount(0);
    await expect(popup(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toBeFocused();
    await expect(quick(page, "엘리베이터")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("다크·위성·언어를 바꿔도 담은 것만 색과 이름이 있다", async ({
    page,
  }) => {
    await seed(page);
    await openWithOther(page, WEB);
    await viewFavorites(page);
    await menuButton(page, /다크/).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectOnlyFavorites(page);
    await mapButton(page, "위성 지도로 전환")
      .or(page.locator(".ku-map-actions button", { hasText: "위성" }))
      .first()
      .click();
    await expect(page.locator(".ku-attribution")).toContainText("Esri");
    await expectOnlyFavorites(page);
    await page.getByTitle("English").click();
    await expect(bar(page)).toContainText("Showing only favorites");
    await expectOnlyFavorites(page, "Central Library");
  });

  test("담은 역도 나온다", async ({ page }) => {
    await seed(page, [{ id: 9000002, name: "안암역" }], []);
    await openWithOther(page, MOBILE);
    await viewFavorites(page);
    await expect(page.getByRole("button", { name: "안암역" })).toBeInViewport();
    await expect(page.getByRole("button", { name: "고려대역" })).toHaveCount(0);
    await expect(outline(page, 0)).toHaveAttribute("stroke", GRAY);
  });

  test("목록 버튼을 다시 누르거나, 사용법을 다시 보거나, 새로 고치면 평소 지도다", async ({
    page,
  }) => {
    await seed(page);
    await openWithOther(page, MOBILE);
    await viewFavorites(page);
    await menuButton(page, /^즐겨찾기/).click();
    const view = list(page).getByRole("button", { name: "즐겨찾기만 보기" });
    await expect(view).toHaveAttribute("aria-pressed", "true");
    await view.click();
    await expect(bar(page)).toHaveCount(0);

    await viewFavorites(page);
    await menuButton(page, /^필터/).click();
    await page.getByRole("button", { name: "사용법 다시 보기" }).click();
    await expect(page.locator(".ku-guide-card")).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await viewFavorites(page);
    await page.reload();
    await ready(page);
    await expect(page.locator(".ku-quick-bar-track")).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
  });

  test("담은 것이 없으면 버튼이 없다", async ({ page }) => {
    await openMap(page, MOBILE);
    await menuButton(page, /^즐겨찾기/).click();
    await expect(list(page)).toContainText("즐겨찾기한 곳이 없어요");
    await expect(list(page).getByRole("button")).toHaveCount(0);
  });
});
