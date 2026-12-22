import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

/** check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean) {
  const button = page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "경사도", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

/** 명소는 꺼진 채 시작한다(docs/specs/2026-12-22-ux-improvements-design.md 3장) */
async function turnOnLandmarks(page: Page) {
  await page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "명소", exact: true })
    .click();
}

test.describe("공개 지도 핵심 사용자 흐름", () => {
  test.beforeEach(async ({ page }) => {
    await installMockBackend(page);
  });

  test("지도와 핵심 컨트롤을 로드한다", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.getByPlaceholder("건물 검색...")).toBeVisible();
    await expect(page.getByRole("button", { name: "현 위치" })).toContainText(
      "현 위치",
    );
    await expect(
      page.getByRole("button", { name: "위성 지도로 전환" }),
    ).toContainText("위성");
    await expect(page.getByTitle("즐겨찾기")).toBeVisible();
    await expect(
      page.locator(".leaflet-overlay-pane path.leaflet-interactive").first(),
    ).toHaveAttribute("fill", "#963A32");
    await expect(page.locator('[data-testid^="landmark-marker-"]')).toHaveCount(
      0,
    );
    await turnOnLandmarks(page);
    await expect(
      page.locator('[data-testid^="landmark-marker-"]'),
    ).toContainText("🐿️");
    for (const name of ["배리어프리 시설", "캠퍼스 영역"])
      await expect(
        page.getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-expanded", "true");
    const attributionBox = await page.locator(".ku-attribution").boundingBox();
    expect(attributionBox?.x).toBe(20);
    const browseBox = await page
      .locator(".ku-map-browse-trigger")
      .boundingBox();
    expect(browseBox!.y + browseBox!.height).toBeLessThanOrEqual(
      attributionBox!.y,
    );
    const providerLinks = page.locator(
      ".ku-attribution a:not(.ku-attribution-logo)",
    );
    await expect(providerLinks).toHaveText([
      "OpenStreetMap",
      "CARTO",
      "Leaflet",
    ]);
    await expect(providerLinks.nth(0)).toHaveAttribute("target", "_blank");
    await expect(providerLinks.nth(0)).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
    await expect(providerLinks.nth(1)).toHaveAttribute(
      "href",
      "https://carto.com/attributions",
    );
    await expect(providerLinks.nth(1)).toHaveAttribute("target", "_blank");
    await expect(providerLinks.nth(2)).toHaveAttribute(
      "href",
      "https://leafletjs.com/",
    );
    // 공개 지도는 기본 컨트롤을 만들지 않는다. 만들어 두고 CSS로 가리면 그
    // 규칙이 전역이라 관리자 지도의 표기까지 함께 사라진다.
    await expect(page.locator(".leaflet-control-attribution")).toHaveCount(0);

    await page.getByRole("button", { name: "위성 지도로 전환" }).click();
    await expect(providerLinks).toHaveText([
      "OpenStreetMap",
      "Esri",
      "Leaflet",
    ]);
    await expect(providerLinks.nth(1)).toHaveAttribute(
      "href",
      "https://www.esri.com",
    );
    const satelliteBuilding = page
      .locator(".leaflet-overlay-pane path.leaflet-interactive")
      .first();
    await expect(satelliteBuilding).toHaveAttribute("fill", "#FF4D3D");
    await expect(satelliteBuilding).toHaveAttribute("fill-opacity", "0.42");
    await satelliteBuilding.click();
    await expect(page.getByText("중앙 엘리베이터")).toBeVisible();
  });

  test("건물 검색, 상세 패널, 즐겨찾기 영속성을 연결한다", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByText("중앙도서관", { exact: true }).last().click();

    await expect(page.getByText("중앙 엘리베이터")).toBeVisible();

    const rampRow = page
      .locator(".ku-facility-card")
      .filter({ hasText: "북측 진입로" });
    await expect(rampRow).toContainText("경사로");
    await expect(rampRow.locator("svg.lucide-trending-up")).toHaveCount(1);

    await page.getByRole("button", { name: "즐겨찾기 추가" }).click();
    await expect(
      page.getByRole("button", { name: "즐겨찾기 해제" }),
    ).toBeVisible();

    await page.reload();
    await page.getByTitle("즐겨찾기").click();
    await expect(page.getByText("즐겨찾기 (1)")).toBeVisible();
    await expect(
      page
        .locator(".ku-favorites-list")
        .getByText("중앙도서관", { exact: true }),
    ).toBeVisible();
  });

  test("시설 유형 필터와 명소·경사도 버튼이 지도 레이어를 제어한다", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toHaveCount(0);
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /경사로/ })
      .click();
    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="facility-marker-f-uninstalled"]'),
    ).toHaveCount(0);

    await turnOnLandmarks(page);
    await expect(page.locator('[data-testid^="landmark-marker-"]')).toHaveCount(
      1,
    );

    await setSlope(page, true);
  });

  test("영어와 중국어에서 시설과 명소 팝업을 번역한다", async ({ page }) => {
    await page.goto("/");
    await turnOnLandmarks(page);
    await page.getByTitle("English").click();

    await expect(page.getByPlaceholder("Search buildings...")).toBeVisible();
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /Ramp/ })
      .click();
    await page
      .locator('[data-testid="facility-marker-f-installed"]')
      .locator("..")
      .evaluate((marker: HTMLElement) => marker.click());
    await expect(page.getByText("Central Plaza Ramp")).toBeVisible();

    await page
      .locator('[data-testid^="landmark-marker-"]')
      .locator("..")
      .evaluate((marker: HTMLElement) => marker.click());
    await expect(
      page.locator(".leaflet-popup").getByText("Squirrel Trail"),
    ).toBeVisible();

    await page.getByTitle("中文").click();
    await expect(page.getByPlaceholder("搜索建筑...")).toBeVisible();
  });

  test("피드백을 서버로 제출하고 개인정보 안내를 제공한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    await page.goto("/");

    await page.getByTitle("피드백 보내기").click();
    await expect(
      page.getByText("이름·연락처는 수집하지 않습니다", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "시설 정보 수정" }).click();
    await page
      .getByLabel("내용")
      .fill("중앙광장 경사로 위치를 다시 확인해주세요.");
    await page.getByRole("button", { name: "제출하기" }).click();

    await expect(
      page.getByText("피드백이 접수되었습니다", { exact: false }),
    ).toBeVisible();
    expect(state.feedbackSubmissions).toHaveLength(1);
    expect(state.feedbackSubmissions[0]).toMatchObject({
      type: "facility",
      content: "중앙광장 경사로 위치를 다시 확인해주세요.",
    });
  });

  test("피드백 서버 제출 실패 시 재시도와 메일 대안을 제공한다", async ({
    page,
  }) => {
    await page.route("**/api/feedback", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "test failure" }),
      }),
    );
    await page.goto("/");

    await page.getByTitle("피드백 보내기").click();
    await page.getByLabel("내용").fill("제출 실패 상태를 확인합니다.");
    await page.getByRole("button", { name: "제출하기" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: "서버 제출에 실패했습니다" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "메일 앱으로 피드백 보내기" }),
    ).toHaveAttribute("href", /^mailto:/);
    await expect(page.getByRole("button", { name: "제출하기" })).toBeEnabled();
  });
});

test("건물 사진을 크게 보고 내려받는다", async ({ page }) => {
  const state = await installMockBackend(page);
  state.photos.push({
    id: 2,
    building_id: 1,
    url: "https://cdn.test/library-2.webp?t=1700000000001",
    caption: "열람실",
    caption_en: "Reading room",
    caption_zh: "阅览室",
    sort_order: 1,
  });
  await page.goto("/");
  await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
  await page.getByText("중앙도서관", { exact: true }).last().click();

  const open = page.getByRole("button", { name: "사진 크게 보기" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "중앙도서관", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("1 / 2");
  await expect(dialog).toContainText("정문");

  const href = await dialog
    .getByRole("link", { name: "사진 다운로드" })
    .getAttribute("href");
  const url = new URL(href!);
  expect(url.searchParams.get("t")).toBe("1700000000000");
  expect(url.searchParams.get("download")).toBe("중앙도서관-1.webp");

  await page.keyboard.press("ArrowRight");
  await expect(dialog).toContainText("2 / 2");
  await expect(dialog).toContainText("열람실");
  await dialog.getByRole("button", { name: "이전 사진" }).click();
  await expect(dialog).toContainText("1 / 2");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

test.describe("공개 지도 — 계단", () => {
  function stairsRow() {
    return {
      id: 50,
      name: "중앙광장 계단",
      gpx_file: null,
      kind: "stairs",
      note: "우회: 본관 엘리베이터",
      osm_way_id: 394382780,
      segments: [
        { lat: 37.5893, lng: 127.0325 },
        { lat: 37.5895, lng: 127.0328 },
      ],
      created_at: "2026-11-06T00:00:00Z",
      updated_at: "2026-11-06T00:00:00Z",
    };
  }

  test("계단은 회색 점선과 같은 무늬의 외곽선으로 경사로 선 아래에 그리고, 누르면 계단 팝업이 뜬다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    state.slopes.push(stairsRow());
    await page.goto("/");
    await setSlope(page, true);

    const line = page.locator(".leaflet-overlay-pane path.ku-stairs-line");
    await expect(line).toHaveCount(1);
    await expect(line).toHaveAttribute("stroke", "#78716C");
    await expect(line).toHaveAttribute("stroke-dasharray", "0 14");
    await expect(line).toHaveAttribute("stroke-linecap", "round");
    await expect(line).not.toHaveClass(/leaflet-interactive/);
    await expect(
      page.locator(
        ".leaflet-overlay-pane path.ku-slope-casing[stroke-dasharray='0 14']",
      ),
    ).toHaveCount(1);

    const order = await page
      .locator(".leaflet-overlay-pane path")
      .evaluateAll((paths) =>
        paths.map((path) =>
          path.classList.contains("ku-slope-casing")
            ? "casing"
            : path.classList.contains("ku-stairs-line")
              ? "stairs"
              : path.getAttribute("stroke") === "#8BC34A"
                ? "slope"
                : "other",
        ),
      );
    expect(order.lastIndexOf("casing")).toBeLessThan(order.indexOf("stairs"));
    expect(order.indexOf("stairs")).toBeLessThan(order.indexOf("slope"));

    await page.locator(".leaflet-overlay-pane path.ku-stairs-hit").click();
    const popup = page.locator(".leaflet-popup-content");
    await expect(popup.locator("strong")).toHaveText("계단");
    await expect(popup).toContainText("중앙광장 계단");
    await expect(popup).toContainText("우회: 본관 엘리베이터");

    await setSlope(page, false);
    await expect(line).toHaveCount(0);
  });
});

test.describe("공개 지도 — 경사도 범례", () => {
  function legendOf(page: Page) {
    return page.getByRole("group", { name: "경사도 범례" });
  }

  test("저장된 범례가 있으면 선 색과 눈금이 그 값을, 깨졌으면 기본값을 따른다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    state.slopeBands = {
      bands: [
        { name: "낮음", upperPercent: 6, color: "#2E7D32", description: "" },
        { name: "중간", upperPercent: 12, color: "#F9A825", description: "" },
        { name: "높음", upperPercent: null, color: "#6A1B9A", description: "" },
      ],
    };
    await page.goto("/");
    await setSlope(page, true);
    const legend = legendOf(page);
    await expect(
      legend.locator(".ku-slope-bands-bar").getByRole("button"),
    ).toHaveCount(3);
    await expect(legend.getByText("6%", { exact: true })).toBeVisible();
    await expect(legend.getByText("12%", { exact: true })).toBeVisible();
    // 목 경로 1은 3°(5.24%), 2는 7.2°(12.63%)다
    await expect(
      page.locator('.leaflet-overlay-pane path[stroke="#2E7D32"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('.leaflet-overlay-pane path[stroke="#6A1B9A"]'),
    ).toHaveCount(1);

    state.slopeBands = { bands: "broken" };
    await page.goto("/");
    await setSlope(page, true);
    await expect(
      legend.locator(".ku-slope-bands-bar").getByRole("button"),
    ).toHaveCount(4);
    await expect(
      page.locator('.leaflet-overlay-pane path[stroke="#8BC34A"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('.leaflet-overlay-pane path[stroke="#E53935"]'),
    ).toHaveCount(1);
  });
});
