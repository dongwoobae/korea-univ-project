"use client";

import type { RefObject } from "react";
import ConfirmModal from "@/components/ConfirmModal";
import { color } from "@/lib/theme";

/** 위치 없이 저장하려 할 때 띄운다(docs/specs/2026-12-31-facility-location-required-design.md 1.1) */
export default function LocationRequiredModal({
  mapRef,
  onClose,
}: {
  /** 닫은 뒤 보여 줄 지도를 감싼 요소. 지도가 늘 보이는 화면은 주지 않는다 */
  mapRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  function close() {
    onClose();
    // 모달은 닫히며 초점을 연 버튼으로 돌려놓는다. 그다음에 옮겨야 지도에 남는다
    requestAnimationFrame(() => {
      const frame = mapRef?.current;
      if (!frame) return;
      frame.scrollIntoView({ block: "center" });
      // 지도는 따로 불러와 아직 없을 수 있다. 그때는 지도가 들어올 자리에 둔다
      const map = frame.querySelector<HTMLElement>(".leaflet-container");
      if (!map) frame.tabIndex = -1;
      (map ?? frame).focus({ preventScroll: true });
    });
  }

  return (
    <ConfirmModal
      message="학생들이 확인할 수 있는 위치를 찍어 주세요"
      description="찍은 위치가 공개 지도에 그대로 나와요. 위치가 없으면 저장할 수 없어요."
      confirmLabel="위치 찍기"
      confirmColor={color.crimson700}
      showCancel={false}
      onConfirm={close}
      onCancel={close}
    />
  );
}
