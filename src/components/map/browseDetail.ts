/** 목록 둘째 줄. 한 줄로 잘리므로 어디인지 알리는 건물과 층을 앞에 둔다(docs/specs/2026-12-22-ux-improvements-design.md 5.2) */
export function browseDetail({
  name,
  building,
  floor,
  type,
}: {
  name: string;
  building: string | null | undefined;
  floor: string | null | undefined;
  type: string;
}) {
  return [building, floor, type === name ? null : type]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" · ");
}
