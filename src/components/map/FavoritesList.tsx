"use client";

import { CornerDownRight, Star } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import type { Favorite } from "@/types/domain";
import type { FavoriteFacility, FavoriteRow } from "./favoriteRows";
import { MENU_PANEL_ID } from "./mapMenu";

/** 여닫음은 부모가 정한다. 비어 있으면 초점을 받을 곳이 뿌리뿐이라 `tabIndex={-1}`(설계 5.4) */
export default function FavoritesList({
  rows,
  onlyFavorites,
  onToggleOnlyFavorites,
  onSelectBuilding,
  onSelectFacility,
}: {
  rows: FavoriteRow[];
  /** 지도에 담은 것만 보는 중인지 */
  onlyFavorites: boolean;
  onToggleOnlyFavorites: () => void;
  onSelectBuilding: (building: Favorite) => void;
  onSelectFacility: (favorite: FavoriteFacility) => void;
}) {
  const { t } = useLanguage();
  return (
    <div
      id={MENU_PANEL_ID.favorites}
      className="ku-favorites-list"
      role="dialog"
      aria-label={t("favorites")}
      tabIndex={-1}
    >
      <div className="ku-favorites-title">
        <span>
          {t("favorites")}
          {rows.length > 0 ? ` (${rows.length})` : ""}
        </span>
        {rows.length > 0 && (
          <button
            type="button"
            aria-pressed={onlyFavorites}
            onClick={onToggleOnlyFavorites}
          >
            {t("favoritesOnly")}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="ku-favorites-empty">{t("noFavorites")}</div>
      ) : (
        <ul>
          {rows.map((row) =>
            row.kind === "building" ? (
              <li key={`building-${row.building.id}`}>
                <button
                  className="ku-favorite-row"
                  type="button"
                  onClick={() => onSelectBuilding(row.building)}
                >
                  <Star size={14} fill="currentColor" aria-hidden="true" />
                  <span>{row.name}</span>
                </button>
                {row.facilities.length > 0 && (
                  <ul>
                    {row.facilities.map((facility) => (
                      <li key={facility.id}>
                        <button
                          className="ku-favorite-row ku-favorite-row--inside"
                          type="button"
                          onClick={() => onSelectFacility(facility)}
                        >
                          <CornerDownRight size={14} aria-hidden="true" />
                          <span>{facility.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ) : (
              <li key={`facility-${row.facility.id}`}>
                <button
                  className="ku-favorite-row"
                  type="button"
                  onClick={() => onSelectFacility(row.facility)}
                >
                  <Star size={14} fill="currentColor" aria-hidden="true" />
                  <span>{row.facility.name}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
