import type { FacilityType, MapFacility } from "@/types/domain";
import {
  facilityPlaceLabel,
  facilityShortLabel,
  type LabeledType,
} from "./facilityDisplay";
import type { SourceStatus } from "./useMapData";

/** 시설 검색의 규칙. 설계: docs/specs/2026-12-27-search-empty-feedback-design.md 2장 */

/** 화면 이름과 DB 이름에 없지만 흔히 쓰는 말 */
const SYNONYMS: Record<string, string[]> = {
  elevator: ["엘레베이터", "엘베", "승강기", "lift"],
  parking: ["주차장", "주차구역", "停车场", "停车位"],
  restroom: ["toilet", "bathroom", "wc", "厕所", "洗手间"],
};

/** 이 지도의 어느 시설에나 맞아 종류를 가리지 않는 말. 있어도 그만이다 */
const FILLERS = [
  "장애인",
  "장애인용",
  "장애인전용",
  "전용",
  "휠체어",
  "accessible",
  "disabled",
  "wheelchair",
  "无障碍",
  "残疾人",
];
/** 그 종류 이름 뒤에 붙을 때만 뜻이 있는 말 */
const TAILS: Record<string, string[]> = {
  parking: ["구역", "자리", "공간", "lot", "space", "spot"],
};

const LATIN = /^[a-z]/;
const EDGE_PUNCTUATION = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;

const normalize = (text: string) => text.normalize("NFKC").toLowerCase();

const wordsOf = (text: string) =>
  normalize(text)
    .split(/\s+/)
    .map((word) => word.replace(EDGE_PUNCTUATION, ""))
    .filter(Boolean);

const LANGS = ["ko", "en", "zh"] as const;

/** 무엇인지 가리키는 말. "장애학생 휴게실"에서 "휴게실"이다 */
function nounsOf(type: LabeledType) {
  return [
    ...LANGS.map((lang) => facilityShortLabel(type, lang)),
    ...(SYNONYMS[type.code ?? ""] ?? []),
  ].flatMap(wordsOf);
}

/** 꾸미는 말까지 그 종류 이름의 모든 낱말 */
function typeWords(type: LabeledType) {
  return [
    ...nounsOf(type),
    ...[
      ...LANGS.map((lang) => facilityPlaceLabel(type, lang)),
      type.label ?? "",
      type.label_en ?? "",
      type.label_zh ?? "",
    ].flatMap(wordsOf),
  ];
}

/** 같은 낱말인지. 영어는 복수형도 같다 */
const isOneOf = (words: string[], token: string) =>
  words.includes(token) ||
  (LATIN.test(token) &&
    token.endsWith("s") &&
    words.includes(token.slice(0, -1)));

/** 한두 글자에 그 글자로 시작하는 종류 전부가 쏟아지지 않게 한다 */
function isTypeWord(token: string, words: string[]) {
  if (isOneOf(words, token)) return true;
  return (
    token.length >= (LATIN.test(token) ? 3 : 2) &&
    words.some((word) => word.startsWith(token))
  );
}

/** 종류 이름을 빼고 남는 도막들. 종류 이름이 없으면 null이다. "본관경사로"와 띄어쓰기가 없는 중국어를 나눈다 */
function withoutTypeWord(token: string, words: string[]) {
  if (isTypeWord(token, words)) return [];
  const [inside] = words
    .filter(
      (word) => word.length > 1 && !LATIN.test(word) && token.includes(word),
    )
    .sort((a, b) => b.length - a.length);
  if (!inside) return null;
  const at = token.indexOf(inside);
  return [token.slice(0, at), token.slice(at + inside.length)].filter(
    (part) => part && !isTypeWord(part, words) && !FILLERS.includes(part),
  );
}

/** 맞으면 종류 이름이 아닌 도막들, 아니면 null */
function matchFacility(tokens: string[], facility: MapFacility) {
  const type = facility.facility_types ?? {};
  const words = typeWords(type);
  const skipped = [...FILLERS, ...(TAILS[type.code ?? ""] ?? [])];
  // "지하 1층"을 "지하1층"으로 쳐도 찾게 띄어쓰기를 뺀 것도 넣는다
  const text = [
    facility.buildings?.name,
    facility.buildings?.name_en,
    facility.name,
    facility.name_en,
    facility.name_zh,
    facility.floor_info,
    facility.floor_info_en,
    facility.floor_info_zh,
  ]
    .flatMap((field) => {
      const spaced = normalize(field ?? "");
      return [spaced, spaced.replace(/\s+/g, "")];
    })
    .join("\n");
  let named = false;
  const rest: string[] = [];
  for (const token of tokens) {
    const parts = withoutTypeWord(token, words);
    if (parts?.every((part) => text.includes(part))) {
      named = true;
      rest.push(...parts);
    } else if (text.includes(token)) rest.push(token);
    else if (!isOneOf(skipped, token)) return null;
  }
  return named ? rest : null;
}

/** 건물명이 나머지 낱말과 같으면 0, 그 말로 시작하면 1, 아니면 2. 띄어쓰기는 보지 않는다. 층도 함께 쳤을 수 있어 낱말 하나씩도 본다 */
function placeRank(rest: string[], facility: MapFacility) {
  const wanted = [rest.join(""), ...rest];
  const { buildings } = facility;
  const names = (
    buildings
      ? [buildings.name, buildings.name_en]
      : [facility.name, facility.name_en, facility.name_zh]
  ).map((name) => normalize(name ?? "").replace(/\s+/g, ""));
  if (wanted.some((part) => names.includes(part))) return 0;
  return names.some((name) => wanted.some((part) => name.startsWith(part)))
    ? 1
    : 2;
}

const hasWord = (tokens: string[], words: string[]) =>
  tokens.some((token) => withoutTypeWord(token, words) !== null);

export function searchFacilities({
  query,
  facilities,
  types,
  distance,
}: {
  query: string;
  facilities: readonly MapFacility[];
  types: readonly LabeledType[];
  /** 같은 순위 안에서 작은 것이 앞이다 */
  distance: (facility: MapFacility) => number;
}): {
  /** 종류 이름의 낱말이 하나라도 있다 */
  typed: boolean;
  /** 검색어가 가리키는 종류. "장애학생지원센터"가 휴게실을 가리키지 않게 꾸미는 말은 보지 않는다 */
  codes: FacilityType["code"][];
  facilities: MapFacility[];
} {
  const tokens = wordsOf(query);
  const matched = facilities.flatMap((facility) => {
    const rest = matchFacility(tokens, facility);
    return rest
      ? [
          {
            facility,
            rank: rest.length > 0 ? placeRank(rest, facility) : 0,
            distance: distance(facility),
          },
        ]
      : [];
  });
  matched.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  return {
    typed: types.some((type) => hasWord(tokens, typeWords(type))),
    codes: types.flatMap((type) =>
      type.code && hasWord(tokens, nounsOf(type)) ? [type.code] : [],
    ),
    facilities: matched.map(({ facility }) => facility),
  };
}

export type FacilitySearchGap =
  { kind: "loading" } | { kind: "error" } | { kind: "missing"; code: string };

/** 종류 이름을 쳤는데 시설 줄이 없는 까닭. 종류는 있고 맞는 곳만 없으면 null이다 */
export function facilitySearchGap({
  typed,
  codes,
  status,
  registered,
}: {
  typed: boolean;
  codes: string[];
  status: SourceStatus;
  /** 받은 시설 전부 */
  registered: readonly MapFacility[];
}): FacilitySearchGap | null {
  if (status !== "ready") return typed ? { kind: status } : null;
  const known = registered.some(({ facility_types }) =>
    codes.includes(facility_types?.code ?? ""),
  );
  return known || codes.length === 0
    ? null
    : { kind: "missing", code: codes[0] };
}
