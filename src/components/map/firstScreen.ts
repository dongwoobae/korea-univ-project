import type { FacilityType, MapFacility } from "@/types/domain";
import type { MenuLayout } from "./mapMenu";
import type { SourceStatus } from "./useMapData";

/** 공개 지도 첫 화면의 규칙. 설계: docs/specs/2026-12-22-ux-improvements-design.md */

/** 눌러도 아무 일이 없는 버튼을 두지 않으려고 시설이 있는 종류만 고른다(설계 1.1) */
export function quickFacilityTypes(
  types: FacilityType[],
  facilities: MapFacility[],
): FacilityType[] {
  const present = new Set(
    facilities.map((facility) => facility.facility_types?.code),
  );
  return types.filter((type) => present.has(type.code));
}

export type BrowseEmptyReason = "loading" | "error" | "none" | "outside";

/** 목록이 빈 까닭(설계 3장) */
export function browseEmptyReason({
  facilities,
  facilityTypes,
  anyActive,
}: {
  facilities: SourceStatus;
  facilityTypes: SourceStatus;
  anyActive: boolean;
}): BrowseEmptyReason {
  const statuses = [facilities, facilityTypes];
  if (statuses.includes("error")) return "error";
  if (statuses.includes("loading")) return "loading";
  return anyActive ? "outside" : "none";
}

export type ViewportKind = "portrait" | "landscape" | "web";

const GAP = 12;
/** 상단 시설 줄 아래. map-ui.css의 .ku-quick-bar와 같이 바꾼다 */
const TOP = 72;
/** 왼쪽 메뉴 끝 + 12px. map-ui.css의 .ku-quick-bar 왼쪽과 같다 */
const WEB_LEFT = { rail: 96, expanded: 356, bar: GAP };
/** 웹 버튼 열(20 + 이름 붙은 버튼 약 68) + 8px */
const WEB_RIGHT = 96;
const WEB_DETAIL_WIDTH = 340;

/** 정보창이 떠 있는 버튼·패널 밑으로 들어가지 않게 자동 이동이 비울 폭(설계 1.5) */
export function popupInsets({
  kind,
  layout,
  detailOpen,
  size,
}: {
  kind: ViewportKind;
  layout: MenuLayout;
  detailOpen: boolean;
  size: { width: number; height: number };
}): { top: number; right: number; bottom: number; left: number } {
  if (kind === "web")
    return {
      top: TOP,
      right: WEB_RIGHT + (detailOpen ? WEB_DETAIL_WIDTH : 0),
      bottom: 20,
      left: WEB_LEFT[layout],
    };
  // 상세가 열리면 아래 메뉴·버튼·출처가 숨고 상세만 비키면 된다. 크기는 map-ui.css의 .ku-side-panel을 따른다
  if (kind === "landscape")
    return detailOpen
      ? {
          top: TOP,
          right: Math.min(360, size.width / 2) + GAP,
          bottom: GAP,
          left: GAP,
        }
      : { top: TOP, right: GAP, bottom: 100, left: GAP };
  return detailOpen
    ? {
        top: TOP,
        right: GAP,
        bottom: Math.min(size.height * 0.62, 620) + 8,
        left: GAP,
      }
    : { top: TOP, right: 80, bottom: 100, left: GAP };
}
