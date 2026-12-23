import { expect, it } from "vitest";
import { facilityPlace } from "./facilityDisplay";

it.each([
  [
    "건물과 층",
    { building: "SK미래관", floor: "3층", name: "3층 장애인 화장실 남성용" },
    ["SK미래관", "3층", "3층 장애인 화장실"],
  ],
  [
    "층이 없으면 따로 붙인 이름",
    { building: "중앙광장 지하", floor: null, name: "1번 게이트" },
    ["중앙광장 지하", "1번 게이트", "1번 게이트"],
  ],
  [
    "이름이 종류 이름뿐이면 되풀이하지 않는다",
    { building: "안암역", floor: " ", name: "장애인용 화장실" },
    ["안암역", "", "장애인 화장실"],
  ],
  [
    "건물이 없으면 이름이 앞이다",
    { building: null, floor: null, name: "중앙광장 경사로" },
    ["중앙광장 경사로", "", ""],
  ],
])("목록 줄과 이름표: %s", (_name, input, [title, detail, tooltip]) => {
  expect(
    facilityPlace({
      ...input,
      placeLabel: "장애인 화장실",
      dbTypeLabel: "장애인용 화장실",
    }),
  ).toEqual({ title, detail, tooltip });
});
