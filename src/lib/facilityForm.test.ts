import { describe, expect, it } from "vitest";
import { validateFacilityForm } from "./facilityForm";

describe("validateFacilityForm", () => {
  const base = { facility_code: "elevator", lat: "37.5", lng: "127.0" };

  it.each([
    ["유형과 좌표가 있으면 통과한다", {}, null],
    ["유형이 없으면 유형부터 알린다", { facility_code: "", lat: "" }, "type"],
    ["위도가 없으면 막는다", { lat: "" }, "location"],
    ["경도가 없으면 막는다", { lng: "" }, "location"],
  ])("%s", (_name, changes, expected) => {
    expect(validateFacilityForm({ ...base, ...changes })).toBe(expected);
  });
});
