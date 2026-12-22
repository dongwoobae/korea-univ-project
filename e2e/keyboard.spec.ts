import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 7·8장

async function openMap(page: Page) {
  await page.goto("/");
  await expect(page.locator(".ku-quick-bar")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

function quick(page: Page, name: string) {
  return page.locator(".ku-quick-bar").getByRole("button", { name });
}

function menuButton(page: Page, name: RegExp) {
  return page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name });
}

function marker(page: Page, name: string) {
  return page.locator(".leaflet-marker-pane").getByRole("button", {
    name,
    exact: true,
  });
}

test("키보드만으로 시설을 켜고 목록에서 골라 정보창을 닫고, 묶음과 지하철역을 연다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await installMockBackend(page);
  await openMap(page);
  const { keyboard } = page;
  // 누를 때는 초점 고리가 뜨지 않는다
  const map = page.getByRole("region", { name: "캠퍼스 지도" });
  await map.click({ position: { x: 190, y: 500 } });
  await expect(map).toBeFocused();
  expect(
    await map.evaluate((node) => getComputedStyle(node, "::after").content),
  ).toBe("none");
  await quick(page, "엘리베이터").press("Enter");
  await quick(page, "경사로").press("Space");
  await keyboard.press("Tab");
  await expect(quick(page, "장애인 주차")).toBeInViewport({ ratio: 1 });

  await menuButton(page, /^목록/).press("Enter");
  await page
    .locator(".ku-map-browse-list button", { hasText: "중앙 엘리베이터" })
    .press("Enter");
  const popup = page.locator(".leaflet-popup-content");
  await expect(popup).toBeFocused();
  await expect(
    page.locator(".leaflet-popup-close-button"),
  ).toHaveAccessibleName("닫기");
  await keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(menuButton(page, /^목록/)).toBeFocused();

  // 마커에서 연 정보창은 마커로 돌아온다. Enter가 두 번 처리되면 열렸다 닫힌다
  const elevator = marker(page, "중앙도서관 · 중앙 엘리베이터 · 1층");
  for (const key of ["Enter", "Space"]) {
    await elevator.press(key);
    await expect(popup).toBeFocused();
    await keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(elevator).toBeFocused();
  }

  const zoomIn = page.getByRole("button", { name: "확대" });
  await expect(zoomIn).toHaveAttribute("aria-disabled", "false");
  await zoomIn.press("Enter");
  await expect(zoomIn).toHaveAttribute("aria-disabled", "true");
  // 확대가 움직이는 사이의 누름은 Leaflet이 버린다
  await expect(async () => {
    await page.getByRole("button", { name: "축소" }).press("Enter");
    await expect(marker(page, "3 시설")).toBeVisible({ timeout: 500 });
  }).toPass();
  await marker(page, "3 시설").press("Enter");
  await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(0);
  await expect(page.locator(".leaflet-marker-icon:focus")).toHaveAccessibleName(
    "중앙광장 경사로",
  );

  await marker(page, "고려대역").press("Enter");
  const detail = page.locator(".ku-side-panel");
  await expect(detail).toBeFocused();
  await keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(marker(page, "고려대역")).toBeFocused();
});

test("Esc는 메뉴 패널, 정보창, 건물 상세 차례로 하나씩 닫고, 요청을 보내는 중에는 아무것도 닫지 않는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page, { expandMapMenu: false });
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/facility-requests", async (route) => {
    await answered;
    await route.fallback();
  });
  await openMap(page);
  await quick(page, "경사로").click();
  await menuButton(page, /^검색/).click();
  await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
  await page.locator('.ku-search-result[data-kind="building"]').click();
  const detail = page.locator(".ku-side-panel");
  await expect(detail).toBeVisible();

  await page.getByRole("button", { name: "시설 등록 요청" }).click();
  const dialog = page.getByRole("dialog", { name: "시설 등록 요청" });
  await dialog.getByLabel("시설 유형 *").selectOption("elevator");
  const submit = dialog.getByRole("button", { name: "요청 보내기" });
  await expect(submit).toBeEnabled();
  await submit.click();
  await page.keyboard.press("Escape");
  await expect(detail).toHaveAttribute("data-visible", "true");
  await expect(dialog).toBeVisible();
  answer();
  await expect(dialog.getByRole("status")).toContainText("요청을 보냈어요");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await marker(page, "중앙광장 경사로").click();
  const popup = page.locator(".leaflet-popup-content");
  await expect(popup).toBeVisible();
  await menuButton(page, /^필터/).click();
  const filter = page.locator("#map-filter-panel");
  await expect(filter).toBeVisible();
  // 지도 바탕의 Esc는 Leaflet이 먼저 듣는다
  await page.locator(".leaflet-container").focus();
  await page.keyboard.press("Escape");
  await expect(filter).toHaveCount(0);
  await expect(popup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(detail).toHaveAttribute("data-visible", "true");
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
});

test("화면 밖으로 나간 역의 상세를 닫아도 지도가 역으로 끌려가지 않는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page);
  await openMap(page);
  const station = marker(page, "안암역");
  await station.click();
  const detail = page.locator(".ku-side-panel");
  await expect(detail).toHaveAttribute("data-visible", "true");
  const zoomIn = page.getByRole("button", { name: "확대" });
  await expect(async () => {
    await zoomIn.click();
    await expect(zoomIn).toHaveAttribute("aria-disabled", "true", {
      timeout: 500,
    });
  }).toPass();
  await expect(station).not.toBeInViewport();
  await detail.getByRole("button", { name: "닫기" }).last().click();
  await expect(detail).toHaveCount(0);
  await expect(page.locator(".leaflet-container")).toBeFocused();
  await expect(station).not.toBeInViewport();
});

test("언어를 바꾸면 시설·묶음·명소·지하철역 마커의 이름이 바뀐다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page);
  await openMap(page);
  await quick(page, "엘리베이터").click();
  await page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "명소", exact: true })
    .click();
  await expect(marker(page, "2 시설")).toBeVisible();
  await page.getByTitle("English").click();
  for (const name of ["2 facilities", "Squirrel Trail", "Goryeodae Station"]) {
    await expect(marker(page, name)).toBeVisible();
    await expect(marker(page, name)).toHaveAttribute("title", name);
  }
  await marker(page, "2 facilities").click();
  await expect(
    marker(page, "Central Library · Central Elevator · Floor 1"),
  ).toBeVisible();
  await page.getByTitle("中文").click();
  await expect(marker(page, "중앙도서관 · 中央电梯 · 1层")).toBeVisible();
});
