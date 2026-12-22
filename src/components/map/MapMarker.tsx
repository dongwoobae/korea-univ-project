"use client";

import { useEffect, useMemo, useRef } from "react";
import { Marker, useMap, type MarkerProps } from "react-leaflet";
import L from "leaflet";
import {
  focusPopup,
  focusWhenSplit,
  markerAdded,
  markerPopupOpened,
} from "./PopupRequests";

interface MapMarkerProps extends Omit<
  MarkerProps,
  "title" | "alt" | "eventHandlers"
> {
  name: string;
  /** 이 마커가 나타내는 시설·명소. 묶음은 여럿이다 */
  itemKeys?: readonly string[];
  onPress?: (byKeyboard: boolean) => void;
}

/** 공개 지도의 마커. 이름과 키보드 누름을 맡는다(docs/specs/2026-12-22-ux-improvements-design.md 7·8장) */
export default function MapMarker({
  name,
  itemKeys = [],
  onPress,
  icon,
  position,
  ...props
}: MapMarkerProps) {
  const map = useMap();
  const markerRef = useRef<L.Marker>(null);

  // 배열은 그릴 때마다 새것이라 react-leaflet이 마커를 옮긴 것으로 보고, Leaflet은 열린 정보창 자리로 지도를 옮긴다
  const { lat, lng } = L.latLng(position);
  const fixedPosition = useMemo(() => L.latLng(lat, lng), [lat, lng]);

  // react-leaflet은 바뀐 title을 반영하지 않고, Leaflet은 divIcon의 alt를 버린다
  useEffect(() => {
    const marker = markerRef.current;
    const element = marker?.getElement();
    if (!marker || !element) return;
    marker.options.title = name;
    element.title = name;
    element.setAttribute("aria-label", name);
  }, [name, icon]);

  function pressByKeyboard({ originalEvent, target }: L.LeafletKeyboardEvent) {
    if (originalEvent.key !== "Enter" && originalEvent.key !== " ") return;
    // keypress가 나지 않아, Leaflet이 Enter로 정보창을 한 번 더 여닫지 않는다
    originalEvent.preventDefault();
    if (originalEvent.repeat) return;
    const marker = target as L.Marker;
    // DOM click을 만들면 지도를 끈 뒤에는 Leaflet이 끌기의 끝으로 보고 버린다
    if (!marker.isPopupOpen()) map.fire("preclick");
    if (itemKeys.length > 1) focusWhenSplit(itemKeys[0]);
    marker.fire("click", { latlng: marker.getLatLng(), byKeyboard: true });
    if (marker.isPopupOpen()) focusPopup(marker);
  }

  return (
    <Marker
      {...props}
      ref={markerRef}
      position={fixedPosition}
      icon={icon}
      title={name}
      eventHandlers={{
        add: ({ target }) => markerAdded(itemKeys, target),
        popupopen: ({ target, popup }) =>
          markerPopupOpened(target, popup, itemKeys[0], name),
        click: (event) =>
          onPress?.(Boolean((event as { byKeyboard?: boolean }).byKeyboard)),
        keydown: pressByKeyboard,
      }}
    />
  );
}
