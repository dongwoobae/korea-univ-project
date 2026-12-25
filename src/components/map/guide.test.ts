import { describe, expect, it } from "vitest";
import type { BuildingFeature } from "@/types/domain";
import {
  cutoutPath,
  GUIDE_BUILDING_ID,
  guideBuilding,
  guideSteps,
  guideTargets,
  placeGuideCard,
} from "./guide";

const phone = { width: 375, height: 667 };
const card = { width: 280, height: 190 };

describe("guideSteps", () => {
  it("경사도, 시설, 등록 요청, 피드백 차례다", () => {
    expect(guideSteps({ canRequest: true })).toEqual([
      "slope",
      "facilities",
      "request",
      "feedback",
    ]);
  });

  it("등록 요청을 보일 수 없으면 그 단계를 뺀다", () => {
    expect(guideSteps({ canRequest: false })).toEqual([
      "slope",
      "facilities",
      "feedback",
    ]);
  });
});

describe("guideTargets", () => {
  it("시설 단계는 펼친 웹 패널에서만 시설 칸을, 그 밖에는 필터 버튼과 상단 줄을 비춘다", () => {
    expect(guideTargets("facilities", "expanded")).toEqual(["facilities"]);
    expect(guideTargets("facilities", "rail")).toEqual(["filter", "quick-bar"]);
    expect(guideTargets("facilities", "bar")).toEqual(["filter", "quick-bar"]);
  });

  it("다른 단계는 배치와 상관없이 버튼 하나다", () => {
    for (const layout of ["expanded", "rail", "bar"] as const)
      for (const step of ["slope", "request", "feedback"] as const)
        expect(guideTargets(step, layout)).toEqual([step]);
  });
});

describe("placeGuideCard", () => {
  it("오른쪽 경사도 버튼은 왼쪽에 붙인다", () => {
    expect(
      placeGuideCard({
        target: { left: 317, top: 410, width: 42, height: 42 },
        card,
        viewport: phone,
      }),
    ).toEqual({ side: "left", left: 23, top: 336, tail: 95 });
  });

  it("아래 메뉴의 필터는 위에 붙이고, 화면 끝에 맞춰도 꼬리는 필터를 가리킨다", () => {
    expect(
      placeGuideCard({
        target: { left: 80, top: 616, width: 67, height: 51 },
        card,
        viewport: phone,
      }),
    ).toEqual({ side: "above", left: 12, top: 412, tail: 101.5 });
  });

  it("상세의 등록 요청 버튼은 아래에 붙인다", () => {
    expect(
      placeGuideCard({
        target: { left: 140, top: 355, width: 150, height: 40 },
        card,
        viewport: phone,
      }),
    ).toEqual({ side: "below", left: 75, top: 409, tail: 140 });
  });

  it("왼쪽 패널의 시설 칸은 오른쪽에 붙인다", () => {
    expect(
      placeGuideCard({
        target: { left: 24, top: 160, width: 246, height: 110 },
        card,
        viewport: { width: 1280, height: 800 },
      }).side,
    ).toBe("right");
  });

  it("화면 끝의 버튼도 카드는 화면 안이고 꼬리가 카드 안에 남는다", () => {
    const place = placeGuideCard({
      target: { left: 1208, top: 740, width: 52, height: 48 },
      card,
      viewport: { width: 1280, height: 800 },
    });
    expect(place).toEqual({ side: "left", left: 914, top: 598, tail: 166 });
  });

  it("어디에도 다 들어가지 않으면 대상의 반대쪽 끝에 둔다", () => {
    expect(
      placeGuideCard({
        target: { left: 300, top: 90, width: 110, height: 40 },
        card,
        viewport: { width: 568, height: 320 },
      }),
    ).toEqual({ side: null, left: 12, top: 118, tail: 0 });
  });
});

describe("cutoutPath", () => {
  it("화면 전체에 대상마다 6px 큰 구멍을 뚫는다", () => {
    const path = cutoutPath(phone, [
      { left: 100, top: 200, width: 40, height: 30 },
      { left: 10, top: 20, width: 50, height: 60 },
    ]);
    expect(path.startsWith("M0 0H375V667H0Z")).toBe(true);
    expect(path.match(/M/g)).toHaveLength(3);
    // 모서리 반경 10만큼 안에서 시작한다
    expect(path).toContain("M104 194");
    expect(path).toContain("M14 14");
  });

  it("비출 것이 없으면 구멍도 없다", () => {
    expect(cutoutPath(phone, [])).toBe("M0 0H375V667H0Z");
  });
});

describe("guideBuilding", () => {
  const building = (id: number, lat: number, lng: number) =>
    ({
      type: "Feature",
      properties: { id, name: String(id) },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [lng, lat],
            [lng + 0.0001, lat],
            [lng, lat + 0.0001],
            [lng, lat],
          ],
        ],
      },
    }) as BuildingFeature;

  it("SK미래관을 고른다", () => {
    const sk = building(GUIDE_BUILDING_ID, 37.5, 127.1);
    expect(guideBuilding([building(1, 37.5893, 127.0327), sk])).toBe(sk);
  });

  it("다시 그려 id가 바뀌었으면 지도 가운데에서 가장 가까운 건물이다", () => {
    const near = building(2, 37.5894, 127.0326);
    expect(guideBuilding([building(1, 37.58, 127.02), near])).toBe(near);
  });

  it("건물이 없으면 고르지 않는다", () => {
    expect(guideBuilding([])).toBeUndefined();
  });
});
