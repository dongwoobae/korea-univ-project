"use client";

import { Star, X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import type { MenuLayout } from "./mapMenu";

/** 즐겨찾기만 보는 동안 시설 줄 자리에 선다. 시설 줄은 좁은 웹에서 숨고 종류를 받지 못하면 없어 따로 둔다
 * (docs/specs/2026-12-25-favorites-design.md 4.2) */
export default function FavoritesOnlyBar({
  layout,
  panelOpen,
  detailOpen,
  hidden,
  onExit,
}: {
  layout: MenuLayout;
  panelOpen: boolean;
  detailOpen: boolean;
  hidden: boolean;
  onExit: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div
      className="ku-quick-bar"
      data-layout={layout}
      data-menu-panel-open={panelOpen}
      data-detail-open={detailOpen}
      data-hidden={hidden}
    >
      <div className="ku-favorites-only">
        <Star size={15} fill="currentColor" aria-hidden="true" />
        <span role="status">{t("favoritesOnlyStatus")}</span>
        <button
          type="button"
          onClick={onExit}
          aria-label={t("favoritesOnlyExit")}
          title={t("favoritesOnlyExit")}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
