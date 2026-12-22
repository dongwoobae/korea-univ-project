import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

test.describe("건물 동영상 섹션", () => {
  test("시설을 고르면 업로드 모달이 열린다", async ({ page }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");

    const section = page.locator("#building-videos");
    await section.getByRole("button", { name: "+ 동영상 추가" }).click();
    await section
      .getByRole("combobox", { name: "동영상을 추가할 시설" })
      .selectOption({ label: "중앙 엘리베이터" });
    await section.getByRole("button", { name: "확인" }).click();

    await expect(page.getByRole("dialog", { name: /동영상/ })).toBeVisible();
  });

  test("이미 동영상이 있는 시설을 고르면 교체 경고가 뜬다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");

    const section = page.locator("#building-videos");
    await section.getByRole("button", { name: "+ 동영상 추가" }).click();
    await section
      .getByRole("combobox", { name: "동영상을 추가할 시설" })
      .selectOption({ label: "지하 주차장 진입로" });

    await expect(section).toContainText("기존 동영상이 교체됩니다");
  });
});
