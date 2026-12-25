"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type L from "leaflet";
import { createPopupRequests } from "./popupRequest";

type Requests = ReturnType<typeof createPopupRequests<L.Marker>>;

export interface PopupTarget {
  key: string;
  lat: number;
  lng: number;
}

/** 정보창을 닫을 때 돌아갈 곳. 요청으로 연 정보창에만 있고, 없으면 연 마커로 돌아간다 */
let returnFocus: HTMLElement | null = null;
let opener: L.Marker | null = null;
/** 키보드로 연 묶음의 첫 시설. 묶음 마커가 사라지면 이 시설이 든 새 마커가 초점을 잇는다 */
let splitKey: string | null = null;
/** 고른 순간 초점이 있던 곳. 그사이 사용자가 옮겼으면 뺏지 않는다 */
let focusWhenPicked: Element | null = null;
let target: PopupTarget | null = null;
/** 고른 뒤 이동이 시작됐는지. flyTo는 시작하며 하던 이동을 끝내 그 moveend가 먼저 온다 */
let departed = false;
let pickedAt = 0;
/** 목록 줄을 두 번 누르면 둘째 누름은 목록이 닫힌 자리의 지도에 닿는다. 이 사이의 누름은 지도에 넘기지 않는다 */
const DOUBLE_PRESS_MS = 500;

/** 정보창 제목의 id. 정보창의 접근 이름이 여기서 온다 */
export function popupTitleId(key: string) {
  return `popup-title-${key}`;
}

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
  onOpen(marker) {
    const { activeElement } = document;
    if (activeElement !== focusWhenPicked && activeElement !== document.body)
      return;
    returnFocus = focusWhenPicked as HTMLElement | null;
    focusPopup(marker);
  },
});

export function cancelPopupRequest() {
  splitKey = null;
  requests.cancel();
}

/** 초점을 주면 Leaflet이 지도를 그리로 옮길 마커인지. Leaflet의 `_panOnFocus`처럼 `iconSize`만 한 상자가 다 보이는지 본다 */
function wouldPan(element: Element, container: HTMLElement) {
  if (!element.classList.contains("leaflet-marker-icon")) return false;
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const view = container.getBoundingClientRect();
  // 좌표를 픽셀로 맞추며 1px까지 어긋난다
  return (
    left < view.left - 1 ||
    top < view.top - 1 ||
    right > view.right + 1 ||
    bottom > view.bottom + 1
  );
}

/** 지도 위에 연 것을 닫은 뒤 초점을 돌린다. 연 곳이 사라졌거나 화면 밖 마커면 지도 바탕으로 돌린다 */
export function focusBack(back: Element | null | undefined, map: L.Map) {
  const container = map.getContainer();
  // 검색창에 초점을 주면 고른 결과 목록이 다시 펼쳐진다
  const usable =
    back instanceof HTMLElement &&
    !(back instanceof HTMLInputElement) &&
    back !== document.body &&
    back.isConnected &&
    !wouldPan(back, container);
  (usable ? back : container).focus({ preventScroll: true });
}

/** 마커가 지도에 놓이면 부른다 */
export function markerAdded(itemKeys: readonly string[], marker: L.Marker) {
  if (itemKeys.length === 1) requests.register(itemKeys[0], marker);
  if (!splitKey || !itemKeys.includes(splitKey)) return;
  splitKey = null;
  requestAnimationFrame(() => {
    if (document.activeElement === document.body)
      marker.getElement()?.focus({ preventScroll: true });
  });
}

/** 마커의 정보창이 열리면 부른다. 지도의 popupopen보다 늦다 */
export function markerPopupOpened(
  marker: L.Marker,
  popup: L.Popup,
  itemKey: string,
  name: string,
) {
  opener = marker;
  const element = popup.getElement();
  const content = element && popupContent(element);
  if (!content) return;
  content.setAttribute("role", "group");
  // 제목을 가리켜 언어를 바꾸면 따라간다. 처음 여는 순간에는 제목이 아직 없어 마커 이름을 읽는다
  content.setAttribute("aria-labelledby", popupTitleId(itemKey));
  content.setAttribute("aria-label", name);
}

export function focusPopup(marker: L.Marker) {
  const element = marker.getPopup()?.getElement();
  if (element) popupContent(element)?.focus({ preventScroll: true });
}

export function focusWhenSplit(itemKey: string) {
  splitKey = itemKey;
}

/** 초점을 되돌린 뒤, 지도를 옮기기 전에 부른다. 이미 그 자리면 이동이 그 자리에서 끝난다 */
export function requestPopup(next: PopupTarget) {
  target = next;
  departed = false;
  pickedAt = performance.now();
  focusWhenPicked = document.activeElement;
  requests.start(next.key);
}

// 아래 처리기들은 구성 요소 밖에 둔다. React Compiler는 구성 요소 안에서 읽는 모듈 변수를 바뀌지 않는 값으로 보고 읽고 비우는 차례를 바꾼다
function justPicked() {
  return performance.now() - pickedAt < DOUBLE_PRESS_MS;
}

/** 묶음을 연 바로 그 keydown도 여기로 온다. splitKey는 두고, 누르고 있는 Enter는 끼어들기로 보지 않는다 */
function handleKeyDown(event: KeyboardEvent) {
  if (!event.repeat) requests.cancel();
}

function handlePointerDown() {
  splitKey = null;
  if (!justPicked()) cancelPopupRequest();
}

/** 넘기면 그 자리의 건물이 열리거나 두 번 눌러 확대가 이동을 끊는다 */
function swallowSecondPress(event: MouseEvent) {
  if (justPicked()) event.stopImmediatePropagation();
}

function handleMoveStart() {
  departed = true;
}

function handleMoveEnd({ target: map }: L.LeafletEvent) {
  if (!requests.pendingKey() || !target || !departed) return;
  // 창 크기 변경처럼 가는 도중에 끼어든 moveend는 넘긴다
  if (map.getZoom() < 18 || !map.getBounds().contains(target)) return;
  requests.arrive();
}

function handlePopupOpen({ popup }: L.PopupEvent) {
  cancelPopupRequest();
  opener = null;
  const element = popup.getElement();
  const content = element && popupContent(element);
  if (!content) return;
  element.addEventListener("click", keepFocusOnClose, true);
  content.tabIndex = -1;
}

function handlePopupClose({ popup, target: map }: L.PopupEvent) {
  const back = returnFocus ?? opener?.getElement();
  returnFocus = null;
  opener = null;
  if (popup.getElement()?.contains(document.activeElement))
    focusBack(back, map);
}

/** 지도 안에서 이동의 끝과 사용자의 끼어들기를 듣는다(docs/specs/2026-12-22-ux-improvements-design.md 5.1) */
export default function PopupRequests() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const handlers = {
      movestart: handleMoveStart,
      dragstart: cancelPopupRequest,
      popupopen: handlePopupOpen,
      moveend: handleMoveEnd,
      popupclose: handlePopupClose,
    };
    map.on(handlers);
    container.addEventListener("pointerdown", handlePointerDown);
    container.addEventListener("wheel", cancelPopupRequest, { passive: true });
    container.addEventListener("keydown", handleKeyDown);
    container.addEventListener("click", swallowSecondPress, true);
    container.addEventListener("dblclick", swallowSecondPress, true);
    return () => {
      cancelPopupRequest();
      map.off(handlers);
      container.removeEventListener("pointerdown", handlePointerDown);
      container.removeEventListener("wheel", cancelPopupRequest);
      container.removeEventListener("keydown", handleKeyDown);
      container.removeEventListener("click", swallowSecondPress, true);
      container.removeEventListener("dblclick", swallowSecondPress, true);
    };
  }, [map]);
  return null;
}
