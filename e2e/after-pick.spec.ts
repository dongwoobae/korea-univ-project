import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";
import { facilityToggle, facilityTogglesReady } from "./support/facilityToggle";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 5·6장

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
});

async function openMap(page: Page) {
  await page.goto("/");
  await facilityTogglesReady(page);
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

function quick(page: Page, name: string) {
  return facilityToggle(page, name);
}

/** 마커도 같은 이름의 버튼이라 목록 안에서 찾는다 */
function browseRow(page: Page, name: string) {
  return page.locator(".ku-map-browse-list button", { hasText: name });
}

function menuButton(page: Page, name: RegExp) {
  return page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name });
}

test("목록에서 고르면 묶음이 풀리고 정보창이 열려 초점이 들어가며, 닫으면 목록 버튼으로 돌아온다", async ({
  page,
}) => {
  await installMockBackend(page);
  await openMap(page);
  await quick(page, "엘리베이터").click();
  await quick(page, "경사로").click();
  await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(1);

  const popup = page.locator(".leaflet-popup-content");
  // 가는 사이 그 종류를 끄면 열지 않는다
  await menuButton(page, /^목록/).click();
  await browseRow(page, "중앙광장 경사로").click();
  await quick(page, "경사로").click();
  await expect(page.locator(".ku-map-shell")).toHaveAttribute(
    "data-building-labels-visible",
    "true",
  );
  await quick(page, "경사로").click();
  await expect(
    page.locator('[data-testid="facility-marker-f-installed"]'),
  ).toBeVisible();
  // 버리지 않은 요청은 마커가 놓인 다음 프레임에 열린다
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  await expect(popup).toHaveCount(0);

  await page.getByRole("button", { name: "축소" }).click();
  await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(1);
  await menuButton(page, /^목록/).click();
  await browseRow(page, "1층 · 중앙").click();
  await expect(popup).toBeFocused();
  await expect(popup).toHaveAccessibleName("중앙도서관 엘리베이터 1층 · 중앙");
  await page.locator(".leaflet-popup-close-button").click();
  await expect(menuButton(page, /^목록/)).toBeFocused();

  // 이미 그 자리여서 지도가 움직이지 않아도 열린다
  await menuButton(page, /^목록/).click();
  await browseRow(page, "1층 · 중앙").click();
  await expect(popup).toBeFocused();
});

test("목록 줄을 두 번 눌러도 정보창이 열린다", async ({ page }) => {
  await installMockBackend(page);
  await openMap(page);
  await quick(page, "엘리베이터").click();
  await menuButton(page, /^목록/).click();
  await browseRow(page, "1층 · 중앙").dblclick();
  await expect(page.locator(".leaflet-popup-content")).toContainText(
    "1층 · 중앙",
  );
});

test("검색한 명소는 꺼져 있어도 정보창까지 열린다", async ({ page }) => {
  await installMockBackend(page);
  await openMap(page);
  await menuButton(page, /^검색/).click();
  await page.getByPlaceholder("건물·시설 검색").fill("다람쥐길");
  await page.locator('.ku-search-result[data-kind="landmark"]').click();
  await expect(page.locator(".leaflet-popup-content")).toContainText(
    "학생들이 쉬어가는 길",
  );
});

test("펼친 웹에서 검색한 명소의 정보창을 닫아도 결과 목록이 다시 펼쳐지지 않고, 정보창 이름은 언어를 따라간다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page);
  await openMap(page);
  await page.getByPlaceholder("건물·시설 검색").fill("다람쥐길");
  await page.locator('.ku-search-result[data-kind="landmark"]').click();
  const popup = page.locator(".leaflet-popup-content");
  await expect(popup).toBeFocused();
  await expect(popup).toHaveAccessibleName("다람쥐길");
  await page.getByTitle("English").click();
  await expect(popup).toHaveAccessibleName("Squirrel Trail");
  await popup.focus();
  await page.locator(".leaflet-popup-close-button").click();
  await expect(page.locator(".leaflet-container")).toBeFocused();
  await expect(page.locator(".ku-search-results")).toHaveCount(0);
});

test("화면 밖 시설 수를 알리고 누르면 모두 보이게 맞춘다", async ({ page }) => {
  const state = await installMockBackend(page);
  const base = state.facilities.find(({ id }) => id === "f-installed")!;
  state.facilities.push(
    { ...base, id: "f-north", lat: 37.5965, lng: 127.031 },
    { ...base, id: "f-east", lat: 37.5894, lng: 127.039 },
  );
  await openMap(page);
  await quick(page, "경사로").click();
  await menuButton(page, /^목록/).click();
  await page.getByRole("button", { name: "화면 밖 2곳 · 모두 보기" }).click();
  await expect(menuButton(page, /^목록/)).toHaveAccessibleName("목록 (3)");
  await menuButton(page, /^목록/).click();
  await expect(page.getByRole("button", { name: /모두 보기/ })).toHaveCount(0);
});

test("낮은 웹 화면에서 켠 시설이 많으면 패널이 로고를 덮지 않고 목록만 밀린다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 650 });
  const state = await installMockBackend(page);
  const base = state.facilities.find(({ id }) => id === "f-installed")!;
  for (let index = 0; index < 8; index += 1)
    state.facilities.push({ ...base, id: `f-near-${index}` });
  await openMap(page);
  await quick(page, "경사로").click();
  const rows = page.locator(".ku-results li");
  await expect(rows).toHaveCount(9);
  const panel = (await page.locator(".ku-home-panel").boundingBox())!;
  const logo = (await page.locator(".ku-attribution").boundingBox())!;
  expect(panel.y + panel.height).toBeLessThanOrEqual(logo.y);
  const filter = page.locator("#map-filter-panel");
  const before = await filter.boundingBox();
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows.last()).toBeInViewport({ ratio: 1 });
  expect(await filter.boundingBox()).toEqual(before);
});

test("위성에서는 테마를 바꿔도 사진이 그대로이고 마커 테두리가 흰색이다", async ({
  page,
}) => {
  await installMockBackend(page, { theme: "dark" });
  await openMap(page);
  await quick(page, "경사로").click();
  const marker = page.locator('[data-testid="facility-marker-f-installed"]');
  await expect(marker).toHaveCSS("border-top-color", "rgb(143, 135, 128)");
  await menuButton(page, /^필터/).click();
  await page.getByRole("button", { name: "위성", exact: true }).click();
  await expect(marker).toHaveCSS("border-top-color", "rgb(255, 255, 255)");

  await expect(page.locator(".leaflet-tile-pane")).toHaveCSS("filter", "none");
  const photo = page.locator(".leaflet-tile-pane > .leaflet-layer");
  await photo.evaluate((element) => element.setAttribute("data-kept", ""));
  await menuButton(page, /^라이트모드/).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  await expect(photo).toHaveAttribute("data-kept", "");
});

// docs/specs/2026-12-24-ux-remaining-design.md 3장, 2026-12-27-facility-names-and-icons-design.md 3장
for (const { theme, mixed } of [
  { theme: undefined, mixed: "rgb(71, 85, 105)" },
  { theme: "dark" as const, mixed: "rgb(100, 116, 139)" },
])
  test(`묶음은 한 종류면 그 시설의 색과 아이콘이고, 섞이면 회색에 숫자뿐이다(${theme ?? "light"})`, async ({
    page,
  }) => {
    const state = await installMockBackend(page, { theme });
    const ramp = state.facilities.find(({ id }) => id === "f-installed")!;
    state.facilities.push({ ...ramp, id: "f-near", lat: 37.58945 });
    await openMap(page);
    const cluster = page.getByTestId("facility-marker-cluster");

    await quick(page, "경사로").click();
    await expect(cluster).toHaveCount(1);
    await expect(cluster).toHaveCSS("background-color", "rgb(178, 86, 23)");
    await expect(cluster.locator(".lucide-trending-up")).toBeVisible();

    await quick(page, "엘리베이터").click();
    await expect(cluster).toHaveCount(1);
    await expect(cluster).toHaveCSS("background-color", mixed);
    await expect(cluster).toHaveText("4");
    await expect(cluster.locator("svg")).toHaveCount(0);
    const center = async (target: typeof cluster) => {
      const box = (await target.boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const [circle, count] = [
      await center(cluster),
      await center(cluster.locator("strong")),
    ];
    expect(Math.abs(circle[0] - count[0])).toBeLessThan(0.6);
    expect(Math.abs(circle[1] - count[1])).toBeLessThan(0.6);
  });
