/** 지도에 무엇을 켤지. "즐겨찾기만 보기"는 지금 필터를 `saved`에 두고 빈 필터로 갈아 끼운 상태다
 * (docs/specs/2026-12-25-favorites-design.md 4장) */

export type CampusKey = "인문사회계" | "자연계" | "녹지캠퍼스" | "의료원";

/** 캠퍼스 필터 토글 맵. 키는 캠퍼스 경계 데이터의 campus 값과 같다 */
export type CampusFlags = Record<CampusKey, boolean>;

export interface MapFilters {
  /** 시설 종류 코드별. 없는 코드는 꺼진 것이다 */
  types: Record<string, boolean>;
  campuses: CampusFlags;
  landmarks: boolean;
  slope: boolean;
}

export interface FilterState {
  current: MapFilters;
  /** 있으면 즐겨찾기만 보는 중이다 */
  saved: MapFilters | null;
  /** 마지막에 버튼으로 켠 종류. 한 곳도 없으면 없다고 안내한다
   * (docs/specs/2026-12-27-search-empty-feedback-design.md 1장) */
  asked: string | null;
}

export type FilterAction =
  | { type: "toggleType"; code: string }
  | { type: "setTypes"; codes: string[]; active: boolean }
  | { type: "showType"; code: string }
  | { type: "toggleCampus"; campus: CampusKey }
  | { type: "setCampuses"; active: boolean }
  | { type: "toggleLandmarks" }
  | { type: "showLandmarks" }
  | { type: "toggleSlope" }
  | { type: "enterFavorites" }
  | { type: "exitFavorites" }
  | { type: "dismissAsked" };

const allCampuses = (active: boolean): CampusFlags => ({
  인문사회계: active,
  자연계: active,
  녹지캠퍼스: active,
  의료원: active,
});

const NOTHING: MapFilters = {
  types: {},
  campuses: allCampuses(false),
  landmarks: false,
  slope: false,
};

export const INITIAL_FILTERS: FilterState = {
  current: { ...NOTHING, campuses: allCampuses(true) },
  saved: null,
  asked: null,
};

function changed(filters: MapFilters, action: FilterAction): MapFilters {
  switch (action.type) {
    case "toggleType":
      return {
        ...filters,
        types: { ...filters.types, [action.code]: !filters.types[action.code] },
      };
    case "setTypes":
      return {
        ...filters,
        types: Object.fromEntries(
          action.codes.map((code) => [code, action.active]),
        ),
      };
    case "showType":
      return { ...filters, types: { ...filters.types, [action.code]: true } };
    case "toggleCampus":
      return {
        ...filters,
        campuses: {
          ...filters.campuses,
          [action.campus]: !filters.campuses[action.campus],
        },
      };
    case "setCampuses":
      return { ...filters, campuses: allCampuses(action.active) };
    case "toggleLandmarks":
      return { ...filters, landmarks: !filters.landmarks };
    case "showLandmarks":
      return { ...filters, landmarks: true };
    default:
      return filters;
  }
}

function askedAfter(state: FilterState, action: FilterAction) {
  switch (action.type) {
    case "toggleType":
      return state.current.types[action.code] ? null : action.code;
    // 한꺼번에 켠 사람은 그 종류를 찾는 것이 아니다
    case "setTypes":
      return null;
    default:
      return state.asked;
  }
}

export function mapFiltersReducer(
  state: FilterState,
  action: FilterAction,
): FilterState {
  switch (action.type) {
    case "enterFavorites":
      return state.saved
        ? state
        : { current: NOTHING, saved: state.current, asked: null };
    case "exitFavorites":
      return state.saved
        ? { ...state, current: state.saved, saved: null }
        : state;
    case "dismissAsked":
      return { ...state, asked: null };
    // 담은 곳까지 가는 길을 보려고 켠다. 보기를 끝내지 않는다
    case "toggleSlope":
      return {
        ...state,
        current: { ...state.current, slope: !state.current.slope },
      };
    default:
      // 보는 중이면 모두 꺼진 필터에서 하나를 켠 것이라, 그것만 남기고 보기를 끝낸다
      return {
        current: changed(state.current, action),
        saved: null,
        asked: askedAfter(state, action),
      };
  }
}
