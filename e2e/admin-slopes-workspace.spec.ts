import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import {
  leaveDialog,
  unloadBlocked,
  detailPanel,
} from "./support/adminWorkspace";

function listPanel(page: Page) {
  return page.getByRole("region", { name: "경사도 경로", exact: true });
}

function listRow(page: Page, name: string) {
  return listPanel(page).getByRole("button", { name: new RegExp(name) });
}

function routeLine(page: Page, id: number) {
  return page.locator(`path.ku-slope-route-${id}`);
}

function editPanel(page: Page, name: string) {
  return detailPanel(page, `${name} 편집`);
}

function newPanel(page: Page) {
  return detailPanel(page, "새 경로");
}

function editMap(page: Page) {
  return page.locator(".ku-slope-route-map");
}

function previewLines(page: Page) {
  return page.locator(
    ".leaflet-pane.slope-preview-pane path:not(.ku-slope-casing)",
  );
}

/** 공개 지도의 경사도 버튼. check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean) {
  const button = page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "경사도", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

interface Point {
  x: number;
  y: number;
}

// 목록 패널(왼쪽)·상세 패널(오른쪽)·줌 버튼에 가리지 않는 지도 위의 점들
const TWO_POINTS: Point[] = [
  { x: 540, y: 220 },
  { x: 660, y: 300 },
];
const THREE_POINTS: Point[] = [
  { x: 540, y: 220 },
  { x: 640, y: 300 },
  { x: 740, y: 380 },
];

function toolbar(page: Page) {
  return page.getByRole("toolbar", { name: "경로 편집 도구" });
}

function tool(page: Page, name: string) {
  return toolbar(page).getByRole("button", { name, exact: true });
}

/** 도구 바로 그리기를 켜고 점을 찍은 뒤 끝내기로 끝낸다 */
async function drawRoute(page: Page, points: Point[]) {
  const map = editMap(page);
  await tool(page, "그리기").click();
  for (const position of points) await map.click({ position });
  await tool(page, "끝내기").click();
}

function slopesRequest(url: URL) {
  return url.pathname.endsWith("/rest/v1/slope_segments");
}

/** 목 픽스처와 같은 저장 형식의 경로 행. 기본 선은 패널에 가리지 않는 지도 가운데 오른쪽에 놓인다 */
function slopeRow(overrides: Record<string, unknown>) {
  return {
    gpx_file: null,
    segments: [
      { lat: 37.5893, lng: 127.0335 },
      { lat: 37.5894, lng: 127.0337, slope: 2, distance: 20.3 },
    ],
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
    ...overrides,
  };
}

/** 경로 1 끝(37.5892, 127.0322)에 이어 붙은 OSM 계단과 손으로 그린 계단 */
function addStairs(state: MockState) {
  state.slopes.push(
    slopeRow({
      id: 70,
      name: "중앙광장 계단",
      kind: "stairs",
      note: "우회: 본관 엘리베이터",
      osm_way_id: 394382780,
      segments: [
        { lat: 37.5892, lng: 127.0322 },
        { lat: 37.5894, lng: 127.0324 },
      ],
      updated_at: "2026-11-06T00:00:00Z",
    }),
    slopeRow({
      id: 71,
      name: "본관 뒤 계단",
      kind: "stairs",
      note: null,
      osm_way_id: null,
      segments: [
        { lat: 37.5897, lng: 127.0331 },
        { lat: 37.5898, lng: 127.0333 },
      ],
      updated_at: "2026-11-05T00:00:00Z",
    }),
  );
}

test.describe("경사도 작업 화면 — 계단 목록·보기", () => {
  test("＋ 계단 그리기로 그린 계단은 좌표만 저장하고 보기 패널에 직접 그림으로 보인다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes");
    await listPanel(page)
      .getByRole("button", { name: "＋ 계단 그리기" })
      .click();
    await expect(page).toHaveURL(/\?new=stairs$/);
    const panel = detailPanel(page, "새 계단");
    await expect(panel.getByRole("group", { name: "경사 단위" })).toHaveCount(
      0,
    );

    await drawRoute(page, THREE_POINTS);
    await expect(
      page.locator(".leaflet-pane.slope-preview-pane path.ku-stairs-line"),
    ).toHaveCount(1);
    await panel.getByLabel("계단 이름").fill("본관 뒤 계단");
    await panel.getByLabel("설명 (선택)").fill("우회: 본관 엘리베이터");
    await panel.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("계단을 추가했어요")).toBeVisible();

    const saved = state.slopes.at(-1)!;
    expect(saved).toMatchObject({
      kind: "stairs",
      name: "본관 뒤 계단",
      note: "우회: 본관 엘리베이터",
      osm_way_id: null,
    });
    const points = saved.segments as Record<string, unknown>[];
    expect(points).toHaveLength(3);
    expect(
      points.every((point) => Object.keys(point).sort().join() === "lat,lng"),
    ).toBe(true);
    await expect(detailPanel(page, "본관 뒤 계단")).toContainText("직접 그림");
  });

  test("기존 계단을 고쳐 저장하면 OSM 번호는 남고 설명이 바뀐다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addStairs(state);
    await page.goto("/admin/dashboard/slopes?id=70");
    await detailPanel(page, "중앙광장 계단")
      .getByRole("button", { name: "계단 편집" })
      .click();
    await expect(page).toHaveURL(/\?id=70&edit=1$/);
    const panel = editPanel(page, "중앙광장 계단");
    await expect(panel.getByRole("checkbox")).toHaveCount(0);
    await panel.getByLabel("설명 (선택)").fill("우회: 국제관 엘리베이터");
    await panel.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("계단을 수정했어요")).toBeVisible();
    expect(state.slopes.find((row) => row.id === 70)).toMatchObject({
      note: "우회: 국제관 엘리베이터",
      osm_way_id: 394382780,
      kind: "stairs",
    });
  });
});

test.describe("경사도 작업 화면 — OSM 계단 후보", () => {
  function candidateLines(page: Page) {
    return page.locator("path.ku-stairs-candidate");
  }

  test("후보를 켜고 눌러 계단으로 확정하면 경사로 끝에 이어 저장하고 후보에서 빠진다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes");
    const toggle = listPanel(page).getByRole("button", {
      name: "OSM 계단 후보",
    });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(candidateLines(page)).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(candidateLines(page)).toHaveCount(2);
    await page.locator("path.ku-stairs-candidate-hit-394382780").click();
    await expect(page).toHaveURL(/\?osm=394382780$/);

    const panel = detailPanel(page, "OSM 계단 확정");
    await expect(panel.getByLabel("계단 이름")).toHaveValue("중앙광장 계단");
    const join = panel.getByRole("checkbox", {
      name: "정문-중앙광장 끝에 잇기 (1.1m)",
    });
    await expect(join).toBeChecked();
    await panel.getByRole("button", { name: "계단으로 확정" }).click();
    await expect(page.getByText("계단을 추가했어요")).toBeVisible();

    const saved = state.slopes.at(-1)!;
    expect(saved).toMatchObject({
      kind: "stairs",
      name: "중앙광장 계단",
      osm_way_id: 394382780,
    });
    expect((saved.segments as unknown[])[0]).toEqual({
      lat: 37.5892,
      lng: 127.0322,
    });
    await expect(candidateLines(page)).toHaveCount(1);
  });
});

/** 목록 조회(select=*). 편집 지도의 겹침용 조회(select=id,segments)와 가른다 */
function slopeListGet(route: Route) {
  return (
    route.request().method() === "GET" &&
    route.request().url().includes("select=*")
  );
}

test.describe("경사도 작업 화면 — 편집 패널", () => {
  test("수기 경로를 열어 값을 고쳐 저장한다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes");
    await listRow(page, "안암병원 정문 경사로").click();
    await detailPanel(page, "안암병원 정문 경사로")
      .getByRole("button", { name: "경로 편집" })
      .click();
    const detail = editPanel(page, "안암병원 정문 경사로");

    await expect(page).toHaveURL(/\?id=2&edit=1$/);
    await expect(detail.getByLabel("경로 이름")).toHaveValue(
      "안암병원 정문 경사로",
    );
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("7.2");
    // 데스크톱은 삭제를 보기 패널에만 둔다
    await expect(
      detail.getByRole("button", { name: "삭제", exact: true }),
    ).toHaveCount(0);

    await detail.getByLabel("구간 1 경사도").fill("9.4");
    await detail.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByText("경로가 수정되었어요")).toBeVisible();
    await expect(page).toHaveURL(/\?id=2$/);
    await expect(detailPanel(page, "안암병원 정문 경사로")).toBeVisible();
    const saved = state.slopes.find((row) => row.id === 2);
    const segments = saved!.segments as Array<Record<string, unknown>>;
    expect(segments[1].slope).toBe(9.4);
  });

  test("열어둔 사이 행이 바뀌면 덮어쓰지 않고 알린다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes?id=2&edit=1");
    const detail = editPanel(page, "안암병원 정문 경사로");
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("7.2");

    // 다른 곳에서 같은 행을 먼저 저장한 상황.
    const row = state.slopes.find((slope) => slope.id === 2)!;
    row.updated_at = "2026-09-01T00:00:00Z";

    await detail.getByLabel("구간 1 경사도").fill("9.4");
    await detail.getByRole("button", { name: "저장", exact: true }).click();

    await expect(
      page.getByText(
        "다른 곳에서 바뀌었거나 삭제된 경로예요. 새로고침해서 확인해주세요",
      ),
    ).toBeVisible();
    await expect(page).toHaveURL(/\?id=2&edit=1$/);
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("9.4");
    expect((row.segments as Array<Record<string, unknown>>)[1].slope).toBe(7.2);
  });

  test("구간 값을 넣어 저장하면 저장 포맷으로 들어간다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes?new=1");
    const detail = newPanel(page);
    await drawRoute(page, TWO_POINTS);

    await detail.getByLabel("경로 이름").fill("안암병원 정문 경사로");
    // 값이 비어 있으면 저장이 막힌다.
    await expect(
      detail.getByRole("button", { name: "저장", exact: true }),
    ).toBeDisabled();

    await detail.getByLabel("구간 1 경사도").fill("7.2");
    await detail.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByText("경로가 추가되었어요")).toBeVisible();
    // 픽스처 경로 1·2 다음 id다
    await expect(page).toHaveURL(/\?id=3$/);
    await expect(detailPanel(page, "안암병원 정문 경사로")).toBeVisible();

    // 픽스처에도 같은 이름의 행이 있어 name으로 find하면 그쪽이 잡힌다.
    // 방금 저장한 행은 POST 처리가 배열 끝에 push하므로 마지막 행이다.
    const saved = state.slopes[state.slopes.length - 1];
    expect(saved.name).toBe("안암병원 정문 경사로");
    expect(saved.gpx_file).toBeNull();

    const segments = saved.segments as Array<Record<string, unknown>>;
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({
      lat: expect.any(Number),
      lng: expect.any(Number),
    });
    expect(segments[1].slope).toBe(7.2);
    expect(typeof segments[1].distance).toBe("number");
    expect(segments[1].distance).toBeGreaterThan(0);
  });

  test("저장이 실패해도 그린 경로와 입력값이 남는다", async ({ page }) => {
    await installMockBackend(page, { authenticated: true });
    await page.route(slopesRequest, async (route) => {
      if (route.request().method() === "POST") {
        return route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          contentType: "application/json",
          body: JSON.stringify({ message: "서버 오류" }),
        });
      }
      return route.fallback();
    });
    await page.goto("/admin/dashboard/slopes?new=1");
    const detail = newPanel(page);
    await drawRoute(page, TWO_POINTS);

    await detail.getByLabel("경로 이름").fill("실패 시험");
    await detail.getByLabel("구간 1 경사도").fill("7.2");
    await detail.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByText(/저장 실패/)).toBeVisible();
    await expect(page).toHaveURL(/\?new=1$/);
    await expect(detail.getByLabel("경로 이름")).toHaveValue("실패 시험");
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("7.2");
  });

  test("편집기에서 저장한 경로가 공개 지도에 그대로 그려진다", async ({
    page,
  }) => {
    // 이 설계 전체가 "toStoredSegments의 출력을 SlopeLayer가 그대로 읽는다"에
    // 걸려 있다. 픽스처가 아니라 실제 저장 payload로 끝단을 확인한다.
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes?new=1");
    const detail = newPanel(page);
    await drawRoute(page, [
      { x: 540, y: 220 },
      { x: 600, y: 250 },
    ]);

    await detail.getByLabel("경로 이름").fill("끝단 시험 경사로");
    await detail.getByLabel("구간 1 경사도").fill("4");
    await detail.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page).toHaveURL(/\?id=3$/);

    await page.goto("/");
    await setSlope(page, true);

    // 4°(6.99%)는 기본 구간의 둘째 노랑이다. 픽스처의 두 행(3°, 7.2°)은 다른 구간이라 방금 저장한 경로만 잡힌다
    const saved = page.locator('path[stroke="#FFD600"]').first();
    await expect(saved).toBeVisible();

    await saved.dispatchEvent("click");
    const popup = page.locator(".leaflet-popup");
    await expect(popup).toContainText("끝단 시험 경사로");
    await expect(popup).toContainText("7.0%");
    await expect(popup).toContainText("4.0°");
  });

  test("퍼센트로 입력하면 도로 바꿔 저장한다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes?new=1");
    const detail = newPanel(page);
    await drawRoute(page, TWO_POINTS);

    await detail.getByLabel("경로 이름").fill("퍼센트 입력 시험");
    await detail
      .getByRole("group", { name: "경사 단위" })
      .getByRole("button", { name: "퍼센트(%)" })
      .click();
    await detail.getByLabel("구간 1 경사도").fill("12.5");
    await detail.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page).toHaveURL(/\?id=3$/);

    const saved = state.slopes[state.slopes.length - 1];
    const segments = saved.segments as Array<Record<string, unknown>>;
    // atan(0.125) = 7.12501634890…°. 반올림 없이 저장한다(2026-10-06 설계 2.2).
    expect(segments[1].slope as number).toBeCloseTo(7.1250163489, 9);
  });
});

test.describe("경사도 작업 화면 — 편집 지도", () => {
  test("폴리라인을 그리면 구간이 생기고 꼭짓점을 더 넣을 수 없다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes?new=1");
    const detail = newPanel(page);
    await drawRoute(page, THREE_POINTS);

    await expect(detail.getByLabel("구간 1 경사도")).toBeVisible();
    await expect(detail.getByLabel("구간 2 경사도")).toBeVisible();
    await expect(detail.getByLabel("구간 3 경사도")).toHaveCount(0);

    // 꼭짓점 삽입용 중간점 핸들이 없어야 한다.
    await expect(page.locator(".marker-icon-middle")).toHaveCount(0);

    // 꼭짓점을 오른쪽 클릭해도 지워지지 않아야 한다.
    await page.locator(".marker-icon").first().click({ button: "right" });
    await expect(detail.getByLabel("구간 1 경사도")).toBeVisible();
    await expect(detail.getByLabel("구간 2 경사도")).toBeVisible();

    // 선을 하나 그리면 그리기 버튼이 잠긴다.
    await expect(tool(page, "그리기")).toBeDisabled();
  });
});

test.describe("경사도 작업 화면 — 모바일", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  function mapBar(page: Page) {
    return page.getByRole("region", { name: "지도 편집", exact: true });
  }

  test("새 경로는 지도에서 경로 그리기로 그리고 완료하면 구간 카드가 생긴다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/slopes");
    await listPanel(page).getByRole("button", { name: "＋ 추가" }).click();
    const detail = newPanel(page);
    await expect(
      detail.getByRole("button", { name: "지도에서 경로 고치기" }),
    ).toHaveCount(0);

    await detail.getByRole("button", { name: "지도에서 경로 그리기" }).click();
    await expect(detail).toBeHidden();
    const bar = mapBar(page);
    const done = bar.getByRole("button", { name: "완료" });
    await tool(page, "그리기").click();
    // 그리는 동안 나가면 띠에서 그리기를 끝낼 도구가 없다
    await expect(done).toBeDisabled();
    for (const position of [
      { x: 120, y: 280 },
      { x: 260, y: 400 },
    ]) {
      await editMap(page).click({ position });
    }
    await tool(page, "끝내기").click();
    await done.click();

    await expect(detail).toBeVisible();
    await expect(detail.getByLabel("구간 1 경사도")).toBeVisible();
    await expect(detail.getByLabel("구간 2 경사도")).toHaveCount(0);
    await expect(
      detail.getByRole("button", { name: "지도에서 경로 고치기" }),
    ).toBeVisible();

    await detail.getByLabel("경로 이름").fill("모바일 새 경로");
    await detail.getByLabel("구간 1 경사도").fill("3");
    await detail.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByText("경로가 추가되었어요")).toBeVisible();
    await expect(detail).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/dashboard\/slopes$/);
    await expect(listRow(page, "모바일 새 경로")).toBeAttached();
  });
});

test.describe("경사도 작업 화면 — 저장 안 한 변경", () => {
  const ROUTE_2 = "안암병원 정문 경사로";

  /** 경로 2의 편집을 열고 구간 값을 고친다. 가드가 dirty를 받을 때까지 기다린다 */
  async function editValue(page: Page) {
    await page.goto("/admin/dashboard/slopes?id=2&edit=1");
    const detail = editPanel(page, ROUTE_2);
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("7.2");
    // 지도가 좌표를 다시 읽어 초안에 새 배열을 써넣는 것까지 기다린다
    await expect(previewLines(page).first()).toBeVisible();
    await expect.poll(() => unloadBlocked(page)).toBe(false);
    await detail.getByLabel("구간 1 경사도").fill("9.4");
    await expect.poll(() => unloadBlocked(page)).toBe(true);
    return detail;
  }

  test("값을 고친 채 다른 행을 고르면 묻고, 취소하면 값이 남고, 나가기면 그 행의 보기다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    const detail = await editValue(page);

    await listRow(page, "정문-중앙광장").click();
    await expect(leaveDialog(page)).toContainText(
      "지금 나가면 입력한 값이 사라져요",
    );
    await leaveDialog(page).getByRole("button", { name: "취소" }).click();
    await expect(page).toHaveURL(/\?id=2&edit=1$/);
    await expect(detail.getByLabel("구간 1 경사도")).toHaveValue("9.4");

    await listRow(page, "정문-중앙광장").click();
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(page).toHaveURL(/\?id=1$/);
    await expect(detailPanel(page, "정문-중앙광장")).toBeVisible();
    await expect.poll(() => unloadBlocked(page)).toBe(false);
  });
});

test.describe("경사도 작업 화면 — 범례 편집", () => {
  function bandsDialog(page: Page) {
    return page.getByRole("dialog", { name: "범례 편집" });
  }

  async function openBands(page: Page) {
    await listPanel(page).getByRole("button", { name: "범례 편집" }).click();
    await expect(bandsDialog(page)).toBeVisible();
    return bandsDialog(page);
  }

  function saveButton(dialog: Locator) {
    return dialog.getByRole("button", { name: "저장", exact: true });
  }

  function sentUppers(state: MockState, index = 0) {
    return (
      state.slopeBandsPosts[index] as {
        bands: { upperPercent: number | null }[];
      }
    ).bands.map((band) => band.upperPercent);
  }

  test("상한 하나를 바꿔 저장하면 본문이 가고 작업 화면 선 색이 다시 조회하지 않고 바뀐다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    let listReads = 0;
    await page.route(slopesRequest, async (route) => {
      if (slopeListGet(route)) listReads += 1;
      await route.fallback();
    });
    await page.goto("/admin/dashboard/slopes");
    await expect(routeLine(page, 1)).toHaveAttribute("stroke", "#8BC34A");
    const readsBefore = listReads;

    const dialog = await openBands(page);
    await dialog.getByRole("button", { name: "퍼센트(%)" }).click();
    // 경로 1은 3°(5.24%)다. 첫 상한을 5%로 내리면 둘째 구간(노랑)이 된다
    await dialog.getByLabel("구간 1 상한").fill("5");
    await saveButton(dialog).click();

    await expect(dialog).toHaveCount(0);
    await expect(
      page.locator(".ku-toast").filter({ hasText: "범례를 저장했어요" }),
    ).toBeVisible();
    expect(state.slopeBandsPosts).toHaveLength(1);
    // 손대지 않은 상한은 비율 상수 그대로다. 100/12로 적지 않는다 — (1/12)*100과 다른 값이다
    expect(sentUppers(state)).toEqual([5, (1 / 12) * 100, (1 / 8) * 100, null]);
    await expect(routeLine(page, 1)).toHaveAttribute("stroke", "#FFD600");
    expect(listReads).toBe(readsBefore);
  });
});
