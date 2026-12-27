import { describe, expect, it } from "vitest";
import { feedbackContent, feedbackRoom, parseFeedbackInput } from "./feedback";

describe("parseFeedbackInput", () => {
  it("normalizes a valid submission", () => {
    expect(
      parseFeedbackInput({
        type: "facility",
        content: "  경사로 위치가 다릅니다.  ",
        pageUrl: "https://campus.example/map?building=1",
      }),
    ).toEqual({
      type: "facility",
      content: "경사로 위치가 다릅니다.",
      pageUrl: "https://campus.example/map?building=1",
    });
  });

  it("rejects unknown types and invalid content lengths", () => {
    expect(
      parseFeedbackInput({ type: "unknown", content: "충분한 내용" }),
    ).toBeNull();
    expect(parseFeedbackInput({ type: "error", content: "짧" })).toBeNull();
    expect(
      parseFeedbackInput({ type: "error", content: "가".repeat(2001) }),
    ).toBeNull();
  });

  it("rejects non-http page URLs", () => {
    expect(
      parseFeedbackInput({
        type: "other",
        content: "충분한 피드백",
        pageUrl: "javascript:alert(1)",
      }),
    ).toBeNull();
  });
});

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 4.1
describe("대상이 있는 피드백", () => {
  const line = "[등록 요청] 장애학생 휴게실";

  it("첫 줄에 대상을, 다음 줄부터 쓴 글을 둔다", () => {
    expect(feedbackContent(line, "  도서관에 있어요\n2층  ")).toBe(
      "[등록 요청] 장애학생 휴게실\n도서관에 있어요\n2층",
    );
    expect(feedbackContent(null, " 글 ")).toBe("글");
  });

  it("칸을 다 채워도 서버가 받는 길이다", () => {
    for (const target of [line, null]) {
      const content = feedbackContent(
        target,
        "가".repeat(feedbackRoom(target)),
      );
      expect(content).toHaveLength(2000);
      expect(parseFeedbackInput({ type: "facility", content })?.content).toBe(
        content,
      );
    }
  });
});
