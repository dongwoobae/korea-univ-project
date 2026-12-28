import { describe, expect, it } from "vitest";
import { browseEmptyReason, popupInsets } from "./firstScreen";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md

it.each([
  [["error", "loading"], true, "error"],
  [["ready", "loading"], true, "loading"],
  [["ready", "ready"], false, "none"],
  [["ready", "ready"], true, "outside"],
] as const)(
  "빈 목록의 까닭: %j · 켠 것 %s → %s",
  (statuses, anyActive, expected) => {
    expect(
      browseEmptyReason({
        statuses: [...statuses],
        anyActive,
        noneOnMap: false,
      }),
    ).toBe(expected);
  },
);

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 1장
it.each([
  [["ready", "ready"], "noneOnMap"],
  [["ready", "loading"], "loading"],
  [["error", "ready"], "error"],
] as const)(
  "켠 종류가 지도에 한 곳도 없으면 %j일 때 %s",
  (statuses, expected) => {
    expect(
      browseEmptyReason({
        statuses: [...statuses],
        anyActive: true,
        noneOnMap: true,
      }),
    ).toBe(expected);
  },
);

describe("정보창 여백", () => {
  const phone = { width: 375, height: 550 };
  const laptop = { width: 1280, height: 800 };

  it.each([
    [
      "세로는 버튼 열을 비킨다",
      { kind: "portrait", layout: "bar", detailOpen: false, size: phone },
      { top: 72, right: 66, bottom: 100, left: 12 },
    ],
    [
      "세로에서 경사도 범례가 있으면 그 위다",
      {
        kind: "portrait",
        layout: "bar",
        detailOpen: false,
        legendOpen: true,
        size: phone,
      },
      { top: 72, right: 66, bottom: 164, left: 12 },
    ],
    [
      "펼친 웹에서 양쪽을 다 비킬 폭이 없으면 닫기가 있는 오른쪽만 지킨다",
      {
        kind: "web",
        layout: "expanded",
        detailOpen: true,
        size: { width: 820, height: 1000 },
      },
      { top: 80, right: 440, bottom: 20, left: 12 },
    ],
    [
      "세로에서 상세 시트가 열리면 그 위다",
      { kind: "portrait", layout: "bar", detailOpen: true, size: phone },
      { top: 72, right: 12, bottom: 349, left: 12 },
    ],
    [
      "가로는 버튼 줄이 숨어 양옆이 같다",
      {
        kind: "landscape",
        layout: "bar",
        detailOpen: false,
        size: { width: 740, height: 360 },
      },
      { top: 72, right: 12, bottom: 100, left: 12 },
    ],
    [
      "가로에서 상세가 열리면 그 왼쪽이다",
      {
        kind: "landscape",
        layout: "bar",
        detailOpen: true,
        size: { width: 740, height: 360 },
      },
      { top: 72, right: 372, bottom: 12, left: 12 },
    ],
    [
      "웹 접힌 줄",
      { kind: "web", layout: "rail", detailOpen: false, size: laptop },
      { top: 80, right: 100, bottom: 20, left: 102 },
    ],
    [
      "웹 펼침에서 상세가 열리면 그 폭만큼 더 비킨다",
      { kind: "web", layout: "expanded", detailOpen: true, size: laptop },
      { top: 80, right: 440, bottom: 20, left: 340 },
    ],
  ] as const)("%s", (_name, input, expected) => {
    expect(popupInsets({ legendOpen: false, ...input })).toEqual(expected);
  });
});
