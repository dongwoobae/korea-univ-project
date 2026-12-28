import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";
import { facilityToggle, facilityTogglesReady } from "./support/facilityToggle";

// 설계: docs/specs/2026-12-27-facility-names-and-icons-design.md

const WEB = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 667 };

type MockOptions = NonNullable<Parameters<typeof installMockBackend>[1]>;

async function openMap(
  page: Page,
  size: { width: number; height: number },
  options: MockOptions = {},
  edit?: (state: Awaited<ReturnType<typeof installMockBackend>>) => void,
) {
  const state = await installMockBackend(page, options);
  edit?.(state);
  await page.setViewportSize(size);
  await page.goto("/");
  await facilityTogglesReady(page);
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

const quick = facilityToggle;
const popup = (page: Page) => page.locator(".leaflet-popup-content");
const background = (target: Locator) =>
  target.evaluate((element) => getComputedStyle(element).backgroundColor);

async function openList(page: Page) {
  await page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name: /^목록/ })
    .click();
}

/** 이름이 길어 휴대폰 한 줄에 다 들어가지 않는 시설 */
const LONG = {
  name: "대강당과 SK미래관 사이 지하 연결통로 엘리베이터",
  floor_info: "지하 1층~지상 4층",
};

test("PC 목록과 정보창은 건물, 종류, 자리 차례이고 같은 말을 되풀이하지 않는다", async ({
  page,
}) => {
  await openMap(page, WEB);
  await quick(page, "엘리베이터").click();
  const row = page.locator(".ku-results li", { hasText: "1층 · 중앙" });
  await expect(row.locator("strong")).toHaveText("중앙도서관");
  // 종류는 묶음 머리글에 있어 눈에는 보이지 않고 낭독기에만 읽힌다
  await expect(row.locator(".ku-results-row")).toHaveAccessibleName(
    "중앙도서관 엘리베이터 1층 · 중앙",
  );
  await expect(
    row.getByRole("button", {
      name: "중앙도서관 · 엘리베이터 · 1층 · 중앙 즐겨찾기",
      exact: true,
    }),
  ).toBeVisible();

  await row.locator(".ku-results-row").click();
  await expect(popup(page)).toBeFocused();
  await expect(popup(page)).toHaveAccessibleName(
    "중앙도서관 엘리베이터 1층 · 중앙",
  );
  expect((await popup(page).innerText()).split(/\n+/)).toEqual([
    "중앙도서관",
    "엘리베이터",
    "1층 · 중앙",
    "1층 로비",
    "정보 수정 요청",
  ]);

  // 이름표는 전과 같다
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await page.locator('[data-testid="facility-marker-f-building"]').hover();
  await expect(page.locator(".ku-marker-label")).toHaveText(
    "중앙도서관 · 1층 엘리베이터",
  );
});

test("모바일 목록은 건물명이 제목이고, 건물이 없으면 시설 이름이 제목이다", async ({
  page,
}) => {
  await openMap(page, MOBILE);
  await quick(page, "엘리베이터").click();
  await quick(page, "경사로").click();
  await openList(page);
  const rows = page.locator(".ku-map-browse-copy");
  await expect(rows).toHaveCount(3);
  const texts = await rows.evaluateAll((items) =>
    items.map((item) => [...item.children].map((line) => line.textContent)),
  );
  expect(texts).toEqual(
    expect.arrayContaining([
      ["중앙도서관", "엘리베이터 · 1층 · 중앙"],
      ["중앙도서관", "엘리베이터 · 지하 1층"],
      ["중앙광장 경사로", "경사로"],
    ]),
  );
});

for (const theme of [undefined, "dark"] as const)
  test(`목록 아이콘은 지도 핀과 같은 색이다(${theme ?? "light"})`, async ({
    page,
  }) => {
    await openMap(page, WEB, { theme });
    await quick(page, "경사로").click();
    const pin = await background(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    );
    expect(pin).toBe("rgb(178, 86, 23)");
    expect(await background(page.locator(".ku-results-icon"))).toBe(pin);

    await page.setViewportSize(MOBILE);
    await page.reload();
    await quick(page, "경사로").click();
    await openList(page);
    const icon = page.locator(".ku-map-browse-icon");
    expect(await background(icon)).toBe(pin);
    await expect(icon).toHaveCSS("color", "rgb(255, 255, 255)");
  });

test("모바일 목록의 명소는 전과 같은 바탕이다", async ({ page }) => {
  await openMap(page, MOBILE);
  await page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name: /^필터/ })
    .click();
  await page.getByRole("switch", { name: /명소/ }).click();
  await page.keyboard.press("Escape");
  await openList(page);
  await expect(page.locator(".ku-map-browse-icon")).toHaveCSS(
    "border-top-width",
    "1px",
  );
  expect(await background(page.locator(".ku-map-browse-icon"))).not.toBe(
    "rgb(178, 86, 23)",
  );
});

test("글자 150%: 긴 자리도 모바일 목록에서 잘리지 않고, 정보창은 화면 안에 있다", async ({
  page,
}) => {
  await openMap(
    page,
    { width: 375, height: 550 },
    { fontScale: "150" },
    (state) => {
      state.facilities = state.facilities.filter(
        ({ id }) => id === "f-building",
      );
      Object.assign(state.facilities[0], LONG);
    },
  );
  await quick(page, "엘리베이터").click();
  await openList(page);
  const detail = page.locator(".ku-map-browse-copy > span");
  await expect(detail).toHaveText(
    "엘리베이터 · 지하 1층~지상 4층 · 대강당과 SK미래관 사이 지하 연결통로",
  );
  const { cut, height, lineHeight } = await detail.evaluate((element) => ({
    cut: element.scrollWidth > element.clientWidth,
    height: element.clientHeight,
    lineHeight: parseFloat(getComputedStyle(element).fontSize),
  }));
  expect(cut).toBe(false);
  expect(height).toBeGreaterThan(lineHeight * 2);

  await detail.click();
  await expect(popup(page)).toBeFocused();
  await expect
    .poll(async () => {
      const box = (await page
        .locator(".leaflet-popup-content-wrapper")
        .boundingBox())!;
      return (
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= 375 &&
        box.y + box.height <= 550
      );
    })
    .toBe(true);
});
