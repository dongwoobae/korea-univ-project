import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 10.2의 PR 1

/** 로딩 막을 기다리는 까닭은 e2e/font-scale.spec.ts의 openMap */
async function openMap(page: Page) {
  await page.goto("/");
  await expect(page.locator(".ku-font-scale")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

function menuButton(page: Page, name: RegExp) {
  return page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name });
}

function filterPanel(page: Page) {
  return page.locator("#map-filter-panel");
}

function mapButton(page: Page, name: string) {
  return page
    .locator(".ku-map-actions")
    .getByRole("button", { name, exact: true });
}

const landmark = (page: Page) =>
  page.locator('[data-testid^="landmark-marker-"]');

async function rect(locator: Locator) {
  return locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  });
}

test.describe("필터와 명소(설계 2·3장)", () => {
  test("375×667: 필터는 시설이 위인 두 칸을 펼쳐 시작하고 밀지 않고 다 보인다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    // 운영과 같은 여섯 종류
    state.facilityTypes.push(
      ...["장애인용 화장실", "자동문", "장애학생 휴게실"].map(
        (label, index) => ({
          ...state.facilityTypes[0],
          code: `extra_${index}`,
          label,
          sort_order: 10 + index,
        }),
      ),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^필터/).click();
    const headings = filterPanel(page).locator(".ku-filter-heading");
    await expect(headings).toHaveText(["배리어프리 시설", "캠퍼스 영역"]);
    for (const heading of await headings.all())
      await expect(heading).toHaveAttribute("aria-expanded", "true");
    await expect(filterPanel(page).locator(".ku-chip")).toHaveCount(10);
    await expect(filterPanel(page).getByRole("checkbox")).toHaveCount(0);
    await expect(filterPanel(page)).toContainText("지도 오른쪽 버튼에서");
    const overflow = await page
      .locator(".ku-menu-panel")
      .evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("첫 화면에 명소가 없고 지도 버튼이 켜고 끈다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await expect(landmark(page)).toHaveCount(0);
    const button = mapButton(page, "명소");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(landmark(page)).toHaveCount(1);
    await button.click();
    await expect(landmark(page)).toHaveCount(0);
  });

  test("명소를 검색해 고르면 명소가 켜진다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^검색/).click();
    await page.getByPlaceholder("건물 검색...").fill("다람쥐길");
    await page.locator('.ku-search-result[data-kind="landmark"]').click();
    await expect(landmark(page)).toHaveCount(1);
    await expect(mapButton(page, "명소")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("목록은 아무것도 켜지 않은 때와 화면 안에 없는 때를 구별하고 0을 보이지 않는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    for (const facility of state.facilities)
      if (facility.id === "f-installed") facility.lat = 37.5999;
    await openMap(page);
    const trigger = page.locator(".ku-map-browse-trigger");
    await expect(trigger).toHaveText("현재 지도 목록");
    await trigger.click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText("위쪽 버튼이나 필터에서 시설을 고르면");
    await filterPanel(page)
      .getByRole("button", { name: /경사로/ })
      .click();
    await expect(empty).toContainText("현재 화면과 선택한 필터에 해당하는");
  });

  test("시설을 받지 못하면 목록이 다시 시도를 보이고, 성공하면 고르라고 안내한다", async ({
    page,
  }) => {
    await installMockBackend(page);
    let fail = true;
    await page.route("**/api/facilities", (route) =>
      fail ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^목록/).click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText("시설 정보를 불러오지 못했어요");
    fail = false;
    await empty.getByRole("button", { name: "다시 시도" }).click();
    await expect(empty).toContainText("위쪽 버튼이나 필터에서 시설을 고르면");
  });

  test("펼친 웹 1024×600: 필터가 목록 버튼과 로고를 덮지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 1024, height: 600 });
    await openMap(page);
    const { bottom } = await rect(page.locator(".ku-filter-panel"));
    expect(bottom).toBeLessThanOrEqual(
      (await rect(page.locator(".ku-map-browse-trigger"))).top,
    );
    expect(bottom).toBeLessThanOrEqual(
      (await rect(page.locator(".ku-attribution"))).top,
    );
  });
});
