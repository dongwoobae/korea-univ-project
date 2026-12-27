import { describe, expect, it } from "vitest";
import type { MapFacility } from "@/types/domain";
import { facilitySearchGap, searchFacilities } from "./facilitySearch";

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 2장

const TYPES = {
  restroom: {
    code: "restroom",
    label: "장애인용 화장실",
    label_en: "Accessible Restroom",
    label_zh: "无障碍卫生间",
  },
  elevator: {
    code: "elevator",
    label: "엘리베이터",
    label_en: "Elevator",
    label_zh: "电梯",
  },
  ramp: { code: "ramp", label: "경사로", label_en: "Ramp", label_zh: "坡道" },
  parking: {
    code: "parking",
    label: "장애인 주차",
    label_en: "Accessible Parking",
    label_zh: "无障碍停车位",
  },
  student_lounge: {
    code: "student_lounge",
    label: "장애학생 휴게실",
    label_en: "Lounge for students with disabilities",
    label_zh: "残疾学生休息室",
  },
  shuttle: { code: "shuttle", label: "셔틀", label_en: null, label_zh: null },
};

let nextId = 0;
function facility(
  code: keyof typeof TYPES,
  building: [string, string] | null,
  rest: Partial<MapFacility> = {},
) {
  nextId += 1;
  return {
    id: `f${nextId}`,
    name: null,
    name_en: null,
    name_zh: null,
    floor_info: null,
    floor_info_en: null,
    floor_info_zh: null,
    lat: 0,
    lng: 0,
    facility_types: TYPES[code],
    buildings: building && { name: building[0], name_en: building[1] },
    ...rest,
  } as MapFacility;
}

const MAIN: [string, string] = ["본관", "Main Hall"];
const BUSINESS: [string, string] = ["경영본관", "Business Main Building"];
const LIFE: [string, string] = ["생명과학관 서관", "Life Science West"];
const FUTURE: [string, string] = ["SK미래관", "SK Future Hall"];

const mainRestroom = facility("restroom", MAIN, { floor_info: "1층" });
const futureRestroom = facility("restroom", FUTURE, {
  name: "3층 장애인 화장실 남성용",
  floor_info: "3층",
});
const mainElevator = facility("elevator", MAIN, {
  name: "본관 엘리베이터",
  floor_info: "1층~4층",
});
const gateElevator = facility("elevator", LIFE, {
  name: "정문 엘레베이터",
  name_zh: "正门电梯",
});
const plazaElevator = facility("elevator", ["중앙광장 지하", "Central"], {
  name: "1번 게이트 엘레베이터",
});
const mainRamp = facility("ramp", MAIN, { name: "본관 뒷편 경사로" });
const businessRamp = facility("ramp", BUSINESS);
const openRamp = facility("ramp", null, { name: "파이빌 - 정경관 경사로" });
const mainParking = facility("parking", MAIN);

const facilities = [
  businessRamp,
  openRamp,
  mainRestroom,
  futureRestroom,
  mainElevator,
  gateElevator,
  plazaElevator,
  mainRamp,
  mainParking,
];
const types = Object.values(TYPES);
const search = (
  query: string,
  distance: (item: MapFacility) => number = () => 0,
) => searchFacilities({ query, facilities, types, distance });
const found = (query: string) =>
  new Set(search(query).facilities.map(({ id }) => id));
const ids = (...items: MapFacility[]) => new Set(items.map(({ id }) => id));

describe("시설 검색", () => {
  const restrooms = ids(mainRestroom, futureRestroom);
  const elevators = ids(mainElevator, gateElevator, plazaElevator);
  const ramps = ids(mainRamp, businessRamp, openRamp);

  it.each([
    "화장실",
    "화장실.",
    "  화장실 ",
    "화장",
    "장애인 화장실",
    "장애인화장실",
    "Restroom",
    "restrooms",
    "disabled toilets",
    "장애인 전용 화장실",
    "ACCESSIBLE restroom",
    "ＷＣ",
    "wc",
    "toilet",
    "卫生间",
    "洗手间",
  ])("화장실을 이름과 다른 말로 찾는다: %s", (query) =>
    expect(found(query)).toEqual(restrooms),
  );

  it.each([
    "엘리베이터",
    "엘레베이터",
    "엘베",
    "승강기",
    "lift",
    "elevators",
    "电梯",
    "장애인 엘리베이터",
    "wheelchair elevator",
  ])("엘리베이터: %s", (query) => expect(found(query)).toEqual(elevators));

  it.each([
    "주차",
    "주차장",
    "장애인 주차",
    "장애인주차장",
    "장애인 주차 구역",
    "장애인전용주차구역",
    "parking lot",
    "parking",
    "停车场",
  ])("주차: %s", (query) => expect(found(query)).toEqual(ids(mainParking)));

  it("종류만 치면 그 종류 전부다", () =>
    expect(found("경사로")).toEqual(ramps));

  it.each([
    ["본관 경사로", [mainRamp, businessRamp]],
    ["본관경사로", [mainRamp, businessRamp]],
    ["경사로 본관", [mainRamp, businessRamp]],
    ["정경관 경사로", [openRamp]],
    ["main hall elevator", [mainElevator]],
    ["1층 화장실", [mainRestroom]],
    ["正门电梯", [gateElevator]],
    ["正门 电梯", [gateElevator]],
    ["1번 게이트 엘리베이터", [plazaElevator]],
    ["sk 미래관 화장실", [futureRestroom]],
    // 띄어 적힌 이름과 층을 붙여 쳐도 찾는다
    ["생명과학관서관 엘리베이터", [gateElevator]],
    ["1층~4층엘리베이터", [mainElevator]],
  ])("건물·이름·층과 함께 찾는다: %s", (query, expected) =>
    expect(found(query)).toEqual(ids(...expected)),
  );

  it.each(["본관", "정문", "자연계", "경", "ra", "장", "화", "", "  ", "..."])(
    "종류 이름이 없으면 시설을 내지 않는다: '%s'",
    (query) => {
      expect(search(query)).toEqual({
        typed: false,
        codes: [],
        facilities: [],
      });
    },
  );

  it("종류가 맞아도 다른 낱말이 어디에도 없으면 내지 않는다", () => {
    expect(found("공학관 경사로")).toEqual(new Set());
    expect(found("본관 휴게실 화장실")).toEqual(new Set());
  });

  it("관리자가 더한 종류도 DB 이름으로 찾는다", () => {
    const shuttle = facility("shuttle", MAIN);
    expect(
      searchFacilities({
        query: "셔틀",
        facilities: [...facilities, shuttle],
        types,
        distance: () => 0,
      }).facilities,
    ).toEqual([shuttle]);
  });

  it("건물명이 같은 것, 그 말로 시작하는 것, 나머지 차례이고 그 안에서 가까운 순이다", () => {
    const annex = facility("ramp", ["본관 별관", "Main Hall Annex"]);
    const farMain = facility("ramp", MAIN);
    const distances = new Map([
      [businessRamp.id, 1],
      [annex.id, 2],
      [mainRamp.id, 3],
      [farMain.id, 4],
    ]);
    const result = searchFacilities({
      query: "본관 경사로",
      facilities: [farMain, businessRamp, annex, mainRamp],
      types,
      distance: ({ id }) => distances.get(id) ?? 0,
    });
    expect(result.facilities).toEqual([mainRamp, farMain, annex, businessRamp]);
  });

  it("층까지 쳐도 건물명이 같은 것이 앞이다", () => {
    const business = facility("restroom", BUSINESS, { floor_info: "1층" });
    expect(
      searchFacilities({
        query: "본관 1층 화장실",
        facilities: [business, mainRestroom],
        types,
        distance: (item) => (item === business ? 1 : 2),
      }).facilities,
    ).toEqual([mainRestroom, business]);
  });

  it("꾸미는 말만으로는 다른 종류까지 내지 않는다", () => {
    expect(found("장애인")).toEqual(
      ids(mainRestroom, futureRestroom, mainParking),
    );
    for (const query of ["휠체어", "구역", "lot", "disabled"])
      expect(found(query)).toEqual(new Set());
  });

  it("자리를 모르는 곳은 순위를 지킨 채 뒤로 간다", () => {
    const unknown = facility("ramp", BUSINESS);
    const alsoUnknown = facility("ramp", MAIN);
    const near = (item: MapFacility) =>
      item === mainRamp ? 5 : item === businessRamp ? 9 : Infinity;
    expect(
      searchFacilities({
        query: "경사로",
        facilities: [unknown, alsoUnknown, businessRamp, mainRamp],
        types,
        distance: near,
      }).facilities,
    ).toEqual([mainRamp, businessRamp, unknown, alsoUnknown]);
  });

  it("종류만 치면 거리 차례다", () => {
    const order = [openRamp.id, mainRamp.id, businessRamp.id];
    expect(
      search("경사로", ({ id }) => order.indexOf(id)).facilities.map(
        ({ id }) => id,
      ),
    ).toEqual(order);
  });
});

describe("시설 줄이 없는 까닭", () => {
  const gap = (
    query: string,
    status: "loading" | "error" | "ready" = "ready",
    shown = facilities,
  ) =>
    facilitySearchGap({
      ...searchFacilities({
        query,
        facilities: shown,
        types,
        distance: () => 0,
      }),
      status,
      registered: shown,
    });

  it("받는 중이거나 받지 못했으면 없다고 하지 않는다", () => {
    expect(gap("화장실", "loading", [])).toEqual({ kind: "loading" });
    expect(gap("화장실", "error", [])).toEqual({ kind: "error" });
    expect(gap("restrooms", "error", [])).toEqual({ kind: "error" });
    expect(gap("본관", "loading", [])).toBeNull();
    expect(gap("본관", "error", [])).toBeNull();
  });

  it("한 곳도 없는 종류는 그 종류를 알린다", () => {
    for (const query of ["휴게실", "장애학생 휴게실", "본관 휴게실", "lounge"])
      expect(gap(query)).toEqual({ kind: "missing", code: "student_lounge" });
  });

  it("종류는 있는데 맞는 곳이 없으면 까닭을 따로 말하지 않는다", () => {
    expect(gap("공학관 경사로")).toBeNull();
    expect(gap("장애")).toBeNull();
  });

  // DB 이름은 "장애학생 휴게실", "Lounge for students with disabilities"다
  it.each(["장애학생지원센터", "장애학생", "student union", "student", "for"])(
    "종류를 꾸미는 말만으로는 그 종류가 없다고 하지 않는다: %s",
    (query) => {
      expect(gap(query)).toBeNull();
      // 시설을 받기 전에는 결과가 없는지 모른다
      expect(gap(query, "loading", [])).toEqual({ kind: "loading" });
    },
  );
});
