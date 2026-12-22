import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

test.describe("모달 초점 관리와 토스트 라이브 영역", () => {
  test("시설 모달이 초점을 가두고 닫힌 뒤 실행 버튼으로 돌려보낸다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/1");

    const trigger = page.getByRole("button", { name: "+ 시설 추가" });
    await trigger.focus();
    await trigger.click();

    const dialog = page.getByRole("dialog", { name: "시설 추가" });
    const firstControl = dialog.locator("select");
    const lastControl = dialog.getByRole("button", { name: "저장" });
    await expect(firstControl).toBeFocused();

    await lastControl.focus();
    await page.keyboard.press("Tab");
    await expect(firstControl).toBeFocused();

    await firstControl.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(lastControl).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});
