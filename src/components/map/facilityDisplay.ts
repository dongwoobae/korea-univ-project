import { translations, type LangCode } from "@/lib/translations";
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
  return (
    displayOf(type.code)?.place?.[lang] ??
    // DB의 종류를 받지 못했으면 짧은 이름이라도 쓴다
    (dbLabel(type, lang) || facilityShortLabel(type, lang))
  );
}

/** DB의 종류를 받기 전에도 검색어가 종류 이름인지 알아본다 */
export const KNOWN_TYPES: readonly LabeledType[] = Object.keys(DISPLAY).map(
  (code) => ({ code }),
);

/** 받침으로 "이"와 "가"를 고른다. 관리자가 종류를 더할 수 있어 한글로 끝나지 않을 수 있다 */
function withSubjectParticle(word: string) {
  const last = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(last >= 0 && last <= 0xd7a3 - 0xac00)) return `${word}이(가)`;
  return word + (last % 28 ? "이" : "가");
}

/** 지도에 한 곳도 없는 종류의 안내(docs/specs/2026-12-27-search-empty-feedback-design.md 1장).
 * 좌표 없이 등록된 곳이 있으면(`registered`) 없다고 하지 않는다 */
export function missingFacilityText(
  type: LabeledType,
  lang: LangCode,
  registered = false,
) {
  const label = facilityShortLabel(type, lang);
  // 영어는 문장 가운데라 소문자다. AED 같은 줄임말은 그대로 둔다
  const name =
    lang === "ko"
      ? withSubjectParticle(label)
      : lang === "en" && label !== label.toUpperCase()
        ? label.toLowerCase()
        : label;
  const words = translations[lang];
  return (registered ? words.unplacedFacility : words.missingFacility).replace(
    "{name}",
    name,
  );
}

interface PlaceNames {
  building: string | null | undefined;
  floor: string | null | undefined;
  name: string | null | undefined;
  placeLabel: string;
  dbTypeLabel: string;
}

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/** `part`의 낱말들이 이어서 나오는 첫 자리. 영어 대소문자는 가리지 않는다 */
function findWords(text: string[], part: string[]) {
  if (part.length === 0) return -1;
  return text.findIndex((_word, start) =>
    part.every(
      (word, index) =>
        text[start + index]?.toLowerCase() === word.toLowerCase(),
    ),
  );
}

/** `part`를 한 번 뺀다. 띄어쓰기로 나뉜 낱말만 빼고, `edge`를 주면 그 끝에 붙어 있어도 뺀다 */
function without(text: string, part: string, edge?: "start" | "end") {
  if (!part) return text;
  const same = (slice: string) => slice.toLowerCase() === part.toLowerCase();
  if (edge === "start" && same(text.slice(0, part.length)))
    return text.slice(part.length).trim();
  if (edge === "end" && same(text.slice(-part.length)))
    return text.slice(0, -part.length).trim();
  const words = wordsOf(text);
  const partWords = wordsOf(part);
  const at = findWords(words, partWords);
  if (at < 0) return text;
  words.splice(at, partWords.length);
  return words.join(" ");
}

/** 이름에서 건물·층·종류를 뺀 나머지. 잘못 빼면 찾아가는 데 필요한 말이 사라지므로 애매하면 둔다
 * (docs/specs/2026-12-27-facility-names-and-icons-design.md 1장) */
function ownWords(
  { building, floor, name, placeLabel, dbTypeLabel }: PlaceNames,
  lang: LangCode,
) {
  const own = name?.trim() ?? "";
  if (!own || findWords(wordsOf(building ?? ""), wordsOf(own)) >= 0) return "";
  // 중국어는 띄어쓰기가 없다. 아무 데서나 빼면 "电梯间"이 "间"이 된다
  const [start, end] =
    lang === "zh" ? (["start", "end"] as const) : [undefined, undefined];
  let rest = without(own, building?.trim() ?? "");
  rest = without(rest, floor?.trim() ?? "", start);
  rest = without(rest, placeLabel, end);
  return without(rest, dbTypeLabel, end);
}

/** 시설 하나의 제목·종류·자리와, 이름표와 즐겨찾기가 쓰는 이름(`tooltip`) */
export function facilityPlace(names: PlaceNames, lang: LangCode = "ko") {
  const { placeLabel, dbTypeLabel } = names;
  const [building, level, own] = [names.building, names.floor, names.name].map(
    (text) => text?.trim() || null,
  );
  const custom = own && own !== dbTypeLabel ? own : null;
  if (!building) {
    const title = custom ?? placeLabel;
    return {
      title,
      type: title === placeLabel ? "" : placeLabel,
      place: level ?? "",
      tooltip: level ?? "",
    };
  }
  return {
    title: building,
    type: placeLabel,
    place: [level, ownWords(names, lang)].filter(Boolean).join(" · "),
    // 층이 없으면 같은 건물의 시설을 가릴 말이 이름뿐이라 이름을 쓴다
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

function placeNames(facility: MapFacility, lang: LangCode): PlaceNames {
  const type = facility.facility_types ?? {};
  return {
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
  };
}

/** 지도 데이터의 시설 하나를 목록과 정보창과 이름표의 도막으로 */
export function localizedPlace(facility: MapFacility, lang: LangCode) {
  const names = placeNames(facility, lang);
  const place = facilityPlace(names, lang);
  // 번역은 한국어 이름에서 만든다. 한국어에 남는 말이 없으면 번역에 남은 말은 종류를 다르게 옮긴 것이다
  if (names.building && !ownWords(placeNames(facility, "ko"), "ko"))
    place.place = names.floor?.trim() ?? "";
  return place;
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
