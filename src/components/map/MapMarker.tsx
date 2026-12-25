"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Marker, Tooltip, useMap, type MarkerProps } from "react-leaflet";
import L from "leaflet";
import {
  focusPopup,
  focusWhenSplit,
  markerAdded,
  markerPopupOpened,
} from "./PopupRequests";

interface MapMarkerProps extends Omit<
  MarkerProps,
  "title" | "alt" | "eventHandlers" | "children"
> {
  name: string;
  /** 이 마커가 나타내는 시설·명소. 묶음은 여럿이다 */
  itemKeys?: readonly string[];
  onPress?: (byKeyboard: boolean) => void;
  onHover?: (hovered: boolean) => void;
  onOpen?: () => void;
  /** 마우스를 올리면 뜨는 이름표. 없으면 이름이다 */
  label?: ReactNode;
  /** 마커 그림 위 끝에서 기준점까지 */
  labelOffset?: number;
  children?: ReactNode;
}

/** 이름표가 정보창을 덮거나, 마우스로 정보창을 닫아 초점만 돌아온 마커에 남지 않게 한다 */
function closeStrayTooltip({ target }: { target: L.Marker }) {
  if (
    target.isPopupOpen() ||
    !target.getElement()?.matches(":hover, :focus-visible")
  )
    target.closeTooltip();
}

/** 정보창이 열린 마커에 표시를 단다. 열린 모양은 CSS가 정해 아이콘을 다시 그리지 않고 커진다 */
function markOpen(marker: L.Marker, open: boolean) {
  marker.getElement()?.classList.toggle("ku-marker--open", open);
}

/** 공개 지도의 마커. 이름과 키보드 누름을 맡는다(docs/specs/2026-12-22-ux-improvements-design.md 7·8장) */
export default function MapMarker({
  name,
  itemKeys = [],
  onPress,
  onHover,
  onOpen,
  label,
  labelOffset = 22,
  children,
  icon,
  position,
  ...props
}: MapMarkerProps) {
  const map = useMap();
  const markerRef = useRef<L.Marker>(null);
  // 손가락으로 누르면 Leaflet이 이름표를 띄운 채 남긴다
  const [canHover] = useState(
    () => window.matchMedia("(hover: hover) and (pointer: fine)").matches,
  );

  // 배열은 그릴 때마다 새것이라 react-leaflet이 마커를 옮긴 것으로 보고, Leaflet은 열린 정보창 자리로 지도를 옮긴다
  const { lat, lng } = L.latLng(position);
  const fixedPosition = useMemo(() => L.latLng(lat, lng), [lat, lng]);

  // Leaflet은 divIcon의 alt를 버린다. title은 브라우저 툴팁이 이름표와 겹쳐 쓰지 않는다
  useEffect(() => {
    const marker = markerRef.current;
    marker?.getElement()?.setAttribute("aria-label", name);
    // 아이콘을 갈아 끼우면 Leaflet이 class를 새로 쓴다. 정보창이 열린 채면 다시 단다
    if (marker) markOpen(marker, marker.isPopupOpen());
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
      eventHandlers={{
        add: ({ target }) => markerAdded(itemKeys, target),
        popupopen: ({ target, popup }) => {
          (target as L.Marker).closeTooltip();
          markerPopupOpened(target, popup, itemKeys[0], name);
          markOpen(target, true);
          onOpen?.();
        },
        popupclose: ({ target }) => markOpen(target, false),
        tooltipopen: closeStrayTooltip,
        mouseover: () => onHover?.(true),
        mouseout: () => onHover?.(false),
        click: (event) =>
          onPress?.(Boolean((event as { byKeyboard?: boolean }).byKeyboard)),
        keydown: pressByKeyboard,
      }}
    >
      {children}
      {canHover && (
        <Tooltip
          className="ku-marker-label"
          direction="top"
          offset={[0, -labelOffset]}
          opacity={1}
        >
          {label ?? <strong>{name}</strong>}
        </Tooltip>
      )}
    </Marker>
  );
}
