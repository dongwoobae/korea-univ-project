"use client";

import { useRef } from "react";
import { List, X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { FacilityTypeIcon, LandmarkEmoji } from "./iconography";
import { MENU_PANEL_ID } from "./mapMenu";

export interface MapBrowseItem {
  key: string;
  kind: "facility" | "landmark";
  /** facility 전용. landmark는 icon을 쓴다. */
  code: string | null;
  /** landmark 전용. facility는 code로 아이콘을 고른다. */
  icon: string | null;
  name: string;
  detail: string;
  lat: number;
  lng: number;
}

/** 빈 까닭과 다시 시도. 다시 시도를 누르면 버튼이 사라지므로 초점을 글로 옮긴다 */
export function EmptyNotice({
  text,
  onRetry,
}: {
  text: string;
  onRetry?: () => void;
}) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={ref} className="ku-map-browse-empty" role="status" tabIndex={-1}>
      <p>{text}</p>
      {onRetry && (
        <button
          className="ku-button"
          type="button"
          onClick={() => {
            ref.current?.focus();
            onRetry();
          }}
        >
          {t("errRetry")}
        </button>
      )}
    </div>
  );
}

interface MapBrowsePanelProps {
  items: MapBrowseItem[];
  /** 목록이 비었을 때의 글. 까닭은 `Map`이 정한다(docs/specs/2026-12-22-ux-improvements-design.md 3장) */
  empty: { text: string; onRetry?: () => void };
  /** 켠 것 가운데 지금 화면 밖에 있는 수 */
  outsideCount: number;
  onShowAll: () => void;
  onSelect: (item: MapBrowseItem) => void;
  onClose: () => void;
}

/** 목록 패널 내용. 펼친 모습(왼쪽 아래 버튼 위)과 메뉴 패널이 같이 쓴다 */
export function MapBrowsePanel({
  items,
  empty,
  outsideCount,
  onShowAll,
  onSelect,
  onClose,
}: MapBrowsePanelProps) {
  const { t } = useLanguage();

  return (
    <section
      className="ku-map-browse-panel"
      id={MENU_PANEL_ID.browse}
      aria-labelledby="map-browse-title"
    >
      <div className="ku-map-browse-heading">
        <div>
          <h2 id="map-browse-title">{t("mapBrowseTitle")}</h2>
          <p>{t("mapBrowseDescription")}</p>
        </div>
        <button
          type="button"
          aria-label={t("closeMapBrowse")}
          onClick={onClose}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyNotice {...empty} />
      ) : (
        <ul className="ku-map-browse-list">
          {items.map((item) => (
            <li key={item.key}>
              <button type="button" onClick={() => onSelect(item)}>
                <span className="ku-map-browse-icon">
                  {item.kind === "landmark" ? (
                    <LandmarkEmoji icon={item.icon} size={16} />
                  ) : (
                    <FacilityTypeIcon code={item.code} size={16} />
                  )}
                </span>
                <span className="ku-map-browse-copy">
                  <strong>{item.name}</strong>
                  <span>{item.detail}</span>
                </span>
                <span className="ku-map-browse-move">{t("showOnMap")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {outsideCount > 0 && (
        <button
          className="ku-map-browse-outside"
          type="button"
          onClick={onShowAll}
        >
          {t("mapBrowseOutside").replace("{n}", String(outsideCount))}
        </button>
      )}
    </section>
  );
}

/** 펼친 모습의 왼쪽 아래 "현재 지도 목록". 접힌 줄·모바일에는 없다(멘토링 설계 6.2·6.3) */
export default function MapBrowseList({
  items,
  empty,
  outsideCount,
  onShowAll,
  open,
  onToggle,
  onClose,
  onSelect,
  isFront,
  onActivate,
  triggerRef,
}: MapBrowsePanelProps & {
  open: boolean;
  onToggle: () => void;
  isFront: boolean;
  onActivate: () => void;
  triggerRef: (element: HTMLElement | null) => void;
}) {
  const { t } = useLanguage();

  return (
    <div
      className="ku-map-browse"
      data-open={open}
      data-front={isFront}
      onPointerDownCapture={onActivate}
      onFocusCapture={onActivate}
    >
      <button
        ref={triggerRef}
        className="ku-map-browse-trigger"
        type="button"
        aria-expanded={open}
        aria-controls={MENU_PANEL_ID.browse}
        onClick={() => {
          onActivate();
          onToggle();
        }}
      >
        <List size={16} aria-hidden="true" />
        <span>{t("mapBrowse")}</span>
        {items.length > 0 && <strong>{items.length}</strong>}
      </button>

      {open && (
        <MapBrowsePanel
          items={items}
          empty={empty}
          outsideCount={outsideCount}
          onShowAll={onShowAll}
          onSelect={onSelect}
          onClose={onClose}
        />
      )}
    </div>
  );
}
