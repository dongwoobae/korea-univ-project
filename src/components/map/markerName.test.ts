import { expect, it } from "vitest";
import { facilityMarkerName } from "./markerName";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 7장
it.each([
  ["장애인용 화장실", "본관", "1층", "본관 · 장애인용 화장실 · 1층"],
  [
    "3층 장애인 화장실 남성용",
    "SK미래관",
    "3층",
    "SK미래관 · 3층 장애인 화장실 남성용",
  ],
  ["본관 엘리베이터", "본관", null, "본관 엘리베이터"],
  ["11층 화장실", "본관", "1층", "본관 · 11층 화장실 · 1층"],
  ["Floor 11 restroom", null, "Floor 1", "Floor 11 restroom · Floor 1"],
  ["Main Hall elevator", "main hall", "1F", "Main Hall elevator · 1F"],
  ["경사로", null, " ", "경사로"],
])("시설 마커 이름: %s / %s / %s", (name, building, floor, expected) => {
  expect(facilityMarkerName({ name, building, floor })).toBe(expected);
});
