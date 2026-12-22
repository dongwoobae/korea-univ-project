/** 이름에 이미 든 말인지. "11층 화장실"에 "1층"이, "Floor 11"에 "Floor 1"이 들었다고 보지 않는다 */
function mentions(name: string, part: string) {
  const at = name.toLowerCase().indexOf(part.toLowerCase());
  const digit = (text: string | undefined) => /\d/.test(text ?? "");
  return (
    at >= 0 &&
    !(digit(part[0]) && digit(name[at - 1])) &&
    !(digit(part.at(-1)) && digit(name[at + part.length]))
  );
}

/** 시설 마커의 이름. 종류 이름만으로는 어디인지 알 수 없어 건물과 층을 붙인다(docs/specs/2026-12-22-ux-improvements-design.md 7장) */
export function facilityMarkerName({
  name,
  building,
  floor,
}: {
  name: string;
  building: string | null | undefined;
  floor: string | null | undefined;
}) {
  const place = (part: string | null | undefined) => {
    const text = part?.trim();
    return text && !mentions(name, text) ? text : null;
  };
  return [place(building), name, place(floor)].filter(Boolean).join(" · ");
}
