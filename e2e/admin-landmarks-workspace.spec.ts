import { expect, test, type Page } from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import { detailPanel } from "./support/adminWorkspace";

const SQUIRREL_ID = "11111111-1111-1111-1111-111111111111";

function listPanel(page: Page) {
  return page.getByRole("region", { name: "명소", exact: true });
}

function listRow(page: Page, name: string) {
  return listPanel(page).getByRole("button", { name: new RegExp(name) });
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
});
