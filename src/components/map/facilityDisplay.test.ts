import { describe, expect, it } from "vitest";
import type { MapFacility } from "@/types/domain";
import {
  facilityPlace,
  localizedPlace,
  missingFacilityText,
} from "./facilityDisplay";

const RAMP = { placeLabel: "경사로", dbTypeLabel: "경사로" };
const RESTROOM = {
  placeLabel: "장애인 화장실",
  dbTypeLabel: "장애인용 화장실",
};

// 설계: docs/specs/2026-12-27-facility-names-and-icons-design.md 1장
it.each([
  [
    "층과 종류를 뺀 나머지가 자리에 남는다",
    {
      ...RESTROOM,
      building: "SK미래관",
      floor: "3층",
      name: "3층 장애인 화장실 남성용",
    },
    ["SK미래관", "장애인 화장실", "3층 · 남성용"],
  ],
  [
    "층이 없다",
    { ...RAMP, building: "4.18기념관", floor: null, name: "측면 경사로" },
    ["4.18기념관", "경사로", "측면"],
  ],
  [
    "건물명을 뺀다",
    { ...RAMP, building: "본관", floor: null, name: "본관 뒷편 경사로" },
    ["본관", "경사로", "뒷편"],
  ],
  [
    "다른 말에 붙은 건물명은 두고",
    { ...RAMP, building: "공학관", floor: null, name: "공학관-창의관 경사로" },
    ["공학관", "경사로", "공학관-창의관"],
  ],
  [
    "괄호에 붙은 종류도 둔다",
    { ...RAMP, building: "신공학관", floor: null, name: "정면 진입로(경사로)" },
    ["신공학관", "경사로", "정면 진입로(경사로)"],
  ],
  [
    "11층에서 1층을 빼지 않는다",
    { ...RESTROOM, building: "본관", floor: "1층", name: "11층 화장실" },
    ["본관", "장애인 화장실", "1층 · 11층 화장실"],
  ],
  [
    "이름이 DB 종류 이름뿐이다",
    { ...RESTROOM, building: "안암역", floor: " ", name: "장애인용 화장실" },
    ["안암역", "장애인 화장실", ""],
  ],
  [
    "이름이 건물명 안의 낱말이다",
    {
      ...RAMP,
      building: "하나스퀘어 유리건물 이공캠 정문쪽",
      floor: null,
      name: "하나스퀘어 유리건물",
    },
    ["하나스퀘어 유리건물 이공캠 정문쪽", "경사로", ""],
  ],
  [
    "건물명의 일부일 뿐 낱말이 아니면 둔다",
    { ...RAMP, building: "신공학관", floor: null, name: "공학관" },
    ["신공학관", "경사로", "공학관"],
  ],
  [
    "건물이 없으면 이름이 제목이다",
    { ...RAMP, building: null, floor: "지상", name: "정경대 후문 앞 경사로" },
    ["정경대 후문 앞 경사로", "경사로", "지상"],
  ],
  [
    "건물도 이름도 없으면 종류가 제목이고 되풀이하지 않는다",
    { ...RESTROOM, building: null, floor: null, name: null },
    ["장애인 화장실", "", ""],
  ],
])("제목·종류·자리: %s", (_name, input, [title, type, place]) => {
  expect(facilityPlace(input)).toMatchObject({ title, type, place });
});

it.each([
  [
    "건물과 층",
    { building: "SK미래관", floor: "3층", name: "3층 장애인 화장실 남성용" },
    "3층 장애인 화장실",
  ],
  [
    "층이 없으면 따로 붙인 이름",
    { building: "중앙광장 지하", floor: null, name: "1번 게이트" },
    "1번 게이트",
  ],
  [
    "이름이 종류 이름뿐이면 되풀이하지 않는다",
    { building: "안암역", floor: " ", name: "장애인용 화장실" },
    "장애인 화장실",
  ],
  [
    "건물이 없으면 이름이 앞이다",
    { building: null, floor: null, name: "중앙광장 경사로" },
    "",
  ],
])("이름표와 즐겨찾기의 이름: %s", (_name, input, tooltip) => {
  expect(facilityPlace({ ...RESTROOM, ...input }).tooltip).toBe(tooltip);
});

describe("다른 언어", () => {
  const TYPES = {
    ramp: {
      code: "ramp",
      label: "경사로",
      label_en: "Ramp",
      label_zh: "坡道",
    },
    elevator: {
      code: "elevator",
      label: "엘리베이터",
      label_en: "Elevator",
      label_zh: "电梯",
    },
    restroom: {
      code: "restroom",
      label: "장애인용 화장실",
      label_en: "Accessible Restroom",
      label_zh: "无障碍卫生间",
    },
    automatic_door: {
      code: "automatic_door",
      label: "자동문",
      label_en: "Automatic door",
      label_zh: "自动门",
    },
  };
  const facility = (
    code: keyof typeof TYPES,
    [name, name_en, name_zh]: [string, string, string],
    [floor_info, floor_info_en, floor_info_zh]: (string | null)[] = [],
  ) =>
    ({
      id: "f",
      building_id: 1,
      name,
      name_en,
      name_zh,
      floor_info,
      floor_info_en,
      floor_info_zh,
      facility_types: TYPES[code],
      buildings: { name: "하나과학관", name_en: "Hana Science Hall" },
    }) as MapFacility;

  it.each([
    [
      "대소문자를 가리지 않는다",
      facility(
        "ramp",
        ["정문 경사로", "Main gate ramp", "正门斜坡路"],
        ["1층", "Floor 1", "1层"],
      ),
      "Floor 1 · Main gate",
      "1层 · 正门斜坡路",
    ],
    [
      "중국어는 맨 앞의 층과 맨 끝의 종류를 붙어 있어도 뺀다",
      facility(
        "elevator",
        ["B1 정문 엘리베이터", "B1 Main Entrance Elevator", "B1正门电梯"],
        ["B1", "B1", "B1"],
      ),
      "B1 · Main Entrance",
      "B1 · 正门",
    ],
    [
      "붙어 있어도 영어 대소문자를 가리지 않는다",
      facility(
        "elevator",
        ["B1 정문 엘리베이터", "b1 main entrance elevator", "b1正门电梯"],
        ["B1", "B1", "B1"],
      ),
      "B1 · main entrance",
      "B1 · 正门",
    ],
    [
      "중국어 낱말을 쪼개지 않는다",
      facility("elevator", ["승강기실", "Machine room", "电梯间"]),
      "Machine room",
      "电梯间",
    ],
    [
      "중국어 낱말을 쪼개지 않는다(자동문)",
      facility("automatic_door", ["출입 통제", "Access gate", "自动门禁"]),
      "Access gate",
      "自动门禁",
    ],
    [
      "한국어 이름에 남는 말이 없으면 번역에도 없다",
      facility(
        "restroom",
        ["장애인용 화장실", "disabled restroom", "残疾人卫生间"],
        ["1층", "1st floor", "一楼"],
      ),
      "1st floor",
      "一楼",
    ],
  ])("%s", (_name, item, en, zh) => {
    expect(localizedPlace(item, "en").place).toBe(en);
    expect(localizedPlace(item, "zh").place).toBe(zh);
  });

  it("종류 이름을 받지 못해도 시설 이름은 남는다", () => {
    const item = {
      ...facility("ramp", ["정문 쪽", "Main gate", "正门"]),
      facility_types: null,
    } as unknown as MapFacility;
    expect(localizedPlace(item, "ko").place).toBe("정문 쪽");
    expect(localizedPlace(item, "zh").place).toBe("正门");
  });

  it("종류는 그 언어의 화면 이름이다", () => {
    const item = facility("restroom", ["정문 화장실", "Gate restroom", "正门"]);
    expect(localizedPlace(item, "ko").type).toBe("장애인 화장실");
    expect(localizedPlace(item, "en").type).toBe("Accessible restroom");
    expect(localizedPlace(item, "zh").type).toBe("无障碍卫生间");
  });
});

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 1장
describe("한 곳도 없는 종류의 안내", () => {
  const shuttle = { code: "shuttle", label: "셔틀 정류소" };

  it.each([
    ["받침이 있으면 이", { code: "student_lounge" }, "휴게실이"],
    ["받침이 없으면 가", { code: "parking" }, "주차가"],
    ["DB 이름만 있는 종류", shuttle, "셔틀 정류소가"],
    ["한글로 끝나지 않는다", { code: "aed", label: "AED" }, "AED이(가)"],
  ])("%s", (_name, type, words) =>
    expect(missingFacilityText(type, "ko")).toBe(`아직 등록된 ${words} 없어요`),
  );

  it("영어는 문장 안의 말이라 소문자이고 줄임말은 그대로다", () => {
    expect(missingFacilityText({ code: "student_lounge" }, "en")).toBe(
      "No lounge has been added yet",
    );
    expect(missingFacilityText({ code: "aed", label: "AED" }, "en")).toBe(
      "No AED has been added yet",
    );
  });

  it("좌표가 없어 지도에만 없으면 등록되지 않았다고 하지 않는다", () => {
    const text = (lang: "ko" | "en" | "zh") =>
      missingFacilityText({ code: "student_lounge" }, lang, true);
    expect(text("ko")).toBe(
      "지도에 표시된 휴게실이 없어요. 검색하면 있는 건물이 나와요.",
    );
    expect(text("en")).toBe(
      "No lounge is on the map yet. Search to find buildings that have one.",
    );
    expect(text("zh")).toBe("地图上还没有休息室。搜索可查看所在建筑。");
  });

  it("중국어", () =>
    expect(missingFacilityText({ code: "student_lounge" }, "zh")).toBe(
      "尚未登记休息室",
    ));
});
