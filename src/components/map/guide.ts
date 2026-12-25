import { getPolygonRingCenter, KU_CENTER } from "@/lib/polygonCenter";
import type { BuildingFeature } from "@/types/domain";
import type { MenuLayout } from "./mapMenu";

/** 첫 방문 가이드의 규칙. 설계: docs/specs/2026-12-24-ux-remaining-design.md 4장 */

export type GuideStep = "slope" | "facilities" | "request" | "feedback";

/** 비출 요소의 `data-guide` 값 */
export type GuideTarget =
  "slope" | "facilities" | "filter" | "quick-bar" | "request" | "feedback";

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  left: number;
  top: number;
}

export function guideSteps({
  canRequest,
}: {
  canRequest: boolean;
}): GuideStep[] {
  return canRequest
    ? ["slope", "facilities", "request", "feedback"]
    : ["slope", "facilities", "feedback"];
}

/** 첫째가 카드가 붙는 곳이다 */
export function guideTargets(
  step: GuideStep,
  layout: MenuLayout,
): readonly GuideTarget[] {
  if (step !== "facilities") return [step];
  return layout === "expanded" ? ["facilities"] : ["filter", "quick-bar"];
}

/** SK미래관. 지도 가운데 근처이고 사진과 시설이 있어 상세가 비어 보이지 않는다 */
export const GUIDE_BUILDING_ID = 744727180;

/** 관리자가 건물을 지웠다 다시 그리면 id가 새로 생긴다. 등록 요청 안내가 말없이 빠지지 않게 가까운 건물로 대신한다 */
export function guideBuilding(
  features: BuildingFeature[],
): BuildingFeature | undefined {
  const chosen = features.find(
    ({ properties }) => properties.id === GUIDE_BUILDING_ID,
  );
  if (chosen) return chosen;
  let nearest: { feature: BuildingFeature; distance: number } | undefined;
  for (const feature of features) {
    const [lat, lng] = getPolygonRingCenter(feature);
    const distance = Math.hypot(lat - KU_CENTER[0], lng - KU_CENTER[1]);
    if (!nearest || distance < nearest.distance)
      nearest = { feature, distance };
  }
  return nearest?.feature;
}

/** 대상과 카드 사이. 꼬리가 들어간다 */
const GAP = 14;
const MARGIN = 12;
/** 꼬리가 카드의 둥근 모서리에 걸리지 않게 하는 거리 */
const TAIL_INSET = 24;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

export interface GuideCardPlace {
  /** 카드가 대상의 어느 쪽에 있는지. 다 들어갈 곳이 없으면 null이고 꼬리가 없다 */
  side: "left" | "right" | "below" | "above" | null;
  left: number;
  top: number;
  /** 대상을 보는 변에서 꼬리 가운데까지 */
  tail: number;
}

export function placeGuideCard({
  target,
  card,
  viewport,
}: {
  target: Rect;
  card: Size;
  viewport: Size;
}): GuideCardPlace {
  const centerX = target.left + target.width / 2;
  const centerY = target.top + target.height / 2;
  const maxLeft = viewport.width - MARGIN - card.width;
  const maxTop = viewport.height - MARGIN - card.height;
  const fits = ({ left, top }: { left: number; top: number }) =>
    left >= MARGIN && left <= maxLeft && top >= MARGIN && top <= maxTop;

  const beside = clamp(centerY - card.height / 2, MARGIN, maxTop);
  const stacked = clamp(centerX - card.width / 2, MARGIN, maxLeft);
  const places = [
    { side: "left", left: target.left - GAP - card.width, top: beside },
    { side: "right", left: target.left + target.width + GAP, top: beside },
    { side: "below", left: stacked, top: target.top + target.height + GAP },
    { side: "above", left: stacked, top: target.top - GAP - card.height },
  ] as const;
  const place = places.find(fits);
  if (!place)
    return {
      side: null,
      left: Math.max(MARGIN, centerX > viewport.width / 2 ? MARGIN : maxLeft),
      top: Math.max(MARGIN, centerY > viewport.height / 2 ? MARGIN : maxTop),
      tail: 0,
    };
  const horizontal = place.side === "left" || place.side === "right";
  return {
    ...place,
    tail: horizontal
      ? clamp(centerY - place.top, TAIL_INSET, card.height - TAIL_INSET)
      : clamp(centerX - place.left, TAIL_INSET, card.width - TAIL_INSET),
  };
}

const HOLE_PADDING = 6;
const HOLE_RADIUS = 10;

/** 화면을 덮는 막의 SVG 경로. `fill-rule: evenodd`로 대상 자리만 뚫린다 */
export function cutoutPath(viewport: Size, holes: readonly Rect[]): string {
  const outer = `M0 0H${viewport.width}V${viewport.height}H0Z`;
  return holes.reduce((path, hole) => {
    const width = hole.width + HOLE_PADDING * 2;
    const height = hole.height + HOLE_PADDING * 2;
    const r = Math.min(HOLE_RADIUS, width / 2, height / 2);
    const corner = (x: number, y: number) => `a${r} ${r} 0 0 1 ${x} ${y}`;
    return `${path}M${hole.left - HOLE_PADDING + r} ${hole.top - HOLE_PADDING}h${width - r * 2}${corner(r, r)}v${height - r * 2}${corner(-r, r)}h${r * 2 - width}${corner(-r, -r)}v${r * 2 - height}${corner(r, -r)}Z`;
  }, outer);
}
