import { facilityNeedsTranslation } from "@/lib/facilityTranslationState";

export type FacilityBadge = "missing" | "unplaced" | "translation_needed";

type FacilityBadgeSource = {
  is_installed: boolean | null;
  lat: number | null;
  lng: number | null;
} & Parameters<typeof facilityNeedsTranslation>[0];

export function getFacilityBadges(
  facility: FacilityBadgeSource,
): FacilityBadge[] {
  const badges: FacilityBadge[] = [];
  if (facility.is_installed !== true) badges.push("missing");
  if (facility.lat === null || facility.lng === null) badges.push("unplaced");
  if (facilityNeedsTranslation(facility)) badges.push("translation_needed");
  return badges;
}
