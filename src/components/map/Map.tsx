"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import {
  MapContainer,
  TileLayer,
  GeoJSON,
  Circle,
  Pane,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import {
  ChevronsLeft,
  CircleQuestionMark,
  LocateFixed,
  Map as MapIcon,
  Minus,
  Plus,
  Satellite,
  X,
} from "lucide-react";
import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Geometry,
} from "geojson";
import "leaflet/dist/leaflet.css";
import type {
  BuildingFeature,
  FacilityType,
  Favorite,
  Landmark,
  MapFacility,
} from "@/types/domain";
import { campusColor, satelliteCampusColor } from "@/lib/theme";
import SidePanel from "@/components/SidePanel";
import Toast from "@/components/Toast";
import { useLanguage } from "@/lib/LanguageContext";
import SearchControl from "./SearchControl";
import FilterPanel from "./FilterPanel";
import FilterSheet from "./FilterSheet";
import FirstVisitGuide from "./FirstVisitGuide";
import { guideBuilding } from "./guide";
import FacilityResults, { type FacilityResultGroup } from "./FacilityResults";
import {
  facilityBuilding,
  facilityPlaceLabel,
  localizedPlace,
  localizedValue,
  missingFacilityText,
  type LabeledType,
} from "./facilityDisplay";
import FeedbackButton from "./FeedbackButton";
import FeedbackDialog from "./FeedbackDialog";
import type { FeedbackTarget } from "./feedbackTarget";
import FontScaleControl from "./FontScaleControl";
import { favoriteRows, type FavoriteFacility } from "./favoriteRows";
import FavoritesList from "./FavoritesList";
import FavoritesOnlyBar from "./FavoritesOnlyBar";
import LanguageSwitcher, { LANG_BUTTONS } from "./LanguageSwitcher";
import ThemeToggleButton from "./ThemeToggleButton";
import SlopeLayer from "./SlopeLayer";
import SlopeButton from "./SlopeButton";
import SlopeLegend from "./SlopeLegend";
import FacilityMarkers from "./FacilityMarkers";
import LandmarkMarkers from "./LandmarkMarkers";
import SubwayMarkers from "./SubwayMarkers";
import { LANDMARK_CATEGORY_ICON } from "./iconography";
import PopupInsets, {
  currentInsets,
  currentLimits,
  flyToPlace,
  roomPadding,
} from "./PopupInsets";
import { firstView } from "./mapView";
import PopupRequests, {
  cancelPopupRequest,
  focusBack,
  requestPopup,
  type PopupTarget,
} from "./PopupRequests";
import FacilityQuickBar from "./FacilityQuickBar";
import { browseEmptyReason, type BrowseEmptyReason } from "./firstScreen";
import {
  BUILDING_LABEL_MIN_ZOOM,
  detailPadding,
  revealLabelAboveSheet,
  revealLabelBesidePanel,
  setBuildingLabelEmphasis,
} from "./buildingLabel";
import { useMapData } from "./useMapData";
import MapErrorBanner from "./MapErrorBanner";
import {
  MapBrowsePanel,
  type EmptyReason,
  type MapBrowseItem,
} from "./MapBrowseList";
import MapMenuNav from "./MapMenuNav";
import MapMenuPanel from "./MapMenuPanel";
import MissingNotice from "./MissingNotice";
import { INITIAL_FILTERS, mapFiltersReducer } from "./mapFilters";
import type { MenuPanel } from "./mapMenu";
import MapMarker from "./MapMarker";
import { stationName, SUBWAY_STATIONS } from "./subwayStations";
import { useFirstVisitGuide } from "./useFirstVisitGuide";
import { useMapEscape } from "./useMapEscape";
import { useMapMenu } from "./useMapMenu";
import MapViewportObserver, {
  containsMapPoint,
  type MapViewport,
} from "./MapViewportObserver";
import { CARTO_ATTRIBUTION, getCartoTileUrl } from "@/lib/mapTiles";
import { getPolygonRingCenter } from "@/lib/polygonCenter";
import { useColorMode } from "@/lib/useColorMode";
import { useFontScale } from "@/lib/useFontScale";
import { useFavorites } from "@/lib/favorites";
import "./map-ui.css";
import { KU_BOUNDS } from "@/lib/mapBounds";
import { isCompactLandscape, isCompactViewport } from "@/lib/viewport";

const KU_CENTER: [number, number] = [37.5893, 127.0327];
const KU_LATLNG_BOUNDS = L.latLngBounds(
  [KU_BOUNDS.south, KU_BOUNDS.west],
  [KU_BOUNDS.north, KU_BOUNDS.east],
);

const MIN_ZOOM = 15;
const MAX_ZOOM = 19;

const userLocationIcon = L.divIcon({
  className: "ku-user-location",
  html: '<span class="ku-marker-shape ku-user-location-dot"></span>',
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

const TILES = {
  street: {
    attribution: CARTO_ATTRIBUTION,
    subdomains: "abcd",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution:
      'Tiles &copy; <a href="https://www.esri.com" target="_blank" rel="noopener noreferrer">Esri</a> &mdash; Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    subdomains: "abc",
  },
};

function ZoomLimits() {
  const map = useMap();
  useEffect(() => {
    map.setMinZoom(MIN_ZOOM);
    map.setMaxZoom(MAX_ZOOM);
  }, [map]);
  return null;
}

/** 지도를 누르면 메뉴 패널을 닫는다. 마커까지 잡으려고 DOM click을 듣는다 — 거르는 것과 이유는 설계 5.3 (docs/specs/2026-10-27-map-menu-design.md) */
function MapPressCloser({ onPress }: { onPress: () => void }) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    // @types/leaflet의 Handler에는 Map.Drag의 moved()가 없다
    const dragging = map.dragging as
      (L.Handler & { moved(): boolean }) | undefined;
    function handleClick(event: MouseEvent) {
      if (dragging?.moved()) return;
      if ((event.target as Element | null)?.closest(".leaflet-popup")) return;
      onPress();
    }
    // 마커를 키보드로 누르면 click이 나지 않는다(MapMarker)
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Enter" && event.key !== " ") return;
      if ((event.target as Element).closest(".leaflet-marker-icon")) onPress();
    }
    container.addEventListener("click", handleClick);
    container.addEventListener("keydown", handleKeyDown);
    return () => {
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeyDown);
    };
  }, [map, onPress]);
  return null;
}

/** Leaflet은 지도 바탕에 이름을 주지 않고 정보창 닫기에는 영어 이름을 준다. 닫은 뒤 초점이 지도 바탕으로도 간다 */
function MapLabels() {
  const map = useMap();
  const { t } = useLanguage();
  const mapLabel = t("mapLabel");
  const closeLabel = t("closeLabel");
  useEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", "region");
    container.setAttribute("aria-label", mapLabel);
    const nameClose = () => {
      for (const button of container.querySelectorAll(
        ".leaflet-popup-close-button",
      ))
        button.setAttribute("aria-label", closeLabel);
    };
    nameClose();
    map.on("popupopen", nameClose);
    return () => {
      map.off("popupopen", nameClose);
    };
  }, [map, mapLabel, closeLabel]);
  return null;
}

function detailPanel() {
  return document.querySelector<HTMLElement>(".ku-side-panel");
}

type TileMode = keyof typeof TILES;

function buildingColor(
  feature: BuildingFeature | undefined,
  tileMode: TileMode,
  darkMode: boolean,
) {
  const useBrightColors = tileMode === "satellite" || darkMode;
  const colors = useBrightColors ? satelliteCampusColor : campusColor;
  return (
    colors[feature?.properties?.campus ?? ""] ??
    (useBrightColors ? "#FF4D3D" : "#963A32")
  );
}

function baseStyle(
  feature: BuildingFeature | undefined,
  tileMode: TileMode,
  darkMode: boolean,
) {
  const color = buildingColor(feature, tileMode, darkMode);
  const satellite = tileMode === "satellite";
  return {
    color,
    weight: satellite ? 2.4 : 1.5,
    opacity: satellite ? 1 : 0.55,
    fillColor: color,
    fillOpacity: satellite ? 0.42 : 0.18,
  };
}

const DIMMED_COLOR = "#9CA3AF";

/** 고르지 않은 건물의 모습. 즐겨찾기만 볼 때(`lit`이 있을 때) 담지 않은 건물은 옅은 회색이다
 * (docs/specs/2026-12-25-favorites-design.md 4.2) */
function restStyle(
  feature: BuildingFeature | undefined,
  tileMode: TileMode,
  darkMode: boolean,
  lit: ReadonlySet<number> | null,
) {
  const style = baseStyle(feature, tileMode, darkMode);
  if (!lit || (feature && lit.has(feature.properties.id))) return style;
  const satellite = tileMode === "satellite";
  return {
    ...style,
    color: DIMMED_COLOR,
    fillColor: DIMMED_COLOR,
    opacity: satellite ? 0.6 : 0.35,
    fillOpacity: satellite ? 0.12 : 0.1,
  };
}

function hoverStyle(
  feature: BuildingFeature | undefined,
  tileMode: TileMode,
  darkMode: boolean,
) {
  const color = buildingColor(feature, tileMode, darkMode);
  const satellite = tileMode === "satellite";
  return {
    color,
    weight: satellite ? 3.5 : 2.5,
    opacity: satellite ? 1 : 0.9,
    fillColor: color,
    fillOpacity: satellite ? 0.62 : 0.38,
  };
}

function facilityBrowseItem(
  facility: MapFacility,
  lang: "ko" | "en" | "zh",
): MapBrowseItem {
  const { title, type, place } = localizedPlace(facility, lang);
  return {
    key: `facility-${facility.id}`,
    kind: "facility",
    code: facility.facility_types?.code ?? null,
    icon: null,
    name: title,
    detail: [type, place].filter(Boolean).join(" · "),
    lat: facility.lat!,
    lng: facility.lng!,
  };
}

function landmarkBrowseItem(
  landmark: Landmark,
  lang: "ko" | "en" | "zh",
  detail: string,
): MapBrowseItem {
  return {
    key: `landmark-${landmark.id}`,
    kind: "landmark",
    code: null,
    icon: landmark.icon,
    name:
      localizedValue(landmark.name, landmark.name_en, landmark.name_zh, lang) ??
      landmark.name,
    detail,
    lat: landmark.lat,
    lng: landmark.lng,
  };
}

function mapDistanceMeters(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
) {
  const earthRadius = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(to.lat - from.lat);
  const longitudeDelta = toRadians(to.lng - from.lng);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function Map() {
  const {
    geoData,
    geoDataVersion,
    loadingMap,
    facilities,
    allFacilities,
    facilityTypes,
    slopes,
    campusBoundaries,
    landmarks,
    statuses,
    retry,
  } = useMapData();
  const [tooltip, setTooltip] = useState({
    visible: false,
    name: "",
    name_en: "",
    x: 0,
    y: 0,
  });
  const [selectedBuilding, setSelectedBuilding] = useState<{
    id: number;
    name: string;
  } | null>(null);
  // 닫는 0.28초 사이 다시 고르면 상세를 새로 띄우려고 key에 붙인다(docs/specs/2026-10-27-map-menu-design.md 5.5)
  const [sidePanelInstance, setSidePanelInstance] = useState(0);
  const favorites = useFavorites();
  const [toast, setToast] = useState<{ message: string; type: string } | null>(
    null,
  );
  // MapWrapper가 ssr 없이 불러 첫 그리기에 window가 있다. 휴대폰에서 웹 메뉴가 한 번 그려지지 않게 처음부터 잰다
  const [isMobile, setIsMobile] = useState(() => isCompactViewport());
  const [tileMode, setTileMode] = useState<keyof typeof TILES>("street");
  const darkMode = useColorMode() === "dark";
  const darkMap = tileMode === "street" && darkMode;
  const fontScale = useFontScale();
  const [filters, dispatchFilters] = useReducer(
    mapFiltersReducer,
    INITIAL_FILTERS,
  );
  const {
    types: activeTypes,
    campuses: activeCampuses,
    landmarks: showLandmarks,
    slope: showSlope,
  } = filters.current;
  const [popupOpen, setPopupOpen] = useState(false);
  const [viewport, setViewport] = useState<MapViewport | null>(null);
  const [popupKey, setPopupKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    open: boolean;
    target: FeedbackTarget | null;
  }>({ open: false, target: null });
  const feedbackButtonRef = useRef<HTMLButtonElement | null>(null);
  const openFeedback = useCallback(
    (target: FeedbackTarget | null) => setFeedback({ open: true, target }),
    [],
  );
  const suggestEdit = useCallback(
    (facility: MapFacility) => openFeedback({ kind: "edit", facility }),
    [openFeedback],
  );
  const requestType = (type: LabeledType) =>
    openFeedback({ kind: "add", type });
  const menu = useMapMenu(isMobile);
  // 만든 뒤 옮기면 화면이 한 번 튄다(docs/specs/2026-12-27-pc-layout-design.md 2.1)
  const [initialView] = useState(() => {
    const { layout } = menu;
    const view =
      layout === "bar"
        ? { center: { lat: KU_CENTER[0], lng: KU_CENTER[1] }, zoom: 16 }
        : firstView({
            size: { width: window.innerWidth, height: window.innerHeight },
            layout,
          });
    return { ...view, maxBounds: currentLimits(layout) };
  });
  const { dismiss: dismissMenu, handleBreakpoint } = menu;
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const { lang, setLang, t } = useLanguage();
  const [koreanDevice] = useState(() =>
    navigator.language.toLowerCase().startsWith("ko"),
  );
  // 한국어 휴대폰에서 다른 언어로 보는 동안에는 되돌릴 수 있게 보인다(docs/specs/2026-12-23-ux-mockup-match-design.md 3장)
  const showLanguageButton = !isMobile || !koreanDevice || lang !== "ko";
  // 화면 낭독기가 고른 언어의 발음으로 읽게 한다. 관리자 화면은 한국어라 떠날 때 되돌린다
  useEffect(() => {
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = "ko";
    };
  }, [lang]);
  const buildingLabelsVisible =
    (viewport?.zoom ?? 16) >= BUILDING_LABEL_MIN_ZOOM;

  const favoritesOnly = filters.saved !== null;
  /** 지금 지도에 나오는 시설 */
  const visibleFacilities = useMemo(
    () =>
      facilities.filter((facility) =>
        favoritesOnly
          ? favorites.facilityIds.includes(facility.id)
          : activeTypes[facility.facility_types?.code ?? ""],
      ),
    [activeTypes, facilities, favorites, favoritesOnly],
  );

  const { browseItems, outsideCount } = useMemo(() => {
    const active = [
      ...visibleFacilities.map((facility) =>
        facilityBrowseItem(facility, lang),
      ),
      ...(showLandmarks ? landmarks : []).map((landmark) =>
        landmarkBrowseItem(landmark, lang, t("landmarkItem")),
      ),
    ];
    const inView = active.filter((item) =>
      containsMapPoint(viewport, item.lat, item.lng),
    );

    const origin = userLocation ?? {
      lat: ((viewport?.north ?? 0) + (viewport?.south ?? 0)) / 2,
      lng: ((viewport?.east ?? 0) + (viewport?.west ?? 0)) / 2,
    };

    return {
      browseItems: inView.sort(
        (a, b) =>
          mapDistanceMeters(origin, a) - mapDistanceMeters(origin, b) ||
          a.name.localeCompare(b.name, lang),
      ),
      // 지도가 처음 자리를 알리기 전에는 모두 밖으로 세지 않는다
      outsideCount: viewport ? active.length - inView.length : 0,
    };
  }, [
    lang,
    landmarks,
    showLandmarks,
    t,
    userLocation,
    viewport,
    visibleFacilities,
  ]);

  /** 좌표가 없는 시설은 건물 가운데로 거리를 잰다 */
  const buildingCenters = useMemo(() => {
    const centers: Record<number, { lat: number; lng: number }> = {};
    for (const feature of (geoData?.features ?? []) as BuildingFeature[]) {
      const [lat, lng] = getPolygonRingCenter(feature);
      centers[feature.properties.id] = { lat, lng };
    }
    return centers;
  }, [geoData]);

  // 목록이 지도를 따라 다시 늘어서지 않게 지금 화면이 아니라 캠퍼스 가운데(알면 내 위치)에서 가까운 순이다
  const facilityDistance = useCallback(
    ({
      lat,
      lng,
      building_id,
    }: Pick<MapFacility, "lat" | "lng"> & { building_id?: number | null }) => {
      const place =
        lat !== null && lng !== null
          ? { lat, lng }
          : buildingCenters[building_id ?? -1];
      if (!place) return Infinity;
      return mapDistanceMeters(
        userLocation ?? { lat: KU_CENTER[0], lng: KU_CENTER[1] },
        place,
      );
    },
    [buildingCenters, userLocation],
  );
  const resultGroups = useMemo<FacilityResultGroup[]>(() => {
    return facilityTypes
      .filter(({ code }) => activeTypes[code])
      .map((type) => {
        const title = facilityPlaceLabel(type, lang);
        return {
          code: type.code,
          title,
          items: facilities
            .filter((facility) => facility.facility_types?.code === type.code)
            .map((facility) => ({
              id: facility.id,
              key: `facility-${facility.id}`,
              ...localizedPlace(facility, lang),
              building: facilityBuilding(facility),
              lat: facility.lat!,
              lng: facility.lng!,
            }))
            .sort((a, b) => facilityDistance(a) - facilityDistance(b)),
        };
      });
  }, [activeTypes, facilities, facilityDistance, facilityTypes, lang]);

  // 건물 이름은 저장한 한국어 대신 지금 언어로 보인다
  const favoriteList = useMemo(
    () =>
      favoriteRows({
        state: favorites,
        facilities,
        lang,
        buildingName({ id, name }) {
          const properties = (
            geoData?.features as BuildingFeature[] | undefined
          )?.find((feature) => feature.properties.id === id)?.properties;
          return (
            localizedValue(
              properties?.name,
              properties?.name_en,
              properties?.name_zh,
              lang,
            ) ??
            stationName(id, lang) ??
            name
          );
        },
      }),
    [facilities, favorites, geoData, lang],
  );

  // 보는 중에 마지막 하나를 빼면 볼 것이 없다
  if (favoritesOnly && favoriteList.length === 0)
    dispatchFilters({ type: "exitFavorites" });
  /** 즐겨찾기만 볼 때 색을 남길 건물과 역. 아니면 null이다 */
  const litBuildings = useMemo(
    () =>
      favoritesOnly
        ? new Set(
            favoriteList.flatMap((row) =>
              row.kind === "building" ? [row.building.id] : [],
            ),
          )
        : null,
    [favoriteList, favoritesOnly],
  );

  const mapRef = useRef<L.Map | null>(null);
  // 확대하면 묶음이 갈려 마우스를 올린 마커가 mouseout 없이 사라진다
  const handleViewport = useCallback((next: MapViewport) => {
    setViewport(next);
    setHoveredKey(null);
  }, []);
  /** 다른 곳으로 옮길 때 쓴다. 정보창을 연 채 옮기면 도착한 뒤 Leaflet이 정보창 자리로 되돌린다 */
  function mapToMove() {
    cancelPopupRequest();
    return mapRef.current?.closePopup();
  }
  const activeLayerRef = useRef<L.Polygon | null>(null);
  const activeBuildingIdRef = useRef<number | null>(null);
  const layerMapRef = useRef<Record<number, L.Polygon>>({});
  const featureMapRef = useRef<Record<number, BuildingFeature>>({});
  // isMobile을 ref로도 관리 — onEachFeature 클로저에서 항상 최신값 참조
  const isMobileRef = useRef(isMobile);
  const closePanelTimerRef = useRef<number | null>(null);
  /** 가이드가 건물을 열기 전의 자리 */
  const guideReturnRef = useRef<{
    center: L.LatLng;
    zoom: number;
    moving: boolean;
  } | null>(null);
  /** 상세를 닫을 때 돌아갈 곳. 닫힌 뒤에야 그려지는 버튼이 있어 그때 읽는다 */
  const detailOpenerRef = useRef<() => Element | null>(() => null);
  // 툴팁 좌표는 mousemove마다 바뀌므로 React state 대신 DOM을 직접 갱신
  // (state로 두면 마우스 이동마다 Map 전체가 리렌더되어 드래그가 무거워짐)
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  // 이름표 강조(설계 5.2). 마우스 올림은 mouseover마다 바뀌어 state 대신 ref로 두고, 선택은 상세 패널이 열린 건물을 따른다
  const hoveredBuildingIdRef = useRef<number | null>(null);
  const labelSelectedIdRef = useRef<number | null>(null);
  const litBuildingsRef = useRef<ReadonlySet<number> | null>(null);
  const selectedBuildingId = selectedBuilding?.id ?? null;
  /** 이름표의 모습을 지금 상태에 맞춘다 */
  const syncBuildingLabel = useCallback((id: number) => {
    setBuildingLabelEmphasis(layerMapRef.current[id]?.getTooltip(), {
      hovered: hoveredBuildingIdRef.current === id,
      selected: labelSelectedIdRef.current === id,
      favorite: litBuildingsRef.current?.has(id) ?? false,
    });
  }, []);

  // 건물 색은 GeoJSON이 geoJsonStyle이 바뀔 때 스스로 다시 칠한다
  useEffect(() => {
    litBuildingsRef.current = litBuildings;
    Object.keys(layerMapRef.current).forEach((id) =>
      syncBuildingLabel(Number(id)),
    );
  }, [litBuildings, syncBuildingLabel]);

  useEffect(() => {
    const previous = labelSelectedIdRef.current;
    labelSelectedIdRef.current = selectedBuildingId;
    for (const id of [previous, selectedBuildingId])
      if (id !== null) syncBuildingLabel(id);
  }, [selectedBuildingId, syncBuildingLabel]);

  // 지하철역 선택(SubwayMarkers의 onSelect)은 활성 폴리곤을 건드리지 않는다. 남겨 두면 그 건물이 강조된 채 남고, 다시 누르면
  // 선택 대신 닫기로 읽힌다(click의 activeBuildingIdRef 비교)
  useEffect(() => {
    if (
      !activeLayerRef.current ||
      activeBuildingIdRef.current === selectedBuildingId
    )
      return;
    activeLayerRef.current.setStyle(
      restStyle(
        featureMapRef.current[activeBuildingIdRef.current ?? -1],
        tileMode,
        darkMode,
        litBuildingsRef.current,
      ),
    );
    activeLayerRef.current = null;
    activeBuildingIdRef.current = null;
  }, [selectedBuildingId, tileMode, darkMode]);

  // react-leaflet의 StyleFunction은 Feature<Geometry, any>를 넘긴다. 이 지도의
  // GeoJSON은 건물 폴리곤만 싣기에 좁혀 받는다.
  const geoJsonStyle = useCallback(
    (feature?: Feature<Geometry, GeoJsonProperties>) => {
      const building = feature as BuildingFeature | undefined;
      return activeBuildingIdRef.current === building?.properties?.id
        ? hoverStyle(building, tileMode, darkMode)
        : restStyle(building, tileMode, darkMode, litBuildings);
    },
    [tileMode, darkMode, litBuildings],
  );

  // 모바일 감지. 좁은 화면 경계를 넘으면 열린 메뉴 패널을 닫는다(docs/specs/2026-10-27-map-menu-design.md 5.2)
  useEffect(() => {
    const check = () => {
      const mobile = isCompactViewport();
      if (mobile === isMobileRef.current) return;
      isMobileRef.current = mobile;
      handleBreakpoint(() => setIsMobile(mobile));
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [handleBreakpoint]);

  // 건물을 고르는 길(폴리곤·검색·즐겨찾기·지하철역)이 모두 여기를 지난다. SubwayMarkers가 memo라 참조를 고정한다
  const selectBuilding = useCallback(
    (building: { id: number; name: string }) => {
      if (closePanelTimerRef.current !== null) {
        window.clearTimeout(closePanelTimerRef.current);
        closePanelTimerRef.current = null;
        setSidePanelInstance((instance) => instance + 1);
      }
      cancelPopupRequest();
      const opener = document.activeElement;
      detailOpenerRef.current = () => opener;
      setSelectedBuilding(building);
      dismissMenu();
    },
    [dismissMenu],
  );

  const selectStation = useCallback(
    (station: { id: number; name: string }, byKeyboard: boolean) => {
      if (!byKeyboard) {
        selectBuilding(station);
        return;
      }
      flushSync(() => selectBuilding(station));
      detailPanel()?.focus({ preventScroll: true });
    },
    [selectBuilding],
  );

  function handleBuildingSelectFromSearch(feature: BuildingFeature) {
    const bId = feature.properties.id;
    if (activeLayerRef.current && activeBuildingIdRef.current !== bId) {
      activeLayerRef.current.setStyle(
        restStyle(
          featureMapRef.current[activeBuildingIdRef.current ?? -1],
          tileMode,
          darkMode,
          litBuildingsRef.current,
        ),
      );
    }
    const layer = layerMapRef.current[bId];
    if (layer) {
      layer.setStyle(hoverStyle(feature, tileMode, darkMode));
      activeLayerRef.current = layer;
      activeBuildingIdRef.current = bId;
    }
    selectBuilding({ id: bId, name: feature.properties.name });
  }

  useEffect(() => {
    const handler = (e: Event) =>
      setToast((e as CustomEvent<{ message: string; type: string }>).detail);
    window.addEventListener("showToast", handler);
    return () => window.removeEventListener("showToast", handler);
  }, []);

  useEffect(() => {
    Object.entries(layerMapRef.current).forEach(([id, layer]) => {
      const feature = featureMapRef.current[Number(id)];
      if (!feature) return;
      const label = localizedValue(
        feature.properties.name,
        feature.properties.name_en,
        feature.properties.name_zh,
        lang,
      );
      if (label) layer.getTooltip()?.setContent(label);
    });
  }, [lang]);

  // 툴팁·팝업은 열 때 잰 크기로 자리를 잡는다(docs/specs/2026-10-28-font-scale-design.md 4장)
  useEffect(() => {
    mapRef.current?.eachLayer((layer) => {
      if (layer instanceof L.Tooltip || layer instanceof L.Popup)
        layer.update();
    });
  }, [fontScale]);

  useEffect(() => {
    if (!buildingLabelsVisible) return;
    setTooltip((previous) =>
      previous.visible ? { ...previous, visible: false } : previous,
    );
  }, [buildingLabelsVisible]);

  function onEachFeature(feature: BuildingFeature, layer: L.Polygon) {
    const bId = feature.properties.id;
    layerMapRef.current[bId] = layer;
    // 상세를 연 채 모드나 지도를 바꾸면 층이 새로 생긴다. 옛 층을 잡고 있으면 닫을 때 새 도형의 강조가 남는다
    if (activeBuildingIdRef.current === bId) activeLayerRef.current = layer;
    featureMapRef.current[bId] = feature;
    const label = localizedValue(
      feature.properties.name,
      feature.properties.name_en,
      feature.properties.name_zh,
      lang,
    );
    if (label) {
      layer.bindTooltip(label, {
        permanent: true,
        direction: "center",
        className: "ku-building-label",
        opacity: 1,
        interactive: false,
        pane: "buildingLabels",
      });
    }
    // 다시 만든 층은 마우스 올림 없이 시작한다. 지난 층의 mouseout은 오지 않는다
    if (hoveredBuildingIdRef.current === bId)
      hoveredBuildingIdRef.current = null;
    const syncLabel = () => syncBuildingLabel(bId);
    layer.on({
      // 타일·다크·데이터 버전으로 GeoJSON을 다시 만들면 이름표도 새로 열린다
      tooltipopen: syncLabel,
      mouseover(e: L.LeafletMouseEvent) {
        if (isMobileRef.current) return;
        hoveredBuildingIdRef.current = bId;
        syncLabel();
        // 이름이 보이는 확대에서는 이름표가 강조를 맡는다
        if ((mapRef.current?.getZoom() ?? 16) >= BUILDING_LABEL_MIN_ZOOM)
          return;
        layer.setStyle(hoverStyle(feature, tileMode, darkMode));
        // 선택된 건물은 이름표가 이미 떠 있다
        if (labelSelectedIdRef.current === bId) return;
        const { clientX, clientY } = e.originalEvent;
        const mapEl = mapRef.current?.getContainer();
        if (!mapEl) return;
        const rect = mapEl.getBoundingClientRect();
        setTooltip({
          visible: true,
          name: feature.properties.name,
          name_en: feature.properties.name_en ?? "",
          x: clientX - rect.left + 12,
          y: clientY - rect.top - 36,
        });
      },
      mousemove(e: L.LeafletMouseEvent) {
        if (
          isMobileRef.current ||
          (mapRef.current?.getZoom() ?? 16) >= BUILDING_LABEL_MIN_ZOOM
        ) {
          return;
        }
        const tooltipEl = tooltipRef.current;
        const mapEl = mapRef.current?.getContainer();
        if (!tooltipEl || !mapEl) return;
        const { clientX, clientY } = e.originalEvent;
        const rect = mapEl.getBoundingClientRect();
        tooltipEl.style.left = `${clientX - rect.left + 12}px`;
        tooltipEl.style.top = `${clientY - rect.top - 36}px`;
      },
      mouseout() {
        if (hoveredBuildingIdRef.current === bId) {
          hoveredBuildingIdRef.current = null;
          syncLabel();
        }
        setTooltip((prev) => ({ ...prev, visible: false }));
        if (activeLayerRef.current === layer) return;
        layer.setStyle(
          restStyle(feature, tileMode, darkMode, litBuildingsRef.current),
        );
      },
      click() {
        if (activeBuildingIdRef.current === bId) {
          handleClosePanel();
          return;
        }
        if (activeLayerRef.current && activeLayerRef.current !== layer) {
          activeLayerRef.current.setStyle(
            restStyle(
              featureMapRef.current[activeBuildingIdRef.current ?? -1],
              tileMode,
              darkMode,
              litBuildingsRef.current,
            ),
          );
        }
        layer.setStyle(hoverStyle(feature, tileMode, darkMode));
        activeLayerRef.current = layer;
        activeBuildingIdRef.current = bId;
        selectBuilding({ id: bId, name: feature.properties.name });
        // 선택하면 이름표가 뜬다 — 커서 이름표를 겹쳐 두지 않는다
        setTooltip((prev) =>
          prev.visible ? { ...prev, visible: false } : prev,
        );
        if (isMobileRef.current && mapRef.current) {
          if (isCompactLandscape())
            revealLabelBesidePanel(mapRef.current, layer.getTooltip());
          else revealLabelAboveSheet(mapRef.current, layer.getTooltip());
        }
      },
    });
  }

  /** 고른 건물과 곧 열릴 상세가 겹치지 않게 비킨다 */
  function buildingPadding(): L.FitBoundsOptions {
    if (!isCompactViewport()) {
      const { top, right, bottom, left } = currentInsets({ detailOpen: true });
      return {
        paddingTopLeft: [left, top],
        paddingBottomRight: [right, bottom],
      };
    }
    return {
      paddingBottomRight: detailPadding(
        isCompactLandscape() ? "landscape" : "portrait",
        { width: window.innerWidth, height: window.innerHeight },
      ),
    };
  }

  function handleSelectById(id: number, name: string) {
    if (activeLayerRef.current && activeBuildingIdRef.current !== id) {
      activeLayerRef.current.setStyle(
        restStyle(
          featureMapRef.current[activeBuildingIdRef.current ?? -1],
          tileMode,
          darkMode,
          litBuildingsRef.current,
        ),
      );
    }
    const layer = layerMapRef.current[id];
    // 즐겨찾기의 지하철역은 폴리곤이 없다
    const map = mapToMove();
    if (layer) {
      layer.setStyle(hoverStyle(featureMapRef.current[id], tileMode, darkMode));
      activeLayerRef.current = layer;
      activeBuildingIdRef.current = id;
      map?.fitBounds(layer.getBounds(), {
        maxZoom: 18,
        animate: true,
        ...buildingPadding(),
      });
    }
    selectBuilding({ id, name });
  }

  function restoreDetailFocus() {
    if (mapRef.current) focusBack(detailOpenerRef.current(), mapRef.current);
  }

  function handleClosePanel() {
    const hadFocus = Boolean(detailPanel()?.contains(document.activeElement));
    window.dispatchEvent(new Event("sidePanelShouldClose"));
    if (closePanelTimerRef.current !== null)
      window.clearTimeout(closePanelTimerRef.current);
    // 닫히는 사이 건물을 다시 고르면 selectBuilding이 이 타이머를 취소한다(docs/specs/2026-10-27-map-menu-design.md 5.5)
    closePanelTimerRef.current = window.setTimeout(() => {
      closePanelTimerRef.current = null;
      flushSync(() => setSelectedBuilding(null));
      if (hadFocus && document.activeElement === document.body)
        restoreDetailFocus();
      if (activeLayerRef.current) {
        activeLayerRef.current.setStyle(
          restStyle(
            featureMapRef.current[activeBuildingIdRef.current ?? -1],
            tileMode,
            darkMode,
            litBuildingsRef.current,
          ),
        );
        activeLayerRef.current = null;
        activeBuildingIdRef.current = null;
      }
    }, 280);
  }

  function locateUser() {
    if (!navigator.geolocation) {
      setToast({ message: t("locateUnsupported"), type: "info" });
      return;
    }
    cancelPopupRequest();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const location: [number, number] = [coords.latitude, coords.longitude];
        if (!KU_LATLNG_BOUNDS.contains(location)) {
          setToast({ message: t("locateOutside"), type: "info" });
          return;
        }
        setUserLocation({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
        });
        const map = mapToMove();
        if (map) flyToPlace(map, { lat: location[0], lng: location[1] });
      },
      (error) => {
        setLocating(false);
        const message =
          error.code === error.PERMISSION_DENIED
            ? t("locateDenied")
            : error.code === error.TIMEOUT
              ? t("locateTimeout")
              : t("locateUnavailable");
        setToast({ message, type: "error" });
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const buildingToShow = useMemo(
    () => guideBuilding((geoData?.features ?? []) as BuildingFeature[]),
    [geoData],
  );
  const guide = useFirstVisitGuide({
    ready: !loadingMap,
    // 등록 요청 버튼은 사이트 키가 있어야 나온다(SidePanel)
    canRequest: Boolean(
      buildingToShow && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    ),
    openBuilding() {
      const map = mapRef.current;
      if (!map || !buildingToShow) return;
      const place = {
        center: map.getCenter(),
        zoom: map.getZoom(),
        moving: true,
      };
      guideReturnRef.current = place;
      map.once("moveend", () => {
        place.moving = false;
      });
      const { id, name } = buildingToShow.properties;
      handleSelectById(id, name);
    },
    closeBuilding() {
      handleClosePanel();
      const map = mapRef.current;
      const place = guideReturnRef.current;
      if (!map || !place) return;
      const goBack = () =>
        map.setView(place.center, place.zoom, { animate: true });
      // Leaflet은 확대가 움직이는 사이의 setView를 버린다
      if (place.moving) map.once("moveend", goBack);
      else goBack();
    },
  });

  function replayGuide() {
    cancelPopupRequest();
    mapRef.current?.closePopup();
    if (selectedBuilding) handleClosePanel();
    dispatchFilters({ type: "exitFavorites" });
    // 누른 버튼은 필터 창과 함께 사라진다. 끝난 뒤 돌아갈 초점을 필터 버튼에 먼저 둔다
    menu.closeAndRestoreFocus();
    guide.start();
  }

  function toggleMenuPanel(panel: MenuPanel) {
    menu.toggle(panel);
  }

  // 모바일에서 메뉴로 건물을 고르면 상세가 열리며 아래 줄이 사라진다. 초점을 상세로 옮긴다(docs/specs/2026-10-27-map-menu-design.md 5.4)
  function pickBuildingFromMenu(select: () => void) {
    const panel = menu.openPanel;
    menu.closeAndRestoreFocus();
    if (menu.layout !== "bar") {
      select();
      return;
    }
    flushSync(select);
    if (panel) detailOpenerRef.current = () => menu.triggerOf(panel);
    detailPanel()?.focus({ preventScroll: true });
  }

  function handleSearchBuilding(feature: BuildingFeature, label: string) {
    setSearchQuery(label);
    const latlngs = feature.geometry.coordinates[0].map(
      ([lng, lat]) => [lat, lng] as [number, number],
    );
    mapToMove()?.fitBounds(L.latLngBounds(latlngs), {
      maxZoom: 18,
      animate: true,
      ...buildingPadding(),
    });
    pickBuildingFromMenu(() => handleBuildingSelectFromSearch(feature));
  }

  function moveAndOpenPopup(target: PopupTarget) {
    menu.closeAndRestoreFocus();
    const map = mapToMove();
    // 펼친 메뉴는 초점이 검색창에 남는다. 거기로 돌아오면 고른 결과 목록이 다시 펼쳐진다
    if (document.activeElement instanceof HTMLInputElement)
      map?.getContainer().focus({ preventScroll: true });
    requestPopup(target);
    if (map) flyToPlace(map, target);
  }

  function handleSearchLandmark(landmark: Landmark, label: string) {
    setSearchQuery(label);
    dispatchFilters({ type: "showLandmarks" });
    moveAndOpenPopup({
      key: `landmark-${landmark.id}`,
      lat: landmark.lat,
      lng: landmark.lng,
    });
  }

  function handleSearchFacility(facility: MapFacility) {
    const building = facilityBuilding(facility);
    if (facility.lat === null || facility.lng === null) {
      if (building) handleBuildingPick(building);
      return;
    }
    // 즐겨찾기만 보는 중에 이미 나와 있으면 보기를 끝내지 않는다
    if (!favoritesOnly || !favorites.facilityIds.includes(facility.id))
      dispatchFilters({
        type: "showType",
        code: facility.facility_types?.code ?? "",
      });
    moveAndOpenPopup({
      key: `facility-${facility.id}`,
      lat: facility.lat,
      lng: facility.lng,
    });
  }

  function handleBuildingPick({ id, name }: Favorite) {
    pickBuildingFromMenu(() => handleSelectById(id, name));
  }

  function handleFacilityFavoriteSelect(favorite: FavoriteFacility) {
    // 즐겨찾기만 보는 중이면 이미 나와 있다
    if (!favoritesOnly)
      dispatchFilters({ type: "showType", code: favorite.code });
    moveAndOpenPopup({
      key: `facility-${favorite.id}`,
      lat: favorite.lat,
      lng: favorite.lng,
    });
  }

  /** 떠 있는 버튼과 줄을 비켜 모두 들어오게 맞춘다 */
  function fitAll(bounds: L.LatLngBounds) {
    if (!bounds.isValid()) return;
    mapToMove()?.fitBounds(bounds, {
      ...roomPadding(),
      maxZoom: 18,
      animate: true,
    });
  }

  /** 켠 시설과 명소가 모두 들어오게 맞춘다 */
  function handleShowAll() {
    menu.closeAndRestoreFocus();
    fitAll(
      L.latLngBounds([
        ...visibleFacilities.map(({ lat, lng }) => L.latLng(lat!, lng!)),
        ...(showLandmarks ? landmarks : []).map(({ lat, lng }) =>
          L.latLng(lat, lng),
        ),
      ]),
    );
  }

  function toggleOnlyFavorites() {
    cancelPopupRequest();
    menu.closeAndRestoreFocus();
    if (favoritesOnly) {
      dispatchFilters({ type: "exitFavorites" });
      return;
    }
    dispatchFilters({ type: "enterFavorites" });
    const bounds = L.latLngBounds([]);
    for (const row of favoriteList) {
      if (row.kind === "facility") {
        bounds.extend([row.facility.lat, row.facility.lng]);
        continue;
      }
      const building = layerMapRef.current[row.building.id];
      // 지하철역은 폴리곤이 없다
      const station = SUBWAY_STATIONS.find(({ id }) => id === row.building.id);
      if (building) bounds.extend(building.getBounds());
      else if (station) bounds.extend([station.lat, station.lng]);
      for (const { lat, lng } of row.facilities) bounds.extend([lat, lng]);
    }
    fitAll(bounds);
  }

  /** 끝내기 버튼은 누르면 사라져 초점을 즐겨찾기 버튼에 돌려준다. 펼친 메뉴에는 그 버튼이 없어 지도로 간다 */
  function exitOnlyFavorites() {
    cancelPopupRequest();
    flushSync(() => dispatchFilters({ type: "exitFavorites" }));
    if (mapRef.current) focusBack(menu.triggerOf("favorites"), mapRef.current);
  }

  function changeZoom(step: 1 | -1) {
    cancelPopupRequest();
    if (step > 0) mapRef.current?.zoomIn();
    else mapRef.current?.zoomOut();
  }

  function toggleLandmarks() {
    cancelPopupRequest();
    dispatchFilters({ type: "toggleLandmarks" });
  }

  function toggleSlope() {
    dispatchFilters({ type: "toggleSlope" });
  }

  function toggleFacilityType(code: string) {
    cancelPopupRequest();
    dispatchFilters({ type: "toggleType", code });
  }

  function setAllFacilityTypes(active: boolean) {
    cancelPopupRequest();
    dispatchFilters({
      type: "setTypes",
      codes: facilityTypes.map(({ code }) => code),
      active,
    });
  }

  const hasType = (list: MapFacility[], code: string) =>
    list.some(({ facility_types }) => facility_types?.code === code);
  /** 지도에 한 곳도 없는 종류의 안내. 좌표 없이 등록된 곳이 있으면 등록을 요청할 일이 아니다 */
  function noneOnMapReason(type: FacilityType): EmptyReason {
    const registered = hasType(allFacilities, type.code);
    return {
      text: missingFacilityText(type, lang, registered),
      onRequest: registered ? undefined : () => requestType(type),
    };
  }
  /** 켰는데 지도에 한 곳도 없는 종류. 시설을 받기 전이나 받지 못했을 때는 없는지 모른다 */
  const missingType =
    statuses.facilities === "ready" && filters.asked !== null
      ? facilityTypes.find(
          ({ code }) => code === filters.asked && !hasType(facilities, code),
        )
      : undefined;
  const missing = missingType && noneOnMapReason(missingType);

  /** 닫으면 버튼이 사라진다. 초점을 그 종류를 켠 버튼에 돌려준다. 상단 줄이나 펼친 패널 가운데 보이는 쪽이다 */
  function dismissMissing() {
    const chip = [
      ...document.querySelectorAll(
        `.ku-map-shell [data-code="${CSS.escape(filters.asked ?? "")}"]`,
      ),
    ].find((element) => element.getClientRects().length > 0);
    if (mapRef.current) focusBack(chip, mapRef.current);
    dispatchFilters({ type: "dismissAsked" });
  }

  const { layout, openPanel } = menu;
  useMapEscape(() => {
    if (openPanel) menu.closeAndRestoreFocus();
    else if (popupOpen) mapRef.current?.closePopup();
    else if (selectedBuilding) handleClosePanel();
    else return false;
    return true;
  });
  const openKey = popupOpen ? popupKey : null;
  // 이 창은 지도 버튼을 덮으며 움직인다. 버튼을 먼저 숨기면 창보다 앞서 사라지고 늦게 돌아온다
  const filterSheetOpen = layout === "bar" && openPanel === "filter";
  const quickBarReady =
    statuses.facilities === "ready" && statuses.facilityTypes === "ready";
  // 모바일은 상세가 지도 버튼과 아래 메뉴를 숨기고, 검색 패널이 같은 자리에 열린다(docs/specs/2026-12-22-ux-improvements-design.md 1.2)
  const quickBarHidden =
    layout === "bar" && (Boolean(selectedBuilding) || openPanel === "search");
  const menuCounts = {
    favorites: favoriteList.length,
    browse: browseItems.length,
  };
  const emptySources: ("facilities" | "facilityTypes" | "landmarks")[] = [
    "facilities",
    "facilityTypes",
  ];
  if (showLandmarks) emptySources.push("landmarks");
  const failedSource =
    emptySources.find((source) => statuses[source] === "error") ?? "facilities";
  const activeList = facilityTypes.filter(({ code }) => activeTypes[code]);
  const listEmptyType =
    !showLandmarks && !activeList.some(({ code }) => hasType(facilities, code))
      ? (activeList.find(({ code }) => code === filters.asked) ?? activeList[0])
      : undefined;
  const browseEmptyReasons: Record<BrowseEmptyReason, EmptyReason> = {
    loading: { text: t("mapBrowseLoading") },
    error: {
      text: t(
        {
          facilities: "errFacilities",
          facilityTypes: "errFacilityTypes",
          landmarks: "errLandmarks",
        }[failedSource],
      ),
      onRetry: retry[failedSource],
    },
    none: { text: t("mapBrowseNone") },
    noneOnMap: listEmptyType ? noneOnMapReason(listEmptyType) : { text: "" },
    outside: { text: t("mapBrowseEmpty") },
  };
  const browseEmpty =
    browseEmptyReasons[
      browseEmptyReason({
        statuses: emptySources.map((source) => statuses[source]),
        anyActive: showLandmarks || Object.values(activeTypes).some(Boolean),
        noneOnMap: listEmptyType !== undefined,
      })
    ];
  const filterPanel = (
    <FilterPanel
      facilityTypes={facilityTypes}
      activeTypes={activeTypes}
      onToggleType={toggleFacilityType}
      onSetAllTypes={setAllFacilityTypes}
      activeCampuses={activeCampuses}
      onToggleCampus={(campus) =>
        dispatchFilters({ type: "toggleCampus", campus })
      }
      onSetAllCampuses={(active) =>
        dispatchFilters({ type: "setCampuses", active })
      }
      empty={
        statuses.facilityTypes === "error"
          ? { text: t("errFacilityTypes"), onRetry: retry.facilityTypes }
          : { text: t("mapBrowseLoading") }
      }
    />
  );
  const guideReplay = (
    <button className="ku-guide-replay" type="button" onClick={replayGuide}>
      <CircleQuestionMark size={15} aria-hidden="true" />
      {t("guideReplay")}
    </button>
  );
  // 위성·명소·다크모드는 모바일에서 필터 창과 아래 메뉴에 있다(docs/specs/2026-12-23-ux-mockup-match-design.md 3장)
  const locateButton = (
    <button
      className="ku-map-action ku-map-action--labeled"
      type="button"
      onClick={locateUser}
      title={t("myLocation")}
      aria-label={t("myLocation")}
      disabled={locating}
      data-locating={locating}
      aria-busy={locating}
    >
      <LocateFixed size={19} aria-hidden="true" />
      <span className="ku-map-action-label">{t("myLocationLabel")}</span>
    </button>
  );
  const searchProps = {
    geoData,
    landmarks,
    facilities: allFacilities,
    facilityTypes,
    facilityStatus: statuses.facilities,
    distance: facilityDistance,
    favorites: favorites.buildings,
    query: searchQuery,
    onQueryChange: setSearchQuery,
    onSelectBuilding: handleSearchBuilding,
    onSelectLandmark: handleSearchLandmark,
    onSelectFacility: handleSearchFacility,
    onRetryFacilities: retry.facilities,
    onRequestType: requestType,
  };

  return (
    <div
      className="ku-map-shell ku-font-scope"
      data-building-labels-visible={buildingLabelsVisible}
      data-dark-map={darkMap}
      data-language-button={showLanguageButton}
      data-favorites-only={favoritesOnly}
    >
      {/* 로딩 오버레이 */}
      {(loadingMap || guide.preparing) && (
        <div className="ku-map-loading">
          <div className="ku-map-spinner" />
          <div>{t("loadingMap")}</div>
        </div>
      )}

      <MapContainer
        {...initialView}
        style={{ width: "100%", height: "100%" }}
        maxBoundsViscosity={0.7}
        ref={mapRef}
        zoomControl={false}
        // 표기는 아래 .ku-attribution 오버레이가 대신한다. 기본 컨트롤을 만들어
        // 두고 CSS로 가리면 그 규칙이 전역이라 관리자 지도의 표기까지 함께
        // 지워진다 — 그쪽에는 대신할 오버레이가 없다.
        attributionControl={false}
      >
        <TileLayer
          key={`${tileMode}-${darkMap ? "dark" : "light"}`}
          url={
            tileMode === "street"
              ? getCartoTileUrl(darkMode)
              : TILES.satellite.url
          }
          attribution={TILES[tileMode].attribution}
          subdomains={TILES[tileMode].subdomains}
          maxZoom={19}
        />
        <ZoomLimits />
        <MapViewportObserver onChange={handleViewport} />
        <MapPressCloser onPress={dismissMenu} />
        <PopupRequests />
        <MapLabels />
        <PopupInsets
          layout={layout}
          detailOpen={Boolean(selectedBuilding)}
          legendOpen={showSlope}
          onOpenChange={setPopupOpen}
        />
        <Pane
          name="buildingLabels"
          style={{ zIndex: 450, pointerEvents: "none" }}
        />
        {geoData && (
          <GeoJSON
            key={`${tileMode}-${darkMode}-${geoDataVersion}`}
            data={geoData}
            style={geoJsonStyle}
            onEachFeature={onEachFeature}
          />
        )}
        {userLocation && (
          <>
            <Circle
              center={[userLocation.lat, userLocation.lng]}
              radius={userLocation.accuracy}
              pathOptions={{
                color: "#2563eb",
                weight: 1,
                opacity: 0.5,
                fillColor: "#2563eb",
                fillOpacity: 0.12,
              }}
            />
            <MapMarker
              position={[userLocation.lat, userLocation.lng]}
              icon={userLocationIcon}
              name={t("myLocationMarker")}
            />
          </>
        )}
        <FacilityMarkers
          facilities={visibleFacilities}
          zoom={viewport?.zoom ?? 16}
          onHover={setHoveredKey}
          onOpen={setPopupKey}
          onSuggestEdit={suggestEdit}
        />
        <LandmarkMarkers
          landmarks={landmarks}
          showLandmarks={showLandmarks}
          zoom={viewport?.zoom ?? 16}
          showLabels={buildingLabelsVisible}
        />
        <SubwayMarkers
          lang={lang}
          zoom={viewport?.zoom ?? 16}
          onlyIds={litBuildings}
          onSelect={selectStation}
        />
        {showSlope && slopes.length > 0 && (
          <SlopeLayer slopes={slopes} darkMap={darkMap} />
        )}
        {campusBoundaries && (
          <GeoJSON
            key={JSON.stringify(activeCampuses)}
            data={
              {
                type: "FeatureCollection",
                features: campusBoundaries.features.filter(
                  (f) =>
                    activeCampuses[
                      f.properties?.campus as keyof typeof activeCampuses
                    ],
                ),
              } as FeatureCollection
            }
            style={(feature) => ({
              color:
                (darkMap
                  ? satelliteCampusColor[feature?.properties?.campus]
                  : campusColor[feature?.properties?.campus]) ??
                feature?.properties?.color,
              weight: 2,
              opacity: 0.45,
              fillColor:
                (darkMap
                  ? satelliteCampusColor[feature?.properties?.campus]
                  : campusColor[feature?.properties?.campus]) ??
                feature?.properties?.color,
              fillOpacity: 0.05,
              dashArray: "5 4",
            })}
            interactive={false}
          />
        )}
      </MapContainer>

      {/* 메뉴는 Leaflet 컨테이너 밖에 둔다 — 안을 누르면 지도 누르기로 읽힌다(docs/specs/2026-10-27-map-menu-design.md 5.3) */}
      {layout === "expanded" && (
        <div className="ku-home-panel">
          <SearchControl
            {...searchProps}
            homePanel
            inputRef={menu.triggerRefs.search}
            trailing={
              <button
                ref={menu.collapseButtonRef}
                className="ku-home-collapse"
                type="button"
                onClick={() => menu.setCollapsed(true)}
                aria-label={t("menuCollapse")}
                title={t("menuCollapse")}
              >
                <ChevronsLeft size={14} aria-hidden="true" />
              </button>
            }
          />
          <div className="ku-home-panel-body">
            {filterPanel}
            {guideReplay}
            {statuses.facilities === "ready" && (
              <FacilityResults
                groups={resultGroups}
                selectedKey={hoveredKey ?? openKey}
                scrollToKey={openKey}
                onSelect={moveAndOpenPopup}
              />
            )}
          </div>
        </div>
      )}

      {/* 낭독기는 글과 함께 생긴 알림 자리를 읽지 않을 때가 있어 자리는 늘 둔다 */}
      <span className="ku-visually-hidden" role="status">
        {favoritesOnly ? t("favoritesOnlyStatus") : missing?.text}
      </span>
      {favoritesOnly && (
        <FavoritesOnlyBar
          layout={layout}
          panelOpen={openPanel !== null}
          detailOpen={Boolean(selectedBuilding)}
          hidden={quickBarHidden}
          onExit={exitOnlyFavorites}
        />
      )}
      {/* 펼친 웹 패널에는 같은 시설 칸이 있다(docs/specs/2026-12-27-pc-layout-design.md 1장) */}
      {quickBarReady && !favoritesOnly && layout !== "expanded" && (
        <FacilityQuickBar
          types={facilityTypes}
          activeTypes={activeTypes}
          onToggle={toggleFacilityType}
          layout={layout}
          panelOpen={openPanel !== null}
          detailOpen={Boolean(selectedBuilding)}
          hidden={quickBarHidden}
        />
      )}

      {/* 상단 시설 줄 아래에 데이터 소스 오류 배너(비차단·재시도)와 없는 시설 안내를 쌓는다. 키보드로도 그 줄 다음이다 */}
      <div
        className="ku-map-notices"
        data-layout={layout}
        data-menu-panel-open={openPanel !== null}
        data-detail-open={Boolean(selectedBuilding)}
      >
        <MapErrorBanner
          statuses={statuses}
          retry={retry}
          t={t}
          panelOpen={openPanel !== null}
        />
        {missing &&
          !popupOpen &&
          openPanel === null &&
          !(layout === "bar" && selectedBuilding) && (
            <MissingNotice {...missing} onClose={dismissMissing} />
          )}
      </div>

      {layout !== "expanded" && !(layout === "bar" && selectedBuilding) && (
        <MapMenuNav
          orientation={layout}
          openPanel={openPanel}
          counts={menuCounts}
          onToggle={toggleMenuPanel}
          triggerRefs={menu.triggerRefs}
          onExpand={
            layout === "rail" ? () => menu.setCollapsed(false) : undefined
          }
          expandButtonRef={menu.expandButtonRef}
        />
      )}

      {layout === "bar" && (
        <FilterSheet
          open={filterSheetOpen}
          slope={showSlope}
          onToggleSlope={toggleSlope}
          satellite={tileMode === "satellite"}
          onSetSatellite={(satellite) =>
            setTileMode(satellite ? "satellite" : "street")
          }
          showLandmarks={showLandmarks}
          onToggleLandmarks={toggleLandmarks}
          landmarkCount={landmarks.length}
          language={
            koreanDevice && (
              <div className="ku-sheet-row">
                <div>
                  <strong>{t("sheetLanguage")}</strong>
                </div>
                <div
                  className="ku-segmented"
                  role="group"
                  aria-label={t("sheetLanguage")}
                >
                  {LANG_BUTTONS.map(({ code, label, title }) => (
                    <button
                      key={code}
                      type="button"
                      title={title}
                      aria-pressed={lang === code}
                      onClick={() => setLang(code)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )
          }
          footer={guideReplay}
          onClose={menu.closeAndRestoreFocus}
        >
          {filterPanel}
        </FilterSheet>
      )}

      {layout !== "expanded" && openPanel && !filterSheetOpen && (
        <MapMenuPanel
          layout={layout}
          panel={openPanel}
          title={openPanel === "filter" ? t("menuFilter") : undefined}
        >
          {openPanel === "search" && (
            <SearchControl
              {...searchProps}
              panelMode
              trailing={
                layout === "bar" ? (
                  <button
                    className="ku-icon-button ku-search-close"
                    type="button"
                    onClick={menu.closeAndRestoreFocus}
                    aria-label={t("searchClose")}
                    title={t("searchClose")}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                ) : undefined
              }
            />
          )}
          {openPanel === "filter" && (
            <>
              {filterPanel}
              {guideReplay}
            </>
          )}
          {openPanel === "favorites" && (
            <FavoritesList
              rows={favoriteList}
              onlyFavorites={favoritesOnly}
              onToggleOnlyFavorites={toggleOnlyFavorites}
              onSelectBuilding={handleBuildingPick}
              onSelectFacility={handleFacilityFavoriteSelect}
            />
          )}
          {openPanel === "browse" && (
            <MapBrowsePanel
              items={browseItems}
              empty={browseEmpty}
              outsideCount={outsideCount}
              onShowAll={handleShowAll}
              onSelect={moveAndOpenPopup}
              onClose={menu.closeAndRestoreFocus}
            />
          )}
        </MapMenuPanel>
      )}

      <div
        className="ku-attribution"
        data-hidden={
          isMobile &&
          ((openPanel !== null && !filterSheetOpen) ||
            Boolean(selectedBuilding))
        }
      >
        <a
          className="ku-attribution-logo"
          href="https://sustainability.korea.ac.kr/main/main.html"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            src="/kuis-logo.png"
            alt="고려대학교 지속가능원"
            width={510}
            height={84}
          />
        </a>
        <span className="ku-attribution-separator" aria-hidden="true" />
        <span>
          ©{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenStreetMap
          </a>{" "}
          · ©{" "}
          {tileMode === "street" ? (
            <a
              href="https://carto.com/attributions"
              target="_blank"
              rel="noopener noreferrer"
            >
              CARTO
            </a>
          ) : (
            <a
              href="https://www.esri.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              Esri
            </a>
          )}{" "}
          ·{" "}
          <a
            href="https://leafletjs.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Leaflet
          </a>
        </span>
      </div>

      <div
        className="ku-map-corner"
        data-panel-open={Boolean(selectedBuilding)}
        data-overlay-open={openPanel !== null && !filterSheetOpen}
        data-popup-open={popupOpen}
      >
        <SlopeLegend show={showSlope} />
        <div className="ku-map-actions">
          <div className="ku-map-zoom" role="group" aria-label={t("mapZoom")}>
            <button
              className="ku-map-action"
              type="button"
              onClick={() => changeZoom(1)}
              title={t("zoomIn")}
              aria-label={t("zoomIn")}
              aria-disabled={(viewport?.zoom ?? 0) >= MAX_ZOOM}
            >
              <Plus size={19} aria-hidden="true" />
            </button>
            <button
              className="ku-map-action"
              type="button"
              onClick={() => changeZoom(-1)}
              title={t("zoomOut")}
              aria-label={t("zoomOut")}
              aria-disabled={(viewport?.zoom ?? MAX_ZOOM) <= MIN_ZOOM}
            >
              <Minus size={19} aria-hidden="true" />
            </button>
          </div>
          <SlopeButton active={showSlope} onToggle={toggleSlope} />
          {/* 세로 좁은 화면은 열 위쪽 — 아래쪽은 경사도 범례와 높이가 겹친다(docs/specs/2026-10-28-font-scale-design.md 1.2) */}
          {isMobile && <FontScaleControl />}
          {isMobile ? (
            locateButton
          ) : (
            <>
              <div className="ku-map-group">
                {locateButton}
                <button
                  className="ku-map-action ku-map-action--labeled"
                  type="button"
                  onClick={() =>
                    setTileMode((mode) =>
                      mode === "street" ? "satellite" : "street",
                    )
                  }
                  title={
                    tileMode === "street"
                      ? t("tileToSatellite")
                      : t("tileToStreet")
                  }
                  aria-label={
                    tileMode === "street"
                      ? t("tileToSatellite")
                      : t("tileToStreet")
                  }
                >
                  {tileMode === "street" ? (
                    <Satellite size={19} aria-hidden="true" />
                  ) : (
                    <MapIcon size={19} aria-hidden="true" />
                  )}
                  <span className="ku-map-action-label">
                    {tileMode === "street"
                      ? t("tileSatellite")
                      : t("tileStreet")}
                  </span>
                </button>
                <button
                  className="ku-map-action ku-map-action--labeled"
                  type="button"
                  onClick={toggleLandmarks}
                  aria-pressed={showLandmarks}
                  title={t("landmarkToggle")}
                  aria-label={t("landmarkToggle")}
                >
                  <LANDMARK_CATEGORY_ICON size={19} aria-hidden="true" />
                  <span className="ku-map-action-label">
                    {t("landmarkToggle")}
                  </span>
                </button>
              </div>
              <div className="ku-map-group">
                {layout === "expanded" && (
                  <ThemeToggleButton
                    className="ku-map-action ku-map-action--labeled"
                    labelClassName="ku-map-action-label"
                    iconSize={19}
                  />
                )}
                <FontScaleControl />
              </div>
            </>
          )}
          <FeedbackButton
            ref={feedbackButtonRef}
            onOpen={() => openFeedback(null)}
          />
        </div>
      </div>

      {showLanguageButton && (
        <LanguageSwitcher
          lang={lang}
          setLang={setLang}
          panelOpen={Boolean(selectedBuilding)}
        />
      )}

      {/* 툴팁 — 데스크탑만 */}
      {!isMobile && tooltip.visible && (
        <div
          ref={tooltipRef}
          className="ku-map-tooltip"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {lang === "ko" ? tooltip.name : (tooltip.name_en ?? tooltip.name)}
        </div>
      )}

      {selectedBuilding && (
        <SidePanel
          key={`${selectedBuilding.id}-${sidePanelInstance}`}
          buildingId={selectedBuilding.id}
          // 역은 건물 표에 없어 고른 순간의 이름이 언어를 따라가지 않는다
          buildingName={
            stationName(selectedBuilding.id, lang) ?? selectedBuilding.name
          }
          onClose={handleClosePanel}
        />
      )}
      {guide.step && (
        <FirstVisitGuide
          step={guide.step}
          index={guide.index}
          total={guide.total}
          layout={layout}
          onShown={guide.reveal}
          onNext={guide.next}
          onClose={guide.end}
        />
      )}
      <FeedbackDialog
        {...feedback}
        restoreFallbackRef={feedbackButtonRef}
        onClose={() => setFeedback(({ target }) => ({ open: false, target }))}
      />
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
