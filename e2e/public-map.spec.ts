import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

function mobileMenuButton(page: Page, name: string | RegExp) {
  return page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name, exact: typeof name === "string" });
}

/** check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean) {
  const button = page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "경사도", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

const currentTileZoom = (page: Page) =>
  page.locator(".leaflet-tile").evaluateAll((tiles) =>
    Math.max(
      ...tiles.map((tile) => {
        const match = (tile as HTMLImageElement).src.match(
          /light_all\/(\d+)\//,
        );
        return match ? Number(match[1]) : 0;
      }),
    ),
  );

test("건물명 라벨은 가까이 확대하면 은은하게 표시되고 언어를 반영한다", async ({
  page,
}) => {
  await installMockBackend(page);
  await page.goto("/");

  const map = page.locator(".leaflet-container");
  const mapShell = page.locator(".ku-map-shell");
  const buildingLabel = page.locator(".ku-building-label");

  await expect(buildingLabel).toHaveCount(1);
  await expect(mapShell).toHaveAttribute(
    "data-building-labels-visible",
    "false",
  );
  await expect(buildingLabel).toBeHidden();

  await page.getByTitle("English").click();
  await expect(buildingLabel).toHaveText("Central Library");

  await map.dblclick({ position: { x: 600, y: 400 } });
  await expect(mapShell).toHaveAttribute(
    "data-building-labels-visible",
    "true",
  );
  await expect(buildingLabel).toBeVisible();

  await page
    .locator(".leaflet-overlay-pane path.leaflet-interactive")
    .first()
    .dispatchEvent("mouseover", { clientX: 600, clientY: 400 });
  await expect(page.locator(".ku-map-tooltip")).toHaveCount(0);
});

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

  test("지도 위 UI의 더블클릭과 건물 툴팁을 지도에서 분리한다", async ({
    page,
  }) => {
    await page.goto("/");
    const building = page
      .locator(".leaflet-overlay-pane path.leaflet-interactive")
      .first();

    await building.hover();
    await expect(page.locator(".ku-map-tooltip")).toBeVisible();
    await building.click();
    await page.mouse.move(700, 120);
    await expect(page.locator(".ku-map-tooltip")).toHaveCount(0);

    const zoomBefore = await currentTileZoom(page);

    await page
      .locator(".ku-search-control")
      .dblclick({ position: { x: 300, y: 10 } });
    await page
      .locator(".ku-filter-panel")
      .dblclick({ position: { x: 300, y: 10 } });
    await page
      .locator(".ku-side-panel")
      .dblclick({ position: { x: 170, y: 400 } });
    await page.waitForTimeout(350);

    expect(await currentTileZoom(page)).toBe(zoomBefore);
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

  test("낮은 줌에서 라벨과 가까운 마커를 정리하고 확대하면 펼친다", async ({
    page,
  }) => {
    await page.goto("/");
    await turnOnLandmarks(page);

    await expect(page.getByTestId("landmark-label")).toHaveCount(0);
    await expect(page.getByTestId("subway-label")).toHaveCount(0);

    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /경사로/ })
      .click();
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /엘리베이터/ })
      .click();

    await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(1);
    await page
      .getByTestId("facility-marker-cluster")
      .locator("..")
      .evaluate((marker: HTMLElement) => marker.click());

    await expect(page.getByTestId("facility-marker-cluster")).toHaveCount(0);
    await expect(
      page.locator(
        '[data-testid^="facility-marker-"]:not([data-testid$="cluster"])',
      ),
    ).toHaveCount(3);
    // 유형별 클래스까지 봐야 세 마커가 모두 폴백 아이콘으로 떨어지는 회귀를 잡는다.
    await expect(
      page.locator(
        '[data-testid^="facility-marker-"]:not([data-testid$="cluster"]) svg.lucide-trending-up',
      ),
    ).toHaveCount(1);
    await expect(
      page.locator(
        '[data-testid^="facility-marker-"]:not([data-testid$="cluster"]) svg.lucide-elevator',
      ),
    ).toHaveCount(2);
    await expect(page.getByTestId("landmark-label")).toBeVisible();
    await expect(page.getByTestId("subway-label").first()).toBeVisible();
  });

  test("현재 지도 범위의 시설과 명소를 목록으로 탐색한다", async ({ page }) => {
    await page.goto("/");
    await turnOnLandmarks(page);

    const browseTrigger = page.getByRole("button", {
      name: /현재 지도 목록 1/,
    });
    await expect(browseTrigger).toBeVisible();
    await browseTrigger.click();
    await expect(
      page.getByRole("heading", { name: "현재 지도 안의 시설과 명소" }),
    ).toBeVisible();
    await expect(page.getByText("다람쥐길", { exact: true })).toBeVisible();
    const squirrelTrailRow = page.getByRole("button", {
      name: /다람쥐길.*지도 보기/,
    });
    await expect(squirrelTrailRow.locator(".ku-map-browse-icon")).toContainText(
      "🐿️",
    );

    await page.getByRole("button", { name: "현재 지도 목록 닫기" }).click();
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /경사로/ })
      .click();
    await expect(
      page.getByRole("button", { name: /현재 지도 목록 2/ }),
    ).toBeVisible();

    await page.getByRole("button", { name: /현재 지도 목록 2/ }).click();
    await page
      .getByRole("button", { name: /중앙광장 경사로.*지도 보기/ })
      .click();
    await expect(
      page.getByRole("heading", { name: "현재 지도 안의 시설과 명소" }),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toBeVisible();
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

  test("지도 영역 밖의 현재 위치는 이동하지 않고 안내한다", async ({
    page,
  }) => {
    await installMockBackend(page, {
      currentLocation: { latitude: 37.4, longitude: 127.1 },
    });
    await page.goto("/");

    await page.getByRole("button", { name: "현 위치" }).click();
    await expect(page.getByText("지도 영역 밖입니다")).toBeVisible();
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

  test("경사도를 켜면 지도 위에 구간 범례가 뜨고 경계 눈금만 늘 보인다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.goto("/");
    const legend = legendOf(page);
    await expect(legend).toHaveCount(0);

    await setSlope(page, true);
    await expect(legend).toBeVisible();
    for (const label of [
      "5.56%",
      "3.18°",
      "8.33%",
      "4.76°",
      "12.5%",
      "7.13°",
    ]) {
      await expect(legend.getByText(label, { exact: true })).toBeVisible();
    }
    for (const name of ["보도 기준 이내", "완화 범위", "특례 범위", "초과"]) {
      await expect(legend.getByText(name, { exact: true })).toHaveCount(0);
    }
    await expect(
      legend.locator(".ku-slope-bands-bar").getByRole("button"),
    ).toHaveCount(4);
    for (const name of [
      "보도 기준 이내, 5.56% 이하 (3.18°)",
      "완화 범위, 5.56–8.33% (3.18–4.76°)",
      "특례 범위, 8.33–12.5% (4.76–7.13°)",
      "초과, 12.5% 초과 (7.13°~)",
    ]) {
      await expect(
        legend.getByRole("button", { name, exact: true }),
      ).toBeVisible();
    }

    await setSlope(page, false);
    await expect(legend).toHaveCount(0);
  });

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

test.describe("공개 지도 — 경사도 범례 (모바일)", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

  test("필터를 여닫아도 남고, 탭으로 툴팁을 열고 닫으며, 출처와 버튼 열을 비키고 건물을 열면 숨는다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.goto("/");
    await setSlope(page, true);
    const legend = page.getByRole("group", { name: "경사도 범례" });
    await expect(legend).toBeVisible();
    const filter = mobileMenuButton(page, /^필터/);
    await filter.click();
    // 필터가 열린 동안은 버튼 열과 같은 규칙으로 숨는다
    await expect(legend).toBeHidden();
    await filter.click();
    await expect(legend).toBeVisible();

    const cell = legend.getByRole("button", { name: /^완화 범위,/ });
    await cell.tap();
    await expect(page.getByRole("tooltip")).toContainText(
      "완화 한도 1/12 이하",
    );
    await cell.tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await cell.tap();
    await page.getByRole("tooltip").tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);

    const legendBox = (await page.locator(".ku-slope-legend").boundingBox())!;
    const attributionBox = (await page
      .locator(".ku-attribution")
      .boundingBox())!;
    expect(legendBox.y + legendBox.height).toBeLessThanOrEqual(
      attributionBox.y,
    );
    // 범례와 높이가 겹치는 버튼만 본다(docs/specs/2026-10-28-font-scale-design.md 1.2)
    const besideLegend = await page
      .locator(".ku-map-actions button")
      .evaluateAll(
        (buttons, legend) =>
          buttons
            .map((button) => button.getBoundingClientRect())
            .filter(
              (box) =>
                box.width > 0 &&
                box.bottom > legend.y &&
                box.top < legend.y + legend.height,
            )
            .map((box) => box.left),
        legendBox,
      );
    expect(besideLegend.length).toBeGreaterThan(0);
    for (const left of besideLegend)
      expect(legendBox.x + legendBox.width).toBeLessThanOrEqual(left);

    await mobileMenuButton(page, "검색").click();
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByText("중앙도서관", { exact: true }).last().click();
    await expect(legend).toBeHidden();
  });
});
