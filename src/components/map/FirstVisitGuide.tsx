"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useLanguage } from "@/lib/LanguageContext";
import { DEFAULT_SLOPE_BANDS } from "@/lib/slopeBands";
import { useModalFocus } from "@/lib/useModalFocus";
import {
  cutoutPath,
  guideTargets,
  placeGuideCard,
  type GuideStep,
  type GuideTarget,
  type Rect,
  type Size,
} from "./guide";
import { writeGuideSeen } from "./guideSeen";
import type { MenuLayout } from "./mapMenu";

/** 대상이 끝내 나타나지 않거나 눌리는 상태가 되지 않아도 안내가 멈추지 않게 한다 */
const SETTLE_LIMIT_MS = 1000;
/** 이만큼 제자리여야 다 선 것이다. 움직임이 막 시작될 때도 한두 프레임은 제자리라 짧으면 속는다 */
const STILL_MS = 100;

const SLOPE_SCALE = `linear-gradient(to right, ${DEFAULT_SLOPE_BANDS.map(({ color }) => color).join(", ")})`;

const COPY = {
  slope: ["guideSlopeTitle", "guideSlopeBody"],
  facilities: ["guideFacilitiesTitle", "guideFacilitiesBody"],
  request: ["requestButton", "guideRequestBody"],
  feedback: ["guideFeedbackTitle", "guideFeedbackBody"],
} satisfies Record<GuideStep, [string, string]>;

function findTarget(name: GuideTarget) {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[data-guide="${name}"]`),
  ).find(
    (element) =>
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden",
  );
}

/** 화면 안에 보이는 만큼. 화면 밖이면 null */
function visibleRect(element: HTMLElement, viewport: Size): Rect | null {
  const box = element.getBoundingClientRect();
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const width = Math.min(viewport.width, box.right) - left;
  const height = Math.min(viewport.height, box.bottom) - top;
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

interface Measured {
  viewport: Size;
  card: Size;
  anchor: Rect | null;
  holes: Rect[];
}

/** 처음 온 사람에게 네 곳을 차례로 비춘다(docs/specs/2026-12-24-ux-remaining-design.md 4장) */
export default function FirstVisitGuide({
  step,
  index,
  total,
  layout,
  onShown,
  onNext,
  onClose,
}: {
  step: GuideStep;
  index: number;
  total: number;
  layout: MenuLayout;
  /** 카드가 나올 때마다 부른다 */
  onShown: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useModalFocus<HTMLDivElement>({
    onClose,
    initialFocusRef: titleRef,
  });
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [shownStep, setShownStep] = useState<GuideStep | null>(null);
  const shown = shownStep === step;
  const notifyShown = useEffectEvent(onShown);

  // 끝까지 보지 않고 떠나도 다음에 다시 뜨지 않게 보인 때 남긴다
  useEffect(writeGuideSeen, []);

  // 상세는 미끄러져 들어오고 창 크기도 바뀐다. 까닭마다 귀를 다는 대신 열린 동안 프레임마다 재고, 바뀐 때만 그린다
  useEffect(() => {
    const names = guideTargets(step, layout);
    const startedAt = performance.now();
    let settled = false;
    let previous = "";
    let stillSince = startedAt;
    let frame = 0;
    const measure = () => {
      frame = requestAnimationFrame(measure);
      const root = rootRef.current;
      const card = cardRef.current;
      if (!root || !card) return;
      const viewport = { width: root.clientWidth, height: root.clientHeight };
      const [first, ...others] = names.map(findTarget);
      const anchor = first ? visibleRect(first, viewport) : null;
      const next: Measured = {
        viewport,
        card: { width: card.offsetWidth, height: card.offsetHeight },
        anchor,
        holes: [
          anchor,
          ...others.map((element) => element && visibleRect(element, viewport)),
        ].filter((rect): rect is Rect => Boolean(rect)),
      };
      const now = performance.now();
      const key = JSON.stringify(next);
      if (key !== previous) {
        previous = key;
        stillSince = now;
        setMeasured(next);
      }
      if (settled) return;
      // 웹은 상세가 다 닫힌 뒤에야 버튼 열이 제자리로 미끄러진다
      const closing =
        step !== "request" && document.querySelector(".ku-side-panel") !== null;
      // 글꼴은 글자가 놓인 뒤에야 받기 시작한다. 먼저 보이면 글꼴이 바뀔 때 카드가 다시 뜬 것처럼 보인다
      const waiting =
        !anchor ||
        first?.matches(":disabled") ||
        closing ||
        document.fonts.status === "loading";
      if (waiting) stillSince = now;
      if (now - stillSince >= STILL_MS || now - startedAt > SETTLE_LIMIT_MS) {
        settled = true;
        setShownStep(step);
        notifyShown();
      }
    };
    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [step, layout, cardRef]);

  const place =
    measured?.anchor &&
    placeGuideCard({
      target: measured.anchor,
      card: measured.card,
      viewport: measured.viewport,
    });
  const [title, body] = COPY[step];
  const last = index === total - 1;

  return (
    <div ref={rootRef} className="ku-guide">
      {/* 처음에는 카드와 같은 장면에 띄운다. 따로 뜨면 화면이 두 번 바뀌어 깜빡여 보인다 */}
      {measured && shownStep && (
        <svg className="ku-guide-shade" aria-hidden="true">
          <path
            fillRule="evenodd"
            d={cutoutPath(measured.viewport, shown ? measured.holes : [])}
          />
        </svg>
      )}
      <div
        ref={cardRef}
        className="ku-guide-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ku-guide-title"
        aria-describedby="ku-guide-body"
        data-shown={shown}
        data-first={index === 0}
        data-side={place ? (place.side ?? undefined) : undefined}
        data-centered={!place}
        style={
          place
            ? ({
                left: place.left,
                top: place.top,
                "--ku-guide-tail": `${place.tail}px`,
              } as CSSProperties)
            : undefined
        }
      >
        <div className="ku-guide-copy" aria-live="polite">
          <div className="ku-guide-progress">
            <span className="ku-guide-dots" aria-hidden="true">
              {Array.from({ length: total }, (_, dot) => (
                <span key={dot} data-current={dot === index} />
              ))}
            </span>
            <span>
              {index + 1} / {total}
            </span>
          </div>
          <h2 id="ku-guide-title" ref={titleRef} tabIndex={-1}>
            {t(title)}
          </h2>
          <p id="ku-guide-body">{t(body)}</p>
          {step === "slope" && (
            <div className="ku-guide-scale">
              <span>{t("guideGentle")}</span>
              <span
                className="ku-guide-scale-bar"
                aria-hidden="true"
                style={{ background: SLOPE_SCALE }}
              />
              <span>{t("guideSteep")}</span>
            </div>
          )}
        </div>
        <div className="ku-guide-actions">
          {!last && (
            <button className="ku-guide-skip" type="button" onClick={onClose}>
              {t("guideSkip")}
            </button>
          )}
          {/* 건물이 열리는 사이 두 번 누르면 등록 요청을 못 보고 지나친다. disabled는 초점을 잃는다 */}
          <button
            key="next"
            className="ku-guide-next"
            type="button"
            aria-disabled={!shown}
            onClick={() => {
              if (shown) onNext();
            }}
          >
            {t(last ? "guideStart" : "guideNext")}
          </button>
        </div>
      </div>
    </div>
  );
}
