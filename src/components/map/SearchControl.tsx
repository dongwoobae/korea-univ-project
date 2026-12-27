"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Mic, Search, Star, X } from "lucide-react";
import type { FeatureCollection } from "geojson";
import type {
  BuildingFeature,
  BuildingFeatureProperties,
  FacilityType,
  Favorite,
  Landmark,
  MapFacility,
} from "@/types/domain";
import type { LangCode } from "@/lib/translations";
import { useLanguage } from "@/lib/LanguageContext";
import { campusColor, satelliteCampusColor } from "@/lib/theme";
import { useColorMode } from "@/lib/useColorMode";
import {
  KNOWN_TYPES,
  localizedPlace,
  missingFacilityText,
  type LabeledType,
} from "./facilityDisplay";
import { facilitySearchGap, searchFacilities } from "./facilitySearch";
import { FacilityTypeBadge, LandmarkEmoji } from "./iconography";
import { EmptyNotice } from "./MapBrowseList";
import { MENU_PANEL_ID } from "./mapMenu";
import type { SourceStatus } from "./useMapData";

const VOICE_LANG_MAP = { ko: "ko-KR", en: "en-US", zh: "zh-CN" };

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: (ev: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  start(): void;
  stop(): void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type SearchResult =
  | {
      kind: "building";
      feature: BuildingFeature;
      name: string;
      campus: string;
      id: number;
    }
  | { kind: "landmark"; landmark: Landmark; name: string }
  | { kind: "facility"; facility: MapFacility; name: string; detail: string };

/** 건물과 명소만 여기서 자른다. 시설은 밀어서 모두 본다
 * (docs/specs/2026-12-27-search-empty-feedback-design.md 2장) */
const MAX_PLACES = 8;

function resultKey(result: SearchResult) {
  switch (result.kind) {
    case "building":
      return `b-${result.id}`;
    case "landmark":
      return `l-${result.landmark.id}`;
    case "facility":
      return `f-${result.facility.id}`;
  }
}

function localizedName(properties: BuildingFeatureProperties, lang: LangCode) {
  if (lang === "ko") return properties.name;
  if (lang === "zh")
    return properties.name_zh || properties.name_en || properties.name;
  return properties.name_en || properties.name;
}

function localizedLandmarkName(landmark: Landmark, lang: LangCode) {
  if (lang === "en") return landmark.name_en ?? landmark.name;
  if (lang === "zh") return landmark.name_zh ?? landmark.name;
  return landmark.name;
}

// 세 언어 이름 필드에 대한 리터럴 부분일치 — 음차/로마자 변환 없음.
function matchInfo(fields: (string | null | undefined)[], query: string) {
  let match = false;
  let starts = false;
  for (const field of fields) {
    if (!field) continue;
    const lower = field.toLocaleLowerCase();
    if (lower.includes(query)) {
      match = true;
      if (lower.startsWith(query)) starts = true;
    }
  }
  return { match, rank: starts ? 0 : 1 };
}

/**
 * 검색창과 결과. 지도 이동은 고른 쪽(`Map`)이 한다 — 메뉴는 Leaflet 컨테이너 밖에 있다
 * (설계: docs/specs/2026-10-27-map-menu-design.md 5.3).
 */
export default function SearchControl({
  geoData,
  landmarks,
  facilities,
  facilityTypes,
  facilityStatus,
  distance,
  favorites,
  query,
  onQueryChange,
  onSelectBuilding,
  onSelectLandmark,
  onSelectFacility,
  onRetryFacilities,
  onRequestType,
  onActivate,
  panelMode = false,
  homePanel = false,
  inputRef,
  trailing,
}: {
  geoData: FeatureCollection | null;
  landmarks: Landmark[] | null;
  /** 좌표가 없는 시설까지 */
  facilities: MapFacility[];
  facilityTypes: FacilityType[];
  facilityStatus: SourceStatus;
  /** 같은 이름의 시설은 가까운 것이 앞이다 */
  distance: (facility: MapFacility) => number;
  favorites: Favorite[];
  query: string;
  onQueryChange: (query: string) => void;
  onSelectBuilding: (feature: BuildingFeature, label: string) => void;
  onSelectLandmark: (landmark: Landmark, label: string) => void;
  onSelectFacility: (facility: MapFacility) => void;
  onRetryFacilities: () => void;
  /** 한 곳도 없는 종류의 등록을 요청하는 창을 연다 */
  onRequestType: (type: LabeledType) => void;
  onActivate?: () => void;
  /** 접힌 줄·모바일의 검색 패널. Esc는 결과만이 아니라 패널을 닫는다(설계 4.2) */
  panelMode?: boolean;
  /** 펼친 웹 패널. 시안대로 음성 검색이 없다 */
  homePanel?: boolean;
  inputRef?: (element: HTMLInputElement | null) => void;
  trailing?: ReactNode;
}) {
  const { lang, t } = useLanguage();
  const listboxId = useId();
  // 다크 바탕에서는 지도 폴리곤과 같은 밝은 팔레트를 쓴다 — 기본 팔레트는 대비가 모자란다(docs/specs/2026-10-28-dark-mode-design.md 3.3)
  const campusPalette =
    useColorMode() === "dark" ? satelliteCampusColor : campusColor;
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const ownInputRef = useRef<HTMLInputElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  function setInput(element: HTMLInputElement | null) {
    ownInputRef.current = element;
    inputRef?.(element);
  }

  // 패널이 닫혀 사라질 때 늦게 오는 흐림 타이머·음성 결과가 닫힌 패널에 닿지 않게 한다
  useEffect(
    () => () => {
      if (blurTimerRef.current !== null)
        window.clearTimeout(blurTimerRef.current);
      recognitionRef.current?.abort?.();
    },
    [],
  );

  const optionId = useCallback(
    (index: number) => `${listboxId}-opt-${index}`,
    [listboxId],
  );

  const matchedPlaces = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const normalizedQuery = trimmed.toLocaleLowerCase();
    const buildingMatches: { rank: number; result: SearchResult }[] = [];
    if (geoData) {
      for (const feature of geoData.features as BuildingFeature[]) {
        const properties =
          feature.properties ?? ({} as BuildingFeatureProperties);
        const info = matchInfo(
          [properties.name, properties.name_en, properties.name_zh],
          normalizedQuery,
        );
        if (info.match) {
          buildingMatches.push({
            rank: info.rank,
            result: {
              kind: "building",
              feature,
              name: localizedName(properties, lang),
              campus: properties.campus ?? "",
              id: properties.id,
            },
          });
        }
      }
    }

    const landmarkMatches: { rank: number; result: SearchResult }[] = [];
    for (const landmark of landmarks ?? []) {
      const info = matchInfo(
        [landmark.name, landmark.name_en, landmark.name_zh],
        normalizedQuery,
      );
      if (info.match) {
        landmarkMatches.push({
          rank: info.rank,
          result: {
            kind: "landmark",
            landmark,
            name: localizedLandmarkName(landmark, lang),
          },
        });
      }
    }

    // 건물 먼저, 명소 뒤. 각 그룹 내에서 startsWith(rank 0)가 부분일치(rank 1)보다 앞.
    // Array.sort는 안정 정렬이라 동순위는 위 삽입 순서를 유지한다.
    const combined = [...buildingMatches, ...landmarkMatches];
    combined.sort((a, b) => a.rank - b.rank);
    return combined.map((entry) => entry.result);
  }, [query, geoData, lang, landmarks]);

  const types = facilityTypes.length > 0 ? facilityTypes : KNOWN_TYPES;
  const found = useMemo(
    () => searchFacilities({ query, facilities, types, distance }),
    [query, facilities, types, distance],
  );
  const results: SearchResult[] = [
    ...matchedPlaces.slice(0, MAX_PLACES),
    ...found.facilities.map((facility) => {
      const { title, type, place } = localizedPlace(facility, lang);
      return {
        kind: "facility" as const,
        facility,
        name: title,
        // 고르면 핀이 아니라 건물 상세가 열린다
        detail: [type, place, facility.lat === null && t("noLocation")]
          .filter(Boolean)
          .join(" · "),
      };
    }),
  ];

  const hasQuery = query.trim().length > 0;
  const listOpen = open && hasQuery;
  const showListbox = listOpen && results.length > 0;
  const gap =
    listOpen && found.facilities.length === 0
      ? facilitySearchGap({
          ...found,
          status: facilityStatus,
          registered: facilities,
        })
      : null;
  const showNoResults = listOpen && results.length === 0 && !gap;

  const missingType =
    gap?.kind === "missing"
      ? (types.find(({ code }) => code === gap.code) ?? { code: gap.code })
      : null;

  // 누른 버튼은 까닭과 함께 사라질 수 있다. 초점을 입력창에 두어 목록이 닫히지 않게 한다
  function retryFacilities() {
    ownInputRef.current?.focus();
    onRetryFacilities();
  }

  function requestMissingType() {
    ownInputRef.current?.focus();
    if (missingType) onRequestType(missingType);
  }

  let gapText: string | null = null;
  if (missingType) gapText = missingFacilityText(missingType, lang);
  else if (gap)
    gapText = t(gap.kind === "error" ? "errFacilities" : "mapBrowseLoading");

  // 활성 옵션을 뷰포트 안으로 스크롤
  useEffect(() => {
    if (activeIndex < 0 || !listRef.current) return;
    const option = listRef.current.querySelector<HTMLElement>(
      `#${CSS.escape(optionId(activeIndex))}`,
    );
    option?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, optionId]);

  function closeList() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleSelect(result: SearchResult) {
    closeList();
    if (result.kind === "building")
      onSelectBuilding(result.feature, result.name);
    else if (result.kind === "landmark")
      onSelectLandmark(result.landmark, result.name);
    else onSelectFacility(result.facility);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const len = results.length;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!listOpen) {
          setOpen(true);
        } else {
          setActiveIndex((index) => Math.min(index + 1, len - 1));
        }
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
        break;
      case "Home":
        if (listOpen) {
          event.preventDefault();
          setActiveIndex(0);
        }
        break;
      case "End":
        if (listOpen) {
          event.preventDefault();
          setActiveIndex(len - 1);
        }
        break;
      case "Enter":
        event.preventDefault();
        if (activeIndex >= 0 && activeIndex < len)
          handleSelect(results[activeIndex]);
        else if (len > 0) handleSelect(results[0]);
        break;
      default:
        break;
    }
  }

  function handleEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || !listOpen || panelMode) return;
    event.preventDefault();
    ownInputRef.current?.focus();
    closeList();
  }

  // 목록 아래 버튼까지 키보드로 갈 수 있게, 초점이 이 상자를 떠날 때 닫는다
  function handleFocus() {
    if (blurTimerRef.current === null) return;
    window.clearTimeout(blurTimerRef.current);
    blurTimerRef.current = null;
  }

  function handleBlur({ currentTarget, relatedTarget }: React.FocusEvent) {
    if (currentTarget.contains(relatedTarget)) return;
    blurTimerRef.current = window.setTimeout(() => {
      blurTimerRef.current = null;
      closeList();
    }, 150);
  }

  function handleClear() {
    onQueryChange("");
    setActiveIndex(-1);
    setOpen(false);
    ownInputRef.current?.focus();
  }

  function notifyVoice(messageKey: string) {
    window.dispatchEvent(
      new CustomEvent("showToast", {
        detail: { message: t(messageKey), type: "error" },
      }),
    );
  }

  function handleVoiceSearch() {
    const speechWindow = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecognition =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      notifyVoice("voiceNotSupported");
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = VOICE_LANG_MAP[lang] ?? "ko-KR";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (event) => {
      setIsListening(false);
      const code = event?.error;
      // 사용자가 직접 중지(stop)한 경우는 오류가 아니므로 안내하지 않는다.
      if (code === "aborted") return;
      if (code === "not-allowed" || code === "service-not-allowed") {
        notifyVoice("voicePermissionDenied");
      } else if (code === "network") {
        notifyVoice("voiceNetworkError");
      } else {
        // no-speech 및 기타 인식 실패
        notifyVoice("voiceNoSpeech");
      }
    };
    recognition.onresult = (result) => {
      onQueryChange(result.results[0][0].transcript);
      setActiveIndex(-1);
      setOpen(true);
      onActivate?.();
    };
    recognitionRef.current = recognition;
    recognition.start();
  }

  const favoriteIds = new Set(favorites.map((favorite) => favorite.id));

  return (
    <div
      id={MENU_PANEL_ID.search}
      className="ku-search-control"
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleEscape}
    >
      <div className="ku-search-row">
        <div className="ku-search-field">
          <span className="ku-search-icon">
            <Search size={16} aria-hidden="true" />
          </span>
          <input
            ref={setInput}
            className="ku-search-input"
            type="search"
            role="combobox"
            aria-expanded={showListbox}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value);
              setActiveIndex(-1);
              setOpen(true);
              onActivate?.();
            }}
            onFocus={() => {
              setOpen(true);
              onActivate?.();
            }}
            // 펼친 웹 패널은 건물을 골라도 초점이 여기 남는다. 다시 누르면 결과를 다시 편다
            onClick={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
          />
          {hasQuery && (
            <button
              className="ku-search-clear"
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleClear}
              aria-label={t("searchClear")}
              title={t("searchClear")}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
          {!homePanel && (
            <button
              className="ku-voice-button"
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleVoiceSearch}
              aria-label={t("voiceSearch")}
              title={t("voiceSearch")}
              data-listening={isListening}
            >
              <Mic size={17} aria-hidden="true" />
            </button>
          )}
          <span className="ku-visually-hidden" role="status" aria-live="polite">
            {isListening ? t("voiceListening") : ""}
          </span>
        </div>
        {trailing}
      </div>

      {(showListbox || gapText) && (
        <div className="ku-search-drop">
          {showListbox && (
            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              className="ku-search-results"
              aria-label={t("searchResultsLabel")}
            >
              {results.map((result, index) => {
                const active = index === activeIndex;
                return (
                  <li
                    key={resultKey(result)}
                    id={optionId(index)}
                    role="option"
                    aria-selected={active}
                    className="ku-search-result"
                    data-active={active}
                    data-kind={result.kind}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleSelect(result)}
                  >
                    {result.kind === "landmark" && (
                      <span className="ku-search-result-icon">
                        <LandmarkEmoji icon={result.landmark.icon} size={15} />
                      </span>
                    )}
                    {result.kind === "facility" ? (
                      <>
                        <FacilityTypeBadge
                          className="ku-map-browse-icon ku-map-browse-icon--facility"
                          code={result.facility.facility_types?.code}
                          size={16}
                        />
                        <span className="ku-map-browse-copy">
                          <strong>{result.name}</strong>
                          <span>{result.detail}</span>
                        </span>
                      </>
                    ) : (
                      <span className="ku-search-result-name">
                        {result.name}
                      </span>
                    )}
                    {result.kind === "building" && result.campus && (
                      <span
                        className="ku-search-result-campus"
                        style={
                          {
                            "--campus-color": campusPalette[result.campus],
                          } as React.CSSProperties
                        }
                      >
                        {result.campus}
                      </span>
                    )}
                    {result.kind === "landmark" && (
                      <span className="ku-search-result-tag">
                        {t("landmarkToggle")}
                      </span>
                    )}
                    {result.kind === "building" &&
                      favoriteIds.has(result.id) && (
                        <span className="ku-search-result-star">
                          <Star
                            size={13}
                            fill="currentColor"
                            aria-hidden="true"
                          />
                          <span className="ku-visually-hidden">
                            {t("favorites")}
                          </span>
                        </span>
                      )}
                  </li>
                );
              })}
            </ul>
          )}
          {gapText && (
            <div
              className="ku-search-gap"
              // 누르는 사이 입력창이 초점을 잃으면 목록이 먼저 닫힌다
              onMouseDown={(event) => event.preventDefault()}
            >
              <EmptyNotice
                text={gapText}
                onRetry={gap?.kind === "error" ? retryFacilities : undefined}
                onRequest={missingType ? requestMissingType : undefined}
              />
            </div>
          )}
        </div>
      )}

      {showListbox && matchedPlaces.length > MAX_PLACES && (
        <div className="ku-search-note">{t("searchMany")}</div>
      )}

      {showNoResults && (
        <div className="ku-search-empty" role="status">
          {t("searchNoResults")}
        </div>
      )}

      <div className="ku-search-count" role="status" aria-live="polite">
        {showListbox ? `${results.length}${t("searchCountUnit")}` : ""}
      </div>
    </div>
  );
}
