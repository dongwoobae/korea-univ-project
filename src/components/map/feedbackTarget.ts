import type { LangCode } from "@/lib/translations";
import type { MapFacility } from "@/types/domain";
import {
  facilityPlaceLabel,
  localizedPlace,
  type LabeledType,
} from "./facilityDisplay";

/** 무엇에 대한 피드백인지. 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 4.1 */
export type FeedbackTarget =
  { kind: "edit"; facility: MapFacility } | { kind: "add"; type: LabeledType };

export function feedbackTargetLabel(target: FeedbackTarget, lang: LangCode) {
  if (target.kind === "add") return facilityPlaceLabel(target.type, lang);
  const { title, type, place } = localizedPlace(target.facility, lang);
  return [title, type, place].filter(Boolean).join(" · ");
}

/** 받는 사람이 읽는 첫 줄이라 보는 언어와 상관없이 한국어다 */
export function feedbackTargetLine(target: FeedbackTarget | null) {
  if (!target) return null;
  const request = target.kind === "add" ? "등록 요청" : "정보 수정 요청";
  return `[${request}] ${feedbackTargetLabel(target, "ko")}`;
}

/** 쓰던 글을 대상마다 따로 두는 열쇠 */
export function feedbackTargetKey(target: FeedbackTarget | null) {
  if (!target) return "general";
  return target.kind === "add"
    ? `type-${target.type.code}`
    : `facility-${target.facility.id}`;
}
