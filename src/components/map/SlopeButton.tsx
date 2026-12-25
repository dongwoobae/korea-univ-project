"use client";

import { useLanguage } from "@/lib/LanguageContext";
import { DEFAULT_SLOPE_BANDS } from "@/lib/slopeBands";
import { SlopeLineIcon } from "./iconography";

const GRADIENT_ID = "ku-slope-button-gradient";

/** 확대·축소 아래의 경사도 켜기. 시설이 아니라 보기 방식이라 시설 줄에 두지 않는다
 * (docs/specs/2026-12-24-ux-remaining-design.md 2장) */
export default function SlopeButton({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  const { t } = useLanguage();
  return (
    <button
      className="ku-map-action ku-map-action--labeled ku-map-action--slope"
      data-guide="slope"
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      title={t("slopeToggle")}
      aria-label={t("slopeToggle")}
    >
      <SlopeLineIcon
        size={19}
        strokeWidth={2.5}
        color={active ? "currentColor" : `url(#${GRADIENT_ID})`}
        aria-hidden="true"
      >
        {/* 관리자가 고친 범례를 쓰려면 경사도를 켜지 않은 사람도 설정을 읽어야 해 기본 색을 쓴다 */}
        <linearGradient id={GRADIENT_ID}>
          {DEFAULT_SLOPE_BANDS.map(({ color }, index) => (
            <stop
              key={color}
              offset={index / (DEFAULT_SLOPE_BANDS.length - 1)}
              stopColor={color}
            />
          ))}
        </linearGradient>
      </SlopeLineIcon>
      <span className="ku-map-action-label">{t("slopeToggle")}</span>
    </button>
  );
}
