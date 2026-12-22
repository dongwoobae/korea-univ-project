import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

async function openLibraryPanel(
  page: import("@playwright/test").Page,
  { mobile = false } = {},
) {
  // 모바일은 아래 줄의 검색을 열어야 검색창이 나온다
  if (mobile)
    await page
      .getByRole("navigation", { name: "지도 메뉴" })
      .getByRole("button", { name: "검색", exact: true })
      .click();
  await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
  await page.getByText("중앙도서관", { exact: true }).last().click();
  await expect(page.locator(".ku-side-panel")).toBeVisible();
}

test.describe("공개 지도 P1 잔여 개선", () => {
  test("P1-05 손잡이를 아래로 스와이프하면 상세 패널이 닫힌다", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installMockBackend(page);
    await page.goto("/");
    await openLibraryPanel(page, { mobile: true });

    // 손잡이에서 아래로 임계값(80px) 이상 스와이프
    await page.locator(".ku-side-handle").evaluate((el) => {
      const fire = (type: string, y: number) => {
        const touch = new Touch({
          identifier: 1,
          target: el,
          clientX: 195,
          clientY: y,
        });
        el.dispatchEvent(
          new TouchEvent(type, {
            touches: type === "touchend" ? [] : [touch],
            changedTouches: [touch],
            bubbles: true,
            cancelable: true,
          }),
        );
      };
      fire("touchstart", 700);
      fire("touchmove", 780);
      fire("touchmove", 860);
      fire("touchend", 860);
    });

    await expect(page.locator(".ku-side-panel")).toHaveCount(0);
  });
});
