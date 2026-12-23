"use client";

import { useLanguage } from "@/lib/LanguageContext";
import type { FacilityType } from "@/types/domain";
import { facilityShortLabel } from "./facilityDisplay";
import { FacilityTypeIcon } from "./iconography";

/** 시설 종류 켜기. 상단 줄(pill)과 필터(tile)가 같이 쓴다(docs/specs/2026-12-23-ux-mockup-match-design.md 2장) */
export function FacilityChip({
  type,
  variant,
  active,
  onToggle,
}: {
  type: Pick<FacilityType, "code" | "label" | "label_en" | "label_zh">;
  variant: "pill" | "tile";
  active: boolean;
  onToggle: () => void;
}) {
  const { lang } = useLanguage();
  return (
    <button
      className={`ku-facility-${variant}`}
      type="button"
      aria-pressed={active}
      onClick={onToggle}
    >
      <FacilityTypeIcon code={type.code} size={variant === "pill" ? 15 : 20} />
      <span>{facilityShortLabel(type, lang)}</span>
    </button>
  );
}
