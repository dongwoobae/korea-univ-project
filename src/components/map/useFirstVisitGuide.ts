"use client";

import { useState } from "react";
import { guideSteps, type GuideStep } from "./guide";
import { readGuideSeen } from "./guideSeen";

/** 첫 방문 가이드의 진행. 건물을 열고 닫는 것은 누르는 처리기 안에서만 부른다
 * (docs/specs/2026-12-24-ux-remaining-design.md 4장) */
export function useFirstVisitGuide({
  ready,
  canRequest,
  openBuilding,
  closeBuilding,
}: {
  /** 건물을 받았거나 받지 못한 것이 정해졌는지 */
  ready: boolean;
  canRequest: boolean;
  openBuilding: () => void;
  closeBuilding: () => void;
}) {
  const [open, setOpen] = useState(() => !readGuideSeen());
  // 도중에 데이터가 바뀌어도 단계 수가 달라지지 않게 시작할 때 정한다
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  if (open && ready && !steps) setSteps(guideSteps({ canRequest }));
  const step = (open && steps?.[index]) || null;

  function end() {
    // 건물을 연 단계에서만 닫고 지도를 되돌린다
    if (step === "request") closeBuilding();
    setOpen(false);
  }

  return {
    step,
    index,
    total: steps?.length ?? 0,
    /** 처음 온 사람에게 첫 카드를 보일 채비를 하는 중. 그동안 불러오는 중 막을 걷지 않아 화면이 한 번만 바뀐다 */
    preparing: step !== null && !revealed,
    reveal() {
      setRevealed(true);
    },
    start() {
      // 다시 보기는 이미 보이는 지도 위에 뜬다
      setRevealed(true);
      setSteps(null);
      setIndex(0);
      setOpen(true);
    },
    next() {
      const following = steps?.[index + 1];
      if (!following) {
        end();
        return;
      }
      if (step === "request") closeBuilding();
      if (following === "request") openBuilding();
      setIndex(index + 1);
    },
    end,
  };
}
