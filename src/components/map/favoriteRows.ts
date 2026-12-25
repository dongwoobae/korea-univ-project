import type { FavoritesState } from "@/lib/favorites";
import type { LangCode } from "@/lib/translations";
import type { Favorite, MapFacility } from "@/types/domain";
import { facilityBuilding, localizedPlace } from "./facilityDisplay";

export interface FavoriteFacility {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
}

export type FavoriteRow =
  | {
      kind: "building";
      /** 저장한 값. 상세는 이 이름으로 연다 */
      building: Favorite;
      /** 지금 언어의 이름 */
      name: string;
      facilities: FavoriteFacility[];
    }
  | { kind: "facility"; facility: FavoriteFacility };

/** 즐겨찾기 목록의 별 붙은 줄. 시설은 건물 아래로 들어간다(docs/specs/2026-12-25-favorites-design.md 3장) */
export function favoriteRows({
  state,
  facilities,
  lang,
  buildingName,
}: {
  state: FavoritesState;
  facilities: MapFacility[];
  lang: LangCode;
  buildingName: (building: Favorite) => string;
}): FavoriteRow[] {
  const rows: FavoriteRow[] = [];
  const byBuilding = new Map<number, FavoriteFacility[]>();
  const addBuilding = (building: Favorite) => {
    const inside: FavoriteFacility[] = [];
    byBuilding.set(building.id, inside);
    rows.push({
      kind: "building",
      building,
      name: buildingName(building),
      facilities: inside,
    });
    return inside;
  };
  state.buildings.forEach(addBuilding);
  for (const id of state.facilityIds) {
    const facility = facilities.find((item) => item.id === id);
    if (!facility) continue;
    const { title, tooltip } = localizedPlace(facility, lang);
    const building = facilityBuilding(facility);
    const row: FavoriteFacility = {
      id,
      code: facility.facility_types?.code ?? "",
      name: building ? tooltip : [title, tooltip].filter(Boolean).join(" · "),
      lat: facility.lat!,
      lng: facility.lng!,
    };
    if (building)
      (byBuilding.get(building.id) ?? addBuilding(building)).push(row);
    else rows.push({ kind: "facility", facility: row });
  }
  return rows;
}
