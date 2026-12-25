import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasSavedFavorites,
  isBuildingFavorite,
  readFavorites,
  subscribeFavorites,
  toggleBuilding,
  toggleFacility,
  updateFavorites,
  type FavoritesState,
} from "@/lib/favorites";

const main = { id: 1, name: "본관" };
const library = { id: 2, name: "중앙도서관" };
const empty: FavoritesState = { buildings: [], facilityIds: [] };

describe("toggleFacility", () => {
  it("담으면 건물도 한 번만 더해지고, 빼면 건물은 남는다", () => {
    const one = toggleFacility(empty, "a", main);
    expect(one).toEqual({ buildings: [main], facilityIds: ["a"] });
    const two = toggleFacility(one, "b", main);
    expect(two).toEqual({ buildings: [main], facilityIds: ["a", "b"] });
    expect(toggleFacility(two, "a", main)).toEqual({
      buildings: [main],
      facilityIds: ["b"],
    });
  });

  it("독립 시설은 건물 없이 담긴다", () => {
    expect(toggleFacility(empty, "a", null)).toEqual({
      buildings: [],
      facilityIds: ["a"],
    });
  });
});

describe("toggleBuilding", () => {
  it("빼면 그 건물의 시설만 함께 빠지고 그 수를 알린다", () => {
    const state = {
      buildings: [main, library],
      facilityIds: ["a", "b", "other"],
    };
    expect(toggleBuilding(state, main, ["a", "b", "c"])).toEqual({
      state: { buildings: [library], facilityIds: ["other"] },
      removed: 2,
    });
  });

  it("담을 때는 시설을 건드리지 않는다", () => {
    expect(toggleBuilding(empty, main, ["a"])).toEqual({
      state: { buildings: [main], facilityIds: [] },
      removed: 0,
    });
  });

  it("시설만 저장된 옛 값의 건물도 담긴 것으로 보고, 누르면 시설이 빠진다", () => {
    const old = { buildings: [], facilityIds: ["a", "other"] };
    expect(isBuildingFavorite(old, main.id, ["a"])).toBe(true);
    expect(isBuildingFavorite(old, library.id, ["z"])).toBe(false);
    expect(toggleBuilding(old, main, ["a"])).toEqual({
      state: { buildings: [], facilityIds: ["other"] },
      removed: 1,
    });
  });
});

describe("저장", () => {
  let saved: Map<string, string>;
  let blocked: boolean;
  beforeEach(() => {
    saved = new Map();
    blocked = false;
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (blocked) throw new Error("막힘");
        saved.set(key, value);
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const storageEvent = (key: string | null) =>
    Object.assign(new Event("storage"), { key });

  it("지금까지의 형식 그대로 저장하고, 바뀌지 않으면 같은 객체를 준다", () => {
    expect(hasSavedFavorites()).toBe(false);
    const heard = vi.fn();
    const stop = subscribeFavorites(heard);
    updateFavorites((state) => toggleFacility(state, "a", main));
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("ku_favorites")).toBe(JSON.stringify([main]));
    expect(localStorage.getItem("ku_facility_favorites")).toBe('["a"]');
    expect(hasSavedFavorites()).toBe(true);
    expect(readFavorites()).toBe(readFavorites());
  });

  it("깨진 값은 비우고, 섞인 값은 읽을 수 있는 것만 읽는다", () => {
    localStorage.setItem("ku_favorites", "{깨짐");
    localStorage.setItem("ku_facility_favorites", '["a", 3, null, "b"]');
    expect(readFavorites()).toEqual({ buildings: [], facilityIds: ["a", "b"] });
    localStorage.setItem(
      "ku_favorites",
      JSON.stringify([main, { id: "x" }, null, 5]),
    );
    expect(readFavorites().buildings).toEqual([main]);
  });

  it("바꾸지 않은 쪽은 다시 쓰지 않아, 읽지 못한 값도 그대로 남는다", () => {
    localStorage.setItem("ku_favorites", "{깨짐");
    updateFavorites((state) => toggleFacility(state, "a", null));
    expect(localStorage.getItem("ku_favorites")).toBe("{깨짐");
    expect(localStorage.getItem("ku_facility_favorites")).toBe('["a"]');
  });

  it("다른 탭이 담은 것을 지우지 않는다", () => {
    updateFavorites((state) => toggleFacility(state, "a", null));
    // 다른 탭이 저장한 값은 이 탭의 메모리에 없다
    localStorage.setItem("ku_facility_favorites", '["a","b"]');
    updateFavorites((state) => toggleFacility(state, "c", null));
    expect(readFavorites().facilityIds).toEqual(["a", "b", "c"]);
  });

  it("다른 탭이 바꾸면 알린다", () => {
    const heard = vi.fn();
    const stop = subscribeFavorites(heard);
    window.dispatchEvent(storageEvent("ku_favorites"));
    window.dispatchEvent(storageEvent("ku_theme"));
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("저장이 막혀도 이 화면에서는 담긴다", () => {
    blocked = true;
    updateFavorites((state) => toggleFacility(state, "a", main));
    expect(readFavorites()).toEqual({ buildings: [main], facilityIds: ["a"] });
    blocked = false;
    updateFavorites((state) => toggleFacility(state, "b", main));
    expect(localStorage.getItem("ku_facility_favorites")).toBe('["a","b"]');
  });
});
