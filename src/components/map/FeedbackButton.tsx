"use client";

import type { ComponentProps, Ref } from "react";
import { MessageSquare } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";

/** 피드백 창을 여는 버튼. Safari는 누른 버튼에 초점을 주지 않는다. 창을 닫으면 여기로 돌아오게 먼저 준다 */
export function FeedbackOpener({
  onOpen,
  ...props
}: Omit<ComponentProps<"button">, "type" | "onClick"> & {
  onOpen: () => void;
}) {
  return (
    <button
      {...props}
      type="button"
      onClick={({ currentTarget }) => {
        currentTarget.focus({ preventScroll: true });
        onOpen();
      }}
    />
  );
}

export default function FeedbackButton({
  ref,
  onOpen,
}: {
  ref: Ref<HTMLButtonElement>;
  onOpen: () => void;
}) {
  const { t } = useLanguage();
  return (
    <FeedbackOpener
      ref={ref}
      className="ku-map-action ku-map-action--primary ku-map-action--labeled"
      data-guide="feedback"
      onOpen={onOpen}
      title={t("feedbackOpen")}
      aria-label={t("feedbackOpen")}
    >
      <MessageSquare size={19} aria-hidden="true" />
      <span className="ku-map-action-label">{t("feedback")}</span>
    </FeedbackOpener>
  );
}
