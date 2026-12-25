"use client";

import { scaledFontSize } from "@/lib/fontScale";
import { memo } from "react";
import L from "leaflet";
import MapMarker from "./MapMarker";
import { SUBWAY_STATIONS, stationName } from "./subwayStations";
import type { LangCode } from "@/lib/translations";
import { SUBWAY_ICON_SVG, sizedIconSvg } from "@/lib/mapIcons";

// divIcon은 키별로 캐시해 참조를 유지 — 렌더마다 새 인스턴스를 만들면
// react-leaflet이 매번 setIcon으로 마커 DOM을 교체한다.
const iconCache = new Map<string, L.DivIcon>();

const subwayIcon = (name: string, showLabel: boolean) => {
  const key = `subway|${name}|${showLabel}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: "",
      html: `<div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35))"><div class="ku-marker-shape" style="background:#B9282D;color:white;border:2.5px solid var(--ku-marker-ring);border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;"><span aria-hidden="true" style="display:flex">${sizedIconSvg(SUBWAY_ICON_SVG, 17)}</span></div>${showLabel ? `<div data-testid="subway-label" style="background:#B9282D;color:white;border-radius:var(--ku-radius);padding:2px 7px;font-size:${scaledFontSize(11)};font-weight:700;margin-top:3px;white-space:nowrap;border:1.5px solid var(--ku-marker-ring);">${name}</div>` : ""}</div>`,
      iconAnchor: [16, 44],
      popupAnchor: [0, -46],
    });
    iconCache.set(key, icon);
  }
  return icon;
};

interface SubwayMarkersProps {
  lang: LangCode;
  zoom: number;
  /** 있으면 이 역만 보인다. 참조가 바뀌면 memo가 깨진다 */
  onlyIds: ReadonlySet<number> | null;
  onSelect: (
    station: { id: number; name: string },
    byKeyboard: boolean,
  ) => void;
}

function SubwayMarkers({ lang, zoom, onlyIds, onSelect }: SubwayMarkersProps) {
  const stations = onlyIds
    ? SUBWAY_STATIONS.filter(({ id }) => onlyIds.has(id))
    : SUBWAY_STATIONS;
  return (
    <>
      {stations.map((s) => {
        const displayName = stationName(s.id, lang) ?? s.name;
        return (
          <MapMarker
            key={s.name}
            position={[s.lat, s.lng]}
            icon={subwayIcon(displayName, zoom >= 17)}
            name={displayName}
            zIndexOffset={1000}
            onPress={(byKeyboard) =>
              onSelect({ id: s.id, name: s.name }, byKeyboard)
            }
          />
        );
      })}
    </>
  );
}

// 부모(Map)가 툴팁/뷰포트 갱신으로 리렌더될 때 마커 재생성을 건너뛴다.
// onSelect는 참조가 안정적이어야 memo가 유효하다.
export default memo(SubwayMarkers);
