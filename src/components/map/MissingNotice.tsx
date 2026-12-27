"use client";

import { X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { FeedbackOpener } from "./FeedbackButton";

/** 켠 종류가 지도에 한 곳도 없다는 안내. 고장이 아니라 아직 없는 것임을 알린다
 * (docs/specs/2026-12-27-search-empty-feedback-design.md 1장) */
export default function MissingNotice({
  text,
  onRequest,
  onClose,
}: {
  text: string;
  /** 등록된 곳이 하나라도 있으면 없다 */
  onRequest?: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="ku-missing-notice">
      <p>{text}</p>
      <button
        className="ku-missing-close"
        type="button"
        onClick={onClose}
        aria-label={t("closeLabel")}
      >
        <X size={16} aria-hidden="true" />
      </button>
      {onRequest && (
        <FeedbackOpener className="ku-button" onOpen={onRequest}>
          {t("requestFacility")}
        </FeedbackOpener>
      )}
    </div>
  );
}
