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

test("마우스는 보이는 원만 눌려 옆의 경사도 선을 누를 수 있다", async ({
  page,
}) => {
  await openMap(page);
  await quick(page, "경사로").click();
  await expect(pin(page, "f-installed")).toBeVisible();
  const { centerX, centerY } = await box(page, "f-installed");
  const hits = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) =>
        Boolean(
          document.elementFromPoint(x, y)?.closest(".ku-facility-marker"),
        ),
      [x, y],
    );
  expect(await hits(centerX + 9, centerY)).toBe(true);
  expect(await hits(centerX + 18, centerY)).toBe(false);
});

/** 확대 18에서 가로로 약 28px 떨어진 경사로 둘. 이 확대부터는 묶지 않는다 */
async function openNeighbors(page: Page) {
  await openMap(page, (state) => {
    const ramp = state.facilities.find(({ id }) => id === "f-installed")!;
    state.facilities = [
      ramp,
      { ...ramp, id: "f-beside", name: "옆 경사로", lng: 127.03265 },
    ];
  });
  await quick(page, "경사로").click();
  await page.getByTestId("facility-marker-cluster").click();
  await expect(pin(page, "f-beside")).toBeVisible();
  await expect
    .poll(async () => {
      const gap =
        (await box(page, "f-beside")).centerX -
        (await box(page, "f-installed")).centerX;
      return gap > 24 && gap < 34;
    })
    .toBe(true);
}

const marker = (page: Page, id: string) =>
  page.locator(".ku-facility-marker", { has: pin(page, id) });

test.describe("손가락", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("보이는 원보다 넓은 44px 자리에서 눌린다", async ({ page }) => {
    await openMap(page);
    await quick(page, "경사로").tap();
    await expect(pin(page, "f-installed")).toBeVisible();
    const touch = (await marker(page, "f-installed").boundingBox())!;
    expect([touch.width, touch.height]).toEqual([44, 44]);
    const { centerX, centerY } = await box(page, "f-installed");
    await page.touchscreen.tap(centerX + 19, centerY - 19);
    await expect(popup(page)).toContainText("중앙광장 경사로");
  });

  test("가까운 두 시설은 보이는 원 어디를 눌러도 제 정보창이 열린다", async ({
    page,
  }) => {
    await openNeighbors(page);
    for (const [id, toward, name] of [
      ["f-installed", 10, "중앙광장 경사로"],
      ["f-beside", -10, "옆 경사로"],
    ] as const) {
      const { centerX, centerY } = await box(page, id);
      await page.touchscreen.tap(centerX + toward, centerY);
      await expect(popup(page)).toContainText(name);
      await page.keyboard.press("Escape");
      await expect(popup(page)).toHaveCount(0);
    }
  });
});

test("정보창이 열린 채 누를 자리가 바뀌어도 핀으로 남는다", async ({
  page,
}) => {
  await openNeighbors(page);
  await pin(page, "f-installed").click();
  await expect(marker(page, "f-installed")).toHaveClass(/ku-marker--open/);
  const narrow = (await marker(page, "f-installed").boundingBox())!.width;
  expect(narrow).toBeLessThan(44);
  // 확대하면 이웃과 멀어져 누를 자리가 넓어지고, 아이콘을 갈아 끼운다
  await page.getByRole("button", { name: "확대", exact: true }).click();
  await expect
    .poll(async () => (await marker(page, "f-installed").boundingBox())!.width)
    .toBe(44);
  await expect(popup(page)).toBeVisible();
  await expect(marker(page, "f-installed")).toHaveClass(/ku-marker--open/);
});

test("화면 오른쪽 끝에 걸친 시설에 키보드 초점이 가면 다 보이게 지도가 움직인다", async ({
  page,
}) => {
  await openNeighbors(page);
  const { centerX, centerY } = await box(page, "f-installed");
  // 원의 가운데가 화면 끝 5px 앞에 오도록 지도를 민다
  await page.mouse.move(300, 600);
  await page.mouse.down();
  await page.mouse.move(300 + (1275 - centerX), 600 + (150 - centerY), {
    steps: 12,
  });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await box(page, "f-installed")).centerX))
    .toBeGreaterThan(1268);
  await marker(page, "f-installed").focus();
  await expect
    .poll(async () => {
      const { centerX, width } = await box(page, "f-installed");
      return centerX + width / 2;
    })
    .toBeLessThanOrEqual(1280);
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
