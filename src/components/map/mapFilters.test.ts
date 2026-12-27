import { describe, expect, it } from "vitest";
import {
  INITIAL_FILTERS,
  mapFiltersReducer,
  type FilterAction,
  type FilterState,
} from "./mapFilters";

const run = (...actions: FilterAction[]) =>
  actions.reduce<FilterState>(mapFiltersReducer, INITIAL_FILTERS);
const campuses = (on: boolean) => ({
  인문사회계: on,
  자연계: on,
  녹지캠퍼스: on,
  의료원: on,
});
const NOTHING = {
  types: {},
  campuses: campuses(false),
  landmarks: false,
  slope: false,
};

describe("지도 필터", () => {
  it("캠퍼스 넷만 켜진 채 시작한다", () => {
    expect(INITIAL_FILTERS).toEqual({
      current: { ...NOTHING, campuses: campuses(true) },
      saved: null,
      asked: null,
    });
  });

  it("종류는 하나씩 여닫거나 한꺼번에 켜고, showType은 이미 켜졌어도 켠 채 둔다", () => {
    expect(
      run(
        { type: "toggleType", code: "ramp" },
        { type: "toggleType", code: "ramp" },
      ).current.types,
    ).toEqual({ ramp: false });
    expect(
      run({ type: "setTypes", codes: ["ramp", "parking"], active: true })
        .current.types,
    ).toEqual({ ramp: true, parking: true });
    expect(
      run(
        { type: "showType", code: "ramp" },
        { type: "showType", code: "ramp" },
      ).current.types,
    ).toEqual({ ramp: true });
  });

  it("캠퍼스·명소·경사도", () => {
    const { current } = run(
      { type: "toggleCampus", campus: "자연계" },
      { type: "toggleLandmarks" },
      { type: "toggleSlope" },
    );
    expect(current.campuses).toEqual({ ...campuses(true), 자연계: false });
    expect(current.landmarks).toBe(true);
    expect(current.slope).toBe(true);
    expect(
      run({ type: "setCampuses", active: false }).current.campuses,
    ).toEqual(campuses(false));
    expect(
      run({ type: "showLandmarks" }, { type: "showLandmarks" }).current
        .landmarks,
    ).toBe(true);
  });
});

describe("즐겨찾기만 보기", () => {
  const before: FilterAction[] = [
    { type: "toggleType", code: "ramp" },
    { type: "toggleLandmarks" },
    { type: "toggleSlope" },
  ];

  it("들어가면 모두 꺼지고, 나오면 켜기 전 그대로다", () => {
    const inside = run(...before, { type: "enterFavorites" });
    expect(inside.current).toEqual(NOTHING);
    expect(inside.saved).toEqual(run(...before).current);
    expect(mapFiltersReducer(inside, { type: "exitFavorites" })).toMatchObject({
      current: run(...before).current,
      saved: null,
    });
  });

  it("두 번 들어가도 켜기 전 필터를 잃지 않고, 보지 않을 때 나와도 그대로다", () => {
    expect(
      run(
        ...before,
        { type: "enterFavorites" },
        { type: "enterFavorites" },
        { type: "exitFavorites" },
      ).current,
    ).toEqual(run(...before).current);
    expect(run(...before, { type: "exitFavorites" })).toEqual(run(...before));
  });

  it("경사도는 보는 중에 켜도 보기가 남고, 나오면 켜기 전 경사도다", () => {
    const viewing = run({ type: "enterFavorites" }, { type: "toggleSlope" });
    expect(viewing.saved).not.toBeNull();
    expect(viewing.current).toEqual({ ...NOTHING, slope: true });
    expect(
      mapFiltersReducer(viewing, { type: "exitFavorites" }).current.slope,
    ).toBe(false);
  });

  it.each<[FilterAction, object]>([
    [{ type: "toggleType", code: "elevator" }, { types: { elevator: true } }],
    [{ type: "showType", code: "elevator" }, { types: { elevator: true } }],
    [{ type: "showLandmarks" }, { landmarks: true }],
    [
      { type: "toggleCampus", campus: "자연계" },
      { campuses: { ...campuses(false), 자연계: true } },
    ],
  ])("%o: 보기가 끝나고 켠 것만 남는다", (action, changed) => {
    expect(run(...before, { type: "enterFavorites" }, action)).toMatchObject({
      current: { ...NOTHING, ...changed },
      saved: null,
    });
  });
});

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 1장
describe("없다고 안내할 종류", () => {
  const lounge: FilterAction = { type: "toggleType", code: "student_lounge" };
  const asked = (...actions: FilterAction[]) => run(...actions).asked;

  it("버튼으로 켠 종류이고, 껐다 다시 켜면 다시 그 종류다", () => {
    expect(asked(lounge)).toBe("student_lounge");
    expect(asked(lounge, lounge)).toBeNull();
    expect(asked(lounge, lounge, lounge)).toBe("student_lounge");
  });

  it("다른 종류를 켜면 그 종류로 바뀌고, 끄면 비운다", () => {
    const ramp: FilterAction = { type: "toggleType", code: "ramp" };
    expect(asked(lounge, ramp)).toBe("ramp");
    expect(asked(ramp, lounge, ramp)).toBeNull();
  });

  it("전체 선택과 즐겨찾기만 보기와 닫기는 비운다", () => {
    const all: FilterAction = {
      type: "setTypes",
      codes: ["student_lounge"],
      active: true,
    };
    expect(asked(all)).toBeNull();
    expect(asked(lounge, all)).toBeNull();
    expect(asked(lounge, { type: "enterFavorites" })).toBeNull();
    expect(
      asked(lounge, { type: "enterFavorites" }, { type: "exitFavorites" }),
    ).toBeNull();
    const closed = run(lounge, { type: "dismissAsked" });
    expect(closed.asked).toBeNull();
    expect(closed.current.types).toEqual({ student_lounge: true });
  });

  it("다른 필터를 바꾸거나 다른 시설로 가도 남는다", () => {
    expect(
      asked(
        lounge,
        { type: "toggleSlope" },
        { type: "toggleLandmarks" },
        { type: "toggleCampus", campus: "자연계" },
        { type: "showType", code: "ramp" },
      ),
    ).toBe("student_lounge");
  });

  it("즐겨찾기만 보다가 켜도 그 종류다", () => {
    expect(asked({ type: "enterFavorites" }, lounge)).toBe("student_lounge");
  });
});
