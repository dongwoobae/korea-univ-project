import { describe, expect, it } from "vitest";
import type { MapFacility } from "@/types/domain";
import { KNOWN_TYPES } from "./facilityDisplay";
import {
  feedbackTargetKey,
  feedbackTargetLabel,
  feedbackTargetLine,
  type FeedbackTarget,
} from "./feedbackTarget";

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 4.1

const restroom = {
  kind: "edit",
  facility: {
    id: "f1",
    name: "3층 장애인 화장실 남성용",
    name_en: "Men's accessible restroom",
    floor_info: "3층",
    floor_info_en: "3F",
    facility_types: {
      code: "restroom",
      label: "장애인용 화장실",
      label_en: "Accessible Restroom",
    },
    buildings: { name: "SK미래관", name_en: "SK Future Hall" },
  } as unknown as MapFacility,
} satisfies FeedbackTarget;
const lounge = {
  kind: "add",
  type: {
    code: "student_lounge",
    label: "장애학생 휴게실",
    label_en: "Lounge for students with disabilities",
  },
} satisfies FeedbackTarget;

describe("피드백 대상", () => {
  it("보는 사람에게는 그 언어로 보인다", () => {
    expect(feedbackTargetLabel(restroom, "ko")).toBe(
      "SK미래관 · 장애인 화장실 · 3층 · 남성용",
    );
    expect(feedbackTargetLabel(restroom, "en")).toBe(
      "SK Future Hall · Accessible restroom · 3F · Men's",
    );
    expect(feedbackTargetLabel(lounge, "en")).toBe(
      "Lounge for students with disabilities",
    );
  });

  it("보내는 첫 줄은 늘 한국어다", () => {
    expect(feedbackTargetLine(restroom)).toBe(
      "[정보 수정 요청] SK미래관 · 장애인 화장실 · 3층 · 남성용",
    );
    expect(feedbackTargetLine(lounge)).toBe("[등록 요청] 장애학생 휴게실");
    expect(feedbackTargetLine(null)).toBeNull();
  });

  it("종류를 받지 못해 이름을 몰라도 무엇인지 적힌다", () => {
    for (const type of KNOWN_TYPES)
      expect(feedbackTargetLine({ kind: "add", type })).toMatch(
        /^\[등록 요청\] [가-힣]/,
      );
    expect(
      feedbackTargetLabel(
        { kind: "add", type: { code: "student_lounge" } },
        "en",
      ),
    ).toBe("Lounge");
  });

  it("쓰던 글을 나눌 열쇠는 대상마다 다르다", () => {
    const keys = [
      null,
      restroom,
      { ...restroom, facility: { ...restroom.facility, id: "f2" } },
      lounge,
    ].map(feedbackTargetKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
