export interface PixelPoint {
  x: number;
  y: number;
}

/**
 * 가까운 지도 항목을 화면 픽셀 기준 격자로 묶는다.
 * 위경도 고정 거리가 아니라 현재 줌의 투영 좌표를 사용하므로 줌이 낮을수록
 * 자연스럽게 더 많은 항목이 하나의 그룹에 포함된다.
 */
export function groupByPixelGrid<T>(
  items: T[],
  project: (item: T) => PixelPoint,
  cellSize = 52,
): T[][] {
  const groups: { anchor: PixelPoint; items: T[] }[] = [];

  for (const item of items) {
    const point = project(item);
    const group = groups.find(
      ({ anchor }) =>
        Math.hypot(point.x - anchor.x, point.y - anchor.y) < cellSize,
    );
    if (group) group.items.push(item);
    else groups.push({ anchor: point, items: [item] });
  }

  return groups.map((group) => group.items);
}

/** 시설 마커의 보이는 원과 누를 자리의 지름 */
const VISIBLE_SIZE = 24;
export const TOUCH_SIZE = 44;

/**
 * 저마다 누를 자리의 한 변. 마커 상자는 겹치면 위의 것이 누름을 가져가므로, 가까운 이웃의 보이는 원을 덮지 않을 만큼 줄인다.
 */
export function touchSizes(points: readonly PixelPoint[]): number[] {
  return points.map((point, index) => {
    let size = TOUCH_SIZE;
    points.forEach((other, otherIndex) => {
      if (otherIndex === index) return;
      // 상자는 네모라 가로와 세로 가운데 더 벌어진 쪽만 비키면 된다
      const gap = Math.max(
        Math.abs(point.x - other.x),
        Math.abs(point.y - other.y),
      );
      size = Math.min(size, 2 * (gap - VISIBLE_SIZE / 2));
    });
    return Math.max(VISIBLE_SIZE, Math.floor(size));
  });
}
