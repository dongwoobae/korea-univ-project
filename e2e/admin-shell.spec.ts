import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

test.describe("관리자 셸", () => {
  test("태블릿 폭(768~899px)에서도 헤더가 넘치지 않고 로그아웃이 화면 안에 있다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/buildings");
    const header = page.locator(".ku-admin-header");
    const logout = page.getByRole("button", { name: "로그아웃", exact: true });

    for (const width of [768, 800, 899]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(logout, `${width}px`).toBeVisible();
      const overflow = await header.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(overflow, `${width}px 헤더 넘침`).toBeLessThanOrEqual(0);
      const box = (await logout.boundingBox())!;
      expect(
        box.x + box.width,
        `${width}px 로그아웃 오른쪽 끝`,
      ).toBeLessThanOrEqual(width);
    }
    // 이메일은 이 폭에서만 숨긴다. 넓은 데스크톱에서는 그대로 보인다
    await expect(page.locator(".ku-admin-email")).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator(".ku-admin-email")).toBeVisible();
  });
});
