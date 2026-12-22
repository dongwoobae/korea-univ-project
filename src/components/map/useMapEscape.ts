"use client";

import { useEffect, useEffectEvent } from "react";
import { isModalOpen } from "@/lib/useModalFocus";

/** Esc 한 번에 하나만 닫는다. 귀를 따로 달면 먼저 단 쪽이 이겨, 차례를 부르는 쪽의 `closeTop` 하나로 정한다. 닫은 것이 있으면
 * true를 준다(docs/specs/2026-12-22-ux-improvements-design.md 8장) */
export function useMapEscape(closeTop: () => boolean) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    // 누르고 있으면 메뉴부터 상세까지 줄줄이 닫힌다
    if (event.repeat) return;
    // 언어 목록·범례 툴팁처럼 Esc를 먼저 쓴 곳은 preventDefault로 표시한다. 모달은 보내는 중에 Esc를 흘려보내 따로 본다
    if (event.key !== "Escape" || event.defaultPrevented || isModalOpen())
      return;
    if (closeTop()) event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}
