"use client";

import type { CSSProperties, ReactNode } from "react";
import { useLanguage } from "@/lib/LanguageContext";
import { facilityStyleOf } from "@/lib/facilityStyleCatalog";
import type { FacilityType } from "@/types/domain";
import { FacilityTypeIcon } from "./iconography";

export function Chip({
  active,
  color,
  onClick,
  className = "",
  ariaLabel,
  children,
}: {
  active: boolean;
  color: string;
  onClick: () => void;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  return (
    <button
      className={`ku-chip ${className}`.trim()}
      type="button"
      data-active={active}
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
      style={{ "--chip-color": color } as CSSProperties}
    >
      {children}
    </button>
  );
}

/** 시설 종류 켜기. 상단 줄과 필터가 같이 쓴다(docs/specs/2026-12-22-ux-improvements-design.md 1장) */
export function FacilityChip({
  type,
  active,
  onToggle,
}: {
  type: Pick<
    FacilityType,
    "code" | "label" | "label_en" | "label_zh" | "icon" | "color"
  >;
  active: boolean;
  onToggle: () => void;
}) {
  const { lang } = useLanguage();
  const label =
    (lang === "en" ? type.label_en : lang === "zh" ? type.label_zh : null) ??
    type.label;
  return (
    <Chip
      className="ku-chip--facility"
      active={active}
      color={facilityStyleOf([type], type.code).color}
      onClick={onToggle}
    >
      <FacilityTypeIcon code={type.code} size={15} />
      <span className="ku-chip-label">{label}</span>
    </Chip>
  );
}
