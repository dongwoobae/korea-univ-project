import { KU_BOUNDS, type MapBounds } from "@/lib/mapBounds";
import { WEB_LEFT, WEB_RIGHT } from "./firstScreen";
import type { MenuLayout } from "./mapMenu";

/** 지도를 어디에 놓을지. 지도를 만들기 전에도 셈하려고 Leaflet에 기대지 않는다
 * (docs/specs/2026-12-27-pc-layout-design.md 2장) */

interface Size {
  width: number;
  height: number;
}

interface LatLng {
  lat: number;
  lng: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Point {
  x: number;
  y: number;
}

/** 네 캠퍼스 경계(public/campus-boundaries.geojson)를 모두 담는 상자 */
export const CAMPUS_BOUNDS: MapBounds = {
  south: 37.58153,
  west: 127.02377,
  north: 37.59404,
  east: 127.03615,
};

/** 접은 줄로 열 때 비킬 상단 시설 줄의 아래 끝 */
const QUICK_BAR_BOTTOM = 52;

const worldSize = (zoom: number) => 256 * 2 ** zoom;

/** Leaflet의 `project`와 같은 웹 메르카토르 픽셀 */
export function toPixels({ lat, lng }: LatLng, zoom: number): Point {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: worldSize(zoom) * (lng / 360 + 0.5),
    y:
      worldSize(zoom) * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)),
  };
}

function toLatLng({ x, y }: Point, zoom: number): LatLng {
  const angle = Math.PI * (1 - (2 * y) / worldSize(zoom));
  return {
    lat: (Math.atan(Math.sinh(angle)) * 180) / Math.PI,
    lng: (x / worldSize(zoom) - 0.5) * 360,
  };
}

/** `target`이 비어 있는 자리의 가운데에 오게 하는 지도의 가운데. 옮긴 뒤 다시 밀지 않고 한 번에 가려고 좌표로 준다 */
export function centerInRoom({
  target,
  zoom,
  insets,
}: {
  target: LatLng;
  zoom: number;
  insets: Insets;
}): LatLng {
  const { x, y } = toPixels(target, zoom);
  return toLatLng(
    {
      x: x - (insets.left - insets.right) / 2,
      y: y - (insets.top - insets.bottom) / 2,
    },
    zoom,
  );
}

/** PC의 첫 화면. 캠퍼스 전체의 가운데를 왼쪽 메뉴와 오른쪽 버튼 사이의 가운데에 놓는다 */
export function firstView({
  size,
  layout,
}: {
  size: Size;
  layout: Exclude<MenuLayout, "bar">;
}): { center: LatLng; zoom: number } {
  const insets = {
    top: layout === "rail" ? QUICK_BAR_BOTTOM : 0,
    right: WEB_RIGHT,
    bottom: 0,
    left: WEB_LEFT[layout],
  };
  const campusSize = (zoom: number) => {
    const { north, west, south, east } = CAMPUS_BOUNDS;
    const topLeft = toPixels({ lat: north, lng: west }, zoom);
    const bottomRight = toPixels({ lat: south, lng: east }, zoom);
    return {
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y,
    };
  };
  const room = {
    width: size.width - insets.left - insets.right,
    height: size.height - insets.top - insets.bottom,
  };
  const larger = campusSize(17);
  let zoom = 16;
  if (larger.width <= room.width && larger.height <= room.height) zoom = 17;
  // 높이만 모자라면 16을 지킨다. 15면 건물을 누르기 어렵다. 폭이 모자라면 패널이 캠퍼스를 가려 내린다
  else if (campusSize(16).width > room.width) zoom = 15;

  const { north, west, south, east } = CAMPUS_BOUNDS;
  const topLeft = toPixels({ lat: north, lng: west }, zoom);
  const bottomRight = toPixels({ lat: south, lng: east }, zoom);
  const middle = toLatLng(
    {
      x: (topLeft.x + bottomRight.x) / 2,
      y: (topLeft.y + bottomRight.y) / 2,
    },
    zoom,
  );
  return { center: centerInRoom({ target: middle, zoom, insets }), zoom };
}

/** 지도를 끌 수 있는 범위. `KU_BOUNDS`만으로는 Leaflet이 PC의 첫 화면을 되돌린다. 첫 화면에 보이는 곳까지만 더한다. 접고 펼 때
 * 지도가 움직이지 않게 두 모습을 모두 담는다 */
export function mapLimits({
  size,
  layout,
}: {
  size: Size;
  layout: MenuLayout;
}): MapBounds {
  if (layout === "bar") return KU_BOUNDS;
  return (["expanded", "rail"] as const).reduce<MapBounds>((limits, menu) => {
    const { center, zoom } = firstView({ size, layout: menu });
    const middle = toPixels(center, zoom);
    const northWest = toLatLng(
      { x: middle.x - size.width / 2, y: middle.y - size.height / 2 },
      zoom,
    );
    const southEast = toLatLng(
      { x: middle.x + size.width / 2, y: middle.y + size.height / 2 },
      zoom,
    );
    return {
      south: Math.min(limits.south, southEast.lat),
      west: Math.min(limits.west, northWest.lng),
      north: Math.max(limits.north, northWest.lat),
      east: Math.max(limits.east, southEast.lng),
    };
  }, KU_BOUNDS);
}
