"use client";

import { useLanguage } from "@/lib/LanguageContext";

/** 모바일 첫 방문 말풍선(docs/specs/2026-12-23-ux-mockup-match-design.md 3장) */
export default function FilterTip({ onConfirm }: { onConfirm: () => void }) {
  const { t } = useLanguage();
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
