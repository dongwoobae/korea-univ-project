"use client";

import { scaledFontSize } from "@/lib/fontScale";
import { memo } from "react";
import { Popup, useMap } from "react-leaflet";
import L from "leaflet";
import type { MapFacility } from "@/types/domain";
import { useLanguage } from "@/lib/LanguageContext";
import {
  groupByPixelGrid,
  TOUCH_SIZE,
  touchSizes,
} from "@/lib/mapMarkerLayout";
import {
  facilityGroupStyle,
  facilityIconSvg,
  facilityStyleOf,
  type FacilityStyle,
} from "@/lib/facilityStyleCatalog";
import { useFacilityTypes } from "@/lib/facilityTypesStore";
import FacilityStar from "./FacilityStar";
import MapMarker from "./MapMarker";
import { facilityBuilding, localizedPlace } from "./facilityDisplay";
import { facilityMarkerName } from "./markerName";
import { POPUP_OPTIONS } from "./PopupInsets";
import { popupTitleId } from "./PopupRequests";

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

/** 평소에는 좌표에 가운데를 둔 작은 원이고, 정보창이 열리면 끝이 좌표를 가리키는 핀이 된다. 모양은 map-ui.css의
 * .ku-facility-marker가 정한다(docs/specs/2026-12-24-ux-remaining-design.md 5장). `size`는 누를 자리의 한 변이다 */
const facilityMarkerIcon = (style: FacilityStyle, id: string, size: number) =>
  // 키에 아이콘·색이 없으면 종류를 받기 전에 만든 대체 아이콘이 이 키로 남는다
  cachedIcon(`facility|${style.icon}|${style.color}|${size}|${id}`, () =>
    L.divIcon({
      className: "ku-facility-marker",
      html: `<div class="ku-marker-shape" data-testid="facility-marker-${id}" style="background:${style.color}"><span aria-hidden="true">${facilityIconSvg(style.icon, 14)}</span></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -38],
    }),
  );

const facilityClusterIcon = (style: FacilityStyle, count: number) =>
  cachedIcon(`cluster|${style.icon}|${style.color}|${count}`, () =>
    L.divIcon({
      className: "",
      html: `<div class="ku-marker-shape ku-marker-cluster" data-testid="facility-marker-cluster" style="background:${style.color}"><span aria-hidden="true" style="display:flex">${facilityIconSvg(style.icon, 16)}</span><strong>${count}</strong></div>`,
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    }),
  );

function localized(
  ko: string | null | undefined,
  en: string | null | undefined,
  zh: string | null | undefined,
  lang: "ko" | "en" | "zh",
) {
  return lang === "en" ? (en ?? ko) : lang === "zh" ? (zh ?? ko) : ko;
}

/** 종류를 켜고 끄거나 확대가 바뀔 때마다 정보창이 다시 그려지면 Leaflet이 크기를 다시 재며 지도를 정보창 자리로 옮긴다. 그래서
 * 시설과 언어가 그대로면 그리지 않게 떼어 둔다(docs/specs/2026-12-22-ux-improvements-design.md 1.5) */
const FacilityPopup = memo(function FacilityPopup({
  facility: f,
  lang,
}: {
  facility: MapFacility;
  lang: "ko" | "en" | "zh";
}) {
  const place = localizedPlace(f, lang);
  return (
    <Popup {...POPUP_OPTIONS}>
      <div className="ku-popup-facility">
        <div>
          <div
            id={popupTitleId(`facility-${f.id}`)}
            style={{ fontSize: scaledFontSize(13), fontWeight: 600 }}
          >
            {localized(
              f.name ?? f.facility_types?.label,
              f.name_en ?? f.facility_types?.label_en,
              f.name_zh ?? f.facility_types?.label_zh,
              lang,
            )}
          </div>
          {localized(
            f.description,
            f.description_en,
            f.description_zh,
            lang,
          ) && (
            <div
              style={{
                fontSize: scaledFontSize(12),
                color: "var(--ku-text-2)",
                marginTop: 2,
              }}
            >
              {localized(
                f.description,
                f.description_en,
                f.description_zh,
                lang,
              )}
            </div>
          )}
          {localized(f.floor_info, f.floor_info_en, f.floor_info_zh, lang) && (
            <div
              style={{
                fontSize: scaledFontSize(12),
                color: "var(--ku-text-3)",
              }}
            >
              {localized(f.floor_info, f.floor_info_en, f.floor_info_zh, lang)}
            </div>
          )}
          {f.buildings?.name && (
            <div
              style={{
                fontSize: scaledFontSize(11),
                color: "var(--ku-text-3)",
                marginTop: 4,
              }}
            >
              {localized(
                f.buildings.name,
                f.buildings.name_en,
                undefined,
                lang,
              )}
            </div>
          )}
        </div>
        <FacilityStar
          id={f.id}
          building={facilityBuilding(f)}
          name={[place.title, place.tooltip].filter(Boolean).join(" · ")}
        />
      </div>
    </Popup>
  );
});

interface FacilityMarkersProps {
  /** 보일 시설만 */
  facilities: MapFacility[];
  zoom: number;
  /** 참조가 바뀌면 memo가 깨진다. setState를 그대로 넘긴다 */
  onHover: (key: string | null) => void;
  onOpen: (key: string) => void;
}

function FacilityMarkers({
  facilities,
  zoom,
  onHover,
  onOpen,
}: FacilityMarkersProps) {
  const { lang } = useLanguage();
  const map = useMap();
  const { types } = useFacilityTypes();
  const project = (facility: MapFacility) =>
    map.project(L.latLng(facility.lat!, facility.lng!), zoom);
  const groups =
    zoom < 18
      ? groupByPixelGrid(facilities, project, TOUCH_SIZE)
      : facilities.map((facility) => [facility]);
  const singles = groups.flatMap((group) => (group.length === 1 ? group : []));
  const sizes = touchSizes(singles.map(project));
  const sizeOf = new Map(singles.map(({ id }, index) => [id, sizes[index]]));

  return (
    <>
      {groups.map((group) => {
        if (group.length > 1) {
          const bounds = L.latLngBounds(
            group.map((facility) => [facility.lat!, facility.lng!]),
          );
          return (
            <MapMarker
              key={`facility-cluster-${group.map((item) => item.id).join("-")}`}
              position={bounds.getCenter()}
              icon={facilityClusterIcon(
                facilityGroupStyle(
                  types,
                  group.map((facility) => facility.facility_types?.code),
                ),
                group.length,
              )}
              name={`${group.length} ${localized("시설", "facilities", "个设施", lang)}`}
              itemKeys={group.map(({ id }) => `facility-${id}`)}
              zIndexOffset={520}
              onPress={() =>
                map.fitBounds(bounds, {
                  padding: [48, 48],
                  maxZoom: 18,
                  animate: true,
                })
              }
            />
          );
        }

        const f = group[0];
        const name =
          localized(
            f.name ?? f.facility_types?.label,
            f.name_en ?? f.facility_types?.label_en,
            f.name_zh ?? f.facility_types?.label_zh,
            lang,
          ) ?? "";
        const building = localized(
          f.buildings?.name,
          f.buildings?.name_en,
          undefined,
          lang,
        );
        const floor = localized(
          f.floor_info,
          f.floor_info_en,
          f.floor_info_zh,
          lang,
        );
        const place = localizedPlace(f, lang);
        const key = `facility-${f.id}`;
        return (
          <MapMarker
            key={f.id}
            label={
              <>
                <strong>{place.title}</strong>
                {place.tooltip && ` · ${place.tooltip}`}
              </>
            }
            labelOffset={16}
            onHover={(hovered) => onHover(hovered ? key : null)}
            onOpen={() => onOpen(key)}
            // lat/lng는 /api/facilities에서 not-null 필터를 거쳐 항상 존재
            position={[f.lat!, f.lng!]}
            icon={facilityMarkerIcon(
              facilityStyleOf(types, f.facility_types?.code),
              f.id,
              sizeOf.get(f.id) ?? TOUCH_SIZE,
            )}
            name={facilityMarkerName({
              name,
              building,
              floor,
            })}
            itemKeys={[key]}
            zIndexOffset={500}
          >
            <FacilityPopup facility={f} lang={lang} />
          </MapMarker>
        );
      })}
    </>
  );
}

// 부모(Map)가 툴팁/뷰포트 갱신으로 리렌더될 때 마커 재생성을 건너뛴다.
export default memo(FacilityMarkers);
