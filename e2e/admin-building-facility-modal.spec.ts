import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";
import { locationNotice } from "./support/adminWorkspace";

test.describe("건물 상세 시설 모달", () => {
  test.beforeEach(async ({ page }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");
  });

  test("모달에서 시설을 삭제하면 모달이 닫히고 포커스가 시설 추가로 간다", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    await page
      .getByRole("dialog", { name: "중앙 엘리베이터" })
      .getByRole("button", { name: "삭제" })
      .click();
    const confirm = page.getByRole("dialog", { name: "시설을 삭제할까요?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "삭제", exact: true }).click();

    await expect(
      page.getByRole("dialog", { name: "중앙 엘리베이터" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "+ 시설 추가" }),
    ).toBeFocused();
  });
});

test.describe("건물 상세 시설 추가", () => {
  test("위치를 찍어야 저장되고, 추가한 시설은 층 정보와 함께 목록에 오른다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: "+ 시설 추가" }).click();
    const dialog = page.getByRole("dialog", { name: "시설 추가" });
    await dialog.getByLabel("시설 유형 *").selectOption("elevator");
    await dialog.getByLabel("시설 이름 (선택)").fill("서측 엘리베이터");
    await dialog.getByLabel("층 정보 (선택)").fill("B1~3층");
    const map = dialog.locator(".leaflet-container");
    await expect(map).toBeAttached();
    await dialog.getByRole("button", { name: "저장" }).click();

    const notice = locationNotice(page);
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "위치 찍기" }).click();
    await expect(notice).toHaveCount(0);
    await expect(map).toBeFocused();
    await expect(map).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByLabel("층 정보 (선택)")).toHaveValue("B1~3층");
    expect(
      state.facilities.some((facility) => facility.name === "서측 엘리베이터"),
    ).toBe(false);

    await map.click();
    await dialog.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("시설이 추가되었어요!")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /서측 엘리베이터/ }),
    ).toBeVisible();
    expect(
      state.facilities.find((facility) => facility.name === "서측 엘리베이터"),
    ).toMatchObject({
      building_id: 1,
      floor_info: "B1~3층",
      is_installed: true,
      translation_status: "translated",
      lat: expect.any(Number),
      lng: expect.any(Number),
    });
  });

  test("늦게 온 현 위치는 직접 찍은 위치를 덮지 않고, 저장하는 동안은 취소할 수 없다", async ({
    page,
  }) => {
    await installMockBackend(page, {
      authenticated: true,
      geolocationDelayMs: 1000,
    });
    let finishTranslation = () => {};
    const translating = new Promise<void>(
      (resolve) => (finishTranslation = resolve),
    );
    await page.route("**/api/translate-facility", async (route) => {
      await translating;
      await route.fallback();
    });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: "+ 시설 추가" }).click();
    const dialog = page.getByRole("dialog", { name: "시설 추가" });
    await dialog.getByLabel("시설 유형 *").selectOption("elevator");
    const map = dialog.locator(".leaflet-container");
    const picked = dialog.getByText(/^선택된 위치:/);

    // 지도 아래 버튼과 지도 안의 버튼이 따로 위치를 묻는다
    for (const [button, x] of [
      [dialog.getByRole("button", { name: "현 위치로 찍기" }), 150],
      [dialog.getByTitle("현재 위치로 이동"), 250],
    ] as const) {
      await button.click();
      await map.click({ position: { x, y: 100 } });
      const before = await picked.innerText();
      await page.waitForTimeout(1200);
      await expect(picked).toHaveText(before);
    }

    const cancel = dialog.getByRole("button", { name: "취소" });
    await expect(cancel).toBeEnabled();
    await dialog.getByRole("button", { name: "저장" }).click();
    await expect(dialog.getByText("저장 중...")).toBeVisible();
    await expect(cancel).toBeDisabled();
    finishTranslation();
    await expect(dialog).toHaveCount(0);
  });
});
