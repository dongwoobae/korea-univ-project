"use client";

import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { useModalFocus } from "@/lib/useModalFocus";
import { useSheetDrag } from "@/lib/useSheetDrag";

function SwitchRow({
  title,
  detail,
  checked,
  onToggle,
}: {
  title: string;
  detail: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="ku-sheet-row">
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <button
        className="ku-switch"
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onToggle}
      />
    </div>
  );
}

/** 모바일 필터. 지도와 아래 메뉴를 어둡게 덮고 아래에서 올라온다(docs/specs/2026-12-23-ux-mockup-match-design.md 3장) */
export default function FilterSheet({
  children,
  slope,
  onToggleSlope,
  satellite,
  onSetSatellite,
  showLandmarks,
  onToggleLandmarks,
  landmarkCount,
  language,
  onClose,
}: {
  children: ReactNode;
  slope: boolean;
  onToggleSlope: () => void;
  satellite: boolean;
  onSetSatellite: (satellite: boolean) => void;
  showLandmarks: boolean;
  onToggleLandmarks: () => void;
  landmarkCount: number;
  /** 상단 언어 버튼을 숨기는 기기의 언어 줄 */
  language: ReactNode;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useModalFocus<HTMLDivElement>({
    onClose,
    initialFocusRef: closeRef,
  });
  const { sheetStyle, handleProps } = useSheetDrag(true, onClose);

  return (
    <>
      <div className="ku-sheet-backdrop" onClick={onClose} />
      <div
        ref={sheetRef}
        className="ku-filter-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-filter-title"
        style={sheetStyle}
      >
        {/* 닫기 버튼이 같은 일을 해 화면 낭독기와 Tab에서는 뺀다 */}
        <button
          className="ku-sheet-handle"
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          {...handleProps}
        />
        <div className="ku-sheet-heading">
          <h2 id="map-filter-title">{t("menuFilter")}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("closeLabel")}
          >
            <X size={24} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        {children}
        <div className="ku-sheet-rows">
          <SwitchRow
            title={t("sheetSlope")}
            detail={t("sheetSlopeDetail")}
            checked={slope}
            onToggle={onToggleSlope}
          />
          <div className="ku-sheet-row">
            <div>
              <strong>{t("sheetTiles")}</strong>
            </div>
            <div
              className="ku-segmented"
              role="group"
              aria-label={t("sheetTiles")}
            >
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={satellite === value}
                  onClick={() => onSetSatellite(value)}
                >
                  {t(value ? "tileSatellite" : "sheetTilesStreet")}
                </button>
              ))}
            </div>
          </div>
          <SwitchRow
            title={t("sheetLandmarks")}
            detail={t("sheetLandmarksDetail").replace(
              "{n}",
              String(landmarkCount),
            )}
            checked={showLandmarks}
            onToggle={onToggleLandmarks}
          />
          {language}
        </div>
      </div>
    </>
  );
}
