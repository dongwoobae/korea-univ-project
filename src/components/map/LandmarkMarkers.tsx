"use client";

import { scaledFontSize } from "@/lib/fontScale";
import { memo } from "react";
import { Marker, Popup, useMap } from "react-leaflet";
import Image from "next/image";
import L from "leaflet";
import type { Landmark } from "@/types/domain";
import { useLanguage } from "@/lib/LanguageContext";
import { groupByPixelGrid } from "@/lib/mapMarkerLayout";
import {
  LANDMARK_CATEGORY_ICON_SVG,
  landmarkEmoji,
  sizedIconSvg,
} from "@/lib/mapIcons";
import { LandmarkEmoji } from "./iconography";
import { POPUP_AUTO_PAN } from "./PopupInsets";
import { popupTitleId, registerMarker } from "./PopupRequests";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// divIcon은 키별로 캐시해 참조를 유지 — 렌더마다 새 인스턴스를 만들면
// react-leaflet이 매번 setIcon으로 마커 DOM을 교체한다.
const iconCache = new Map<string, L.DivIcon>();

function cachedIcon(key: string, create: () => L.DivIcon) {
  let icon = iconCache.get(key);
  if (!icon) {
    icon = create();
    iconCache.set(key, icon);
  }
  return icon;
}

const landmarkMarkerIcon = (
  landmark: Landmark,
  name: string,
  showLabel: boolean,
) => {
  const emoji = landmarkEmoji(landmark.icon);
  return cachedIcon(
    JSON.stringify(["landmark", landmark.id, name, emoji, showLabel]),
    () =>
      L.divIcon({
        className: "",
        html: `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;white-space:nowrap"><div data-testid="landmark-marker-${escapeHtml(landmark.id)}" style="width:30px;height:30px;background:var(--ku-landmark-bg);border:2px solid #C08A2D;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#C08A2D;box-shadow:0 2px 7px rgba(28,25,23,0.22);"><span aria-hidden="true" style="display:flex;font-size:15px;line-height:1">${escapeHtml(emoji)}</span></div>${showLabel ? `<span data-testid="landmark-label" style="padding:2px 5px;border-radius:var(--ku-radius);color:var(--ku-landmark-label);background:var(--ku-landmark-label-bg);box-shadow:0 1px 3px rgba(28,25,23,.12);font:700 ${scaledFontSize(10.5)} Pretendard,sans-serif">${escapeHtml(name)}</span>` : ""}</div>`,
        iconAnchor: [17, 17],
        popupAnchor: [0, -20],
      }),
  );
};

const landmarkClusterIcon = (count: number) =>
  cachedIcon(`cluster|${count}`, () =>
    L.divIcon({
      className: "",
      html: `<div class="ku-marker-cluster ku-marker-cluster--landmark" data-testid="landmark-marker-cluster"><span aria-hidden="true" style="display:flex">${sizedIconSvg(LANDMARK_CATEGORY_ICON_SVG, 16)}</span><strong>${count}</strong></div>`,
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    }),
  );

function localizedText(
  landmark: Landmark,
  field: "name" | "description",
  lang: "ko" | "en" | "zh",
): string | null {
  if (field === "name") {
    if (lang === "en") return landmark.name_en ?? landmark.name;
    if (lang === "zh") return landmark.name_zh ?? landmark.name;
    return landmark.name;
  }

  if (lang === "en") return landmark.description_en ?? landmark.description;
  if (lang === "zh") return landmark.description_zh ?? landmark.description;
  return landmark.description;
}

/** 따로 외우는 까닭은 FacilityMarkers의 FacilityPopup과 같다 */
const LandmarkPopup = memo(function LandmarkPopup({
  landmark,
  lang,
}: {
  landmark: Landmark;
  lang: "ko" | "en" | "zh";
}) {
  const name = localizedText(landmark, "name", lang);
  const description = localizedText(landmark, "description", lang);
  return (
    <Popup {...POPUP_AUTO_PAN}>
      <div style={{ minWidth: 180, maxWidth: 240 }}>
        <div
          id={popupTitleId(`landmark-${landmark.id}`)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: scaledFontSize(14),
            fontWeight: 700,
            color: "var(--ku-text-1)",
          }}
        >
          <LandmarkEmoji icon={landmark.icon} size={15} />
          {name}
        </div>
        {description && (
          <div
            style={{
              fontSize: scaledFontSize(12),
              color: "var(--ku-text-2)",
              marginTop: 5,
            }}
          >
            {description}
          </div>
        )}
        {landmark.photo_url && (
          <div
            style={{
              position: "relative",
              width: "100%",
              height: 150,
              borderRadius: "var(--ku-radius)",
              marginTop: 8,
              overflow: "hidden",
            }}
          >
            <Image
              src={landmark.photo_url}
              alt={name ?? "명소 사진"}
              fill
              sizes="240px"
              unoptimized
              style={{ objectFit: "cover" }}
            />
          </div>
        )}
      </div>
    </Popup>
  );
});

interface LandmarkMarkersProps {
  landmarks: Landmark[];
  showLandmarks: boolean;
  zoom: number;
  showLabels: boolean;
}

function LandmarkMarkers({
  landmarks,
  showLandmarks,
  zoom,
  showLabels,
}: LandmarkMarkersProps) {
  const { lang } = useLanguage();
  const map = useMap();
  if (!showLandmarks) return null;

  const groups =
    zoom < 18
      ? groupByPixelGrid(landmarks, (landmark) =>
          map.project(L.latLng(landmark.lat, landmark.lng), zoom),
        )
      : landmarks.map((landmark) => [landmark]);

  return (
    <>
      {groups.map((group) => {
        if (group.length > 1) {
          const bounds = L.latLngBounds(
            group.map((landmark) => [landmark.lat, landmark.lng]),
          );
          return (
            <Marker
              key={`landmark-cluster-${group.map((item) => item.id).join("-")}`}
              position={bounds.getCenter()}
              icon={landmarkClusterIcon(group.length)}
              title={`${group.length} ${lang === "en" ? "sights" : lang === "zh" ? "个景点" : "명소"}`}
              alt={`${group.length} ${lang === "en" ? "sights" : lang === "zh" ? "个景点" : "명소"}`}
              zIndexOffset={670}
              eventHandlers={{
                click() {
                  map.fitBounds(bounds, {
                    padding: [48, 48],
                    maxZoom: 18,
                    animate: true,
                  });
                },
              }}
            />
          );
        }

        const landmark = group[0];
        const name = localizedText(landmark, "name", lang);

        return (
          <Marker
            key={landmark.id}
            position={[landmark.lat, landmark.lng]}
            icon={landmarkMarkerIcon(
              landmark,
              name ?? landmark.name,
              showLabels,
            )}
            title={name ?? landmark.name}
            alt={name ?? landmark.name}
            zIndexOffset={650}
            eventHandlers={{
              add: ({ target }) =>
                registerMarker(`landmark-${landmark.id}`, target),
            }}
          >
            <LandmarkPopup landmark={landmark} lang={lang} />
          </Marker>
        );
      })}
    </>
  );
}

// 부모(Map)가 툴팁/뷰포트 갱신으로 리렌더될 때 마커 재생성을 건너뛴다.
export default memo(LandmarkMarkers);
