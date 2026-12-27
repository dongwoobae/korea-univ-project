import { detailPadding } from "./buildingLabel";
import type { MenuLayout } from "./mapMenu";
import type { SourceStatus } from "./useMapData";

/** 공개 지도 첫 화면의 규칙. 설계: docs/specs/2026-12-22-ux-improvements-design.md */

export type BrowseEmptyReason =
  "loading" | "error" | "none" | "noneOnMap" | "outside";

/** 목록이 빈 까닭(설계 3장). `statuses`는 켠 것이 기대는 소스들의 상태다 */
export function browseEmptyReason({
  statuses,
  anyActive,
  noneOnMap,
}: {
  statuses: SourceStatus[];
  anyActive: boolean;
  /** 켠 종류가 모두 지도에 한 곳도 없다. 지도를 옮겨도 나오지 않는다 */
  noneOnMap: boolean;
}): BrowseEmptyReason {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("loading")) return "loading";
  if (!anyActive) return "none";
  return noneOnMap ? "noneOnMap" : "outside";
}

export type ViewportKind = "portrait" | "landscape" | "web";

const GAP = 12;
/** 상단 시설 줄 아래. map-ui.css의 .ku-quick-bar·.ku-map-notices와 같이 바꾼다. 웹은 줄이 넘칠 때 스크롤 막대가 더 붙는다 */
const TOP = { compact: 72, web: 80 };
/** 왼쪽 메뉴 끝 + 12px(펼친 패널은 18px). map-ui.css의 .ku-quick-bar 왼쪽에 줄 안쪽 여백 4px을 더한 값과 같다 */
export const WEB_LEFT = { rail: 102, expanded: 340, bar: GAP };
/** 웹 버튼 열(20 + 영어에서 가장 넓은 버튼 약 72) + 8px */
export const WEB_RIGHT = 100;
/** 가장 좁은 정보창(내용 180 + 좌우 여백과 테두리 46) */
const MIN_POPUP_WIDTH = 226;
/** 세로 화면에서 경사도 범례가 출처 표기 위에 차지하는 높이 + 8px */
const LEGEND_HEIGHT = 64;

/** 정보창이 떠 있는 버튼·패널 밑으로 들어가지 않게 자동 이동이 비울 폭(설계 1.5) */
export function popupInsets({
  kind,
  layout,
  detailOpen,
  legendOpen,
  size,
}: {
  kind: ViewportKind;
  layout: MenuLayout;
  detailOpen: boolean;
  legendOpen: boolean;
  size: { width: number; height: number };
}): { top: number; right: number; bottom: number; left: number } {
  // 상세가 열리면 아래 메뉴·버튼·출처가 숨고 상세만 비키면 된다(언어 버튼은 남아 위 여백은 같다)
  const [detailWidth, detailHeight] = detailOpen
    ? detailPadding(kind, size)
    : [0, 0];
  if (kind === "web") {
    const right = WEB_RIGHT + detailWidth;
    const left = WEB_LEFT[layout];
    return {
      top: TOP.web,
      right,
      bottom: 20,
      // 둘 다 비킬 폭이 없으면 닫기가 있는 오른쪽을 지킨다. Leaflet은 왼쪽을 나중에 맞춰 그대로 두면 왼쪽이 이긴다
      left: left + right + MIN_POPUP_WIDTH > size.width ? GAP : left,
    };
  }
  if (kind === "landscape")
    return {
      top: TOP.compact,
      right: detailWidth + GAP,
      bottom: detailOpen ? GAP : 100,
      left: GAP,
    };
  return {
    top: TOP.compact,
    right: detailOpen ? GAP : 66,
    bottom: detailOpen
      ? detailHeight + 8
      : 100 + (legendOpen ? LEGEND_HEIGHT : 0),
    left: GAP,
  };
}
