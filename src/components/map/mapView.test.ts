import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FeatureCollection } from "geojson";
import { KU_BOUNDS } from "@/lib/mapBounds";
import {
  CAMPUS_BOUNDS,
  centerInRoom,
  firstView,
  mapLimits,
  toPixels,
  type Insets,
} from "./mapView";

// 설계: docs/specs/2026-12-27-pc-layout-design.md 2장

type Size = { width: number; height: number };
type LatLng = { lat: number; lng: number };

/** 그 자리와 확대로 지도를 그렸을 때 캠퍼스의 화면 자리 */
function campusOnScreen(center: LatLng, zoom: number, size: Size) {
  const middle = toPixels(center, zoom);
  const { north, south, east, west } = CAMPUS_BOUNDS;
  const topLeft = toPixels({ lat: north, lng: west }, zoom);
  const bottomRight = toPixels({ lat: south, lng: east }, zoom);
  return {
    left: Math.round(topLeft.x - middle.x + size.width / 2),
    right: Math.round(bottomRight.x - middle.x + size.width / 2),
    top: Math.round(topLeft.y - middle.y + size.height / 2),
    bottom: Math.round(bottomRight.y - middle.y + size.height / 2),
  };
}

it("캠퍼스의 크기는 지도에 그리는 경계 데이터와 같다", () => {
  const { features } = JSON.parse(
    readFileSync("public/campus-boundaries.geojson", "utf8"),
  ) as FeatureCollection;
  const points: number[][] = [];
  const collect = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number") points.push(value as number[]);
    else value.forEach(collect);
  };
  for (const { geometry } of features)
    collect((geometry as { coordinates: unknown }).coordinates);
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  expect(CAMPUS_BOUNDS.west).toBeCloseTo(Math.min(...lngs), 4);
  expect(CAMPUS_BOUNDS.east).toBeCloseTo(Math.max(...lngs), 4);
  expect(CAMPUS_BOUNDS.south).toBeCloseTo(Math.min(...lats), 4);
  expect(CAMPUS_BOUNDS.north).toBeCloseTo(Math.max(...lats), 4);
});

describe("PC의 첫 화면", () => {
  it.each([
    [1280, 800, 16, 472, 1049],
    [1920, 1080, 16, 792, 1369],
    [3840, 2160, 17, 1463, 2617],
    [900, 700, 15, 426, 714],
    [768, 1024, 15, 360, 648],
  ])(
    "펼친 패널 %i×%i: 확대 %i, 캠퍼스가 패널과 버튼 사이의 가운데에 다 보인다",
    (width, height, zoom, left, right) => {
      const size = { width, height };
      const view = firstView({ size, layout: "expanded" });
      const campus = campusOnScreen(view.center, view.zoom, size);
      expect(view.zoom).toBe(zoom);
      expect(Math.abs(campus.left - left)).toBeLessThanOrEqual(1);
      expect(Math.abs(campus.right - right)).toBeLessThanOrEqual(1);
      expect(campus.left).toBeGreaterThanOrEqual(340);
      expect(campus.right).toBeLessThanOrEqual(width - 100);
      expect(campus.top).toBeGreaterThanOrEqual(0);
      expect(campus.bottom).toBeLessThanOrEqual(height);
    },
  );

  it("높이만 모자라면 16을 지키고 위아래를 똑같이 자른다", () => {
    const size = { width: 1366, height: 650 };
    const view = firstView({ size, layout: "expanded" });
    const { top, bottom } = campusOnScreen(view.center, view.zoom, size);
    expect(view.zoom).toBe(16);
    expect(top).toBeLessThan(0);
    expect(Math.abs(top + (bottom - size.height))).toBeLessThanOrEqual(1);
  });

  it("접은 줄로 열면 상단 시설 줄 아래에 놓는다", () => {
    const size = { width: 1280, height: 800 };
    const view = firstView({ size, layout: "rail" });
    const { left, right, top, bottom } = campusOnScreen(
      view.center,
      view.zoom,
      size,
    );
    expect(view.zoom).toBe(16);
    expect(top).toBeGreaterThanOrEqual(52);
    expect(bottom).toBeLessThanOrEqual(size.height);
    expect(Math.abs((left + right) / 2 - (102 + 1180) / 2)).toBeLessThan(1);
  });
});

describe("지도의 이동 범위", () => {
  const edges = (center: LatLng, zoom: number, size: Size) => {
    const middle = toPixels(center, zoom);
    return {
      left: middle.x - size.width / 2,
      right: middle.x + size.width / 2,
      top: middle.y - size.height / 2,
      bottom: middle.y + size.height / 2,
    };
  };

  it("모바일은 전과 같다", () => {
    expect(
      mapLimits({ size: { width: 375, height: 667 }, layout: "bar" }),
    ).toEqual(KU_BOUNDS);
  });

  it.each([
    [768, 1024],
    [900, 700],
    [1280, 800],
    [1920, 1080],
    [3840, 2160],
  ])(
    "%i×%i: 펼치거나 접은 첫 화면이 범위 안이라 되돌아가지 않고, 지금 범위도 갈 수 있다",
    (width, height) => {
      const size = { width, height };
      const limits = mapLimits({ size, layout: "expanded" });
      expect(mapLimits({ size, layout: "rail" })).toEqual(limits);
      expect(limits.west).toBeLessThanOrEqual(KU_BOUNDS.west);
      expect(limits.east).toBeGreaterThanOrEqual(KU_BOUNDS.east);
      expect(limits.south).toBeLessThanOrEqual(KU_BOUNDS.south);
      expect(limits.north).toBeGreaterThanOrEqual(KU_BOUNDS.north);
      for (const layout of ["expanded", "rail"] as const) {
        const { center, zoom } = firstView({ size, layout });
        const view = edges(center, zoom, size);
        const topLeft = toPixels({ lat: limits.north, lng: limits.west }, zoom);
        const bottomRight = toPixels(
          { lat: limits.south, lng: limits.east },
          zoom,
        );
        expect(view.left).toBeGreaterThanOrEqual(topLeft.x - 1);
        expect(view.right).toBeLessThanOrEqual(bottomRight.x + 1);
        expect(view.top).toBeGreaterThanOrEqual(topLeft.y - 1);
        expect(view.bottom).toBeLessThanOrEqual(bottomRight.y + 1);
      }
    },
  );
});

it("고른 곳이 비어 있는 자리의 가운데에 오는 지도 가운데를 준다", () => {
  // 1280×800
  const insets: Insets = { left: 340, right: 440, top: 80, bottom: 20 };
  const target = { lat: 37.5895, lng: 127.0322 };
  const center = centerInRoom({ target, zoom: 18, insets });
  const [point, middle] = [target, center].map((place) => toPixels(place, 18));
  expect(point.x - middle.x + 640).toBeCloseTo((340 + 840) / 2, 3);
  expect(point.y - middle.y + 400).toBeCloseTo((80 + 780) / 2, 3);
});
