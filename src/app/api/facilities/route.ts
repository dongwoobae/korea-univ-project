import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

export const revalidate = 3600;

export async function GET() {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("building_facilities")
    .select(
      "*, facility_types(code, label, label_en, label_zh), buildings(name, name_en, is_deleted)",
    )
    .eq("is_installed", true);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  // 소프트 삭제된 건물은 지도에서 빠지므로 그 건물의 시설 마커도 뺀다. 건물이 없는 독립 시설은 남긴다.
  // is_deleted가 null인 건물도 살아 있다.
  // 좌표가 없는 시설은 지도에 핀이 없지만 검색에서 그 건물로 간다. 건물도 없으면 갈 곳이 없다.
  return Response.json(
    (data ?? []).filter(
      (row) =>
        row.buildings?.is_deleted !== true &&
        (row.buildings || (row.lat !== null && row.lng !== null)),
    ),
  );
}
