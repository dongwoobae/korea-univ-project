import { expect, it } from "vitest";
import { browseDetail } from "./browseDetail";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 5.2
it.each([
  [
    "층까지 다 있음",
    "정문 엘리베이터",
    "본관",
    "1층",
    "본관 · 1층 · 엘리베이터",
  ],
  ["이름이 종류와 같음", "엘리베이터", "본관", "1층", "본관 · 1층"],
  ["층 없음", "엘리베이터", "본관", null, "본관"],
  ["건물 없음", "정문 엘리베이터", null, null, "엘리베이터"],
  ["빈 글자", "정문 엘리베이터", " ", "", "엘리베이터"],
  ["알릴 것이 종류뿐인데 이름과 같음", "엘리베이터", null, null, ""],
])("목록 둘째 줄: %s", (_name, name, building, floor, expected) => {
  expect(browseDetail({ name, building, floor, type: "엘리베이터" })).toBe(
    expected,
  );
});
