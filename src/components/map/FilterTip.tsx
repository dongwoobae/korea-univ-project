"use client";

import { useEffect } from "react";
import { useLanguage } from "@/lib/LanguageContext";
import { writeFilterTipSeen } from "./filterTipSeen";

/** 모바일 첫 방문 말풍선(docs/specs/2026-12-23-ux-mockup-match-design.md 3장) */
export default function FilterTip({ onConfirm }: { onConfirm: () => void }) {
  const { t } = useLanguage();
  // 확인을 누르지 않고 떠나도 다음에 다시 뜨지 않게 보인 때 남긴다
  useEffect(writeFilterTipSeen, []);
  return (
    <div className="ku-filter-tip" role="status">
      <p>
        {t("filterTip")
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
