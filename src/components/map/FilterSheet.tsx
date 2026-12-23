"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { useModalFocus } from "@/lib/useModalFocus";
import { useSheetDrag } from "@/lib/useSheetDrag";

/** map-ui.css의 .ku-filter-sheet 움직임이 끝나는 시간 */
const CLOSE_MS = 280;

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
  const [visible, setVisible] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  // 화면 밖에 한 번 그린 뒤 올려야 움직임이 보인다
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 10);
    return () => {
      window.clearTimeout(timer);
      // 내려가는 사이 다른 메뉴를 열면 이 창은 바로 사라진다. 남은 타이머가 그 메뉴를 닫지 않게 한다
      if (closeTimerRef.current !== null)
        window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    };
  }, []);

  function close() {
    if (closeTimerRef.current !== null) return;
    setVisible(false);
    closeTimerRef.current = window.setTimeout(onClose, CLOSE_MS);
  }

  const sheetRef = useModalFocus<HTMLDivElement>({
    onClose: close,
    initialFocusRef: closeRef,
  });
  const { sheetStyle, handleProps } = useSheetDrag(true, close);

  return (
    <>
      <div
        className="ku-sheet-backdrop"
        data-visible={visible}
        onClick={close}
      />
      <div className="ku-sheet-clip">
        <div
          ref={sheetRef}
          className="ku-filter-sheet"
          data-visible={visible}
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
              onClick={close}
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
      </div>
    </>
  );
}
