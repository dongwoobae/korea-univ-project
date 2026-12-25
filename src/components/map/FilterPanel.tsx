"use client";

import type { CSSProperties, Dispatch, ReactNode, SetStateAction } from "react";
import { useLanguage } from "@/lib/LanguageContext";
import type { FacilityType } from "@/types/domain";
import { satelliteCampusColor, campusColor } from "@/lib/theme";
import { useColorMode } from "@/lib/useColorMode";
import { FacilityChip } from "./FacilityChip";
import { EmptyNotice } from "./MapBrowseList";
import { MENU_PANEL_ID } from "./mapMenu";

export type CampusKey = "인문사회계" | "자연계" | "녹지캠퍼스" | "의료원";

/** 캠퍼스 필터 토글 맵. 키는 CAMPUS_LIST의 campus 값과 같다. */
export type CampusFlags = Record<CampusKey, boolean>;

const CAMPUS_LIST: {
  campus: CampusKey;
  label: { ko: string; en: string; zh: string };
}[] = [
  {
    campus: "인문사회계",
    label: { ko: "인문·사회계", en: "Humanities", zh: "人文社科" },
  },
  {
    campus: "자연계",
    label: { ko: "자연계", en: "Natural Sciences", zh: "自然科学" },
  },
  {
    campus: "녹지캠퍼스",
    label: { ko: "녹지", en: "Green Campus", zh: "绿地校区" },
  },
  {
    campus: "의료원",
    label: { ko: "의료원", en: "Medical Center", zh: "医疗院" },
  },
];

/** 이름과 "전체 선택". 이미 모두 켜져 있으면 모두 끈다 */
function FilterSection({
  title,
  allActive,
  onSetAll,
  children,
}: {
  title: string;
  allActive: boolean;
  onSetAll?: (active: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <section className="ku-filter-section" aria-label={title}>
      <div className="ku-filter-heading">
        <h3>{title}</h3>
        {onSetAll && (
          <button
            className="ku-filter-all"
            type="button"
            aria-pressed={allActive}
            aria-label={`${title} ${t("filterAll")}`}
            onClick={() => onSetAll(!allActive)}
          >
            {t("filterAll")}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** 필터의 캠퍼스·시설 칸. 바깥 상자는 `Map`이 씌운다(docs/specs/2026-12-23-ux-mockup-match-design.md 2장) */
export default function FilterPanel({
  facilityTypes,
  activeTypes,
  onToggleType,
  onSetAllTypes,
  activeCampuses,
  setActiveCampuses,
  empty,
}: {
  facilityTypes: FacilityType[];
  activeTypes: Record<string, boolean>;
  onToggleType: (code: string) => void;
  onSetAllTypes: (active: boolean) => void;
  activeCampuses: CampusFlags;
  setActiveCampuses: Dispatch<SetStateAction<CampusFlags>>;
  /** 종류를 하나도 받지 못했을 때 버튼 대신 보일 까닭 */
  empty: { text: string; onRetry?: () => void };
}) {
  const { lang, t } = useLanguage();
  const palette =
    useColorMode() === "dark" ? satelliteCampusColor : campusColor;

  return (
    <div id={MENU_PANEL_ID.filter} className="ku-filter-sections">
      <FilterSection
        title={t("campusTitle")}
        allActive={CAMPUS_LIST.every(({ campus }) => activeCampuses[campus])}
        onSetAll={(active) =>
          setActiveCampuses({
            인문사회계: active,
            자연계: active,
            녹지캠퍼스: active,
            의료원: active,
          })
        }
      >
        <div className="ku-campus-chips">
          {CAMPUS_LIST.map(({ campus, label }) => (
            <button
              key={campus}
              className="ku-campus-chip"
              type="button"
              aria-pressed={activeCampuses[campus]}
              onClick={() =>
                setActiveCampuses((previous) => ({
                  ...previous,
                  [campus]: !previous[campus],
                }))
              }
            >
              <span
                className="ku-campus-dot"
                style={{ "--campus-color": palette[campus] } as CSSProperties}
              />
              {label[lang]}
            </button>
          ))}
        </div>
      </FilterSection>

      <FilterSection
        title={t("facilitySection")}
        allActive={facilityTypes.every(({ code }) => activeTypes[code])}
        onSetAll={facilityTypes.length > 0 ? onSetAllTypes : undefined}
      >
        {facilityTypes.length === 0 ? (
          <EmptyNotice {...empty} />
        ) : (
          <div className="ku-facility-tiles" data-guide="facilities">
            {facilityTypes.map((type) => (
              <FacilityChip
                key={type.code}
                type={type}
                variant="tile"
                active={activeTypes[type.code] ?? false}
                onToggle={() => onToggleType(type.code)}
              />
            ))}
          </div>
        )}
      </FilterSection>
    </div>
  );
}
