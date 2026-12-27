"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L, { type PointExpression } from "leaflet";
import { isCompactLandscape, isCompactViewport } from "@/lib/viewport";
import { popupInsets } from "./firstScreen";
import type { MenuLayout } from "./mapMenu";
import { centerInRoom, mapLimits } from "./mapView";

/** 공개 지도는 한 화면에 하나라 모듈에 둔다 */
let context: {
  layout: MenuLayout;
  detailOpen: boolean;
  legendOpen: boolean;
} = {
  layout: "bar",
  detailOpen: false,
  legendOpen: false,
};

const windowSize = () => ({
  width: window.innerWidth,
  height: window.innerHeight,
});

/** `detailOpen`을 주면 곧 열릴 상세까지 비킨다 */
export function currentInsets({ detailOpen = context.detailOpen } = {}) {
  return popupInsets({
    ...context,
    detailOpen,
    kind: !isCompactViewport()
      ? "web"
      : isCompactLandscape()
        ? "landscape"
        : "portrait",
    size: windowSize(),
  });
}

/** 지금 화면에서 지도를 끌 수 있는 범위(docs/specs/2026-12-27-pc-layout-design.md 2.2). 지도를 만들 때만 `layout`을 준다 */
export function currentLimits(layout = context.layout) {
  const { south, west, north, east } = mapLimits({
    size: windowSize(),
    layout,
  });
  return L.latLngBounds([south, west], [north, east]);
}

/** 떠 있는 버튼과 줄을 비켜 모두 들어오게 맞출 여백. 위는 마커 그림(반지름 21px 묶음)까지 비운다 */
export function roomPadding() {
  const { top, right, bottom, left } = currentInsets();
  return {
    paddingTopLeft: [left, top + 22] as [number, number],
    paddingBottomRight: [right, bottom] as [number, number],
  };
}

/** 묶음을 눌러 풀 때의 여백. 모바일은 창 가운데다 */
export function clusterPadding() {
  return isCompactViewport()
    ? { padding: [48, 48] as [number, number] }
    : roomPadding();
}

/** 고른 곳으로 간다. PC는 메뉴·버튼·상세를 뺀 자리의 가운데에 놓는다. 한 번에 가야 정보창이 도착한 뒤 열린다 */
export function flyToPlace(
  map: L.Map,
  { lat, lng }: { lat: number; lng: number },
) {
  const target = { lat, lng };
  const center = isCompactViewport()
    ? target
    : centerInRoom({
        target,
        zoom: 18,
        insets: currentInsets(),
      });
  map.flyTo(center, 18, { animate: true });
}

/** 정보창 `Popup`에 편다. react-leaflet은 만든 뒤 바뀐 옵션을 반영하지 않는데 Leaflet은 자동 이동 때마다 x·y를 읽으므로, 값
 * 대신 접근자를 준다(docs/specs/2026-12-22-ux-improvements-design.md 1.5). Esc는 `useMapEscape`가 차례대로 닫는다 */
export const POPUP_OPTIONS = {
  closeOnEscapeKey: false,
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

function fitPopupSize(map: L.Map) {
  const { top, right, bottom, left } = currentInsets();
  const { style } = map.getContainer();
  const { width, height } = windowSize();
  const maxHeight = height - top - bottom - POPUP_CHROME;
  const maxWidth = width - left - right - POPUP_SIDE_CHROME;
  style.setProperty("--ku-popup-max-height", `${Math.max(80, maxHeight)}px`);
  style.setProperty("--ku-popup-max-width", `${Math.max(180, maxWidth)}px`);
}

/** 지도 안에서 정보창을 화면에 맞추고, 열림을 알린다(docs/specs/2026-12-22-ux-improvements-design.md 1.5). 정보창이 열린 동안
 * 이동 범위를 넓혀야 해, 범위도 여기 한 곳에서 정한다 */
export default function PopupInsets({
  layout,
  detailOpen,
  legendOpen,
  onOpenChange,
}: {
  layout: MenuLayout;
  detailOpen: boolean;
  legendOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const map = useMap();

  useEffect(() => {
    context = { layout, detailOpen, legendOpen };
  }, [layout, detailOpen, legendOpen]);

  // useMapEvents는 처리기가 새로 만들어질 때마다 떼었다 단다. 같은 순간 마커가 묶여 정보창이 닫히면 popupclose를 놓쳐 열린 채로
  // 남으므로, 지도에 한 번만 단다
  useEffect(() => {
    let open: L.Popup | null = null;
    // 지도 끝에서 연 정보창은 화면 밖에 떴다가 자동 이동으로 들어온다. 그 움직임에 닫히지 않게 사용자가 움직였는지 가린다
    let movedByUser = false;
    const markMoved = () => {
      movedByUser = true;
    };
    // 확대·축소가 움직이는 사이에 열면 Leaflet이 움직임을 끝내며 정보창을 비켜 옮긴 것을 지운다
    let zooming = false;
    let openedMidZoom = false;
    // 이동 범위 제한은 움직임이 끝날 때마다 지도를 되돌린다. 덜 확대했거나 창이 넓으면 정보창을 비켜 옮긴 것까지 지워, 열린
    // 동안만 범위를 넓힌다. setMaxBounds는 부르는 즉시 지도를 옮겨 쓰지 않는다
    const limitMap = () => {
      const limits = currentLimits();
      map.options.maxBounds = open ? limits.pad(0.5) : limits;
    };
    const handlers: L.LeafletEventHandlerFnMap = {
      dragstart: markMoved,
      zoomstart() {
        zooming = true;
        markMoved();
      },
      zoomend() {
        zooming = false;
        if (openedMidZoom) open?.update();
        openedMidZoom = false;
      },
      popupopen({ popup }) {
        open = popup;
        movedByUser = false;
        openedMidZoom = zooming;
        limitMap();
        fitPopupSize(map);
        onOpenChange(true);
      },
      popupclose() {
        open = null;
        limitMap();
        onOpenChange(false);
      },
      resize() {
        limitMap();
        if (!open) return;
        movedByUser = false;
        fitPopupSize(map);
        open.update();
      },
      moveend() {
        const element = open?.getElement();
        if (!element || !movedByUser) return;
        const popup = element.getBoundingClientRect();
        const view = map.getContainer().getBoundingClientRect();
        const outside =
          popup.right <= view.left ||
          popup.left >= view.right ||
          popup.bottom <= view.top ||
          popup.top >= view.bottom;
        // 가로 화면은 정보창이 열린 동안 지도 버튼을 숨긴다. 보이지 않는 정보창 때문에 버튼이 없으면 까닭을 알 수 없다
        if (outside) map.closePopup();
      },
    };
    map.on(handlers);
    return () => {
      map.off(handlers);
    };
  }, [map, onOpenChange]);

  return null;
}
