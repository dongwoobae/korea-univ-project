export const FEEDBACK_TYPES = [
  { value: "error", label: "오류 제보" },
  { value: "facility", label: "시설 정보 수정" },
  { value: "feature", label: "기능 제안" },
  { value: "other", label: "기타" },
] as const;

export type FeedbackType = (typeof FEEDBACK_TYPES)[number]["value"];

export interface FeedbackInput {
  type: FeedbackType;
  content: string;
  pageUrl: string | null;
}

const MIN_CONTENT = 3;
const MAX_CONTENT = 2000;

/** 보내는 내용. 대상이 있으면 그 한 줄이 앞에 온다(docs/specs/2026-12-27-search-empty-feedback-design.md 4.1) */
export function feedbackContent(targetLine: string | null, text: string) {
  return [targetLine, text.trim()].filter((line) => line !== null).join("\n");
}

/** 쓸 수 있는 글자 수. 첫 줄과 줄바꿈만큼 줄어든다 */
export function feedbackRoom(targetLine: string | null) {
  return MAX_CONTENT - (targetLine === null ? 0 : targetLine.length + 1);
}

/** 대상 줄만으로는 무엇을 바라는지 몰라 쓴 글만 센다 */
export function isFeedbackLongEnough(text: string) {
  return text.trim().length >= MIN_CONTENT;
}

const feedbackTypeValues = new Set<string>(
  FEEDBACK_TYPES.map(({ value }) => value),
);

export function parseFeedbackInput(value: unknown): FeedbackInput | null {
  if (!value || typeof value !== "object") return null;

  const input = value as Record<string, unknown>;
  if (!feedbackTypeValues.has(String(input.type))) return null;

  const content = typeof input.content === "string" ? input.content.trim() : "";
  if (!isFeedbackLongEnough(content) || content.length > MAX_CONTENT)
    return null;

  let pageUrl: string | null = null;
  if (typeof input.pageUrl === "string" && input.pageUrl.length > 0) {
    if (input.pageUrl.length > 500) return null;
    try {
      const url = new URL(input.pageUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      pageUrl = url.toString();
    } catch {
      return null;
    }
  }

  return {
    type: input.type as FeedbackType,
    content,
    pageUrl,
  };
}
