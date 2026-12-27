"use client";

import {
  type FormEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  FEEDBACK_EMAILS_FALLBACK,
  getSetting,
  normalizeFeedbackEmails,
  type FeedbackEmails,
} from "@/lib/settings";
import {
  FEEDBACK_TYPES,
  feedbackContent,
  feedbackRoom,
  isFeedbackLongEnough,
  type FeedbackType,
} from "@/lib/feedback";
import { useLanguage } from "@/lib/LanguageContext";
import { useModalFocus } from "@/lib/useModalFocus";
import {
  feedbackTargetKey,
  feedbackTargetLabel,
  feedbackTargetLine,
  type FeedbackTarget,
} from "./feedbackTarget";

type SubmissionStatus = "idle" | "submitting" | "success" | "error";

/** `FEEDBACK_TYPES`의 이름은 제보함과 메일 제목이 쓰는 한국어라 화면의 이름을 따로 둔다 */
const TYPE_LABEL_KEY: Record<FeedbackType, string> = {
  error: "feedbackTypeError",
  facility: "feedbackTypeFacility",
  feature: "feedbackTypeFeature",
  other: "feedbackTypeOther",
};

const STATUS_KEY = {
  submitting: "feedbackSubmittingStatus",
  success: "feedbackDone",
  error: "feedbackFailed",
};

interface Draft {
  type: FeedbackType;
  text: string;
}

/** 피드백 창. 쓰던 글을 잃지 않게 닫혀 있어도 떼지 않는다
 * (docs/specs/2026-12-27-search-empty-feedback-design.md 4장) */
export default function FeedbackDialog({
  open,
  target,
  restoreFallbackRef,
  onClose,
}: {
  open: boolean;
  /** 무엇에 대한 글인지. 지도의 피드백 버튼으로 열면 없다 */
  target: FeedbackTarget | null;
  /** 화면을 돌리면 패널이 닫혀 연 버튼이 사라질 수 있다. 그때 초점을 둘 곳 */
  restoreFallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { lang, t } = useLanguage();
  const [emails, setEmails] = useState<FeedbackEmails>(
    FEEDBACK_EMAILS_FALLBACK,
  );
  const [drafts, setDrafts] = useState<Record<string, Draft | undefined>>({});
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<SubmissionStatus>("idle");
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const submitting = status === "submitting";
  const dialogRef = useModalFocus<HTMLDivElement>({
    active: open,
    onClose: close,
    closeOnEscape: !submitting,
    initialFocusRef: contentRef,
    restoreFallbackRef,
  });

  const draftKey = feedbackTargetKey(target);
  const { type, text } = drafts[draftKey] ?? {
    type: target ? ("facility" as const) : FEEDBACK_TYPES[0].value,
    text: "",
  };
  const targetLine = feedbackTargetLine(target);
  const content = feedbackContent(targetLine, text);

  function editDraft(changes: Partial<Draft>) {
    setDrafts((previous) => ({
      ...previous,
      [draftKey]: { type, text, ...changes },
    }));
  }

  useEffect(() => {
    let cancelled = false;
    getSetting("feedback_emails", FEEDBACK_EMAILS_FALLBACK).then((value) => {
      if (!cancelled) setEmails(normalizeFeedbackEmails(value));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function close() {
    setStatus("idle");
    onClose();
  }

  function mailtoUrl() {
    const label =
      FEEDBACK_TYPES.find((item) => item.value === type)?.label ?? "기타";
    const params = new URLSearchParams({
      subject: `${emails.subject} · ${label}`,
      body: `유형: ${label}\n\n내용:\n${content}\n\n페이지: ${window.location.origin}${window.location.pathname}`,
    });
    if (emails.cc.length > 0) params.set("cc", emails.cc.join(","));
    return `mailto:${emails.to}?${params.toString()}`;
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isFeedbackLongEnough(text) || submitting) return;

    setStatus("submitting");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          content,
          pageUrl: `${window.location.origin}${window.location.pathname}`,
          website,
        }),
      });
      if (!response.ok) throw new Error("Feedback submission failed");

      setDrafts((previous) => ({ ...previous, [draftKey]: undefined }));
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  if (!open) return null;
  // 연 곳을 감싼 상자들은 z-index로 쌓임 맥락을 만들어 모달을 그 안에 가둔다. body로 빼내 모든 컨트롤 위에 띄운다
  return createPortal(
    <div
      className="ku-feedback-backdrop ku-font-scope"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) close();
      }}
    >
      <div
        ref={dialogRef}
        className="ku-feedback-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        aria-describedby={target ? "feedback-target" : undefined}
      >
        <div className="ku-feedback-header">
          <h2 className="ku-feedback-title" id="feedback-title">
            {t("feedbackOpen")}
          </h2>
          <button
            className="ku-feedback-close"
            type="button"
            onClick={close}
            aria-label={t("closeLabel")}
            disabled={submitting}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <p className="ku-feedback-help">{t("feedbackHelp")}</p>

        {status === "success" ? (
          <>
            <p className="ku-feedback-status" data-kind="success">
              {t(STATUS_KEY.success)}
            </p>
            <div className="ku-feedback-actions">
              <button
                className="ku-button ku-button--primary"
                type="button"
                onClick={close}
              >
                {t("feedbackConfirm")}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={submitFeedback}>
            {target && (
              <div className="ku-feedback-target" id="feedback-target">
                <span className="ku-feedback-label">{t("feedbackTarget")}</span>
                <p>{feedbackTargetLabel(target, lang)}</p>
              </div>
            )}
            <span className="ku-feedback-label" id="feedback-type-label">
              {t("feedbackType")}
            </span>
            <div
              className="ku-feedback-types"
              role="group"
              aria-labelledby="feedback-type-label"
            >
              {FEEDBACK_TYPES.map(({ value }) => (
                <button
                  className="ku-chip"
                  type="button"
                  key={value}
                  data-active={type === value}
                  aria-pressed={type === value}
                  onClick={() => editDraft({ type: value })}
                  disabled={submitting}
                >
                  {t(TYPE_LABEL_KEY[value])}
                </button>
              ))}
            </div>
            <label className="ku-feedback-label" htmlFor="feedback-content">
              {t("feedbackContent")}
            </label>
            <textarea
              ref={contentRef}
              className="ku-feedback-textarea"
              id="feedback-content"
              value={text}
              onChange={(event) => {
                editDraft({ text: event.target.value });
                if (status === "error") setStatus("idle");
              }}
              placeholder={t("feedbackPlaceholder")}
              minLength={3}
              maxLength={feedbackRoom(targetLine)}
              required
              disabled={submitting}
            />
            <div className="ku-feedback-honeypot" aria-hidden="true">
              <label htmlFor="feedback-website">Website</label>
              <input
                id="feedback-website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </div>
            <p className="ku-feedback-privacy">{t("feedbackPrivacy")}</p>
            {status !== "idle" && (
              <p
                className="ku-feedback-status"
                data-kind={status}
                role={status === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                {t(STATUS_KEY[status])}
              </p>
            )}
            <div className="ku-feedback-actions">
              <a
                className="ku-button ku-button--link"
                href={mailtoUrl()}
                aria-label={t("feedbackMailLabel")}
              >
                {t("feedbackMail")}
              </a>
              <button
                className="ku-button ku-button--primary"
                type="submit"
                disabled={!isFeedbackLongEnough(text) || submitting}
              >
                {t(submitting ? "feedbackSubmitting" : "feedbackSubmit")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
