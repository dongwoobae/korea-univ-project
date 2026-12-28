import { expect, type Page } from "@playwright/test";

/** 시설 켜는 버튼. 펼친 웹은 왼쪽 패널, 접힌 웹과 모바일은 상단 줄에 하나만 있다
 * (docs/specs/2026-12-27-pc-layout-design.md 1장) */
export const facilityToggle = (page: Page, name: string) =>
  page
    .locator(
      ".ku-quick-bar button[data-code], .ku-home-panel button[data-code]",
    )
    .and(page.getByRole("button", { name }));

/** 시설 종류를 받아 버튼이 나올 때까지 기다린다 */
export const facilityTogglesReady = (page: Page) =>
  expect(
    page
      .locator(".ku-quick-bar [data-code], .ku-home-panel [data-code]")
      .first(),
  ).toBeVisible();
