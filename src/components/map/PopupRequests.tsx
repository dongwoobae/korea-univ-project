"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type L from "leaflet";
import { createPopupRequests } from "./popupRequest";

type Requests = ReturnType<typeof createPopupRequests<L.Marker>>;

export interface PopupTarget {
  key: string;
  label: string;
  lat: number;
  lng: number;
}

/** 정보창을 닫을 때 돌아갈 곳. 요청으로 연 정보창에만 있다 */
let returnFocus: HTMLElement | null = null;
/** 고른 순간 초점이 있던 곳. 그사이 사용자가 옮겼으면 뺏지 않는다 */
let focusWhenPicked: Element | null = null;
let target: PopupTarget | null = null;

function popupContent(popup: HTMLElement) {
  return popup.querySelector<HTMLElement>(".leaflet-popup-content");
}

/** Safari는 누른 버튼 대신 바깥의 지도에 초점을 준다. 닫기 전에 정보창 안으로 되돌려 handlePopupClose가 돌려보내게 한다 */
function keepFocusOnClose(event: MouseEvent) {
  if ((event.target as Element).closest(".leaflet-popup-close-button"))
    popupContent(event.currentTarget as HTMLElement)?.focus({
      preventScroll: true,
    });
}

/** 공개 지도는 한 화면에 하나라 모듈에 둔다. 마커 구성 요소의 memo가 깨지지 않게 참조도 고정된다 */
const requests: Requests = createPopupRequests<L.Marker>({
  isOnMap: (marker) => Boolean(marker.getElement()?.isConnected),
  defer: (run) => requestAnimationFrame(run),
  onOpen(marker, label) {
    const popup = marker.getPopup()?.getElement();
    const content = popup && popupContent(popup);
    if (!content) return;
    popup.addEventListener("click", keepFocusOnClose, true);
    content.tabIndex = -1;
    content.setAttribute("role", "group");
    content.setAttribute("aria-label", label);
    const { activeElement } = document;
    if (activeElement !== focusWhenPicked && activeElement !== document.body)
      return;
    returnFocus = focusWhenPicked as HTMLElement | null;
    content.focus({ preventScroll: true });
  },
});

/** 시설·명소 마커가 지도에 놓이면 부른다 */
export const registerMarker = requests.register;
export const cancelPopupRequest = requests.cancel;

/** 초점을 되돌린 뒤, 지도를 옮기기 전에 부른다. 이미 그 자리면 이동이 그 자리에서 끝난다 */
export function requestPopup(next: PopupTarget) {
  target = next;
  focusWhenPicked = document.activeElement;
  requests.start(next.key, next.label);
}

// 아래 둘은 구성 요소 밖에 둔다. React Compiler는 구성 요소 안에서 읽는 모듈 변수를 바뀌지 않는 값으로 보고 읽고 비우는 차례를 바꾼다
function handleMoveEnd({ target: map }: L.LeafletEvent) {
  if (!requests.pendingKey() || !target) return;
  // 창 크기 변경처럼 가는 도중에 끼어든 moveend는 넘긴다
  if (map.getZoom() < 18 || !map.getBounds().contains(target)) return;
  requests.arrive();
}

function handlePopupClose({ popup, target: map }: L.PopupEvent) {
  const back = returnFocus;
  returnFocus = null;
  if (!back || !popup.getElement()?.contains(document.activeElement)) return;
  const next =
    back.isConnected && back !== document.body ? back : map.getContainer();
  next.focus({ preventScroll: true });
}

/** 지도 안에서 이동의 끝과 사용자의 끼어들기를 듣는다(docs/specs/2026-12-22-ux-improvements-design.md 5.1) */
export default function PopupRequests() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const handlers = { moveend: handleMoveEnd, popupclose: handlePopupClose };
    map.on(handlers);
    // 끌기·휠·두 손가락·두 번 누르기·마커 누르기·키보드 이동이 모두 여기를 지난다
    const interruptions = ["pointerdown", "wheel", "keydown"] as const;
    for (const name of interruptions)
      container.addEventListener(name, cancelPopupRequest, { passive: true });
    return () => {
      cancelPopupRequest();
      map.off(handlers);
      for (const name of interruptions)
        container.removeEventListener(name, cancelPopupRequest);
    };
  }, [map]);
  return null;
}
