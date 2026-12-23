const KEY = "ku_facility_favorites";
export const BUILDING_FAVORITES_KEY = "ku_favorites";

/** 이 브라우저에 저장된다는 안내는 건물과 시설을 통틀어 처음 담을 때 한 번만 띄운다 */
export function hasSavedFavorites() {
  try {
    return [KEY, BUILDING_FAVORITES_KEY].some(
      (key) => localStorage.getItem(key) !== null,
    );
  } catch {
    return true;
  }
}

/** 건물 즐겨찾기(`ku_favorites`)와 따로, 시설 id만 저장한다. 이름은 지금 언어로 그때 붙인다 */
export function readFacilityFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function writeFacilityFavorites(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // 저장이 막힌 환경 — 화면만 바꾼다
  }
}
