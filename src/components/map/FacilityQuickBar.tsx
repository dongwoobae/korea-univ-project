"use client";

import { useLanguage } from "@/lib/LanguageContext";
import type { FacilityType } from "@/types/domain";
import { FacilityChip } from "./FacilityChip";
import { SlopeLineIcon } from "./iconography";
import type { MenuLayout } from "./mapMenu";

/** 지도 위 시설 줄. 자리와 좁을 때 숨기는 규칙은 map-ui.css의 .ku-quick-bar.
 * 설계: docs/specs/2026-12-22-ux-improvements-design.md 1장, 모양은 2026-12-23-ux-mockup-match-design.md */
export default function FacilityQuickBar({
  types,
  activeTypes,
  onToggle,
  slope,
  layout,
  panelOpen,
  detailOpen,
  hidden,
}: {
  types: FacilityType[];
  activeTypes: Record<string, boolean>;
  onToggle: (code: string) => void;
  /** 모바일만 맨 앞에 경사도를 둔다 */
  slope?: { active: boolean; onToggle: () => void };
  layout: MenuLayout;
  panelOpen: boolean;
  detailOpen: boolean;
  /** 떼지 않고 가린다. 떼면 밀어 둔 자리를 잃어 켠 버튼이 안 보인다 */
  hidden: boolean;
}) {
  const { t } = useLanguage();
  if (types.length === 0) return null;

  return (
    <div
      className="ku-quick-bar"
      data-layout={layout}
      data-menu-panel-open={panelOpen}
      data-detail-open={detailOpen}
      data-hidden={hidden}
    >
      <div
        className="ku-quick-bar-track"
        role="group"
        aria-label={t("facilitySection")}
        // Chromium은 반쯤 보이는 버튼에 초점이 가도 줄을 밀지 않는다. 손가락으로 누를 때 밀면 버튼이 손 밑에서 움직인다
        onFocus={({ target }) => {
          if (target.matches(":focus-visible"))
            target.scrollIntoView({ block: "nearest", inline: "nearest" });
        }}
      >
        {slope && (
          <button
            className="ku-facility-pill"
            type="button"
            aria-pressed={slope.active}
            onClick={slope.onToggle}
          >
            <SlopeLineIcon size={15} aria-hidden="true" />
            <span>{t("slopeToggle")}</span>
          </button>
        )}
        {types.map((type) => (
          <FacilityChip
            key={type.code}
            type={type}
            variant="pill"
            active={activeTypes[type.code] ?? false}
            onToggle={() => onToggle(type.code)}
          />
        ))}
      </div>
    </div>
  );
}
