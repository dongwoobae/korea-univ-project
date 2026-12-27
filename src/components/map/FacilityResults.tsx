"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/LanguageContext";
import type { Favorite } from "@/types/domain";
import FacilityStar from "./FacilityStar";
import { FacilityTypeBadge } from "./iconography";

export interface FacilityResult {
  id: string;
  key: string;
  title: string;
  type: string;
  place: string;
  building: Favorite | null;
  lat: number;
  lng: number;
}

export interface FacilityResultGroup {
  code: string;
  title: string;
  items: FacilityResult[];
}

/** 펼친 웹 패널의 켠 시설 목록(docs/specs/2026-12-23-ux-mockup-match-design.md 4장) */
export default function FacilityResults({
  groups,
  selectedKey,
  scrollToKey,
  onSelect,
}: {
  groups: FacilityResultGroup[];
  /** 마우스를 올렸거나 정보창을 연 마커 */
  selectedKey: string | null;
  /** 정보창을 연 마커. 줄이 밀려 안 보이면 보이게 민다 */
  scrollToKey: string | null;
  onSelect: (item: FacilityResult) => void;
}) {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!scrollToKey) return;
    rootRef.current
      ?.querySelector(`[data-key="${CSS.escape(scrollToKey)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [scrollToKey]);

  if (groups.length === 0) return null;
  return (
    <div ref={rootRef} className="ku-results">
      {groups.map(({ code, title, items }) => {
        const open = !folded[code];
        return (
          <section key={code} aria-label={title}>
            <div className="ku-results-heading">
              <h3>
                {title}{" "}
                <span>
                  {t("resultsCount").replace("{n}", `${items.length}`)}
                </span>
              </h3>
              {items.length > 0 && (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${title} ${t(open ? "resultsFold" : "resultsUnfold")}`}
                  onClick={() =>
                    setFolded((previous) => ({ ...previous, [code]: open }))
                  }
                >
                  {t(open ? "resultsFold" : "resultsUnfold")}{" "}
                  <span aria-hidden="true">{open ? "▴" : "▾"}</span>
                </button>
              )}
            </div>
            {open && (
              <ul>
                {items.map((item) => {
                  return (
                    <li
                      key={item.key}
                      data-key={item.key}
                      data-selected={selectedKey === item.key}
                    >
                      <button
                        className="ku-results-row"
                        type="button"
                        onClick={() => onSelect(item)}
                      >
                        <FacilityTypeBadge
                          className="ku-results-icon"
                          code={code}
                          size={14}
                        />
                        <span className="ku-results-copy">
                          <strong>{item.title}</strong>
                          {/* 버튼만 옮겨 다니는 낭독기는 머리글의 종류를 읽지 않는다 */}
                          <span className="ku-visually-hidden">
                            {item.type}
                          </span>
                          {item.place && <span>{item.place}</span>}
                        </span>
                      </button>
                      <FacilityStar
                        id={item.id}
                        building={item.building}
                        name={[item.title, item.type, item.place]
                          .filter(Boolean)
                          .join(" · ")}
                        size={14}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
