# 즐겨찾기: 시설 담기와 즐겨찾기만 보기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. 단계는 체크박스로 따라간다.

**Goal:** 시설을 정보창과 건물 상세에서 담고, 건물 아래에 묶어 보고, 담은 곳만 지도에 띄운다.

**Architecture:** 담은 것은 `favorites.ts` 저장소 하나가 갖고, ☆와 목록이 각자 구독한다. 그래서 정보창 전체를 다시 그리지 않고 ☆만 바뀐다. 흩어진 필터 상태 네 개는
`mapFilters.ts`의 reducer 하나로 모은다. "즐겨찾기만 보기"는 지금 필터를 옆에 두고 빈 필터로 갈아 끼우는 것이라, 끝내면 그대로 돌려놓는다.

**Tech Stack:** Next.js 16.5.3, React 19.2, react-leaflet 5, Leaflet 1.9.4, vitest, Playwright

**Spec:** `docs/specs/2026-12-25-favorites-design.md`

## Global Constraints

- 기준 화면 375×667과 1280×800, 밝은 화면과 다크. 누르는 곳은 44px 이상. 문구는 세 언어.
- 저장 형식은 그대로다. `ku_favorites`는 `[{ id, name }]`, `ku_facility_favorites`는 시설 id 배열. DB 마이그레이션 없음.
- 명소는 담지 않는다. PC 펼친 패널에 즐겨찾기 버튼을 넣지 않는다. 관리자 화면은 바꾸지 않는다.
- ☆를 눌러도 지도가 움직이지 않는다. `FacilityPopup`과 `LandmarkPopup`의 `memo`를 깨지 않는다.
- 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 안내를 본다. 커밋 메시지에 `Co-Authored-By`를 넣지 않는다.

문구(ko / en / zh)

| 자리             | ko                                | en                                    | zh                          |
| ---------------- | --------------------------------- | ------------------------------------- | --------------------------- |
| 빈 목록          | 즐겨찾기한 곳이 없어요            | No favorites yet                      | 暂无收藏                    |
| 보기 버튼        | 즐겨찾기만 보기                   | Show only favorites                   | 只看收藏                    |
| 보는 중          | 즐겨찾기만 보는 중                | Showing only favorites                | 正在只看收藏                |
| 끝내기(✕의 이름) | 즐겨찾기만 보기 끝내기            | Stop showing only favorites           | 退出只看收藏                |
| 함께 뺐을 때     | {name}의 시설 {n}곳도 함께 뺐어요 | Also removed {n} facilities in {name} | 已一并移除{name}的{n}处设施 |

## Review Focus

1. 탭 두 개에서 번갈아 담음 — 나중 탭이 먼저 탭의 것을 지우지 않는다(Task 1).
2. 시설이나 건물 데이터를 받지 못함 — 저장된 것을 지우지 않고, 아는 것만 목록에 보인다(Task 3).
3. 즐겨찾기만 보는 중에 다크·위성·언어를 바꿈 — 건물 층을 다시 만들어도 옅은 회색과 이름이 그대로다(Task 5).
4. 즐겨찾기만 보는 중에 정보창에서 ☆를 뺌 — 핀과 정보창이 사라지고, 마지막 하나면 켜기 전 필터로 돌아간다(Task 5).
5. 한 곳만 담았거나 캠퍼스 양 끝을 담음 — 한 곳이면 18까지만 다가가고, 여러 곳이면 버튼과 줄에 가리지 않는다(Task 5).

---

### Task 1: 저장소와 규칙

**Files:** Create `src/lib/favorites.ts`, `src/lib/favorites.test.ts`, `src/components/map/useFavoriteActions.ts`. Modify `src/components/SidePanel.tsx`,
`Map.tsx`. Delete `src/lib/facilityFavorites.ts`

**Interfaces — Produces:**

- `interface FavoritesState { buildings: Favorite[]; facilityIds: string[] }`
- `toggleFacility(state, id: string, building: Favorite | null): FavoritesState` — 담으면 건물이 없을 때 건물도 더한다. 빼면 시설만 뺀다.
- `toggleBuilding(state, building: Favorite, facilityIds: readonly string[]): { state: FavoritesState; removed: number }` — 빼면 그 건물의 시설도 뺀다.
  `removed`는 함께 빠진 시설 수다.
- `useFavorites(): FavoritesState`, `updateFavorites(change: (state: FavoritesState) => FavoritesState): void`
- `useFavoriteActions(): { toggleFacility(id: string, building: Favorite | null): void; toggleBuilding(building: Favorite, facilityIds: readonly string[]): void }`
  — 저장하고, 처음 담을 때와 시설이 함께 빠졌을 때 `showToast`를 낸다.

- [ ] 실패하는 단위 시험: 시설을 담으면 건물이 한 번만 더해진다. 시설을 빼도 건물은 남는다. 건물을 빼면 그 건물의 시설만 빠지고 `removed`가 그 수다. 독립 시설은 건물
      없이 담긴다. 저장 값이 깨졌거나 문자열이 아닌 id가 섞이면 읽을 수 있는 것만 읽는다. 저장이 막히면 메모리에 두고 화면은 바뀐다. 다른 탭이 저장 값을 바꾼 뒤 담으면
      둘 다 남는다.
- [ ] `npx vitest run src/lib/favorites.test.ts` 실패 확인
- [ ] 구현: `useSyncExternalStore`. 읽을 때마다 저장 문자열을 보고 같으면 앞서 만든 객체를 돌려준다(참조가 바뀌면 끝없이 다시 그린다). `storage` 이벤트도 듣는다.
      `SidePanel`의 `isFavorite` 상태와 `favoritesUpdated` 이벤트를 저장소로 바꾼다. 건물 ☆는 다른 두 버튼처럼 불러오는 동안 `disabled`다. 그 건물의 시설을 알아야
      함께 뺄 수 있다.
- [ ] `npx playwright test public-map map-menu` 통과 확인 → 커밋 `refactor: 즐겨찾기를 저장소 하나로 모은다`

### Task 2: ☆ 세 곳

**Files:** Create `src/components/map/FacilityStar.tsx`. Modify `FacilityMarkers.tsx`(`FacilityPopup`), `sidepanel/FacilityList.tsx`, `FacilityResults.tsx`, `Map.tsx`,
`map-ui.css`. Test: 새 `e2e/favorites.spec.ts`

**Interfaces — Produces:** `FacilityStar({ id, building, name }: { id: string; building: Favorite | null; name: string })` — `aria-pressed`, 이름은
`"{name} 즐겨찾기"`.

- [ ] 실패하는 E2E(375×667과 1280×800):
  - 핀을 눌러 연 정보창에서 ☆를 누르면 `aria-pressed`가 `true`이고, 누르기 전과 뒤에 지도와 정보창의 자리가 같다. 새로 고쳐도 남는다.
  - ☆와 정보창 닫기(✕)의 누를 자리가 겹치지 않는다. 글자 150%에서도 같다.
  - 건물 상세에서 시설 ☆를 누르면 머리의 건물 ☆도 켜진다. 미설치 시설에는 ☆가 없다.
  - 건물 ☆를 끄면 시설 ☆도 꺼지고 토스트가 함께 빠진 수를 알린다.
- [ ] `npx playwright test favorites` 실패 확인
- [ ] 구현: ☆만 `useFavorites`를 구독해 `FacilityPopup`은 다시 그리지 않는다. 정보창 제목 줄은 이름과 ☆를 양 끝에 둔다. 보이는 별은 18px, 누를 자리는 44px이다.
- [ ] 통과 확인 → 커밋 `feat: 정보창과 건물 상세에서 시설을 즐겨찾기에 담는다`

### Task 3: 건물 아래에 묶은 목록

**Files:** Create `src/components/map/favoriteRows.ts`, `favoriteRows.test.ts`. Modify `FavoritesList.tsx`, `Map.tsx`, `translations.ts`, `map-ui.css`. Test
`e2e/favorites.spec.ts`, `e2e/first-screen.spec.ts`(목록 이름)

**Interfaces — Produces:**

```ts
type FavoriteFacility = { id: string; code: string; name: string; lat: number; lng: number };
type FavoriteRow =
  | { kind: "building"; id: number; name: string; facilities: FavoriteFacility[] }
  | { kind: "facility"; facility: FavoriteFacility };
favoriteRows({ state, facilities, lang, buildingName }: {
  state: FavoritesState;
  facilities: MapFacility[];
  lang: LangCode;
  buildingName: (building: Favorite) => string;
}): FavoriteRow[]
```

- [ ] 실패하는 단위 시험: 시설이 제 건물 아래에 담은 차례로 들어가고 이름에 건물이 되풀이되지 않는다("1층 장애인 화장실"). 건물 없이 시설만 저장된 옛 값도 건물 줄 아래에
      나온다. 독립 시설은 따로 한 줄이다. 데이터에 없는 시설 id는 빠지되 저장 값은 그대로다. 시설 데이터가 비어도 건물 줄은 나온다.
- [ ] 실패하는 E2E: 목록에 "본관" 꼴의 건물 줄과 ↳ 시설 줄이 있고, 제목과 하단 메뉴의 수는 ★ 줄만 센다. 시설 줄을 누르면 정보창이, 건물 줄을 누르면 상세가 열린다. 영어에서는
      건물 이름도 영어다. 다크에서 `lowContrast`가 빈 배열이다.
- [ ] 구현: ↳는 `CornerDownRight`. 건물 이름은 지도 데이터에서 지금 언어로 찾고, 없으면 저장된 이름을 쓴다.
- [ ] 통과 확인 → 커밋 `feat: 즐겨찾기 목록에서 시설을 건물 아래에 묶는다`

### Task 4: 필터 상태를 한곳으로 (동작은 그대로)

**Files:** Create `src/components/map/mapFilters.ts`, `mapFilters.test.ts`. Modify `Map.tsx`, `useMapData.ts`, `FilterPanel.tsx`

**Interfaces — Produces:**

```ts
interface MapFilters {
  types: Record<string, boolean>;
  campuses: CampusFlags;
  landmarks: boolean;
  slope: boolean;
}
/** saved가 있으면 즐겨찾기만 보는 중이다 */
interface FilterState {
  current: MapFilters;
  saved: MapFilters | null;
}
type FilterAction =
  | { type: "toggleType"; code: string }
  | { type: "setTypes"; codes: string[]; active: boolean }
  | { type: "showType"; code: string }
  | { type: "toggleCampus"; campus: CampusKey }
  | { type: "setCampuses"; active: boolean }
  | { type: "toggleLandmarks" }
  | { type: "showLandmarks" }
  | { type: "toggleSlope" }
  | { type: "enterFavorites" }
  | { type: "exitFavorites" };
```

- [ ] 실패하는 단위 시험: 처음은 캠퍼스 넷만 켜져 있다. `enterFavorites`는 모두 끄고 앞의 것을 `saved`에 둔다. `exitFavorites`는 그대로 돌려놓는다. 보는 중의
      `toggleSlope`는 보기를 끝내지 않고, 끝내면 켜기 전 경사도로 돌아간다. 보는 중에 다른 것을 켜면 `saved`가 없어지고 켠 것만 남는다. 두 번 `enterFavorites` 해도 처음
      것을 잃지 않는다.
- [ ] 구현하고 `Map.tsx`의 `useState` 네 개를 `useReducer` 하나로 바꾼다. 화면은 달라지지 않는다.
- [ ] `npx playwright test first-screen public-map map-menu after-pick font-scale guide` 통과 확인 → 커밋 `refactor: 지도 필터 상태를 한곳에 모은다`

### Task 5: 즐겨찾기만 보기

**Files:** Create `src/components/map/FavoritesOnlyBar.tsx`. Modify `Map.tsx`, `FavoritesList.tsx`, `FacilityMarkers.tsx`, `SubwayMarkers.tsx`, `buildingLabel.ts`(+`.test.ts`),
`translations.ts`, `map-ui.css`. Test `e2e/favorites.spec.ts`

**Interfaces:** `FacilityMarkers`는 `activeTypes` 대신 보일 `facilities`만 받는다. `SubwayMarkers`에 `onlyIds: ReadonlySet<number> | null`.
`setBuildingLabelEmphasis`의 상태에 `favorite: boolean`.

- [ ] 실패하는 E2E(375×667과 1280×800, 1280은 메뉴를 접고 시작):
  - 경사로와 명소를 켜 둔 채 "즐겨찾기만 보기"를 누르면 패널이 닫히고, 담은 시설 핀만 있고, 명소·캠퍼스 점선·담지 않은 역이 없다. 담은 건물의 색은 그대로이고 나머지는 회색이며,
    담은 건물의 이름이 보인다. 담은 곳이 모두 화면 안이고 버튼과 줄에 가리지 않는다.
  - 상단에 "즐겨찾기만 보는 중"이 있고 시설 줄은 없다. ✕를 누르면 경사로와 명소가 다시 켜지고 건물 색이 돌아온다.
  - 회색 건물을 눌러도 상세가 열린다. 경사도를 켜도 보기가 남는다.
  - 필터를 열면 모두 꺼져 있고, 엘리베이터를 켜면 보기가 끝나며 엘리베이터만 켜져 있다. 검색에서 명소를 고르면 보기가 끝나고 명소가 켜진다.
  - 정보창에서 마지막 하나를 빼면 보기가 끝난다.
  - 다크·위성·언어를 바꿔도 회색과 이름이 그대로다.
  - 담은 것이 없으면 버튼이 없다. 새로 고치면 평소 지도다. "사용법 다시 보기"를 누르면 보기가 끝난다.
- [ ] `npx playwright test favorites` 실패 확인
- [ ] 구현: 회색은 `#9CA3AF`(채움 0.10, 선 0.35, 위성은 채움 0.12·선 0.6). 건물 색을 되돌리는 곳이 여덟 군데라, 저마다 고치지 않고 `restStyle(id)` 하나로 모은다.
      지도는 `handleShowAll`처럼 `currentInsets()`만큼 비워 `fitBounds`(최대 18)한다. 담은 역의 자리는 `SUBWAY_STATIONS`에서 찾는다. 보는 중 표시는 시설 줄과 같은
      자리지만 따로 둔다. 시설 줄은 좁은 웹에서 숨고 시설 종류를 못 받으면 없다.
- [ ] 통과 확인 → 커밋 `feat: 즐겨찾기만 지도에 띄운다`

### Task 6: 문서와 마지막 확인

**Files:** Modify `docs/specs/2026-12-25-favorites-design.md`(정한 것), `docs/specs/2026-12-24-ux-remaining-design.md`의 5번 줄,
`docs/specs/2026-12-23-ux-mockup-match-design.md`의 갱신 표(시설 ☆)

- [ ] `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npx playwright test --workers=2` 모두 통과
- [ ] 운영 데이터로 목록과 즐겨찾기만 보기를 375×667과 1280×800, 밝은 화면·다크에서 찍어 본다
- [ ] 이 계획 문서를 지우고 커밋
