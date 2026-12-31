/**
 * Playwright E2E 목(mock) 백엔드 — Supabase/Next API를 네트워크 레벨에서 흉내낸다.
 * 실제 서버 없이 공개 지도·관리자 흐름을 결정론적으로 테스트하기 위한 것.
 *
 * ┌─ 구조 ──────────────────────────────────────────────────────────────┐
 * 1) 픽스처(고정 데이터): `types`(시설 유형 — 테스트마다 `state.facilityTypes`로 복사한다) · `colleges` · `polygon`(건물 형상).
 *    `createState()`가 이들을 조합해 테스트 1건의 초기 상태 `MockState`를 만든다.
 *      - 건물 1: 중앙도서관(id 1, 인문사회계)
 *      - 시설: `f-installed`(설치 경사로·건물 미소속) · `f-building`(건물 1 소속 엘리베이터)
 *              · `f-uninstalled`(미설치 주차)
 *      - 명소 1(다람쥐길) · 경사 2(수기) · 사진 1
 *
 * 2) 라우팅: `installMockBackend()`가 전역 `page.route`로 모든 요청을 가로챈다.
 *      - `/rest/v1/<table>` → `handleRest()`: PostgREST 흉내.
 *          GET·HEAD·POST·PATCH·DELETE 지원,
 *          `?id=eq.|in.(…)` / `?building_id=eq.|is.null|in.(…)` 필터, `app_settings`의 `?key=eq.` 필터,
 *          `?select=…`의 임베드 투영(`projectEmbeds`),
 *          `Accept: object+json`이면 단건(.single()) 응답.
 *          `admin_building_flags` 뷰와 `rpc/get_admin_building_summary`는
 *          `buildingFlags()` **한 곳**에서 나온다(아래 주석 참고).
 *          `rpc/swap_building_photo_order`는 `swapBuildingPhotos()`가 운영 함수의 판정을 흉내 낸다.
 *          `facility_types` 쓰기는 `?code=eq.`로 고르고(`writeFacilityType()`), `rpc/swap_facility_type_order`는
 *          `swapFacilityTypes()`가 흉내 낸다. 시설 행의 `facility_types` 임베드는 읽을 때 상태의 종류에서 만든다.
 *      - `/api/<route>`     → `handleApi()`: Next 라우트 핸들러 흉내(/api/buildings 등).
 *      - `/storage/v1/object/public/*` → 공개 버킷 이미지(빈 WebP 200).
 *      - `/auth/v1/*`       → 로그인·로그아웃·현재 유저 조회.
 *      - 타일/CDN/업로드 호스트(cartocdn·arcgis·unpkg·cdn.test·upload.test)는 abort 또는 빈 200.
 *
 * 3) `addInitScript`: 페이지 로드 전 브라우저 API 스텁 —
 *      인증 토큰(localStorage) · SpeechRecognition 제거(미지원 흉내) ·
 *      speechSynthesis(발화 텍스트를 `window.__spoken`에 기록) · navigator.geolocation(고정 좌표).
 *
 * 상태는 테스트마다 새로 생성되고 POST/PATCH/DELETE가 in-memory로 변형한다.
 * 특정 응답만 바꾸려면 `installMockBackend` 호출 뒤에 `page.route`를 추가하면(LIFO) 먼저
 * 실행되고, 조건이 안 맞을 때 `route.fallback()`으로 이 목에 위임하면 된다.
 * └─────────────────────────────────────────────────────────────────────┘
 */
import type { Page, Route } from "@playwright/test";

type Row = Record<string, unknown>;
export interface MockState {
  authenticated: boolean;
  /** `rpc/is_admin`의 답 */
  listedAdmin: boolean;
  /** 건물 사진·명소 사진 업로드(`/api/upload-building-photo`·`/api/upload-landmark-photo`)가 같이 센다 */
  photoUploadAttempts: number;
  /** 남은 횟수만큼 건물·명소 사진 업로드가 500으로 실패한다 */
  photoUploadFailuresRemaining: number;
  translationFailuresRemaining: number;
  /** 켜면 등록 요청 승인·거절이 요청 사진을 지우지 못하고 cleanupFailed로 답한다 */
  requestCleanupFails: boolean;
  /** `app_settings`의 `slope_bands` 값. undefined면 행이 없다 */
  slopeBands: unknown;
  /** 켜면 `slope_bands` 조회가 500으로 실패한다 */
  slopeBandsReadFails: boolean;
  /** POST /api/settings/slope-bands가 받은 본문 */
  slopeBandsPosts: unknown[];
  buildings: Row[];
  facilities: Row[];
  feedbackSubmissions: Row[];
  landmarks: Row[];
  slopes: Row[];
  photos: Row[];
  facilityPhotos: Row[];
  facilityRequests: Row[];
  facilityRequestPhotos: Row[];
  activityLogs: Row[];
  /** 브라우저가 `POST /api/activity-logs`로 보낸 실패 보고 */
  activityReports: Row[];
  /** 브라우저가 보낸 맞바꾸기 RPC 인자(화면 순서) */
  photoSwapRequests: { p_first: number; p_second: number }[];
  /** 시설 종류. 픽스처 `types`의 복사본이라 관리 화면의 쓰기가 반영된다 */
  facilityTypes: Row[];
  /** 브라우저가 보낸 종류 맞바꾸기 RPC 인자(화면 순서) */
  facilityTypeSwapRequests: { p_first: string; p_second: string }[];
  /** `/osm-stairs.geojson` 응답. null이면 404 */
  osmStairs: unknown;
}

// ── 픽스처(고정 데이터) ───────────────────────────────────────────────
// `types`는 테스트마다 `state.facilityTypes`로 복사해 쓰기를 반영하고, `colleges`는 조회에 그대로 돌려준다.
const types = [
  {
    code: "elevator",
    label: "엘리베이터",
    label_en: "Elevator",
    label_zh: "电梯",
    icon: "elevator",
    color: "#2D5FB0",
    sort_order: 1,
  },
  {
    code: "ramp",
    label: "경사로",
    label_en: "Ramp",
    label_zh: "坡道",
    icon: "trending-up",
    color: "#B25617",
    sort_order: 2,
  },
  {
    code: "parking",
    label: "장애인 주차",
    label_en: "Accessible parking",
    label_zh: "无障碍停车",
    icon: "square-parking",
    color: "#6D4AB0",
    sort_order: 3,
  },
];
const colleges = [
  {
    id: 1,
    name: "문과대학",
    name_en: "College of Liberal Arts",
    name_zh: "文科学院",
  },
];
const polygon = {
  type: "Feature",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [127.0319, 37.5891],
        [127.0324, 37.5891],
        [127.0324, 37.5895],
        [127.0319, 37.5895],
        [127.0319, 37.5891],
      ],
    ],
  },
  properties: {},
};

// 운영 buildings 표에서 지하철역은 폴리곤이 아니라 점(Point) geojson을 갖는다. 공용 픽스처에는 넣지 않고 필요한 테스트가 더한다.
export function stationBuildingRow(
  id: number,
  name: string,
  [lng, lat]: [number, number],
): Row {
  return {
    id,
    name,
    name_en: null,
    campus: null,
    college_id: null,
    is_deleted: false,
    geojson: {
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: {},
    },
    last_updated: "2026-07-22",
    colleges: null,
  };
}

/** 로그 화면 시나리오용 행. 칸 이름은 `activity_logs`와 같다. */
export function activityLogRow(overrides: Row): Row {
  return {
    occurred_at: "2026-10-19T05:00:00Z",
    recorded_at: overrides.occurred_at ?? "2026-10-19T05:00:00Z",
    level: "info",
    kind: "change",
    actor_kind: "admin",
    actor_id: "admin-user",
    actor_label: "성웅",
    action: "update",
    target_table: null,
    target_id: null,
    target_label: null,
    changes: null,
    reason_code: null,
    message: null,
    detail: null,
    client_event_id: null,
    ...overrides,
  };
}

function seedActivityLogs(): Row[] {
  return [
    activityLogRow({
      id: 5,
      occurred_at: "2026-10-19T05:02:00Z",
      target_table: "building_facilities",
      target_id: "f-ramp",
      target_label: "하나스퀘어 · 1층 경사로",
      changes: {
        is_installed: [true, false],
        floor_info: ["1층", "2층"],
        description: [null, "정문 옆"],
      },
    }),
    activityLogRow({
      id: 4,
      occurred_at: "2026-10-19T05:01:00Z",
      level: "warning",
      kind: "failure",
      actor_kind: "system",
      actor_id: null,
      actor_label: "자동 번역",
      action: "facility.translate",
      target_table: "building_facilities",
      target_label: "하나스퀘어 · 1층 경사로",
      reason_code: "translation_error",
      message: "자동 번역 실패: 번역 API 오류: 응답 없음",
      detail: { status: 502, error_message: "응답 없음" },
    }),
    activityLogRow({
      id: 3,
      occurred_at: "2026-10-19T04:40:00Z",
      recorded_at: "2026-10-19T04:52:00Z",
      level: "error",
      kind: "failure",
      actor_label: "김지원 선임연구원",
      action: "facility_photo.upload",
      target_table: "building_facilities",
      target_label: "중앙광장 · 승강기",
      reason_code: "payload_too_large",
      message: "시설 사진 업로드 실패: 파일 5.2MB가 서버 한도 4.5MB를 넘음",
      detail: {
        status: 413,
        code: "FUNCTION_PAYLOAD_TOO_LARGE",
        file_size: 5452595,
        limit: 4718592,
        route: "/api/upload-facility-photo",
      },
    }),
    activityLogRow({
      id: 2,
      occurred_at: "2026-10-18T09:00:00Z",
      action: "delete",
      target_table: "landmarks",
      target_label: "분수대",
      changes: { name: "분수대", lat: 37.5895, lng: 127.0324, icon: "⛲" },
    }),
    activityLogRow({
      id: 1,
      occurred_at: "2025-12-01T03:00:00Z",
      target_table: "buildings",
      target_label: "옛 학생회관",
      changes: { is_deleted: [false, true] },
    }),
  ];
}

// 테스트 1건의 초기 상태 생성(건물/시설/명소/경사/사진). 이후 in-memory로 변형됨.
function createState(authenticated: boolean): MockState {
  return {
    authenticated,
    listedAdmin: true,
    photoUploadAttempts: 0,
    photoUploadFailuresRemaining: 0,
    translationFailuresRemaining: 0,
    requestCleanupFails: false,
    slopeBands: undefined,
    slopeBandsReadFails: false,
    slopeBandsPosts: [],
    feedbackSubmissions: [],
    buildings: [
      {
        id: 1,
        name: "중앙도서관",
        name_en: "Central Library",
        campus: "인문사회계",
        college_id: 1,
        is_deleted: false,
        geojson: polygon,
        last_updated: "2026-07-22",
        colleges: colleges[0],
      },
    ],
    facilities: [
      {
        id: "f-installed",
        building_id: null,
        facility_code: "ramp",
        name: "중앙광장 경사로",
        name_en: "Central Plaza Ramp",
        name_zh: "中央广场坡道",
        translation_status: "translated",
        description: "정문 방향",
        description_en: "Toward the main gate",
        description_zh: "正门方向",
        floor_info: null,
        floor_info_en: null,
        floor_info_zh: null,
        is_installed: true,
        lat: 37.5894,
        lng: 127.0325,
        video_url: null,
        video_caption: null,
        facility_types: types[1],
        buildings: null,
        created_at: "2026-07-21T00:00:00Z",
        updated_at: "2026-07-22T03:00:00Z",
      },
      {
        id: "f-building",
        building_id: 1,
        facility_code: "elevator",
        name: "중앙 엘리베이터",
        name_en: "Central Elevator",
        name_zh: "中央电梯",
        translation_status: "translated",
        description: "1층 로비",
        description_en: "First-floor lobby",
        description_zh: "一层大厅",
        floor_info: "1층",
        floor_info_en: "Floor 1",
        floor_info_zh: "1层",
        is_installed: true,
        lat: 37.5893,
        lng: 127.0321,
        video_url: null,
        video_caption: null,
        facility_types: types[0],
        buildings: { name: "중앙도서관", name_en: "Central Library" },
        created_at: "2026-07-21T00:00:00Z",
        updated_at: "2026-07-22T02:00:00Z",
      },
      {
        id: "f-building-missing",
        building_id: 1,
        facility_code: "ramp",
        name: "북측 진입로",
        name_en: "North approach",
        name_zh: "北侧通道",
        translation_status: "translated",
        description: "공사 중",
        description_en: "Under construction",
        description_zh: "施工中",
        floor_info: null,
        floor_info_en: null,
        floor_info_zh: null,
        is_installed: false,
        lat: 37.5895,
        lng: 127.0322,
        video_url: null,
        video_caption: null,
        facility_types: types[1],
        buildings: { name: "중앙도서관", name_en: "Central Library" },
        created_at: "2026-07-21T00:00:01Z",
        updated_at: "2026-07-22T02:00:00Z",
      },
      {
        id: "f-building-untranslated",
        building_id: 1,
        facility_code: "elevator",
        name: "지하 1층 엘리베이터",
        name_en: null,
        name_zh: null,
        translation_status: "failed",
        description: "전 층",
        description_en: null,
        description_zh: null,
        floor_info: null,
        floor_info_en: null,
        floor_info_zh: null,
        is_installed: true,
        lat: 37.5892,
        lng: 127.0323,
        video_url: null,
        video_caption: null,
        facility_types: types[0],
        buildings: { name: "중앙도서관", name_en: "Central Library" },
        created_at: "2026-07-21T00:00:02Z",
        updated_at: "2026-07-22T02:00:00Z",
      },
      {
        id: "f-building-video",
        building_id: 1,
        facility_code: "parking",
        name: "지하 주차장 진입로",
        name_en: "Underground parking approach",
        name_zh: "地下停车场入口",
        translation_status: "translated",
        description: "지하 1층",
        description_en: "B1",
        description_zh: "地下一层",
        floor_info: null,
        floor_info_en: null,
        floor_info_zh: null,
        is_installed: true,
        lat: 37.5891,
        lng: 127.0324,
        video_url:
          "https://cdn.example.com/facility-videos/f-building-video/1.mp4",
        video_caption: "진입로 경사",
        facility_types: types[2],
        buildings: { name: "중앙도서관", name_en: "Central Library" },
        created_at: "2026-07-21T00:00:03Z",
        updated_at: "2026-07-22T02:00:00Z",
      },
      {
        id: "f-uninstalled",
        building_id: null,
        facility_code: "parking",
        name: "공사 중 주차구역",
        name_en: "Parking area under construction",
        name_zh: "施工中的停车区",
        translation_status: "translated",
        is_installed: false,
        lat: 37.5896,
        lng: 127.0328,
        facility_types: types[2],
        buildings: null,
        created_at: "2026-07-21T00:00:00Z",
        updated_at: "2026-07-22T01:00:00Z",
      },
    ],
    landmarks: [
      {
        id: "11111111-1111-1111-1111-111111111111",
        name: "다람쥐길",
        name_en: "Squirrel Trail",
        name_zh: "松鼠路",
        description: "학생들이 쉬어가는 길",
        description_en: "A quiet student trail",
        description_zh: "安静的学生步道",
        icon: "🐿️",
        lat: 37.58955,
        lng: 127.03225,
        photo_url: "https://cdn.test/landmark.webp",
        created_at: "2026-07-21T00:00:00Z",
        updated_at: "2026-07-22T00:00:00Z",
      },
    ],
    slopes: [
      {
        id: 1,
        name: "정문-중앙광장",
        gpx_file: null,
        kind: "slope",
        note: null,
        osm_way_id: null,
        segments: [
          { lat: 37.589, lng: 127.032 },
          { lat: 37.5892, lng: 127.0322, slope: 3, distance: 28.4 },
        ],
        created_at: "2026-07-21T00:00:00Z",
        updated_at: "2026-07-22T00:00:00Z",
      },
      {
        id: 2,
        name: "안암병원 정문 경사로",
        gpx_file: null,
        kind: "slope",
        note: null,
        osm_way_id: null,
        segments: [
          { lat: 37.5861, lng: 127.0268, ele: null },
          {
            lat: 37.5862,
            lng: 127.0269,
            ele: null,
            slope: 7.2,
            distance: 12.4,
          },
        ],
        created_at: "2026-08-30T00:00:00Z",
        updated_at: "2026-08-30T00:00:00Z",
      },
    ],
    facilityPhotos: [],
    facilityRequests: [],
    facilityRequestPhotos: [],
    activityLogs: seedActivityLogs(),
    activityReports: [],
    photoSwapRequests: [],
    facilityTypes: types.map((type) => ({ ...type })),
    facilityTypeSwapRequests: [],
    // 경로 1 끝에서 1.1m(394382780), 경로 2 끝에서 10m 밖(944932557)
    osmStairs: {
      type: "FeatureCollection",
      attribution: "© OpenStreetMap contributors",
      license: "ODbL-1.0",
      fetchedAt: "2026-11-06T00:00:00Z",
      features: [
        {
          type: "Feature",
          properties: { osmWayId: 394382780, name: "중앙광장 계단" },
          geometry: {
            type: "LineString",
            coordinates: [
              [127.0322, 37.58921],
              [127.0324, 37.5894],
            ],
          },
        },
        {
          type: "Feature",
          properties: { osmWayId: 944932557, name: null },
          geometry: {
            type: "LineString",
            coordinates: [
              [127.027, 37.5863],
              [127.0272, 37.5865],
            ],
          },
        },
      ],
    },
    photos: [
      {
        id: 1,
        building_id: 1,
        url: "https://cdn.test/library.webp?t=1700000000000",
        caption: "정문",
        caption_en: "Main entrance",
        caption_zh: "正门",
        sort_order: 0,
      },
    ],
  };
}

// ── 응답 헬퍼 & 조회 로직 ─────────────────────────────────────────────
// CORS 허용 헤더를 붙여 JSON으로 응답.
function json(
  route: Route,
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*", ...headers },
    body: JSON.stringify(body),
  });
}

// `?id=eq.<v>` → `<v>` 추출(PostgREST 필터 문법).
const filterId = (url: URL) => {
  const value = url.searchParams.get("id");
  return value?.startsWith("eq.") ? value.slice(3) : null;
};

// 쓰기 요청에 붙은 id 외 필터(`?updated_at=eq.<v>`)를
// 행에 대조한다. 실제 PostgREST는 이 조건을 쓰기에도 적용하므로, 여기서
// 무시하면 낙관적 잠금이 목 위에서만 통과한다.
const matchesWriteFilters = (row: Row, url: URL) => {
  for (const [key, value] of url.searchParams) {
    if (key === "id" || key === "select" || key === "columns") continue;
    if (value === "is.null" && row[key] != null) return false;
    if (value.startsWith("eq.") && String(row[key]) !== value.slice(3))
      return false;
  }
  return true;
};

// `in.("a","b")` → Set{a, b}. supabase-js의 `.in()`이 만드는 형태.
const parseInList = (value: string) =>
  new Set(
    value
      .slice(4, -1)
      .split(",")
      .map((item) => item.replace(/^"|"$/g, "")),
  );

// admin_building_flags 뷰가 내보내는 불리언 컬럼.
const FLAG_KEYS = [
  "missing_facility",
  "missing_photo",
  "missing_location",
  "stale_update",
  "translation_needed",
  "unplaced_facility",
] as const;

/**
 * `admin_building_flags` 뷰 흉내.
 *
 * 프로덕션에서는 요약 함수와 목록 필터가 이 뷰 **하나**를 본다. 그래야 카드
 * 숫자와 목록 개수가 갈라지지 않는다. mock도 같은 구조를 지켜야 그 계약이
 * E2E로 검증된다 — 여기서 조건을 두 벌로 두면 테스트가 초록불이어도 아무것도
 * 보장하지 못한다. 조건을 고칠 일이 생기면 이 함수만 고친다.
 */
function buildingFlags(state: MockState): Row[] {
  return state.buildings
    .filter((building) => !building.is_deleted)
    .map((building) => ({
      building_id: building.id,
      missing_facility: !state.facilities.some(
        (facility) => facility.building_id === building.id,
      ),
      missing_photo: !state.photos.some(
        (photo) => photo.building_id === building.id,
      ),
      missing_location: building.geojson == null,
      // 프로덕션은 `current_date - 365`지만 mock은 고정 날짜를 쓴다. 상대 날짜로
      // 두면 시간이 흐르면서 픽스처의 stale 여부가 조용히 뒤집혀 스위트가 터진다.
      stale_update:
        building.last_updated == null ||
        String(building.last_updated) < "2025-07-23",
      translation_needed: state.facilities.some(
        (facility) =>
          facility.building_id === building.id &&
          facility.translation_status !== "translated",
      ),
      unplaced_facility: state.facilities.some(
        (facility) =>
          facility.building_id === building.id &&
          (facility.lat == null || facility.lng == null),
      ),
    }));
}

// 테이블명 → 해당 상태 배열 매핑.
function table(state: MockState, name: string): Row[] {
  if (name === "buildings") return state.buildings;
  if (name === "building_facilities") return state.facilities;
  if (name === "landmarks") return state.landmarks;
  if (name === "slope_segments") return state.slopes;
  if (name === "building_photos") return state.photos;
  if (name === "facility_types") return state.facilityTypes;
  return [];
}

/** 시설 행의 종류 임베드를 상태의 종류에서 만든다 — 종류 이름을 고치면 시설 목록에도 보여야 한다. 상태에 없는 코드는 행이 든 값을 둔다 */
function withTypeEmbed(state: MockState, row: Row): Row {
  const type = state.facilityTypes.find(
    (item) => item.code === row.facility_code,
  );
  return type ? { ...row, facility_types: { ...type } } : row;
}

/**
 * `activity_logs` 조회 흉내: `level=eq.`와 로그 화면의 `(occurred_at, id)` 커서(`or=`)만 읽고
 * 최신순으로 돌려준다. 쪽 나누기(`limit`)는 공통 GET 처리가 한다.
 */
function activityLogRows(state: MockState, url: URL): Row[] {
  let result = [...state.activityLogs];
  const level = url.searchParams.get("level");
  if (level?.startsWith("eq."))
    result = result.filter((row) => row.level === level.slice(3));
  const cursor = url.searchParams
    .get("or")
    ?.match(/occurred_at\.lt\."([^"]+)".*id\.lt\.(\d+)/);
  if (cursor) {
    const at = Date.parse(cursor[1]);
    const id = Number(cursor[2]);
    result = result.filter((row) => {
      const time = Date.parse(String(row.occurred_at));
      return time < at || (time === at && Number(row.id) < id);
    });
  }
  return result.sort(
    (a, b) =>
      Date.parse(String(b.occurred_at)) - Date.parse(String(a.occurred_at)) ||
      Number(b.id) - Number(a.id),
  );
}

// 테이블 조회: 정적 테이블(colleges)은 즉시, app_settings는 `?key=eq.`로 거른 행을 반환,
// 나머지는 id·building_id 필터를 PostgREST처럼 적용해 걸러낸다.
function rows(state: MockState, name: string, url: URL): Row[] {
  if (name === "activity_logs") return activityLogRows(state, url);
  if (name === "colleges") return colleges;
  if (name === "app_settings") {
    const settings: Row[] = [
      {
        key: "feedback_emails",
        value: {
          to: "help@example.com",
          cc: "cc@example.com",
          subject: "[테스트] 피드백",
        },
      },
    ];
    if (state.slopeBands !== undefined)
      settings.push({ key: "slope_bands", value: state.slopeBands });
    const key = url.searchParams.get("key");
    return key?.startsWith("eq.")
      ? settings.filter((row) => row.key === key.slice(3))
      : settings;
  }
  if (name === "admin_building_flags") {
    let flagRows = buildingFlags(state);
    for (const key of FLAG_KEYS) {
      const filter = url.searchParams.get(key);
      if (filter?.startsWith("eq."))
        flagRows = flagRows.filter(
          (row) => String(row[key]) === filter.slice(3),
        );
    }
    return flagRows;
  }
  let result = [...table(state, name)];
  const idFilter = url.searchParams.get("id");
  if (idFilter?.startsWith("eq.")) {
    const id = idFilter.slice(3);
    result = result.filter((row) => String(row.id) === id);
  }
  // 플래그 필터가 거른 건물 id를 `.in()`으로 되돌려 준다. eq.만 처리하면 이
  // 필터가 통째로 무시돼 목록이 좁혀지지 않는다.
  if (idFilter?.startsWith("in.(")) {
    const ids = parseInList(idFilter);
    result = result.filter((row) => ids.has(String(row.id)));
  }
  if (name === "building_facilities") {
    const parent = url.searchParams.get("building_id");
    if (parent === "is.null")
      result = result.filter((row) => row.building_id == null);
    if (parent?.startsWith("eq."))
      result = result.filter(
        (row) => String(row.building_id) === parent.slice(3),
      );
    if (parent?.startsWith("in.(")) {
      const ids = parseInList(parent);
      result = result.filter((row) => ids.has(String(row.building_id)));
    }
    result = result.map((row) => withTypeEmbed(state, row));
  }
  if (
    name === "building_facilities" &&
    url.searchParams.get("select")?.includes("facility_photos(")
  ) {
    result = result.map((row) => ({
      ...row,
      facility_photos: state.facilityPhotos.filter(
        (photo) => photo.facility_id === row.id,
      ),
    }));
  }
  if (name === "building_photos") {
    const parent = url.searchParams.get("building_id");
    if (parent?.startsWith("eq."))
      result = result.filter(
        (row) => String(row.building_id) === parent.slice(3),
      );
  }
  const facilityCode = url.searchParams.get("facility_code");
  if (facilityCode?.startsWith("eq.")) {
    result = result.filter(
      (row) => String(row.facility_code) === facilityCode.slice(3),
    );
  }
  const installed = url.searchParams.get("is_installed");
  if (installed?.startsWith("eq.")) {
    result = result.filter(
      (row) => String(row.is_installed) === installed.slice(3),
    );
  }
  const deleted = url.searchParams.get("is_deleted");
  if (deleted?.startsWith("eq.")) {
    result = result.filter(
      (row) => String(row.is_deleted) === deleted.slice(3),
    );
  }
  const photoUrl = url.searchParams.get("photo_url");
  if (photoUrl === "is.null")
    result = result.filter((row) => row.photo_url == null);
  if (photoUrl === "not.is.null")
    result = result.filter((row) => row.photo_url != null);
  if (photoUrl === "neq.")
    result = result.filter(
      (row) => row.photo_url != null && row.photo_url !== "",
    );

  const orFilter = url.searchParams.get("or");
  if (orFilter) {
    const clauses = orFilter.replace(/^\(|\)$/g, "").split(",");
    result = result.filter((row) =>
      clauses.some((clause) => {
        const [column, operator, ...patternParts] = clause.split(".");
        if (operator !== "ilike") return false;
        const pattern = patternParts.join(".");
        const expression = pattern
          .split("*")
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*");
        return new RegExp(`^${expression}$`, "i").test(
          String(row[column] ?? ""),
        );
      }),
    );
  }

  const order = url.searchParams.get("order");
  if (order) {
    const rules = order.split(",").map((rule) => {
      const [column, direction, nulls] = rule.split(".");
      return {
        column,
        ascending: direction !== "desc",
        nullsFirst: nulls === "nullsfirst",
      };
    });
    result.sort((left, right) => {
      for (const rule of rules) {
        const a = left[rule.column];
        const b = right[rule.column];
        if (a == null && b == null) continue;
        if (a == null) return rule.nullsFirst ? -1 : 1;
        if (b == null) return rule.nullsFirst ? 1 : -1;
        // 문자열로만 비교하면 숫자 칸(sort_order·id)이 "10" < "9"로 놓인다
        const comparison =
          typeof a === "number" && typeof b === "number"
            ? a - b
            : String(a).localeCompare(String(b), "ko");
        if (comparison !== 0) return rule.ascending ? comparison : -comparison;
      }
      return 0;
    });
  }
  return result;
}

/**
 * `select=*, rel(a,b)`의 임베드 투영 흉내 — 임베드 객체를 나열된 컬럼으로 좁힌다.
 *
 * 픽스처를 통째로 돌려주면 프론트가 select에 넣지 않은 필드도 읽히기 때문에
 * "select 누락" 회귀가 목 위에서 전부 초록불이 된다. 좁혀야 그 계약이 검증된다.
 * 다만 좁히는 대상은 단건 임베드 객체뿐이다 — 배열(to-many) 임베드와 최상위
 * 컬럼은 그대로 나가므로 그쪽 select 누락은 여전히 드러나지 않는다.
 */
function projectEmbeds(result: Row[], select: string | null): Row[] {
  if (!select) return result;
  const embeds = [...select.matchAll(/(\w+)\(([^()]*)\)/g)].map((match) => ({
    name: match[1],
    columns: match[2].split(",").map((column) => column.trim()),
  }));
  if (embeds.length === 0) return result;
  return result.map((row) => {
    const projected = { ...row };
    for (const embed of embeds) {
      const value = projected[embed.name];
      if (Array.isArray(value)) {
        projected[embed.name] = value.map((item) =>
          Object.fromEntries(
            embed.columns
              .filter((column) => column in (item as Row))
              .map((column) => [column, (item as Row)[column]]),
          ),
        );
        continue;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const source = value as Row;
      projected[embed.name] = Object.fromEntries(
        embed.columns
          .filter((column) => column in source)
          .map((column) => [column, source[column]]),
      );
    }
    return projected;
  });
}

/**
 * `rpc/swap_building_photo_order` 흉내. 판정 순서와 SQLSTATE는 운영 함수(`20261025000000_add_building_photo_sort_order.sql`)를,
 * HTTP 상태는 PostgREST 규칙(`P0*` 500, `PTxyz` xyz, 그 밖 400)을 따른다. RLS 거부(`42501`)는 흉내 내지 않는다 — 그 경우는
 * 테스트가 응답을 덮어쓴다.
 */
function swapBuildingPhotos(
  route: Route,
  state: MockState,
  firstId: number,
  secondId: number,
) {
  const fail = (status: number, code: string, message: string) =>
    json(route, { code, message, details: null, hint: null }, status);
  if (firstId === secondId)
    return fail(400, "22023", "cannot swap a photo with itself");
  const first = state.photos.find((photo) => Number(photo.id) === firstId);
  const second = state.photos.find((photo) => Number(photo.id) === secondId);
  if (!first || !second) return fail(500, "P0002", "building photo not found");
  if (first.building_id !== second.building_id)
    return fail(400, "22023", "photos belong to different buildings");
  const firstOrder = Number(first.sort_order);
  const secondOrder = Number(second.sort_order);
  const between = state.photos.some(
    (photo) =>
      photo.building_id === first.building_id &&
      Number(photo.sort_order) > firstOrder &&
      Number(photo.sort_order) < secondOrder,
  );
  if (firstOrder > secondOrder || between)
    return fail(409, "PT409", "photos are no longer adjacent in this order");
  first.sort_order = secondOrder;
  second.sort_order = firstOrder;
  return route.fulfill({
    status: 204,
    headers: { "access-control-allow-origin": "*" },
    body: "",
  });
}

/**
 * `rpc/swap_facility_type_order` 흉내. 판정 순서와 SQLSTATE는 운영 함수(`20261026020000_add_facility_type_order_swap.sql`)를,
 * HTTP 상태는 `swapBuildingPhotos()`와 같은 규칙을 따른다. RLS 거부(`42501`)는 흉내 내지 않는다 — 그 경우는 테스트가 응답을 덮어쓴다.
 */
function swapFacilityTypes(
  route: Route,
  state: MockState,
  firstCode: string,
  secondCode: string,
) {
  const fail = (status: number, code: string, message: string) =>
    json(route, { code, message, details: null, hint: null }, status);
  if (firstCode === secondCode)
    return fail(400, "22023", "cannot swap a facility type with itself");
  const first = state.facilityTypes.find((type) => type.code === firstCode);
  const second = state.facilityTypes.find((type) => type.code === secondCode);
  if (!first || !second) return fail(500, "P0002", "facility type not found");
  const firstOrder = Number(first.sort_order);
  const secondOrder = Number(second.sort_order);
  const between = state.facilityTypes.some(
    (type) =>
      Number(type.sort_order) > firstOrder &&
      Number(type.sort_order) < secondOrder,
  );
  if (firstOrder > secondOrder || between)
    return fail(
      409,
      "PT409",
      "facility types are no longer adjacent in this order",
    );
  first.sort_order = secondOrder;
  second.sort_order = firstOrder;
  return route.fulfill({
    status: 204,
    headers: { "access-control-allow-origin": "*" },
    body: "",
  });
}

/**
 * `facility_types` 쓰기 흉내. 기본 키가 `code`라 `?code=eq.`로 고른다. 코드가 겹치면 `23505`, 시설이 쓰는 종류를 지우면 외래 키
 * `23503`(둘 다 PostgREST 409)이다. 번호 없이 들어온 종류는 운영 identity처럼 맨 뒤 번호를 받는다.
 */
function writeFacilityType(
  route: Route,
  state: MockState,
  url: URL,
  method: string,
) {
  const fail = (code: string, message: string) =>
    json(route, { code, message, details: null, hint: null }, 409);
  if (method === "POST") {
    const body = route.request().postDataJSON() as Row | Row[];
    const input = Array.isArray(body) ? body[0] : body;
    if (state.facilityTypes.some((type) => type.code === input.code))
      return fail(
        "23505",
        'duplicate key value violates unique constraint "facility_types_pkey"',
      );
    const created: Row = {
      label_en: null,
      label_zh: null,
      icon: "accessibility",
      color: "#666666",
      sort_order:
        Math.max(
          0,
          ...state.facilityTypes.map((type) => Number(type.sort_order)),
        ) + 1,
      ...input,
    };
    state.facilityTypes.push(created);
    return json(route, [created], 201);
  }
  const filter = url.searchParams.get("code");
  const code = filter?.startsWith("eq.") ? filter.slice(3) : null;
  const index = state.facilityTypes.findIndex((type) => type.code === code);
  if (index < 0) return json(route, []);
  if (method === "PATCH") {
    Object.assign(state.facilityTypes[index], route.request().postDataJSON());
    return json(route, [state.facilityTypes[index]]);
  }
  if (state.facilities.some((facility) => facility.facility_code === code))
    return fail(
      "23503",
      'update or delete on table "facility_types" violates foreign key constraint',
    );
  return json(route, state.facilityTypes.splice(index, 1));
}

// POST로 생성되는 새 행의 id 생성 규칙(테이블별).
function nextId(name: string, state: MockState) {
  if (name === "buildings")
    return Math.max(1, ...state.buildings.map((row) => Number(row.id))) + 1;
  if (name === "landmarks") return "22222222-2222-2222-2222-222222222222";
  if (name === "building_facilities") return "f-created";
  if (name === "slope_segments")
    return Math.max(1, ...state.slopes.map((row) => Number(row.id))) + 1;
  return Date.now();
}

// ── /rest/v1/* : PostgREST(GET·HEAD·POST·PATCH·DELETE) 흉내 ──────────────
// HEAD는 content-range로 개수만, GET은 배열(또는 object+json이면 단건),
// POST/PATCH/DELETE는 상태 배열을 직접 변형하고 변형된 행을 돌려준다.
async function handleRest(route: Route, state: MockState, url: URL) {
  const name = url.pathname.split("/rest/v1/")[1];
  const method = route.request().method();
  // 이 처리가 없으면 아래 공통 POST가 배열을 돌려주고, 레이아웃은 그것을 참으로 읽어 확인 없이 통과한다(설계 2026-10-19 8.4).
  if (name === "rpc/is_admin") return json(route, state.listedAdmin);
  if (name === "rpc/swap_building_photo_order" && method === "POST") {
    const args = route.request().postDataJSON() as {
      p_first: number;
      p_second: number;
    };
    state.photoSwapRequests.push(args);
    return swapBuildingPhotos(route, state, args.p_first, args.p_second);
  }
  if (name === "rpc/swap_facility_type_order" && method === "POST") {
    const args = route.request().postDataJSON() as {
      p_first: string;
      p_second: string;
    };
    state.facilityTypeSwapRequests.push(args);
    return swapFacilityTypes(route, state, args.p_first, args.p_second);
  }
  if (name === "facility_types" && method !== "GET" && method !== "HEAD")
    return writeFacilityType(route, state, url, method);
  if (name === "rpc/get_admin_building_summary") {
    // 프로덕션 함수와 같은 모양: 건물 단위 숫자는 플래그 뷰를 세고, 시설 단위
    // 숫자(등록된 시설·번역 필요 시설·위치 미등록 시설)는 시설을 뷰에 조인해 센다.
    const flags = buildingFlags(state);
    const activeIds = new Set(flags.map((flag) => flag.building_id));
    const linkedFacilities = state.facilities.filter(
      (facility) =>
        facility.building_id != null && activeIds.has(facility.building_id),
    );
    const countFlag = (key: (typeof FLAG_KEYS)[number]) =>
      flags.filter((flag) => flag[key]).length;
    return json(route, {
      registered_facility_count: linkedFacilities.length,
      missing_facility_count: countFlag("missing_facility"),
      missing_photo_count: countFlag("missing_photo"),
      missing_location_count: countFlag("missing_location"),
      stale_update_count: countFlag("stale_update"),
      translation_needed_count: linkedFacilities.filter(
        (facility) => facility.translation_status !== "translated",
      ).length,
      translation_needed_building_count: countFlag("translation_needed"),
      unplaced_facility_count: linkedFacilities.filter(
        (facility) => facility.lat == null || facility.lng == null,
      ).length,
      unplaced_facility_building_count: countFlag("unplaced_facility"),
    });
  }
  if (
    name === "app_settings" &&
    state.slopeBandsReadFails &&
    url.searchParams.get("key") === "eq.slope_bands"
  )
    return json(route, { code: "XX000", message: "boom" }, 500);
  const result = projectEmbeds(
    rows(state, name, url),
    url.searchParams.get("select"),
  );
  if (method === "HEAD") {
    return route.fulfill({
      status: 200,
      headers: {
        "access-control-expose-headers": "Content-Range",
        "content-range": `0-${Math.max(0, result.length - 1)}/${result.length}`,
      },
      body: "",
    });
  }
  if (method === "GET") {
    const single = route.request().headers().accept?.includes("object+json");
    const rangeHeader = route.request().headers().range;
    const rangeMatch = rangeHeader?.match(/^(\d+)-(\d+)$/);
    const offset = url.searchParams.get("offset");
    const limit = url.searchParams.get("limit");
    const from = rangeMatch
      ? Number(rangeMatch[1])
      : offset
        ? Number(offset)
        : 0;
    const to = rangeMatch
      ? Number(rangeMatch[2])
      : limit
        ? from + Number(limit) - 1
        : result.length - 1;
    const paged = rangeMatch || limit ? result.slice(from, to + 1) : result;
    const contentRange =
      result.length === 0
        ? "*/0"
        : `${from}-${from + Math.max(0, paged.length - 1)}/${result.length}`;
    return json(
      route,
      single ? (paged[0] ?? null) : paged,
      single && !result[0] ? 406 : 200,
      {
        "access-control-expose-headers": "Content-Range",
        "content-range": contentRange,
      },
    );
  }
  const body = (route.request().postDataJSON() ?? {}) as Row | Row[];
  const target = table(state, name);
  if (method === "POST") {
    const input = Array.isArray(body) ? body[0] : body;
    const created: Row = {
      id: nextId(name, state),
      created_at: "2026-07-21T01:00:00Z",
      updated_at: "2026-07-21T01:00:00Z",
      ...input,
    };
    if (name === "slope_segments") {
      created.kind ??= "slope";
      created.note ??= null;
      created.osm_way_id ??= null;
      // 운영의 slope_segments_osm_way_id_key와 같은 고유 인덱스(설계 4.1·6.7)
      if (
        created.osm_way_id !== null &&
        target.some((row) => row.osm_way_id === created.osm_way_id)
      )
        return json(
          route,
          {
            code: "23505",
            message:
              'duplicate key value violates unique constraint "slope_segments_osm_way_id_key"',
            details: null,
            hint: null,
          },
          409,
        );
    }
    if (name === "building_facilities") {
      created.facility_types =
        state.facilityTypes.find(
          (type) => type.code === created.facility_code,
        ) ?? null;
      created.buildings = null;
    }
    target.push(created);
    const single = route.request().headers().accept?.includes("object+json");
    return json(route, single ? created : [created], 201);
  }
  const id = filterId(url);
  const index = target.findIndex(
    (row) => String(row.id) === id && matchesWriteFilters(row, url),
  );
  if (method === "PATCH" && index >= 0) {
    Object.assign(target[index], body, {
      updated_at: "2026-07-23T00:00:00Z",
    });
    return json(route, [target[index]]);
  }
  if (method === "DELETE" && index >= 0) {
    return json(route, [target.splice(index, 1)[0]]);
  }
  return json(route, []);
}

// 제보함 상태 필터. 운영 매핑(inboxStatus)을 import하지 않고 따로 적는다.
const REQUEST_FILTER: Record<string, string[] | null> = {
  open: ["new", "reviewing"],
  new: ["new"],
  reviewing: ["reviewing"],
  done: ["approved", "rejected"],
  all: null,
};
// 운영 목록과 같은 쪽 크기(adminList의 ADMIN_PAGE_SIZE).
const INBOX_PAGE_SIZE = 20;

// 운영과 같은 정렬(created_at 내림차순, id 오름차순)로 자르고 쪽을 나눈다. total은 자르기 전 개수다.
function sortAndPage<T extends Row>(rows: T[], url: URL) {
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const sorted = [...rows].sort((a, b) => {
    const left = Date.parse(String(a.created_at ?? "")) || 0;
    const right = Date.parse(String(b.created_at ?? "")) || 0;
    if (left !== right) return right - left;
    return String(a.id) < String(b.id)
      ? -1
      : String(a.id) > String(b.id)
        ? 1
        : 0;
  });
  return {
    items: sorted.slice((page - 1) * INBOX_PAGE_SIZE, page * INBOX_PAGE_SIZE),
    total: sorted.length,
  };
}

const FEEDBACK_FILTER: Record<string, string[] | null> = {
  open: ["new", "reviewing"],
  new: ["new"],
  reviewing: ["reviewing"],
  done: ["resolved"],
  all: null,
};

// ── /api/* : Next 라우트 핸들러 흉내 ─────────────────────────────────────
// 공개 데이터(buildings/facilities/landmarks/slopes)와 관리자 액션(번역·사진/영상
// 업로드·설정)을 상태 기반으로 응답. 매칭 안 되는 /api/*는 { ok: true }.
async function handleApi(route: Route, state: MockState, url: URL) {
  const path = url.pathname;
  if (path === "/api/activity-logs") {
    const body = (route.request().postDataJSON() ?? {}) as { reports?: Row[] };
    state.activityReports.push(...(body.reports ?? []));
    return json(route, { accepted: body.reports?.length ?? 0 });
  }
  if (path === "/api/buildings") {
    return json(route, {
      type: "FeatureCollection",
      features: state.buildings
        .filter((row) => !row.is_deleted)
        .map((row) => ({
          ...(row.geojson as Row),
          properties: {
            id: row.id,
            name: row.name,
            name_en: row.name_en,
          },
        })),
    });
  }
  if (path === "/api/facility-requests" && route.request().method() === "GET") {
    const statuses =
      REQUEST_FILTER[url.searchParams.get("status") ?? "open"] ?? null;
    const building = Number(url.searchParams.get("building"));
    const filtered = state.facilityRequests
      .filter((row) => !statuses || statuses.includes(String(row.status)))
      .filter((row) => !building || row.building_id === building);
    const { items: pageRows, total } = sortAndPage(filtered, url);
    const items = pageRows.map((row) => {
      const photos = state.facilityRequestPhotos.filter(
        (photo) => photo.request_id === row.id,
      );
      return {
        id: row.id,
        building_id: row.building_id,
        building_name:
          state.buildings.find((b) => b.id === row.building_id)?.name ?? null,
        facility_code: row.facility_code,
        name: row.name ?? null,
        description: row.description ?? null,
        floor_info: row.floor_info ?? null,
        has_location: row.lat != null && row.lng != null,
        status: row.status,
        created_at: row.created_at,
        facility_id: row.facility_id ?? null,
        photo_count: photos.length,
        thumbnail_url: photos.length
          ? "https://cdn.test/request-thumb.webp"
          : null,
      };
    });
    return json(route, { items, total });
  }
  if (path === "/api/inbox-counts") {
    return json(route, {
      requests: state.facilityRequests.filter((row) => row.status === "new")
        .length,
      feedback: state.feedbackSubmissions.filter(
        (row) => (row.status ?? "new") === "new",
      ).length,
    });
  }
  if (path === "/api/facility-types/usage") {
    // 운영 라우트와 같은 기준: 시설은 모두, 등록 요청은 검토 대기(new·reviewing)만 센다
    return json(
      route,
      Object.fromEntries(
        state.facilityTypes.map((type) => [
          type.code,
          {
            facilities: state.facilities.filter(
              (facility) => facility.facility_code === type.code,
            ).length,
            pendingRequests: state.facilityRequests.filter(
              (request) =>
                request.facility_code === type.code &&
                ["new", "reviewing"].includes(String(request.status)),
            ).length,
          },
        ]),
      ),
    );
  }
  if (
    path === "/api/facility-requests" &&
    route.request().method() === "POST"
  ) {
    const body = route.request().postDataJSON() as {
      buildingId: number;
      fields: Row;
      turnstileToken: string;
    };
    const id = `00000000-0000-4000-8000-${String(state.facilityRequests.length + 1).padStart(12, "0")}`;
    state.facilityRequests.push({
      id,
      building_id: body.buildingId,
      ...body.fields,
      status: "new",
      created_at: "2026-10-08T00:00:00Z",
      reviewed_at: null,
      facility_id: null,
      turnstile_token: body.turnstileToken,
    });
    return json(route, { id, uploadToken: `${id}.9999999999999.sig` }, 201);
  }
  const photoUpload = path.match(/^\/api\/facility-requests\/([^/]+)\/photos$/);
  if (photoUpload) {
    const requestId = photoUpload[1];
    // 실제 라우트처럼 토큰은 헤더로만 받는다(요청 생성 대역이 준 값).
    if (
      route.request().headers()["x-upload-token"] !==
      `${requestId}.9999999999999.sig`
    )
      return json(route, { error: "token" }, 403);
    const count = state.facilityRequestPhotos.filter(
      (photo) => photo.request_id === requestId,
    ).length;
    if (count >= 3) return json(route, { error: "full" }, 409);
    const photoId = `rp-${state.facilityRequestPhotos.length + 1}`;
    state.facilityRequestPhotos.push({
      id: photoId,
      request_id: requestId,
      storage_path: `${requestId}/${photoId}.webp`,
      sort_order: count,
    });
    return json(route, { id: photoId }, 201);
  }
  const requestAction = path.match(
    /^\/api\/facility-requests\/([^/]+)(?:\/(status|reject|cleanup|approve))?$/,
  );
  if (requestAction) {
    const [, requestId, action] = requestAction;
    const row = state.facilityRequests.find((item) => item.id === requestId);
    if (!row) return json(route, { error: "요청이 없어요" }, 404);
    const photos = () =>
      state.facilityRequestPhotos.filter(
        (photo) => photo.request_id === requestId,
      );
    const removePhotos = () => {
      state.facilityRequestPhotos = state.facilityRequestPhotos.filter(
        (photo) => photo.request_id !== requestId,
      );
    };
    const open = row.status === "new" || row.status === "reviewing";
    if (!action) {
      const building = state.buildings.find(
        (item) => item.id === row.building_id,
      );
      return json(route, {
        ...row,
        building: building
          ? { id: building.id, name: building.name, geojson: building.geojson }
          : null,
        photos: photos().map((photo) => ({
          id: photo.id,
          sort_order: photo.sort_order,
          // 서명 주소 발급 실패를 흉내낸다.
          url: photo.unsigned ? null : `https://cdn.test/${photo.id}.webp`,
        })),
      });
    }
    if (action === "status") {
      const { status } = route.request().postDataJSON() as { status: string };
      const from = status === "reviewing" ? "new" : "reviewing";
      if (row.status !== from)
        return json(
          route,
          { error: "이미 처리됐거나 상태가 바뀐 요청이에요" },
          409,
        );
      row.status = status;
      return json(route, { status });
    }
    if (action === "reject") {
      if (!open) return json(route, { error: "이미 처리된 요청이에요" }, 409);
      row.status = "rejected";
      if (!state.requestCleanupFails) removePhotos();
      return json(route, {
        ok: true,
        cleanupFailed: state.requestCleanupFails,
      });
    }
    if (action === "cleanup") {
      removePhotos();
      return json(route, { ok: true });
    }
    if (!open) return json(route, { error: "이미 처리된 요청이에요" }, 409);
    if (state.buildings.find((item) => item.id === row.building_id)?.is_deleted)
      return json(
        route,
        { error: "삭제된 건물의 요청이에요. 건물을 복구한 뒤 승인해 주세요" },
        409,
      );
    const { fields, photoIds } = route.request().postDataJSON() as {
      fields: Row;
      photoIds: string[];
    };
    if (fields.lat == null || fields.lng == null)
      return json(route, { error: "지도에서 위치를 찍어 주세요" }, 400);
    const facilityId = `f-approved-${requestId.slice(-4)}`;
    state.facilities.push({
      id: facilityId,
      building_id: row.building_id,
      ...fields,
      translation_status: "pending",
      facility_types:
        state.facilityTypes.find(
          (type) => type.code === fields.facility_code,
        ) ?? null,
      created_at: "2026-10-08T00:00:00Z",
      updated_at: "2026-10-08T00:00:00Z",
    });
    photoIds.forEach((photoId, index) =>
      state.facilityPhotos.push({
        id: `fp-${photoId}`,
        facility_id: facilityId,
        storage_path: `${facilityId}/${photoId}.webp`,
        sort_order: index,
        created_at: "2026-10-08T00:00:00Z",
      }),
    );
    row.status = "approved";
    row.facility_id = facilityId;
    if (!state.requestCleanupFails) removePhotos();
    return json(route, {
      facilityId,
      cleanupFailed: state.requestCleanupFails,
    });
  }
  if (path === "/api/facilities")
    return json(
      route,
      state.facilities
        .filter(
          (row) =>
            row.is_installed &&
            !state.buildings.find((building) => building.id === row.building_id)
              ?.is_deleted,
        )
        .map((row) => withTypeEmbed(state, row)),
    );
  if (path === "/api/landmarks") return json(route, state.landmarks);
  // 실제 라우트는 id·name·kind·note·segments만 select한다. 넓게 돌려주면 공개 지도가
  // 응답에 없는 필드에 기대도 e2e가 초록으로 남는다.
  if (path === "/api/slopes")
    return json(
      route,
      state.slopes.map((row) => ({
        id: row.id,
        name: row.name,
        kind: row.kind ?? "slope",
        note: row.note ?? null,
        segments: row.segments,
      })),
    );
  if (path === "/api/feedback") {
    const submission = route.request().postDataJSON() as Row;
    state.feedbackSubmissions.push({
      id: `fb-${state.feedbackSubmissions.length + 1}`,
      status: "new",
      created_at: "2026-10-08T00:00:00Z",
      ...submission,
    });
    return json(route, { ok: true }, 201);
  }
  if (path === "/api/admin-feedback") {
    const statuses =
      FEEDBACK_FILTER[url.searchParams.get("status") ?? "open"] ?? null;
    const filtered = state.feedbackSubmissions
      .filter(
        (row) => !statuses || statuses.includes(String(row.status ?? "new")),
      )
      .map((row) => ({
        id: row.id,
        feedback_type: row.feedback_type ?? row.type,
        content: row.content,
        page_url: row.page_url ?? row.pageUrl ?? null,
        status: row.status ?? "new",
        created_at: row.created_at ?? "2026-10-08T00:00:00Z",
      }));
    const { items, total } = sortAndPage(filtered, url);
    return json(route, { items, total });
  }
  const feedbackPatch = path.match(/^\/api\/admin-feedback\/([^/]+)$/);
  if (feedbackPatch) {
    const row = state.feedbackSubmissions.find(
      (item) => item.id === feedbackPatch[1],
    );
    if (!row) return json(route, { error: "피드백이 없어요" }, 404);
    row.status = (route.request().postDataJSON() as { status: string }).status;
    return json(route, { status: row.status });
  }
  if (path.startsWith("/api/revalidate-")) return json(route, { ok: true });
  if (path === "/api/translate") {
    if (state.translationFailuresRemaining > 0) {
      state.translationFailuresRemaining -= 1;
      return json(route, { error: "테스트 번역 실패" }, 500);
    }
    const { texts } = route.request().postDataJSON() as {
      texts: Record<string, string>;
    };
    return json(route, {
      en: Object.fromEntries(
        Object.keys(texts).map((key) => [key, `EN ${texts[key]}`]),
      ),
      zh: Object.fromEntries(
        Object.keys(texts).map((key) => [key, `ZH ${texts[key]}`]),
      ),
    });
  }
  if (path === "/api/translate-facility") {
    const { facilityId } = route.request().postDataJSON() as {
      facilityId: string;
    };
    const facility = state.facilities.find((row) => row.id === facilityId);
    if (!facility) return json(route, { error: "시설이 없어요" }, 404);
    if (state.translationFailuresRemaining > 0) {
      state.translationFailuresRemaining -= 1;
      facility.translation_status = "failed";
      return json(route, { error: "테스트 번역 실패" }, 502);
    }
    for (const field of ["name", "description", "floor_info"]) {
      const text = String(facility[field] ?? "").trim();
      facility[`${field}_en`] = text ? `EN ${text}` : null;
      facility[`${field}_zh`] = text ? `ZH ${text}` : null;
    }
    facility.translation_status = "translated";
    return json(route, { status: "translated" });
  }
  if (path === "/api/upload-landmark-photo") {
    state.photoUploadAttempts += 1;
    if (state.photoUploadFailuresRemaining > 0) {
      state.photoUploadFailuresRemaining -= 1;
      return json(route, { error: "테스트 업로드 실패" }, 500);
    }
    const rawBody = route.request().postData() ?? "";
    const landmarkId = rawBody.match(
      /name="landmarkId"\r?\n\r?\n([^\r\n]+)/,
    )?.[1];
    const landmark = landmarkId
      ? state.landmarks.find((row) => row.id === landmarkId)
      : state.landmarks.at(-1);
    if (landmark)
      landmark.photo_url = "https://cdn.test/uploaded-landmark.webp";
    return json(route, { photoUrl: "https://cdn.test/uploaded-landmark.webp" });
  }
  if (path === "/api/upload-building-photo") {
    state.photoUploadAttempts += 1;
    if (state.photoUploadFailuresRemaining > 0) {
      state.photoUploadFailuresRemaining -= 1;
      return json(route, { error: "테스트 업로드 실패" }, 500);
    }
    const rawBody = route.request().postData() ?? "";
    const buildingIdMatch = rawBody.match(/name="buildingId"\r?\n\r?\n(\d+)/);
    const buildingId = Number(buildingIdMatch?.[1] ?? 1);
    const id =
      Math.max(0, ...state.photos.map((photo) => Number(photo.id))) + 1;
    // 운영은 DB 트리거가 그 건물의 마지막 번호 + 1을 매긴다
    const sortOrder =
      Math.max(
        -1,
        ...state.photos
          .filter((photo) => photo.building_id === buildingId)
          .map((photo) => Number(photo.sort_order ?? -1)),
      ) + 1;
    const photo = {
      id,
      building_id: buildingId,
      url: `https://cdn.test/uploaded-building-${id}.webp`,
      caption: null,
      caption_en: null,
      caption_zh: null,
      sort_order: sortOrder,
      created_at: "2026-07-23T00:00:00Z",
    };
    state.photos.push(photo);
    return json(route, { id: photo.id, url: photo.url });
  }
  if (path === "/api/upload-facility-photo") {
    const rawBody = route.request().postData() ?? "";
    const facilityId =
      rawBody.match(/name="facilityId"\r?\n\r?\n([^\r\n]+)/)?.[1] ?? "";
    const used = new Set(
      state.facilityPhotos
        .filter((photo) => photo.facility_id === facilityId)
        .map((photo) => photo.sort_order),
    );
    // 실제 라우트처럼 비어 있는 가장 작은 슬롯을 쓴다.
    const slot = [0, 1, 2].find((index) => !used.has(index));
    if (slot === undefined)
      return json(route, { error: "사진은 3장까지예요" }, 409);
    const sequence = state.facilityPhotos.length + 1;
    const photo = {
      id: `fp-up-${sequence}`,
      facility_id: facilityId,
      storage_path: `${facilityId}/up-${sequence}.webp`,
      sort_order: slot,
      created_at: new Date(Date.UTC(2026, 9, 9, 0, 0, sequence)).toISOString(),
    };
    state.facilityPhotos.push(photo);
    return json(route, { id: photo.id, storage_path: photo.storage_path });
  }
  if (path === "/api/delete-facility-photos") {
    const { facilityId } = route.request().postDataJSON() as {
      facilityId: string;
    };
    state.facilityPhotos = state.facilityPhotos.filter(
      (photo) => photo.facility_id !== facilityId,
    );
    return json(route, { ok: true });
  }
  if (path === "/api/delete-facility-photo") {
    const { photoId } = route.request().postDataJSON() as { photoId: string };
    state.facilityPhotos = state.facilityPhotos.filter(
      (photo) => photo.id !== photoId,
    );
    return json(route, { ok: true });
  }
  if (path === "/api/delete-landmark-photo") {
    const { landmarkId } = route.request().postDataJSON() as {
      landmarkId: string;
    };
    const landmark = state.landmarks.find((row) => row.id === landmarkId);
    if (landmark) landmark.photo_url = null;
    return json(route, { ok: true });
  }
  if (path === "/api/facility-video-presign") {
    const { posterSize } = route.request().postDataJSON() as {
      posterSize?: number;
    };
    const withPoster = posterSize !== undefined;
    return json(route, {
      presignedUrl: "https://upload.test/video",
      publicUrl: "https://cdn.test/video.mp4",
      posterPresignedUrl: withPoster ? "https://upload.test/poster" : null,
      posterPublicUrl: withPoster ? "https://cdn.test/video.jpg" : null,
    });
  }
  if (path === "/api/facility-video-confirm") {
    const { facilityId, videoUrl, posterUrl } = route
      .request()
      .postDataJSON() as {
      facilityId: string;
      videoUrl: string;
      posterUrl?: string;
    };
    const facility = state.facilities.find((row) => row.id === facilityId);
    if (facility) {
      facility.video_url = videoUrl;
      facility.video_poster_url = posterUrl ?? null;
    }
    return json(route, { ok: true });
  }
  if (path === "/api/delete-facility-video") {
    const { facilityId } = route.request().postDataJSON() as {
      facilityId: string;
    };
    const facility = state.facilities.find((row) => row.id === facilityId);
    if (facility) {
      facility.video_url = null;
      facility.video_poster_url = null;
    }
    return json(route, { ok: true });
  }
  if (path === "/api/settings/slope-bands") {
    const body = route.request().postDataJSON() as unknown;
    state.slopeBandsPosts.push(body);
    state.slopeBands = body;
    return json(route, { ok: true, value: body });
  }
  if (path === "/api/settings/feedback-emails") {
    return json(
      route,
      route.request().method() === "GET"
        ? { value: "help@example.com" }
        : { ok: true },
    );
  }
  return json(route, { ok: true });
}

// ── 진입점 ───────────────────────────────────────────────────────────
// 테스트 beforeEach에서 호출. 브라우저 API 스텁(addInitScript)을 심고, 이후
// 모든 네트워크 요청을 위 핸들러들로 라우팅한다. 생성된 state를 반환하므로
// 테스트에서 초기 데이터를 참조할 수 있다.
// options.authenticated: 관리자 세션으로 시작할지 / options.currentLocation: geolocation 좌표(null이면 거부) / options.geolocationDelayMs: 응답 지연.
export async function installMockBackend(
  page: Page,
  options: {
    authenticated?: boolean;
    failPhotoUploads?: number;
    failTranslations?: number;
    /** null이면 위치 권한 거부로 응답한다 */
    currentLocation?: {
      latitude: number;
      longitude: number;
      accuracy?: number;
    } | null;
    /** 위치 응답을 늦춘다(ms) */
    geolocationDelayMs?: number;
    /** false면 `rpc/is_admin`이 거짓을 돌려준다 — 로그인은 되지만 관리자 목록에 없는 계정 */
    listedAdmin?: boolean;
    /** 웹 지도 메뉴는 저장 값이 없으면 펼쳐진다. false면 접어 둔다 */
    expandMapMenu?: boolean;
    /** 첫 방문 가이드를 띄운다. 기본은 이미 본 것으로 둔다 */
    firstVisit?: boolean;
    /** 저장 값이 없으면 `ku_theme`를 이 값으로 둔다(docs/specs/2026-10-28-dark-mode-design.md 5.3) */
    theme?: "dark";
    /** 저장 값이 없으면 `ku_font_scale`를 이 값으로 둔다(docs/specs/2026-10-28-font-scale-design.md 5.3) */
    /** 세 단계였을 때의 이름이나 백분율 문자열(docs/specs/2026-10-29-map-buttons-feedback-design.md 4.2) */
    fontScale?:
      | "small"
      | "normal"
      | "large"
      | `${90 | 100 | 110 | 120 | 130 | 140 | 150}`;
  } = {},
) {
  const state = createState(Boolean(options.authenticated));
  state.listedAdmin = options.listedAdmin ?? true;
  state.photoUploadFailuresRemaining = options.failPhotoUploads ?? 0;
  state.translationFailuresRemaining = options.failTranslations ?? 0;
  // 1) 페이지 로드 전 브라우저 API 스텁(인증 토큰·음성·위치). 실제 권한/기기 없이 결정론적.
  await page.addInitScript(
    ({
      authenticated,
      currentLocation,
      geolocationDelayMs,
      expandMapMenu,
      firstVisit,
      theme,
      fontScale,
    }) => {
      // 시험이 먼저 넣은 값과 새로 고침 뒤의 값은 그대로 둔다
      if (!expandMapMenu && localStorage.getItem("ku_menu_collapsed") === null)
        localStorage.setItem("ku_menu_collapsed", "true");
      if (!firstVisit) localStorage.setItem("ku_guide_seen", "true");
      if (theme && localStorage.getItem("ku_theme") === null)
        localStorage.setItem("ku_theme", theme);
      if (fontScale && localStorage.getItem("ku_font_scale") === null)
        localStorage.setItem("ku_font_scale", fontScale);
      if (authenticated) {
        localStorage.setItem(
          "sb-127-auth-token",
          JSON.stringify({
            access_token: "e2e-access-token",
            refresh_token: "e2e-refresh-token",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: {
              id: "admin-user",
              email: "admin@example.com",
              aud: "authenticated",
              role: "authenticated",
            },
          }),
        );
      }
      delete (window as typeof window & { SpeechRecognition?: unknown })
        .SpeechRecognition;
      delete (window as typeof window & { webkitSpeechRecognition?: unknown })
        .webkitSpeechRecognition;
      const currentWindow = window as typeof window & {
        __spoken?: string;
        __speechCancelled?: boolean;
      };
      class Utterance {
        text: string;
        lang = "ko-KR";
        onend: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      Object.defineProperty(window, "SpeechSynthesisUtterance", {
        value: Utterance,
      });
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          speak(value: Utterance) {
            currentWindow.__spoken = value.text;
            setTimeout(() => value.onend?.(), 0);
          },
          cancel() {
            currentWindow.__speechCancelled = true;
          },
        },
      });
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition(
            success: PositionCallback,
            error?: PositionErrorCallback | null,
          ) {
            const respond = () => {
              if (currentLocation) {
                success({ coords: currentLocation } as GeolocationPosition);
              } else {
                error?.({
                  code: 1,
                  message: "User denied Geolocation",
                } as GeolocationPositionError);
              }
            };
            if (geolocationDelayMs > 0) setTimeout(respond, geolocationDelayMs);
            else respond();
          },
        },
      });
    },
    {
      authenticated: state.authenticated,
      currentLocation:
        options.currentLocation === undefined
          ? { latitude: 37.5893, longitude: 127.0327 }
          : options.currentLocation,
      geolocationDelayMs: options.geolocationDelayMs ?? 0,
      expandMapMenu: options.expandMapMenu ?? true,
      firstVisit: options.firstVisit ?? false,
      theme: options.theme ?? null,
      fontScale: options.fontScale ?? null,
    },
  );

  // 2) 전역 라우트 인터셉트: 외부 타일/CDN은 차단, auth/rest/api는 위 핸들러로 위임.
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (
      ["cartocdn.com", "arcgisonline.com", "unpkg.com"].some((host) =>
        url.hostname.includes(host),
      )
    ) {
      return route.abort();
    }
    if (url.hostname === "cdn.test")
      return route.fulfill({
        status: 200,
        contentType: "image/webp",
        body: "",
      });
    if (url.hostname === "upload.test") {
      return route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        body: "",
      });
    }

    if (url.hostname === "challenges.cloudflare.com") {
      // 실제 위젯 대신 즉시 토큰을 주는 대역.
      return route.fulfill({
        status: 200,
        contentType: "application/javascript",
        // 렌더마다 다른 토큰을 줘 화면이 새 토큰을 받았는지 가릴 수 있게 한다.
        body: `window.turnstile = { n: 0, render(el, o) { const n = ++this.n; setTimeout(() => o.callback("e2e-turnstile-token-" + n), 0); return "w" + n; }, remove() {} };`,
      });
    }

    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      return route.fulfill({
        status: 200,
        contentType: "image/webp",
        body: "",
      });
    }

    if (url.pathname.startsWith("/auth/v1/")) {
      if (url.pathname.endsWith("/token")) {
        const credentials = request.postDataJSON() as { email?: string };
        if (credentials.email !== "admin@example.com")
          return json(route, { message: "Invalid login credentials" }, 400);
        state.authenticated = true;
        return json(route, {
          access_token: "e2e-access-token",
          refresh_token: "e2e-refresh-token",
          token_type: "bearer",
          expires_in: 3600,
          user: {
            id: "admin-user",
            email: "admin@example.com",
            aud: "authenticated",
            role: "authenticated",
          },
        });
      }
      if (url.pathname.endsWith("/logout")) {
        state.authenticated = false;
        return json(route, {});
      }
      if (url.pathname.endsWith("/user")) {
        return state.authenticated
          ? json(route, {
              id: "admin-user",
              email: "admin@example.com",
              aud: "authenticated",
              role: "authenticated",
            })
          : json(route, { message: "not authenticated" }, 401);
      }
    }
    if (url.pathname === "/osm-stairs.geojson")
      return state.osmStairs === null
        ? route.fulfill({ status: 404, body: "" })
        : json(route, state.osmStairs);
    if (url.pathname.startsWith("/rest/v1/"))
      return handleRest(route, state, url);
    if (url.pathname.startsWith("/api/")) return handleApi(route, state, url);
    return route.continue();
  });
  return state;
}
