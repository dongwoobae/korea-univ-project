import { useSyncExternalStore } from "react";
import type { Favorite } from "@/types/domain";

/** 이 브라우저에 담은 건물과 시설. 설계: docs/specs/2026-12-25-favorites-design.md 2장 */

const BUILDINGS_KEY = "ku_favorites";
const FACILITIES_KEY = "ku_facility_favorites";

export interface FavoritesState {
  buildings: Favorite[];
  /** 이름과 자리는 지도 데이터에서 그때 붙인다 */
  facilityIds: string[];
}

/** 시설만 저장하던 때의 값에는 건물이 없다. 그 건물도 담긴 것으로 본다 */
export function isBuildingFavorite(
  state: FavoritesState,
  id: number,
  facilityIds: readonly string[],
) {
  return (
    state.buildings.some((building) => building.id === id) ||
    state.facilityIds.some((facility) => facilityIds.includes(facility))
  );
}

/** 담으면 상위 건물도 담는다. 빼면 건물은 남긴다 */
export function toggleFacility(
  state: FavoritesState,
  id: string,
  building: Favorite | null,
): FavoritesState {
  if (state.facilityIds.includes(id))
    return {
      ...state,
      facilityIds: state.facilityIds.filter((saved) => saved !== id),
    };
  const known =
    !building || state.buildings.some((saved) => saved.id === building.id);
  return {
    buildings: known ? state.buildings : [...state.buildings, building],
    facilityIds: [...state.facilityIds, id],
  };
}

/** 빼면 그 건물의 시설도 함께 뺀다. `removed`는 함께 빠진 시설 수다 */
export function toggleBuilding(
  state: FavoritesState,
  building: Favorite,
  facilityIds: readonly string[],
): { state: FavoritesState; removed: number } {
  if (!isBuildingFavorite(state, building.id, facilityIds))
    return {
      state: { ...state, buildings: [...state.buildings, building] },
      removed: 0,
    };
  const kept = state.facilityIds.filter((id) => !facilityIds.includes(id));
  const removed = state.facilityIds.length - kept.length;
  return {
    state: {
      buildings: state.buildings.filter(({ id }) => id !== building.id),
      facilityIds: removed > 0 ? kept : state.facilityIds,
    },
    removed,
  };
}

type Raw = readonly [buildings: string | null, facilities: string | null];

/** 저장이 막힌 브라우저에서 이 화면 동안만 쓰는 값 */
let unsaved: Raw | null = null;
let snapshot: { raw: Raw; state: FavoritesState } | null = null;
const listeners = new Set<() => void>();

function readRaw(): Raw {
  if (unsaved) return unsaved;
  try {
    return [
      localStorage.getItem(BUILDINGS_KEY),
      localStorage.getItem(FACILITIES_KEY),
    ];
  } catch {
    return [null, null];
  }
}

function parseList<T>(
  raw: string | null,
  isItem: (value: unknown) => value is T,
): T[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter(isItem) : [];
  } catch {
    return [];
  }
}

const isFavorite = (value: unknown): value is Favorite =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Favorite).id === "number" &&
  typeof (value as Favorite).name === "string";

const isId = (value: unknown): value is string => typeof value === "string";

/** 다른 탭이 바꾼 값도 보이게 늘 저장소를 읽는다. 그대로면 같은 객체를 줘야 구독한 곳이 끝없이 다시 그리지 않는다 */
export function readFavorites(): FavoritesState {
  const raw = readRaw();
  if (snapshot?.raw[0] !== raw[0] || snapshot?.raw[1] !== raw[1])
    snapshot = {
      raw,
      state: {
        buildings: parseList(raw[0], isFavorite),
        facilityIds: parseList(raw[1], isId),
      },
    };
  return snapshot!.state;
}

/** 바뀐 쪽만 다시 쓴다. 읽지 못해 빈 목록으로 보인 값을 빈 목록으로 덮지 않는다 */
export function updateFavorites(
  change: (state: FavoritesState) => FavoritesState,
) {
  const state = readFavorites();
  const before = readRaw();
  const next = change(state);
  const raw: Raw = [
    next.buildings === state.buildings
      ? before[0]
      : JSON.stringify(next.buildings),
    next.facilityIds === state.facilityIds
      ? before[1]
      : JSON.stringify(next.facilityIds),
  ];
  try {
    [BUILDINGS_KEY, FACILITIES_KEY].forEach((key, index) => {
      const value = raw[index];
      if (value !== null && (unsaved || value !== before[index]))
        localStorage.setItem(key, value);
    });
    unsaved = null;
  } catch {
    unsaved = raw;
  }
  for (const listener of listeners) listener();
}

export function subscribeFavorites(listener: () => void) {
  const fromOtherTab = (event: StorageEvent) => {
    // key가 null이면 저장소를 통째로 비운 것이다
    if (
      event.key === null ||
      event.key === BUILDINGS_KEY ||
      event.key === FACILITIES_KEY
    )
      listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", fromOtherTab);
  };
}

const EMPTY: FavoritesState = { buildings: [], facilityIds: [] };

export function useFavorites(): FavoritesState {
  return useSyncExternalStore(subscribeFavorites, readFavorites, () => EMPTY);
}

/** 이 브라우저에 저장된다는 안내는 처음 담을 때 한 번만 띄운다 */
export function hasSavedFavorites() {
  return readRaw().some((value) => value !== null);
}
