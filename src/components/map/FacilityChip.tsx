"use client";

import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { facilityDarkColor, facilityStyleOf } from "@/lib/facilityStyleCatalog";
import type { FacilityType } from "@/types/domain";
import { facilityShortLabel } from "./facilityDisplay";
import { FacilityTypeIcon } from "./iconography";

/** 시설 종류 켜기. 상단 줄(pill)과 필터(tile)가 같이 쓴다(docs/specs/2026-12-23-ux-mockup-match-design.md 2장).
 * 색은 지도 마커와 같은 DB 값이다(docs/specs/2026-12-24-ux-remaining-design.md 1장) */
export function FacilityChip({
  type,
  variant,
  active,
  onToggle,
}: {
  type: FacilityType;
  variant: "pill" | "tile";
  active: boolean;
  onToggle: () => void;
}) {
  const { lang } = useLanguage();
  const { color } = facilityStyleOf([type], type.code);
  return (
    <button
      className={`ku-facility-${variant}`}
      type="button"
      data-code={type.code}
      aria-pressed={active}
      onClick={onToggle}
      style={
        {
          "--ku-type-color": color,
          "--ku-type-color-dark": facilityDarkColor(color),
        } as CSSProperties
      }
    >
      <FacilityTypeIcon code={type.code} size={variant === "pill" ? 15 : 20} />
      <span>{facilityShortLabel(type, lang)}</span>
      {active && (
        <span className="ku-type-check" aria-hidden="true">
          <Check size={10} strokeWidth={4} />
        </span>
      )}
    </button>
  );
}
