import { describe, expect, it } from "vitest";
import type { MapFacility } from "@/types/domain";
import { favoriteRows } from "./favoriteRows";

const facility = (
  id: string,
  building: { id: number; name: string } | null,
  fields: Partial<MapFacility> = {},
) =>
  ({
    id,
    building_id: building?.id ?? null,
    buildings: building && { name: building.name, name_en: null },
    name: null,
    floor_info: null,
    lat: 1,
    lng: 2,
    facility_types: {
      code: "restroom",
      label: "장애인용 화장실",
      label_en: null,
      label_zh: null,
    },
    ...fields,
  }) as unknown as MapFacility;

const main = { id: 1, name: "본관" };
const facilities = [
  facility("toilet", main, { floor_info: "1층" }),
  facility("ramp", main, { name: "본관 뒷편 경사로" }),
  facility("alone", null, { name: "정후 앞 경사로" }),
];
const rows = (buildings: { id: number; name: string }[], ids: string[]) =>
  favoriteRows({
    state: { buildings, facilityIds: ids },
    facilities,
    lang: "ko",
    buildingName: ({ name }) => name,
  }).map((row) =>
    row.kind === "building"
      ? [row.name, ...row.facilities.map(({ name }) => name)]
      : row.facility.name,
  );

describe("favoriteRows", () => {
  it("시설이 제 건물 아래에 담은 차례로 들어가고, 이름에 건물이 되풀이되지 않는다", () => {
    expect(
      rows([{ id: 9, name: "법학관신관" }, main], ["ramp", "toilet"]),
    ).toEqual([
      ["법학관신관"],
      ["본관", "본관 뒷편 경사로", "1층 장애인 화장실"],
    ]);
  });

  it("건물 없이 시설만 저장된 옛 값도 건물 아래에 나온다", () => {
    expect(rows([], ["toilet", "ramp"])).toEqual([
      ["본관", "1층 장애인 화장실", "본관 뒷편 경사로"],
    ]);
  });

  it("독립 시설은 따로 한 줄이고, 지금 없는 시설은 뺀다", () => {
    expect(rows([main], ["alone", "gone"])).toEqual([
      ["본관"],
      "정후 앞 경사로",
    ]);
  });
});
