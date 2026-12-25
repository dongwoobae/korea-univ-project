import type { Page } from "@playwright/test";

/** 지도가 같은 자리와 확대인지 건물 도형으로 본다 */
export const mapPlace = (page: Page) =>
  page
    .locator(".leaflet-overlay-pane path.leaflet-interactive")
    .first()
    .evaluate((path) => {
      const { left, top, width } = path.getBoundingClientRect();
      return [left, top, width].map(Math.round);
    });
