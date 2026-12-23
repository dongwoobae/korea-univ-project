"use client";

import { useRef, useState, type TouchEvent } from "react";

const CLOSE_THRESHOLD = 80;

/** 아래에서 올라온 창의 손잡이. 아래로 끌거나 누르면 닫는다 */
export function useSheetDrag(enabled: boolean, onClose: () => void) {
  const [offset, setOffset] = useState(0);
  const startY = useRef<number | null>(null);
  const dragged = useRef(false);
  // 임계값 판정은 리렌더 타이밍에 의존하지 않도록 ref로 최신 오프셋을 읽는다
  const offsetRef = useRef(0);

  return {
    /** 창에 편다. 끄는 동안 손가락을 따라 내려간다 */
    sheetStyle:
      enabled && offset > 0
        ? { transform: `translateY(${offset}px)`, transition: "none" }
        : undefined,
    handleProps: {
      onTouchStart(event: TouchEvent) {
        if (!enabled) return;
        startY.current = event.touches[0].clientY;
        dragged.current = false;
      },
      onTouchMove(event: TouchEvent) {
        if (startY.current === null) return;
        const delta = event.touches[0].clientY - startY.current;
        if (Math.abs(delta) > 6) dragged.current = true;
        // 아래 방향으로만 따라간다(위로 끌어도 창이 딸려 올라가지 않게)
        if (delta > 0) {
          offsetRef.current = delta;
          setOffset(delta);
        }
      },
      onTouchEnd() {
        const shouldClose = offsetRef.current > CLOSE_THRESHOLD;
        startY.current = null;
        offsetRef.current = 0;
        setOffset(0);
        if (shouldClose) onClose();
      },
      // 실제 드래그가 없었던 순수 탭(키보드 활성화 포함)이면 닫기 동작으로 처리
      onClick() {
        if (!dragged.current) onClose();
      },
    },
  };
}
