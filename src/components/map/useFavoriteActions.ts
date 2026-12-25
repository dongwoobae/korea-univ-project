"use client";

import { useLanguage } from "@/lib/LanguageContext";
import {
  hasSavedFavorites,
  toggleBuilding,
  toggleFacility,
  updateFavorites,
} from "@/lib/favorites";
import type { Favorite } from "@/types/domain";

function showToast(message: string) {
  window.dispatchEvent(
    new CustomEvent("showToast", { detail: { message, type: "info" } }),
  );
}

/** ☆를 누를 때 저장하고 알린다(docs/specs/2026-12-25-favorites-design.md 2장) */
export function useFavoriteActions() {
  const { t } = useLanguage();
  return {
    toggleFacility(id: string, building: Favorite | null) {
      const first = !hasSavedFavorites();
      updateFavorites((state) => toggleFacility(state, id, building));
      if (first) showToast(t("favoriteSavedMsg"));
    },
    /** `label`은 지금 언어의 건물 이름이다. 저장은 한국어 이름으로 한다 */
    toggleBuilding(
      building: Favorite,
      facilityIds: readonly string[],
      label: string,
    ) {
      const first = !hasSavedFavorites();
      let removed = 0;
      updateFavorites((state) => {
        const result = toggleBuilding(state, building, facilityIds);
        removed = result.removed;
        return result.state;
      });
      if (first) showToast(t("favoriteSavedMsg"));
      else if (removed > 0)
        showToast(
          t("favoriteRemovedWithFacilities")
            .replace("{name}", label)
            .replace("{n}", String(removed)),
        );
    },
  };
}
