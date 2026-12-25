import { describe, expect, it } from "vitest";
import { groupByPixelGrid, touchSizes } from "./mapMarkerLayout";

describe("groupByPixelGrid", () => {
  const project = (item: { x: number; y: number }) => item;

  it("같은 화면 격자의 항목을 하나로 묶는다", () => {
    const groups = groupByPixelGrid(
      [
        { id: "a", x: 10, y: 20 },
        { id: "b", x: 30, y: 40 },
        { id: "c", x: 120, y: 20 },
      ],
      project,
      52,
    );

    expect(groups.map((group) => group.map((item) => item.id))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  it("빈 입력은 빈 그룹을 반환한다", () => {
    expect(groupByPixelGrid([], project)).toEqual([]);
  });
});

describe("touchSizes", () => {
  it("떨어져 있으면 44px이다", () => {
    expect(
      touchSizes([
        { x: 0, y: 0 },
        { x: 34, y: 0 },
      ]),
    ).toEqual([44, 44]);
    expect(touchSizes([{ x: 5, y: 5 }])).toEqual([44]);
    expect(touchSizes([])).toEqual([]);
  });

  it("가까우면 이웃의 보이는 원을 덮지 않을 만큼 줄인다", () => {
    // 30px 떨어진 이웃의 원은 18px부터 시작한다
    expect(
      touchSizes([
        { x: 0, y: 0 },
        { x: 30, y: 4 },
        { x: 200, y: 0 },
      ]),
    ).toEqual([36, 36, 44]);
  });

  it("보이는 원보다 작아지지는 않는다", () => {
    expect(
      touchSizes([
        { x: 0, y: 0 },
        { x: 3, y: 0 },
      ]),
    ).toEqual([24, 24]);
  });
});
