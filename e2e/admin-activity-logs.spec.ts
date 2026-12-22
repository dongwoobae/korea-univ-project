import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

/** 설계: docs/specs/2026-10-19-activity-log-design.md 5장, 8.2 */

const logList = (page: Page) => page.getByRole("list", { name: "로그 목록" });

test.describe("관리자 로그", () => {
  test("행을 누르면 수정 전후 표가 열리고 Esc로 닫으면 행으로 돌아간다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/logs");
    const row = logList(page).getByRole("button").first();
    await row.click();

    const dialog = page.getByRole("dialog", {
      name: "시설 · 하나스퀘어 · 1층 경사로",
    });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("columnheader", { name: "이전" }),
    ).toBeVisible();
    const installed = dialog.getByRole("row", { name: /설치 여부/ });
    await expect(installed).toContainText("설치됨");
    await expect(installed).toContainText("미설치");
    await expect(dialog.getByRole("row", { name: /설명/ })).toContainText(
      "(비어 있음)",
    );

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeFocused();
  });
});
