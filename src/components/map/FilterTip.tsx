"use client";

import { useEffect } from "react";
import { useLanguage } from "@/lib/LanguageContext";
import { writeFilterTipSeen } from "./filterTipSeen";

/** 필터를 가리킨 다음, 버튼처럼 보이지 않는 건물도 눌린다고 알린다 */
export type TipStep = "filter" | "building";

/** 모바일 첫 방문 말풍선(docs/specs/2026-12-23-ux-mockup-match-design.md 3장) */
export default function FilterTip({
  step,
  onConfirm,
}: {
  step: TipStep;
  onConfirm: () => void;
}) {
  const { t } = useLanguage();
  // 확인을 누르지 않고 떠나도 다음에 다시 뜨지 않게 보인 때 남긴다
  useEffect(writeFilterTipSeen, []);
  return (
    <div className="ku-filter-tip" data-step={step} role="status">
      <p>
        {t(step === "filter" ? "filterTip" : "buildingTip")
          .split("**")
          .map((part, index) =>
            index % 2 === 1 ? <strong key={part}>{part}</strong> : part,
          )}
      </p>
      <button type="button" onClick={onConfirm}>
        {t("filterTipConfirm")}
      </button>
    </div>
  );
}
