export interface FacilityFormValues {
  facility_code: string;
  lat: string;
  lng: string;
}

export const FACILITY_TYPE_REQUIRED = "시설 유형을 선택해주세요";

/** 관리자가 시설을 저장하기 전 검증. 먼저 채워야 할 칸을 돌려준다. */
export function validateFacilityForm(
  form: FacilityFormValues,
): "type" | "location" | null {
  if (!form.facility_code) return "type";
  if (!form.lat || !form.lng) return "location";
  return null;
}
