import { expect, test, type Page } from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import {
  leaveDialog,
  unloadBlocked,
  detailPanel,
} from "./support/adminWorkspace";

const SQUIRREL_ID = "11111111-1111-1111-1111-111111111111";

function listPanel(page: Page) {
  return page.getByRole("region", { name: "명소", exact: true });
}

function listRow(page: Page, name: string) {
  return listPanel(page).getByRole("button", { name: new RegExp(name) });
}

function landmarksRequest(url: URL) {
  return url.pathname.endsWith("/rest/v1/landmarks");
}

/** 목 픽스처와 같은 모양의 명소 행 */
function landmark(overrides: Record<string, unknown>) {
  return {
    name_en: "EN",
    name_zh: "ZH",
    description: null,
    description_en: null,
    description_zh: null,
    icon: "🌳",
    lat: 37.5899,
    lng: 127.033,
    photo_url: "https://cdn.test/photo.webp",
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
    ...overrides,
  };
}

/** 사진이 없는 명소와 번역이 빈 명소를 더한다(다람쥐길은 둘 다 갖췄다) */
function addChipLandmarks(state: MockState) {
  state.landmarks.push(
    landmark({
      id: "l-no-photo",
      name: "사진 없는 연못",
      photo_url: null,
      lat: 37.5905,
      lng: 127.0345,
      updated_at: "2026-07-20T00:00:00Z",
    }),
    landmark({
      id: "l-no-translation",
      name: "번역 빈 정자",
      name_en: "",
      lat: 37.5885,
      lng: 127.0305,
      updated_at: "2026-07-10T00:00:00Z",
    }),
  );
}

test.describe("명소 작업 화면 — 목록과 지도", () => {
  test("칩·검색·정렬로 목록을 좁히고 칩 개수는 전체 기준이다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    await page.goto("/admin/dashboard/landmarks");
    const list = listPanel(page);

    await expect(
      list.getByText("지도에 표시하는 캠퍼스 명소 · 총 3개"),
    ).toBeVisible();
    await expect(list.getByRole("status")).toHaveText("3개 표시");
    await expect(
      list.getByRole("button", { name: "전체 3개" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      list.getByRole("button", { name: "사진 없음 1개" }),
    ).toBeVisible();
    await expect(
      list.getByRole("button", { name: "번역 없음 1개" }),
    ).toBeVisible();

    await list.getByRole("button", { name: "사진 없음 1개" }).click();
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "사진 없는 연못",
    ]);
    await expect(list.getByRole("status")).toHaveText("1개 표시");

    await list.getByRole("button", { name: "번역 없음 1개" }).click();
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "번역 빈 정자",
    ]);

    await list.getByRole("button", { name: "전체 3개" }).click();
    const search = list.getByRole("searchbox", { name: "명소 검색" });
    await expect(search).toHaveAttribute(
      "placeholder",
      "명소명 또는 설명 검색",
    );
    await search.fill("Squirrel");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "다람쥐길",
    ]);
    // 거른 결과는 1개여도 칩 개수는 전체 기준이다
    await expect(list.getByRole("button", { name: "전체 3개" })).toBeVisible();

    await search.fill("없는 명소입니다");
    await expect(list.getByText("조건에 맞는 항목이 없어요")).toBeVisible();

    await search.fill("");
    await list.getByLabel("명소 정렬").selectOption("name");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "다람쥐길",
      "번역 빈 정자",
      "사진 없는 연못",
    ]);
    await list.getByLabel("명소 정렬").selectOption("updated-asc");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "번역 빈 정자",
      "사진 없는 연못",
      "다람쥐길",
    ]);
  });

  test("행과 마커가 같은 선택이고 URL에 남는다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    await page.goto("/admin/dashboard/landmarks");
    const row = listRow(page, "사진 없는 연못");

    await page.getByTestId("admin-landmark-marker-l-no-photo").click();
    await expect(row).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/\?id=l-no-photo$/);
    await expect(page.locator(".ku-landmark-marker--selected")).toHaveAttribute(
      "data-testid",
      "admin-landmark-marker-l-no-photo",
    );
    await expect(
      page.locator(".leaflet-tooltip-pane .ku-workspace-marker-tooltip"),
    ).toHaveText("사진 없는 연못");

    // 데스크톱에서는 같은 항목을 다시 누르면 선택을 푼다
    await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL(/\/admin\/dashboard\/landmarks$/);

    await listRow(page, "번역 빈 정자").click();
    await expect(page).toHaveURL(/\?id=l-no-translation$/);
    // 칩을 바꾸면 선택을 푼다
    await listPanel(page)
      .getByRole("button", { name: "사진 없음 1개" })
      .click();
    await expect(page).toHaveURL(/\/admin\/dashboard\/landmarks$/);
  });
});

async function openSquirrel(page: Page) {
  await listRow(page, "다람쥐길").click();
  return detailPanel(page, "다람쥐길");
}

function toast(page: Page, text: string) {
  return page
    .locator(".ku-toast[role='status'], .ku-toast[role='alert']")
    .filter({ hasText: text });
}

test.describe("명소 작업 화면 — 상세 패널 편집", () => {
  test("이름을 고쳐 저장하면 목록과 패널이 새 값이고, 이름이 비면 저장하지 않는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    const detail = await openSquirrel(page);

    await detail.getByLabel("이름 *").fill("");
    await detail.getByRole("button", { name: "저장" }).click();
    await expect(toast(page, "명소 이름을 입력해주세요")).toBeVisible();
    expect(state.landmarks[0].name).toBe("다람쥐길");

    await detail.getByLabel("이름 *").fill("도토리길");
    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    await expect(detailPanel(page, "도토리길")).toBeVisible();
    await expect(listRow(page, "도토리길")).toBeVisible();
    expect(state.landmarks[0]).toMatchObject({
      name: "도토리길",
      icon: "🐿️",
      photo_url: "https://cdn.test/landmark.webp",
    });
  });

  test("자동번역 채우기는 빈 칸만 채워 직접 고친 영문 이름을 남긴다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.landmarks.push(
      landmark({
        id: "l-empty-translation",
        name: "빈 번역 연못",
        name_en: "",
        name_zh: "",
        description: "물가 쉼터",
        lat: 37.5905,
        lng: 127.0345,
      }),
    );
    await page.goto("/admin/dashboard/landmarks");
    await listRow(page, "빈 번역 연못").click();
    const detail = detailPanel(page, "빈 번역 연못");

    await detail.getByRole("button", { name: "직접 고치기" }).click();
    await detail.getByLabel("영문 이름").fill("My Pond");
    await detail.getByRole("button", { name: "자동번역 채우기" }).click();

    await expect(detail.getByLabel("중문 이름")).toHaveValue("ZH 빈 번역 연못");
    await expect(detail.getByLabel("영문 설명")).toHaveValue("EN 물가 쉼터");
    await expect(detail.getByLabel("영문 이름")).toHaveValue("My Pond");
    // 채우기는 초안일 뿐 저장하지 않는다
    expect(
      state.landmarks.find((row) => row.id === "l-empty-translation")?.name_zh,
    ).toBe("");

    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    expect(
      state.landmarks.find((row) => row.id === "l-empty-translation"),
    ).toMatchObject({ name_en: "My Pond", name_zh: "ZH 빈 번역 연못" });
  });

  test("지도를 누르거나 선택 핀을 끌어 위치를 옮기고 저장한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    const detail = await openSquirrel(page);
    const coords = detail.locator(".ku-detail-coords");
    await expect(coords).toHaveText("37.58955, 127.03225");
    await expect(detail.locator(".ku-detail-campus")).toContainText(
      "영역 · 지도를 클릭해 위치 변경",
    );

    const map = page.locator(".ku-map-workspace-map .leaflet-container");
    await map.click({ position: { x: 600, y: 150 } });
    await expect(coords).not.toHaveText("37.58955, 127.03225");
    const clicked = await coords.textContent();

    const pin = page.locator(".ku-landmark-marker--selected");
    const box = await pin.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + 60, box!.y + 90, { steps: 8 });
    await page.mouse.up();
    await expect(coords).not.toHaveText(clicked!);
    const dragged = await coords.textContent();

    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    const [lat, lng] = dragged!.split(", ").map(Number);
    expect(state.landmarks[0].lat).toBeCloseTo(lat, 6);
    expect(state.landmarks[0].lng).toBeCloseTo(lng, 6);
  });

  test("새 명소는 지도 첫 클릭이 위치이고 저장하면 그 명소의 상세로 바뀐다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    await listPanel(page).getByRole("button", { name: "＋ 명소 추가" }).click();
    const detail = detailPanel(page, "명소 추가");

    await expect(detail.getByText("지도를 눌러 위치를 찍어요")).toBeVisible();
    await expect(
      detail.getByText("지도를 눌러 위치를 찍어 주세요"),
    ).toBeVisible();
    await detail.getByRole("button", { name: "저장" }).click();
    await expect(toast(page, "명소 이름을 입력해주세요")).toBeVisible();

    await detail.getByPlaceholder("예: 다람쥐길").fill("새 쉼터");
    await detail.getByRole("button", { name: /이모지/ }).click();
    await detail.getByLabel("이모지 검색").fill("나무");
    await detail.getByRole("option").first().click();
    await page
      .locator(".ku-map-workspace-map .leaflet-container")
      .click({ position: { x: 600, y: 150 } });
    await expect(page.getByTestId("admin-landmark-marker-new")).toBeVisible();

    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 추가되었어요")).toBeVisible();
    await expect(detailPanel(page, "새 쉼터")).toBeVisible();
    await expect(page).toHaveURL(/\?id=22222222-2222-2222-2222-222222222222$/);
    expect(state.landmarks.at(-1)).toMatchObject({ name: "새 쉼터" });
  });

  test("저장하는 동안에는 다른 항목 선택·지도 클릭·닫기·삭제가 잠긴다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    let releaseSave = () => {};
    const saveHeld = new Promise<void>((resolve) => (releaseSave = resolve));
    await page.route(landmarksRequest, async (route) => {
      if (route.request().method() === "PATCH") await saveHeld;
      return route.fallback();
    });
    await page.goto("/admin/dashboard/landmarks");
    const detail = await openSquirrel(page);
    const coords = detail.locator(".ku-detail-coords");

    await detail.getByLabel("이름 *").fill("도토리길");
    await detail.getByRole("button", { name: "저장" }).click();
    await expect(
      detail.getByRole("button", { name: "저장 중..." }),
    ).toBeDisabled();
    await expect(
      detail.getByRole("button", { name: "상세 닫기" }),
    ).toBeDisabled();
    await expect(
      detail.getByRole("button", { name: "삭제", exact: true }),
    ).toBeDisabled();

    await listRow(page, "사진 없는 연못").click({ force: true });
    await page
      .locator(".ku-map-workspace-map .leaflet-container")
      .click({ position: { x: 600, y: 150 } });
    await expect(page).toHaveURL(new RegExp(`\\?id=${SQUIRREL_ID}$`));
    await expect(coords).toHaveText("37.58955, 127.03225");

    releaseSave();
    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`\\?id=${SQUIRREL_ID}$`));
    await expect(detailPanel(page, "도토리길")).toBeVisible();
  });

  test("인라인 확인을 거쳐 명소를 지우면 행이 사라지고 패널이 닫힌다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    await page.goto("/admin/dashboard/landmarks");
    await listRow(page, "사진 없는 연못").click();
    const detail = detailPanel(page, "사진 없는 연못");

    await detail.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(
      detail.getByText("명소와 사진은 복구할 수 없어요."),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await detail
      .getByRole("group", { name: "삭제 확인" })
      .getByRole("button", { name: "삭제" })
      .click();

    await expect(page.getByText("명소가 삭제되었어요")).toBeVisible();
    await expect(detail).toHaveCount(0);
    await expect(listRow(page, "사진 없는 연못")).toHaveCount(0);
    expect(state.landmarks.some((row) => row.id === "l-no-photo")).toBe(false);
  });
});

const PHOTO_FILE = {
  name: "pond.png",
  mimeType: "image/png",
  buffer: Buffer.from("not-really-a-png"),
};

function photoInput(detail: ReturnType<typeof detailPanel>) {
  return detail.locator("input[type='file']");
}

test.describe("명소 작업 화면 — 사진", () => {
  test("기존 명소는 사진을 고르는 즉시 올리고 행의 배지가 바뀐다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    await page.goto("/admin/dashboard/landmarks");
    await expect(listRow(page, "사진 없는 연못")).toContainText("사진 없음");
    await listRow(page, "사진 없는 연못").click();
    const detail = detailPanel(page, "사진 없는 연못");

    await expect(detail.getByText("＋ 사진 선택")).toBeVisible();
    await photoInput(detail).setInputFiles(PHOTO_FILE);

    await expect(toast(page, "사진이 업로드되었어요")).toBeVisible();
    await expect(listRow(page, "사진 없는 연못")).not.toContainText(
      "사진 없음",
    );
    await expect(
      detail.getByRole("button", { name: "사진 변경" }),
    ).toBeVisible();
    await expect(
      detail.getByRole("button", { name: "사진 삭제" }),
    ).toBeVisible();
    expect(
      state.landmarks.find((row) => row.id === "l-no-photo")?.photo_url,
    ).toBe("https://cdn.test/uploaded-landmark.webp");
  });

  test("사진 삭제는 확인 없이 바로 지운다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    const detail = await openSquirrel(page);

    await detail.getByRole("button", { name: "사진 삭제" }).click();

    await expect(toast(page, "사진이 삭제되었어요")).toBeVisible();
    await expect(listRow(page, "다람쥐길")).toContainText("사진 없음");
    await expect(detail.getByText("＋ 사진 선택")).toBeVisible();
    expect(state.landmarks[0].photo_url).toBeNull();
  });

  test("사진을 바꾼 뒤 이름을 고쳐 저장해도 사진이 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    const detail = await openSquirrel(page);

    await photoInput(detail).setInputFiles(PHOTO_FILE);
    await expect(toast(page, "사진이 업로드되었어요")).toBeVisible();
    await detail.getByLabel("이름 *").fill("도토리길");
    await detail.getByRole("button", { name: "저장" }).click();

    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    expect(state.landmarks[0]).toMatchObject({
      name: "도토리길",
      photo_url: "https://cdn.test/uploaded-landmark.webp",
    });
  });

  test("새 명소는 사진을 미리보기로 들고 있다가 저장할 때 올린다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    await listPanel(page).getByRole("button", { name: "＋ 명소 추가" }).click();
    const detail = detailPanel(page, "명소 추가");

    await page
      .locator(".ku-map-workspace-map .leaflet-container")
      .click({ position: { x: 600, y: 150 } });
    await detail.getByPlaceholder("예: 다람쥐길").fill("새 연못");
    await photoInput(detail).setInputFiles(PHOTO_FILE);

    await expect(
      toast(page, "명소를 저장할 때 사진도 함께 업로드해요"),
    ).toBeVisible();
    await expect(detail.getByText("저장 시 업로드: pond.png")).toBeVisible();
    await expect(
      detail.locator(".ku-landmark-photo-frame img"),
    ).toHaveAttribute("src", /^blob:/);
    expect(state.landmarks).toHaveLength(1);

    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 추가되었어요")).toBeVisible();
    await expect(page).toHaveURL(/\?id=22222222-2222-2222-2222-222222222222$/);
    const created = detailPanel(page, "새 연못");
    await expect(created).toBeVisible();
    await expect(listRow(page, "새 연못")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      created.locator(".ku-landmark-photo-frame img"),
    ).toHaveAttribute("src", /uploaded-landmark/);
    expect(state.landmarks.at(-1)).toMatchObject({
      name: "새 연못",
      photo_url: "https://cdn.test/uploaded-landmark.webp",
    });
  });

  test("새 명소의 사진 업로드가 실패해도 명소는 사진 없이 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, {
      authenticated: true,
      failPhotoUploads: 1,
    });
    await page.goto("/admin/dashboard/landmarks");
    await listPanel(page).getByRole("button", { name: "＋ 명소 추가" }).click();
    const detail = detailPanel(page, "명소 추가");

    await page
      .locator(".ku-map-workspace-map .leaflet-container")
      .click({ position: { x: 600, y: 150 } });
    await detail.getByPlaceholder("예: 다람쥐길").fill("새 연못");
    await photoInput(detail).setInputFiles(PHOTO_FILE);
    await detail.getByRole("button", { name: "저장" }).click();

    await expect(
      toast(page, "명소는 저장됐지만 사진 업로드에 실패했어요"),
    ).toBeVisible();
    await expect(page).toHaveURL(/\?id=22222222-2222-2222-2222-222222222222$/);
    expect(state.landmarks.at(-1)).toMatchObject({ name: "새 연못" });
    expect(state.landmarks.at(-1)?.photo_url ?? null).toBeNull();
    await expect(listRow(page, "새 연못")).toContainText("사진 없음");
  });
});

test.describe("명소 작업 화면 — 저장 안 한 변경", () => {
  async function editName(page: Page) {
    const detail = await openSquirrel(page);
    await detail.getByLabel("이름 *").fill("고치는 중");
    return detail;
  }

  test("다른 행을 고르기 전에 묻고, 취소하면 입력이 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    addChipLandmarks(state);
    await page.goto("/admin/dashboard/landmarks");
    const detail = await editName(page);

    await listRow(page, "사진 없는 연못").click();
    const confirm = leaveDialog(page);
    await expect(confirm).toContainText("지금 나가면 입력한 값이 사라져요");
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(detail.getByLabel("이름 *")).toHaveValue("고치는 중");
    await expect(page).toHaveURL(new RegExp(`\\?id=${SQUIRREL_ID}$`));

    await listRow(page, "사진 없는 연못").click();
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(detailPanel(page, "사진 없는 연못")).toBeVisible();
    await expect(page).toHaveURL(/\?id=l-no-photo$/);
  });

  test("새 명소는 사진만 골라도 저장 안 한 변경이라 다른 행을 고르기 전에 묻는다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/landmarks");
    await listPanel(page).getByRole("button", { name: "＋ 명소 추가" }).click();
    const detail = detailPanel(page, "명소 추가");
    expect(await unloadBlocked(page)).toBe(false);

    await photoInput(detail).setInputFiles(PHOTO_FILE);
    await expect(detail.getByText("저장 시 업로드: pond.png")).toBeVisible();
    expect(await unloadBlocked(page)).toBe(true);

    await listRow(page, "다람쥐길").click();
    await leaveDialog(page).getByRole("button", { name: "취소" }).click();
    await expect(detail).toBeVisible();

    await listRow(page, "다람쥐길").click();
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(detailPanel(page, "다람쥐길")).toBeVisible();
  });
});

function pickBar(page: Page) {
  return page.getByRole("region", { name: "위치 고르기", exact: true });
}

/** 지도 영역의 왼쪽 위에서 잰 점을 누른다. 지도는 패널보다 늦게 붙으니 부르기 전에 마커가 뜬 것을 본다 */
async function tapMap(page: Page, x: number, y: number) {
  const box = await page.locator(".ku-map-workspace-map").boundingBox();
  await page.mouse.click(box!.x + x, box!.y + y);
}

/** 고르는 동안 선택 핀이 확인 바 위에 남은 지도의 가운데에 있는지 */
async function pinPlacement(page: Page) {
  const [mapBox, pinBox, barBox] = await Promise.all([
    page.locator(".ku-map-workspace-map").boundingBox(),
    page.locator(".ku-landmark-marker--selected").boundingBox(),
    pickBar(page).boundingBox(),
  ]);
  if (!mapBox || !pinBox || !barBox) return "잴 수 없음";
  const pinY = pinBox.y + pinBox.height / 2;
  const middle = (mapBox.y + 12 + barBox.y) / 2;
  return Math.abs(pinY - middle) <= 24
    ? "가운데"
    : `벗어남 (핀 ${Math.round(pinY)}, 가운데 ${Math.round(middle)})`;
}

test.describe("명소 작업 화면 — 모바일 위치 고르기", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("상세를 접고 지도에서 누른 위치를 이 위치로 초안 좌표로 삼아 저장한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto(`/admin/dashboard/landmarks?id=${SQUIRREL_ID}`);
    const detail = detailPanel(page, "다람쥐길");
    const coords = detail.locator(".ku-detail-coords");
    await expect(coords).toHaveText("37.58955, 127.03225");
    await detail
      .getByLabel("설명", { exact: true })
      .fill("고르는 동안 남는 설명");
    // 지도는 패널보다 늦게 붙는다. 좌표 클릭은 기다려 주지 않으므로 마커가 뜬 뒤에 누른다
    const pin = page.locator(".ku-landmark-marker--selected");
    await expect(pin).toBeVisible();

    const start = detail.getByRole("button", { name: "지도에서 위치 고르기" });
    await start.click();
    const bar = pickBar(page);
    await expect(bar).toBeVisible();
    await expect(bar).toContainText("지도를 눌러 위치를 고르세요");
    const barCoords = bar.locator(".ku-landmark-pick-coords");
    await expect(barCoords).toHaveText("37.58955, 127.03225");
    await expect(detail).toBeHidden();

    // 핀은 확인 바 위에 남은 지도의 가운데로 옮겨진다
    await expect.poll(() => pinPlacement(page)).toBe("가운데");
    for (const name of ["취소", "이 위치로"]) {
      const box = await bar.getByRole("button", { name }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }

    await tapMap(page, 80, 120);
    await expect(barCoords).not.toHaveText("37.58955, 127.03225");
    const picked = await barCoords.textContent();

    await bar.getByRole("button", { name: "이 위치로" }).click();
    await expect(bar).toHaveCount(0);
    await expect(detail).toBeVisible();
    await expect(start).toBeFocused();
    await expect(coords).toHaveText(picked!);
    await expect(detail.getByLabel("설명", { exact: true })).toHaveValue(
      "고르는 동안 남는 설명",
    );

    await detail.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("명소가 수정되었어요")).toBeVisible();
    const [lat, lng] = picked!.split(", ").map(Number);
    expect(state.landmarks[0].lat).toBeCloseTo(lat, 6);
    expect(state.landmarks[0].lng).toBeCloseTo(lng, 6);
  });

  test("취소하면 고르기 전 좌표로 돌아가고 저장 안 한 변경이 남지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto(`/admin/dashboard/landmarks?id=${SQUIRREL_ID}`);
    const detail = detailPanel(page, "다람쥐길");
    const coords = detail.locator(".ku-detail-coords");
    await expect(coords).toHaveText("37.58955, 127.03225");
    await expect(page.locator(".ku-landmark-marker--selected")).toBeVisible();

    await detail.getByRole("button", { name: "지도에서 위치 고르기" }).click();
    const bar = pickBar(page);
    await expect(bar).toBeVisible();
    await tapMap(page, 80, 120);
    await expect(bar.locator(".ku-landmark-pick-coords")).not.toHaveText(
      "37.58955, 127.03225",
    );
    await bar.getByRole("button", { name: "취소" }).click();

    await expect(bar).toHaveCount(0);
    await expect(detail).toBeVisible();
    await expect(coords).toHaveText("37.58955, 127.03225");
    await detail.getByRole("button", { name: "목록으로" }).click();
    await expect(detail).toHaveCount(0);
    await expect(leaveDialog(page)).toHaveCount(0);
  });
});
