import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPopupRequests } from "./popupRequest";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 5.1
type FakeMarker = { onMap: boolean; openPopup: () => void };
const opened = vi.fn();
const marker = (): FakeMarker => ({ onMap: true, openPopup: vi.fn() });
let requests: ReturnType<typeof createPopupRequests<FakeMarker>>;

beforeEach(() => {
  opened.mockReset();
  requests = createPopupRequests<FakeMarker>({
    isOnMap: (target) => target.onMap,
    onOpen: opened,
    defer: (run) => run(),
  });
});

describe("고른 곳의 정보창", () => {
  it.each([
    ["이동이 먼저 끝남", ["arrive", "register"]],
    ["마커가 먼저 그려짐", ["register", "arrive"]],
  ])("이동이 끝나고 마커가 있을 때 한 번만 연다: %s", (_name, order) => {
    const target = marker();
    requests.start("facility-a", "본관 화장실");
    for (const [index, step] of order.entries()) {
      if (step === "arrive") requests.arrive();
      else requests.register("facility-a", target);
      expect(target.openPopup).toHaveBeenCalledTimes(index);
    }
    requests.arrive();
    expect(target.openPopup).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledWith(target, "본관 화장실");
  });

  it("지도에서 빠진 옛 마커는 열지 않고 새 마커를 기다린다", () => {
    const old = marker();
    requests.register("facility-a", old);
    old.onMap = false;
    requests.start("facility-a", "화장실");
    requests.arrive();
    expect(old.openPopup).not.toHaveBeenCalled();
    const fresh = marker();
    requests.register("facility-a", fresh);
    expect(fresh.openPopup).toHaveBeenCalledTimes(1);
  });

  it("다른 것을 고르면 나중 것만 열고, 취소하면 열지 않는다", () => {
    const first = marker();
    const second = marker();
    requests.start("facility-a", "가");
    requests.start("landmark-b", "나");
    requests.arrive();
    requests.register("facility-a", first);
    expect(first.openPopup).not.toHaveBeenCalled();
    requests.cancel();
    requests.register("landmark-b", second);
    requests.arrive();
    expect(second.openPopup).not.toHaveBeenCalled();
  });
});
