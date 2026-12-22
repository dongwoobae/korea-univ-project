"use client";

import { useEffect } from "react";
import { useMapEvents } from "react-leaflet";
import type { PointExpression } from "leaflet";
import { isCompactLandscape, isCompactViewport } from "@/lib/viewport";
import { popupInsets } from "./firstScreen";
import type { MenuLayout } from "./mapMenu";

/** 공개 지도는 한 화면에 하나라 모듈에 둔다 */
let context: { layout: MenuLayout; detailOpen: boolean } = {
  layout: "bar",
  detailOpen: false,
};

function currentInsets() {
  return popupInsets({
    ...context,
    kind: !isCompactViewport()
      ? "web"
      : isCompactLandscape()
        ? "landscape"
        : "portrait",
    size: { width: window.innerWidth, height: window.innerHeight },
  });
}

/** 정보창 `Popup`에 편다. react-leaflet은 만든 뒤 바뀐 옵션을 반영하지 않는데 Leaflet은 자동 이동 때마다 x·y를 읽으므로, 값
 * 대신 접근자를 준다(docs/specs/2026-12-22-ux-improvements-design.md 1.5) */
export const POPUP_AUTO_PAN = {
  autoPanPaddingTopLeft: {
    get x() {
      return currentInsets().left;
    },
    get y() {
      return currentInsets().top;
    },
  } as unknown as PointExpression,
  autoPanPaddingBottomRight: {
    get x() {
      return currentInsets().right;
    },
    get y() {
      return currentInsets().bottom;
    },
  } as unknown as PointExpression,
};

/** 정보창 테두리 2 + 내용 여백 26 + 꼬리 20 */
const POPUP_CHROME = 48;
/** 내용의 좌우 여백 44 + 테두리 2 */
const POPUP_SIDE_CHROME = 46;

/** 지도 안에서 정보창의 최대 크기를 여는 순간의 화면에 맞추고, 열림을 알린다 */
export default function PopupInsets({
  layout,
  detailOpen,
  onOpenChange,
}: {
  layout: MenuLayout;
  detailOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useEffect(() => {
    context = { layout, detailOpen };
  }, [layout, detailOpen]);

  useMapEvents({
    popupopen({ target }) {
      const { top, right, bottom, left } = currentInsets();
      const { style } = target.getContainer();
      const maxHeight = window.innerHeight - top - bottom - POPUP_CHROME;
      const maxWidth = window.innerWidth - left - right - POPUP_SIDE_CHROME;
      style.setProperty(
        "--ku-popup-max-height",
        `${Math.max(80, maxHeight)}px`,
      );
      style.setProperty("--ku-popup-max-width", `${Math.max(180, maxWidth)}px`);
      onOpenChange(true);
    },
    popupclose() {
      onOpenChange(false);
    },
  });
  return null;
}
