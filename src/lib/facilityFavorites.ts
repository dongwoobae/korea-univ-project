const KEY = "ku_facility_favorites";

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
