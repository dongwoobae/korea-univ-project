"use client";

import { Star } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import type { Favorite } from "@/types/domain";
import { MENU_PANEL_ID } from "./mapMenu";

export interface FacilityFavorite {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
}

/** 여닫음은 부모가 정한다. 비어 있으면 초점을 받을 곳이 뿌리뿐이라 `tabIndex={-1}`(설계 5.4) */
export default function FavoritesList({
  favorites,
  facilities,
  onSelect,
  onSelectFacility,
}: {
  favorites: Favorite[];
  facilities: FacilityFavorite[];
  onSelect: (id: number, name: string) => void;
  onSelectFacility: (favorite: FacilityFavorite) => void;
}) {
  const { t } = useLanguage();
  const rows = [
    ...favorites.map((favorite) => ({
      key: `building-${favorite.id}`,
      name: favorite.name,
      select: () => onSelect(favorite.id, favorite.name),
    })),
    ...facilities.map((favorite) => ({
      key: `facility-${favorite.id}`,
      name: favorite.name,
      select: () => onSelectFacility(favorite),
    })),
  ];

  return (
    <div
      id={MENU_PANEL_ID.favorites}
      className="ku-favorites-list"
      role="dialog"
      aria-label={t("favorites")}
      tabIndex={-1}
    >
      <div className="ku-favorites-title">
        {t("favorites")}
        {rows.length > 0 ? ` (${rows.length})` : ""}
      </div>
      {rows.length === 0 ? (
        <div className="ku-favorites-empty">{t("noFavorites")}</div>
      ) : (
        rows.map(({ key, name, select }) => (
          <button
            className="ku-favorite-row"
            key={key}
            type="button"
            onClick={select}
          >
            <Star size={14} fill="currentColor" aria-hidden="true" />
            <span>{name}</span>
          </button>
        ))
      )}
    </div>
  );
}
