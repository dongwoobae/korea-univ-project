import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

test.describe("시설 사진", () => {
  test("공개 사이드패널에 시설 사진 썸네일이 보이고 누르면 라이트박스로 열린다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    // sort_order 0이 더 늦게 올라온 사진이다: 표시 순서는 업로드 순서를 따른다.
    state.facilityPhotos.push(
      {
        id: "fp2",
        facility_id: "f-building",
        storage_path: "f-building/b.webp",
        sort_order: 0,
        created_at: "2026-10-02T00:00:00Z",
      },
      {
        id: "fp1",
        facility_id: "f-building",
        storage_path: "f-building/a.webp",
        sort_order: 1,
        created_at: "2026-10-01T00:00:00Z",
      },
    );

    await page.goto("/");
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByText("중앙도서관", { exact: true }).last().click();

    const first = page.getByRole("button", {
      name: "중앙 엘리베이터 사진 1",
      exact: true,
    });
    await expect(first).toBeVisible();
    await expect(
      page.getByRole("button", { name: "중앙 엘리베이터 사진 2", exact: true }),
    ).toBeVisible();

    await first.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("img", { name: "중앙 엘리베이터 사진 1" }),
    ).toHaveAttribute(
      "src",
      /\/storage\/v1\/object\/public\/facility-photos\/f-building\/a\.webp$/,
    );
    await expect(dialog).toContainText("1 / 2");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(first).toBeFocused();
  });
});

test.describe("관리자 시설 사진", () => {
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );

  test("관리자 시설 상세에서 사진을 추가하고 지운다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    const dialog = page.getByRole("dialog", { name: "중앙 엘리베이터" });

    await dialog
      .locator('input[type="file"]')
      .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
    await expect(
      dialog.getByRole("button", { name: "사진 1 삭제" }),
    ).toBeVisible();
    expect(
      state.facilityPhotos.filter(
        (photo) => photo.facility_id === "f-building",
      ),
    ).toHaveLength(1);

    await dialog.getByRole("button", { name: "사진 1 삭제" }).click();
    await page
      .getByRole("dialog", { name: "사진을 삭제할까요?" })
      .getByRole("button", { name: "삭제" })
      .click();
    await expect(
      dialog.getByRole("button", { name: "사진 1 삭제" }),
    ).toHaveCount(0);
    expect(state.facilityPhotos).toHaveLength(0);
  });

  test("남은 칸보다 많이 고르면 한 장도 올리지 않고 남은 수만큼 고르라고 한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.facilityPhotos.push({
      id: "fp1",
      facility_id: "f-building",
      storage_path: "f-building/a.webp",
      sort_order: 0,
      created_at: "2026-10-01T00:00:00Z",
    });
    let uploads = 0;
    await page.route("**/api/upload-facility-photo", (route) => {
      uploads += 1;
      return route.fallback();
    });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    const dialog = page.getByRole("dialog", { name: "중앙 엘리베이터" });

    await dialog.locator('input[type="file"]').setInputFiles([
      { name: "a.png", mimeType: "image/png", buffer: PNG },
      { name: "b.png", mimeType: "image/png", buffer: PNG },
      { name: "c.png", mimeType: "image/png", buffer: PNG },
    ]);

    await expect(page.locator(".ku-toast")).toHaveText(
      /사진은 3장까지예요\. 2장만 골라 주세요/,
    );
    expect(uploads).toBe(0);
    expect(state.facilityPhotos).toHaveLength(1);
  });

  test("일부만 실패하면 나머지는 등록하고 실패한 수와 사유를 알린다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    let uploads = 0;
    await page.route("**/api/upload-facility-photo", (route) => {
      uploads += 1;
      if (uploads !== 2) return route.fallback();
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: '{"error":"사진을 저장하지 못했어요"}',
      });
    });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    const dialog = page.getByRole("dialog", { name: "중앙 엘리베이터" });

    await dialog.locator('input[type="file"]').setInputFiles([
      { name: "a.png", mimeType: "image/png", buffer: PNG },
      { name: "b.png", mimeType: "image/png", buffer: PNG },
      { name: "c.png", mimeType: "image/png", buffer: PNG },
    ]);

    await expect(page.locator(".ku-toast")).toHaveText(
      /1장을 올리지 못했어요 \(사진을 저장하지 못했어요\)/,
    );
    expect(uploads).toBe(3);
    await expect(dialog.getByRole("img", { name: "사진 2" })).toBeVisible();
    await expect(dialog.getByRole("img", { name: "사진 3" })).toHaveCount(0);
    expect(state.facilityPhotos).toHaveLength(2);
  });

  test("시설을 삭제하면 그 시설의 사진도 지운다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.facilityPhotos.push({
      id: "fp1",
      facility_id: "f-building",
      storage_path: "f-building/a.webp",
      sort_order: 0,
      created_at: "2026-10-01T00:00:00Z",
    });
    await page.goto("/admin/buildings/1");
    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    await page
      .getByRole("dialog", { name: "중앙 엘리베이터" })
      .getByRole("button", { name: "삭제", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "시설을 삭제할까요?" })
      .getByRole("button", { name: "삭제", exact: true })
      .click();

    await expect(
      page.getByRole("dialog", { name: "중앙 엘리베이터" }),
    ).toHaveCount(0);
    expect(state.facilities.some((f) => f.id === "f-building")).toBe(false);
    expect(state.facilityPhotos).toHaveLength(0);
  });
});
