import type { LangCode } from "@/lib/translations";
import type { FacilityType, Favorite, MapFacility } from "@/types/domain";

/** 시안의 짧은 이름. 여기 없는 종류는 DB 이름을 쓴다(docs/specs/2026-12-23-ux-mockup-match-design.md 2장) */
const DISPLAY: Record<
  string,
  {
    short: Record<LangCode, string>;
    /** 목록 제목과 이름표. 없으면 DB 이름이다 */
    place?: Record<LangCode, string>;
  }
> = {
  restroom: {
    short: { ko: "화장실", en: "Restroom", zh: "卫生间" },
    place: {
      ko: "장애인 화장실",
      en: "Accessible restroom",
      zh: "无障碍卫生间",
    },
  },
  elevator: {
    short: { ko: "엘리베이터", en: "Elevator", zh: "电梯" },
  },
  ramp: { short: { ko: "경사로", en: "Ramp", zh: "坡道" } },
  parking: {
    short: { ko: "주차", en: "Parking", zh: "停车" },
  },
  automatic_door: {
    short: { ko: "자동문", en: "Auto door", zh: "自动门" },
  },
  student_lounge: {
    short: { ko: "휴게실", en: "Lounge", zh: "休息室" },
  },
};

export type LabeledType = Partial<
  Pick<FacilityType, "code" | "label" | "label_en" | "label_zh">
>;

const displayOf = (code: string | null | undefined) =>
  code && Object.hasOwn(DISPLAY, code) ? DISPLAY[code] : undefined;

function dbLabel(type: LabeledType, lang: LangCode) {
  const translated =
    lang === "en" ? type.label_en : lang === "zh" ? type.label_zh : null;
  return translated ?? type.label ?? "";
}

export function facilityShortLabel(type: LabeledType, lang: LangCode) {
  return displayOf(type.code)?.short[lang] ?? dbLabel(type, lang);
}

export function facilityPlaceLabel(type: LabeledType, lang: LangCode) {
  return displayOf(type.code)?.place?.[lang] ?? dbLabel(type, lang);
}

/** 목록 줄과 이름표의 두 도막. 층이 없으면 같은 건물의 시설을 가릴 말이 이름뿐이라 이름을 쓴다 */
export function facilityPlace({
  building,
  floor,
  name,
  placeLabel,
  dbTypeLabel,
}: {
  building: string | null | undefined;
  floor: string | null | undefined;
  name: string | null | undefined;
  placeLabel: string;
  dbTypeLabel: string;
}) {
  const [place, level, own] = [building, floor, name].map(
    (text) => text?.trim() || null,
  );
  const custom = own && own !== dbTypeLabel ? own : null;
  if (!place)
    return {
      title: custom ?? placeLabel,
      detail: level ?? "",
      tooltip: level ?? "",
    };
  return {
    title: place,
    detail: level ?? custom ?? "",
    tooltip: level ? `${level} ${placeLabel}` : (custom ?? placeLabel),
  };
}

/** 번역이 없으면 한국어다 */
export function localizedValue(
  ko: string | null | undefined,
  en: string | null | undefined,
  zh: string | null | undefined,
  lang: LangCode,
) {
  return (lang === "en" ? en : lang === "zh" ? zh : ko) ?? ko;
}

/** 지도 데이터의 시설 하나를 목록과 이름표의 도막으로 */
export function localizedPlace(facility: MapFacility, lang: LangCode) {
  const type = facility.facility_types ?? {};
  return facilityPlace({
    building: localizedValue(
      facility.buildings?.name,
      facility.buildings?.name_en,
      undefined,
      lang,
    ),
    floor: localizedValue(
      facility.floor_info,
      facility.floor_info_en,
      facility.floor_info_zh,
      lang,
    ),
    name: localizedValue(
      facility.name,
      facility.name_en,
      facility.name_zh,
      lang,
    ),
    placeLabel: facilityPlaceLabel(type, lang),
    dbTypeLabel:
      localizedValue(type.label, type.label_en, type.label_zh, lang) ?? "",
  });
}

/** 즐겨찾기에 함께 담을 건물. 독립 시설이면 null. 저장하는 이름은 한국어다 */
export function facilityBuilding(
  facility: Pick<MapFacility, "building_id" | "buildings">,
): Favorite | null {
  const name = facility.buildings?.name;
  return facility.building_id !== null && name
    ? { id: facility.building_id, name }
    : null;
}
