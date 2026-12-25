"use client";

import { Star } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { useFavorites } from "@/lib/favorites";
import type { Favorite } from "@/types/domain";
import { useFavoriteActions } from "./useFavoriteActions";

/** 시설 하나를 담는 ☆. 저장소를 스스로 구독해 정보창 전체가 다시 그려지지 않는다. 다시 그려지면 Leaflet이 지도를 정보창 자리로
 * 옮긴다(docs/specs/2026-12-25-favorites-design.md 5장) */
export default function FacilityStar({
  id,
  building,
  name,
  size = 18,
}: {
  id: string;
  /** 독립 시설이면 null */
  building: Favorite | null;
  name: string;
  size?: number;
}) {
  const { t } = useLanguage();
  const active = useFavorites().facilityIds.includes(id);
  const { toggleFacility } = useFavoriteActions();
  return (
    <button
      className="ku-facility-star"
      type="button"
      aria-pressed={active}
      aria-label={`${name} ${t("favorites")}`}
      onClick={() => toggleFacility(id, building)}
    >
      <Star
        size={size}
        fill={active ? "currentColor" : "none"}
        aria-hidden="true"
      />
    </button>
  );
}
