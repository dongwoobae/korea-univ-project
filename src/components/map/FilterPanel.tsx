"use client";

import type { CSSProperties, Dispatch, SetStateAction } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import type { LangCode } from "@/lib/translations";
import type { FacilityType } from "@/types/domain";
import { campusColor } from "@/lib/theme";
import { Chip, FacilityChip } from "./FacilityChip";
import { EmptyNotice } from "./MapBrowseList";
import { MENU_PANEL_ID } from "./mapMenu";

export type CampusKey = "인문사회계" | "자연계" | "녹지캠퍼스" | "의료원";

/** 캠퍼스 필터 토글 맵. 키는 CAMPUS_LIST의 campus 값과 같다. */
export type CampusFlags = Record<CampusKey, boolean>;

/** 캠퍼스·시설 절의 펼침. 패널을 닫았다 열어도 남도록 `Map`이 든다(설계 6.1) */
export type FilterSections = { campus: boolean; facility: boolean };

/** FilterPanel이 그리는 시설 유형 — 종류 저장소의 행 */
type FilterFacilityType = Pick<
  FacilityType,
  "code" | "label" | "label_en" | "label_zh" | "icon" | "color"
>;

type CampusItem = {
  campus: CampusKey;
  label: string;
  label_en: string;
  label_zh: string;
};

const CAMPUS_LIST: CampusItem[] = [
  {
    campus: "인문사회계",
    label: "인문·사회계",
    label_en: "Humanities",
    label_zh: "人文社科",
  },
  {
    campus: "자연계",
    label: "자연계",
    label_en: "Natural Sciences",
    label_zh: "自然科学",
  },
  {
    campus: "녹지캠퍼스",
    label: "녹지캠퍼스",
    label_en: "Green Campus",
    label_zh: "绿地校区",
  },
  {
    campus: "의료원",
    label: "의료원",
    label_en: "Medical Center",
    label_zh: "医疗院",
  },
];

function campusLabel(item: CampusItem, lang: LangCode) {
  if (lang === "en") return item.label_en;
  if (lang === "zh") return item.label_zh;
  return item.label;
}

/** 칸의 버튼을 모두 켠다. 이미 모두 켜져 있으면 모두 끈다 */
function AllChip({
  section,
  active,
  onChange,
}: {
  section: string;
  active: boolean;
  onChange: (active: boolean) => void;
}) {
  const { t } = useLanguage();
  return (
    <Chip
      active={active}
      color="var(--ku-primary)"
      ariaLabel={`${section} ${t("filterAll")}`}
      onClick={() => onChange(!active)}
    >
      {t("filterAll")}
    </Chip>
  );
}

/** 필터 절. 바깥 카드(펼침)나 메뉴 패널(접힌 줄·모바일)은 `Map`이 씌운다 */
export default function FilterPanel({
  facilityTypes,
  activeTypes,
  onToggleType,
  onSetAllTypes,
  activeCampuses,
  setActiveCampuses,
  sections,
  setSections,
  empty,
}: {
  facilityTypes: FilterFacilityType[];
  activeTypes: Record<string, boolean>;
  onToggleType: (code: string) => void;
  onSetAllTypes: (active: boolean) => void;
  activeCampuses: CampusFlags;
  setActiveCampuses: Dispatch<SetStateAction<CampusFlags>>;
  sections: FilterSections;
  /** 종류를 하나도 받지 못했을 때 칩 대신 보일 까닭 */
  empty: { text: string; onRetry?: () => void };
  setSections: Dispatch<SetStateAction<FilterSections>>;
}) {
  const { lang, t } = useLanguage();
  const campusSectionOpen = sections.campus;
  const facilitySectionOpen = sections.facility;

  return (
    <div id={MENU_PANEL_ID.filter} className="ku-filter-sections">
      <section className="ku-filter-section">
        <button
          className="ku-filter-heading"
          type="button"
          onClick={() =>
            setSections((previous) => ({
              ...previous,
              facility: !previous.facility,
            }))
          }
          aria-expanded={facilitySectionOpen}
        >
          <span>{t("facilitySection")}</span>
          <span className="ku-filter-chevron">
            {facilitySectionOpen ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </span>
        </button>
        {facilitySectionOpen && facilityTypes.length === 0 && (
          <EmptyNotice {...empty} />
        )}
        {facilitySectionOpen && facilityTypes.length > 0 && (
          <div className="ku-chip-group">
            <AllChip
              section={t("facilitySection")}
              active={facilityTypes.every((item) => activeTypes[item.code])}
              onChange={onSetAllTypes}
            />
            {facilityTypes.map((item) => (
              <FacilityChip
                key={item.code}
                type={item}
                active={activeTypes[item.code] ?? false}
                onToggle={() => onToggleType(item.code)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="ku-filter-section">
        <button
          className="ku-filter-heading"
          type="button"
          onClick={() =>
            setSections((previous) => ({
              ...previous,
              campus: !previous.campus,
            }))
          }
          aria-expanded={campusSectionOpen}
        >
          <span>{t("campusTitle")}</span>
          <span className="ku-filter-chevron">
            {campusSectionOpen ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </span>
        </button>
        {campusSectionOpen && (
          <div className="ku-chip-group">
            <AllChip
              section={t("campusTitle")}
              active={CAMPUS_LIST.every((item) => activeCampuses[item.campus])}
              onChange={(active) =>
                setActiveCampuses({
                  인문사회계: active,
                  자연계: active,
                  녹지캠퍼스: active,
                  의료원: active,
                })
              }
            />
            {CAMPUS_LIST.map((item) => {
              const active = activeCampuses[item.campus] ?? false;
              const itemColor = campusColor[item.campus];
              return (
                <Chip
                  key={item.campus}
                  active={active}
                  color={itemColor}
                  onClick={() =>
                    setActiveCampuses((previous) => ({
                      ...previous,
                      [item.campus]: !previous[item.campus],
                    }))
                  }
                >
                  <span
                    className="ku-chip-dot"
                    style={{ "--chip-color": itemColor } as CSSProperties}
                  />
                  {campusLabel(item, lang)}
                </Chip>
              );
            })}
          </div>
        )}
      </section>

      <p className="ku-filter-hint">{t("mapButtonsHint")}</p>
    </div>
  );
}
