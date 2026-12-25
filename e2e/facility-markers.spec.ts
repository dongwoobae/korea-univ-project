import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-24-ux-remaining-design.md 5장

async function openMap(
  page: Page,
  edit?: (state: Awaited<ReturnType<typeof installMockBackend>>) => void,
) {
  const state = await installMockBackend(page, { expandMapMenu: false });
  edit?.(state);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
  return state;
}

const quick = (page: Page, name: string) =>
  page.locator(".ku-quick-bar").getByRole("button", { name });
const pin = (page: Page, id: string) =>
  page.locator(`[data-testid="facility-marker-${id}"]`);
const popup = (page: Page) => page.locator(".leaflet-popup-content");

async function box(page: Page, id: string) {
  const { x, y, width, height } = (await pin(page, id).boundingBox())!;
  return {
    width,
    height,
    centerX: x + width / 2,
    centerY: y + height / 2,
    bottom: y + height,
  };
}

/** 중앙 엘리베이터의 좌표가 화면에서 어디인지 건물 도형으로 잰다. 가로 2/5, 세로 가운데다 */
const elevatorPoint = (page: Page) =>
  page
    .locator(".leaflet-overlay-pane path.leaflet-interactive")
    .first()
    .evaluate((path) => {
      const { left, top, width, height } = path.getBoundingClientRect();
      return { x: left + width * 0.4, y: top + height * 0.5 };
    });

test("시설은 좌표에 가운데를 둔 24px 원이고, 누른 것만 끝이 좌표를 가리키는 핀이 된다", async ({
  page,
}) => {
  await openMap(page, (state) => {
    // 같은 종류의 가까운 엘리베이터와 묶이지 않게 한다
    state.facilities = state.facilities.filter(
      ({ id }) => id !== "f-building-untranslated",
    );
  });
  await quick(page, "엘리베이터").click();
  await quick(page, "주차").click();
  // 움직이는 사이의 확대는 Leaflet이 버린다
  await expect(async () => {
    await page.getByRole("button", { name: "확대", exact: true }).click();
    await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(0, {
      timeout: 700,
    });
  }).toPass();
  await expect
    .poll(async () => {
      const point = await elevatorPoint(page);
      const { width, height, centerX, centerY } = await box(page, "f-building");
      return (
        Math.round(width) === 24 &&
        Math.round(height) === 24 &&
        Math.abs(centerX - point.x) <= 2 &&
        Math.abs(centerY - point.y) <= 2
      );
    })
    .toBe(true);

  await pin(page, "f-building").click();
  await expect(popup(page)).toContainText("중앙 엘리베이터");
  await expect
    .poll(async () => {
      const point = await elevatorPoint(page);
      const { height, centerX, bottom } = await box(page, "f-building");
      return (
        height > 40 &&
        Math.abs(centerX - point.x) <= 2 &&
        Math.abs(bottom - point.y) <= 4
      );
    })
    .toBe(true);
  // 정보창이 핀을 덮지 않는다
  const tip = (await page.locator(".leaflet-popup-tip").boundingBox())!;
  const opened = await box(page, "f-building");
  expect(tip.y).toBeLessThan(opened.centerY - 17);
  expect((await box(page, "f-building-video")).height).toBeCloseTo(24, 0);

  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect
    .poll(async () => Math.round((await box(page, "f-building")).height))
    .toBe(24);
});

test("보이는 원보다 넓은 44px 자리에서 눌린다", async ({ page }) => {
  await openMap(page);
  await quick(page, "경사로").click();
  await expect(pin(page, "f-installed")).toBeVisible();
  const { centerX, centerY } = await box(page, "f-installed");
  await page.mouse.click(centerX + 20, centerY - 20);
  await expect(popup(page)).toContainText("중앙광장 경사로");
});

test("44px 넘게 떨어진 시설은 묶지 않는다", async ({ page }) => {
  await openMap(page, (state) => {
    const ramp = state.facilities.find(({ id }) => id === "f-installed")!;
    // 처음 확대(16)에서 위로 약 47px이다. 전에는 52px까지 묶었다
    state.facilities.push({ ...ramp, id: "f-apart", lat: 37.5902 });
  });
  await quick(page, "경사로").click();
  await expect(pin(page, "f-installed")).toBeVisible();
  await expect(pin(page, "f-apart")).toBeVisible();
  await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(0);
});
