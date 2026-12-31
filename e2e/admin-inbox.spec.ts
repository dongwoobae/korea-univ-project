import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import {
  leaveDialog,
  adminNav,
  locationNotice,
} from "./support/adminWorkspace";

type ColumnName = "신규" | "확인 중" | "처리 완료";

function seedRequests(state: MockState) {
  const base = {
    building_id: 1,
    name: null,
    description: null,
    lat: null,
    lng: null,
    created_at: "2026-10-08T00:00:00Z",
    reviewed_at: null,
    facility_id: null,
  };
  state.facilityRequests.push(
    {
      ...base,
      id: "00000000-0000-4000-8000-000000000001",
      facility_code: "elevator",
      floor_info: "3층",
      status: "new",
      lat: 37.5894,
      lng: 127.0325,
    },
    {
      ...base,
      id: "00000000-0000-4000-8000-000000000002",
      facility_code: "ramp",
      floor_info: "1층",
      status: "reviewing",
    },
    {
      ...base,
      id: "00000000-0000-4000-8000-000000000003",
      facility_code: "elevator",
      floor_info: "2층",
      status: "rejected",
    },
  );
  state.facilityRequestPhotos.push(
    {
      id: "rp-1",
      request_id: "00000000-0000-4000-8000-000000000001",
      storage_path: "x/1.webp",
      sort_order: 0,
    },
    {
      id: "rp-2",
      request_id: "00000000-0000-4000-8000-000000000001",
      storage_path: "x/2.webp",
      sort_order: 1,
    },
  );
}

function seedFeedback(state: MockState) {
  state.feedbackSubmissions.push(
    {
      id: "fb-1",
      feedback_type: "error",
      content: "중앙도서관 경사로 위치가 틀려요",
      page_url: "https://campus.example/",
      status: "new",
      created_at: "2026-10-08T00:00:00Z",
    },
    {
      id: "fb-2",
      feedback_type: "feature",
      content: "영문 이름도 검색되면 좋겠어요",
      page_url: null,
      status: "reviewing",
      created_at: "2026-10-07T00:00:00Z",
    },
  );
}

// 열은 region(이름 = 열 이름), 카드는 그 안 list의 listitem 하나다.
function column(page: Page, name: ColumnName) {
  return page.getByRole("region", { name, exact: true });
}

function cards(page: Page, name: ColumnName) {
  return column(page, name).getByRole("listitem");
}

async function openInbox(page: Page, search = "") {
  await page.goto(`/admin/dashboard/inbox${search}`);
  return cards(page, "신규");
}

test.describe("제보함 — 보드", () => {
  test("B1: 메뉴 배지는 신규 수고, 카드는 상태별 열로 나뉜다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    await openInbox(page);

    await expect(
      adminNav(page).getByRole("link", { name: /제보함/ }),
    ).toContainText("1");
    await expect(cards(page, "신규")).toHaveCount(1);
    await expect(cards(page, "신규").first()).toContainText("엘리베이터");
    await expect(cards(page, "신규").first()).toContainText("사진 2");
    await expect(cards(page, "신규").first()).toContainText("등록 요청");
    await expect(cards(page, "확인 중")).toHaveCount(1);
    await expect(cards(page, "확인 중").first()).toContainText("경사로");
    await expect(cards(page, "처리 완료")).toHaveCount(1);
    await expect(cards(page, "처리 완료").first()).toContainText("거절됨");
    for (const name of ["신규", "확인 중", "처리 완료"] as const) {
      await expect(
        column(page, name).getByTestId("inbox-column-count"),
      ).toHaveText("1");
    }
    await expect(page.getByText("처리 전 2건")).toBeVisible();
  });
});

function drawerOf(page: Page) {
  return page.getByRole("dialog", { name: /등록 요청/ });
}

function dimOf(page: Page) {
  return page.getByTestId("inbox-drawer-dim");
}

async function openFirstNew(page: Page) {
  const list = await openInbox(page);
  await list.first().getByRole("button").click();
  const drawer = drawerOf(page);
  await expect(drawer.getByLabel("시설 유형 *")).toHaveValue("elevator");
  return drawer;
}

// 드로어 바깥(왼쪽) 배경을 누른다.
function clickDim(page: Page) {
  return dimOf(page).click({ position: { x: 20, y: 300 } });
}

test.describe("제보함 — 등록 요청 드로어", () => {
  test("R1: 층을 고치고 사진 하나를 빼고 승인하면 시설이 생기고, 드로어는 처리 후 상태로 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);
    await drawer.getByLabel("층 정보 (선택)").fill("4층");
    await drawer.getByRole("checkbox", { name: "사진 2 공개" }).uncheck();
    await expect(drawer.getByText("사진 1/2장 공개")).toBeVisible();
    await drawer.getByRole("button", { name: "승인하고 등록" }).click();

    await expect(drawer.getByText("승인되어 시설로 등록됐어요")).toBeVisible();
    await expect(page.getByText("등록했어요!")).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel("시설 유형 *")).toBeDisabled();
    await expect(
      drawer.getByRole("button", { name: "승인하고 등록" }),
    ).toHaveCount(0);
    await expect(
      drawer.getByRole("link", { name: "만들어진 시설 보기 →" }),
    ).toBeVisible();
    const created = state.facilities.find((facility) =>
      String(facility.id).startsWith("f-approved"),
    );
    expect(created).toMatchObject({
      building_id: 1,
      facility_code: "elevator",
      floor_info: "4층",
    });
    expect(
      state.facilityPhotos.filter((photo) => photo.facility_id === created!.id),
    ).toHaveLength(1);
    await expect(cards(page, "신규")).toHaveCount(0);
    await expect(column(page, "신규").getByText("비어 있어요")).toBeVisible();
    await expect(cards(page, "처리 완료")).toHaveCount(2);
  });

  test("R2: 위치 없는 요청은 위치를 찍어야 승인되고, 고치던 값은 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    Object.assign(state.facilityRequests[0], { lat: null, lng: null });
    const drawer = await openFirstNew(page);
    await drawer.getByLabel("층 정보 (선택)").fill("4층");
    const approve = drawer.getByRole("button", { name: "승인하고 등록" });
    await approve.click();

    const notice = locationNotice(page);
    await expect(notice).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(leaveDialog(page)).toHaveCount(0);
    expect(state.facilityRequests[0].status).toBe("new");

    await drawer.locator(".leaflet-container").click();
    await approve.click();
    await expect(drawer.getByText("승인되어 시설로 등록됐어요")).toBeVisible();
    expect(
      state.facilities.find((facility) =>
        String(facility.id).startsWith("f-approved"),
      ),
    ).toMatchObject({
      floor_info: "4층",
      lat: expect.any(Number),
      lng: expect.any(Number),
    });
  });

  test("R3: 거절은 인라인 확인을 거치고, Esc 한 번은 확인만 취소하며, 거절된 요청은 읽기 전용으로 열린다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);
    const confirm = drawer.getByRole("group", { name: "거절 확인" });

    await drawer.getByRole("button", { name: "거절" }).click();
    await expect(
      confirm.getByText("거절할까요? 요청 사진은 지워지고 거절됨으로 남아요."),
    ).toBeVisible();
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(confirm).toHaveCount(0);
    expect(state.facilityRequests[0].status).toBe("new");

    await drawer.getByRole("button", { name: "거절" }).click();
    await expect(confirm).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(drawer).toBeVisible();
    expect(state.facilityRequests[0].status).toBe("new");

    await drawer.getByRole("button", { name: "거절" }).click();
    await confirm.getByRole("button", { name: "거절" }).click();
    await expect(drawer.getByText("거절된 요청이에요")).toBeVisible();
    await expect(page.getByText("거절했어요")).toBeVisible();
    expect(state.facilityRequests[0].status).toBe("rejected");
    expect(
      state.facilityRequestPhotos.filter(
        (p) => p.request_id === state.facilityRequests[0].id,
      ),
    ).toHaveLength(0);
    await expect(drawer.getByLabel("시설 유형 *")).toBeDisabled();

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(cards(page, "처리 완료")).toHaveCount(2);
    await cards(page, "처리 완료").first().getByRole("button").click();
    const readOnly = drawerOf(page);
    await expect(readOnly.getByLabel("시설 유형 *")).toBeDisabled();
    await expect(
      readOnly.getByRole("button", { name: "승인하고 등록" }),
    ).toHaveCount(0);
  });

  test("R4: 다른 관리자가 먼저 처리했으면(409) 안내하고 읽기 전용으로 다시 읽는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);
    await expect(drawer.getByLabel("시설 유형 *")).toBeEnabled();
    state.facilityRequests[0].status = "approved";
    await drawer.getByRole("button", { name: "승인하고 등록" }).click();

    await expect(page.getByText("이미 처리된 요청이에요")).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: "승인하고 등록" }),
    ).toHaveCount(0);
    await expect(drawer.getByText("승인됨", { exact: true })).toBeVisible();
    await expect(drawer).toBeVisible();
  });

  test("R5: 승인이 거절돼도 고치던 값과 사진 선택은 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);
    await drawer.getByLabel("층 정보 (선택)").fill("4층");
    await drawer.getByRole("checkbox", { name: "사진 2 공개" }).uncheck();
    state.buildings[0].is_deleted = true;
    await drawer.getByRole("button", { name: "승인하고 등록" }).click();

    await expect(
      page.getByText(
        "삭제된 건물의 요청이에요. 건물을 복구한 뒤 승인해 주세요",
      ),
    ).toBeVisible();
    await expect(drawer.getByLabel("층 정보 (선택)")).toHaveValue("4층");
    await expect(
      drawer.getByRole("checkbox", { name: "사진 2 공개" }),
    ).not.toBeChecked();
    await expect(
      drawer.getByRole("button", { name: "승인하고 등록" }),
    ).toBeEnabled();
    expect(
      state.facilities.some((f) => String(f.id).startsWith("f-approved")),
    ).toBe(false);
  });

  test("R7: 고친 값이 있으면 배경·✕·Esc가 확인을 묻고, 취소하면 드로어와 값이 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);
    const name = drawer.getByLabel("시설 이름 (선택)");
    await name.fill("고치는 중");

    await clickDim(page);
    await expect(leaveDialog(page)).toBeVisible();
    await leaveDialog(page).getByRole("button", { name: "취소" }).click();
    await expect(drawer).toBeVisible();
    await expect(name).toHaveValue("고치는 중");

    await page.keyboard.press("Escape");
    await expect(leaveDialog(page)).toBeVisible();
    await leaveDialog(page).getByRole("button", { name: "취소" }).click();
    await expect(drawer).toBeVisible();
    await expect(name).toHaveValue("고치는 중");

    await drawer.getByRole("button", { name: "닫기" }).click();
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(drawer).toBeHidden();

    // 확인 중으로 표시해도 고치던 값은 남고 확인을 묻지 않는다.
    await cards(page, "신규").first().getByRole("button").click();
    await drawer.getByLabel("시설 이름 (선택)").fill("또 고치는 중");
    await drawer.getByRole("button", { name: "확인 중으로 표시" }).click();
    await expect(
      drawer.getByRole("button", { name: "신규로 되돌리기" }),
    ).toBeVisible();
    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(drawer.getByLabel("시설 이름 (선택)")).toHaveValue(
      "또 고치는 중",
    );
  });

  test("R8: 승인 요청과 번역 요청을 기다리는 동안 Esc·배경·✕로 닫히지 않는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    const drawer = await openFirstNew(page);

    let releaseApprove!: () => void;
    const approveGate = new Promise<void>((resolve) => {
      releaseApprove = resolve;
    });
    let releaseTranslate!: () => void;
    const translateGate = new Promise<void>((resolve) => {
      releaseTranslate = resolve;
    });
    let approveHeld = false;
    let translateHeld = false;
    await page.route("**/api/facility-requests/*/approve", async (route) => {
      approveHeld = true;
      await approveGate;
      await route.fallback();
    });
    await page.route("**/api/translate-facility", async (route) => {
      translateHeld = true;
      await translateGate;
      await route.fallback();
    });

    async function expectNotClosable() {
      await page.keyboard.press("Escape");
      await clickDim(page);
      await drawer.getByRole("button", { name: "닫기" }).click();
      await page.waitForTimeout(200);
      await expect(drawer).toBeVisible();
      await expect(leaveDialog(page)).toHaveCount(0);
    }

    await drawer.getByRole("button", { name: "승인하고 등록" }).click();
    await expect.poll(() => approveHeld).toBe(true);
    await expectNotClosable();

    releaseApprove();
    await expect.poll(() => translateHeld).toBe(true);
    await expect(drawer.getByText("승인되어 시설로 등록됐어요")).toBeVisible();
    await expectNotClosable();

    releaseTranslate();
    await expect(page.getByText("등록했어요!")).toBeVisible();
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: "닫기" }).click();
    await expect(drawer).toBeHidden();
  });
});

function feedbackDrawerOf(page: Page, name: string) {
  return page.getByRole("dialog", { name, exact: true });
}

function feedbackSegment(drawer: Locator) {
  return drawer.getByRole("group", { name: "처리 상태" });
}

test.describe("제보함 — 피드백 드로어", () => {
  test("F1: 상태 세그먼트를 누르면 바로 저장되고, 드로어는 열린 채 카드가 처리 완료 열로 간다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedFeedback(state);
    await openInbox(page, "?tab=feedback");
    const badge = adminNav(page).getByRole("link", { name: /제보함/ });
    await expect(badge).toContainText("1");

    await cards(page, "신규").first().getByRole("button").click();
    const drawer = feedbackDrawerOf(page, "오류 제보");
    const segment = feedbackSegment(drawer);
    await expect(
      segment.getByRole("button", { name: "신규", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    await segment.getByRole("button", { name: "처리 완료" }).click();
    await expect(page.getByText("처리 완료로 바꿨어요")).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(
      segment.getByRole("button", { name: "처리 완료" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(state.feedbackSubmissions[0].status).toBe("resolved");
    await expect(cards(page, "처리 완료")).toHaveCount(1);
    await expect(cards(page, "신규")).toHaveCount(0);
    await expect(badge).not.toContainText("1");

    await segment.getByRole("button", { name: "확인 중" }).click();
    await expect(page.getByText("확인 중으로 바꿨어요")).toBeVisible();
    await segment.getByRole("button", { name: "신규", exact: true }).click();
    await expect(page.getByText("신규로 되돌렸어요")).toBeVisible();
    expect(state.feedbackSubmissions[0].status).toBe("new");
    await expect(cards(page, "신규")).toHaveCount(1);
  });

  test("F2: 전체 본문과 보낸 화면이 보이고, 같은 출처만 링크이며, Esc·배경으로 닫힌다", async ({
    page,
    baseURL,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    const sameOriginUrl = `${new URL(baseURL!).origin}/map?x=1`;
    state.feedbackSubmissions.push(
      {
        id: "fb-ext",
        feedback_type: "error",
        content: "첫째 줄\n둘째 줄\n\n넷째 줄",
        page_url: "https://campus.example/map?q=1",
        status: "new",
        created_at: "2026-10-09T00:00:00Z",
      },
      {
        id: "fb-same",
        feedback_type: "feature",
        content: "같은 사이트에서 보냈어요",
        page_url: sameOriginUrl,
        status: "new",
        created_at: "2026-10-08T00:00:00Z",
      },
    );
    await openInbox(page, "?tab=feedback");

    await cards(page, "신규").first().getByRole("button").click();
    const external = feedbackDrawerOf(page, "오류 제보");
    const content = external.getByTestId("feedback-content");
    expect(await content.evaluate((el) => el.textContent)).toBe(
      "첫째 줄\n둘째 줄\n\n넷째 줄",
    );
    await expect(content).toHaveCSS("white-space", "pre-wrap");
    await expect(external).toContainText("보낸 화면");
    await expect(external).toContainText("https://campus.example/map?q=1");
    await expect(
      external.getByRole("link", { name: /campus\.example/ }),
    ).toHaveCount(0);
    await expect(external).toContainText("접수");
    await page.keyboard.press("Escape");
    await expect(external).toBeHidden();

    await cards(page, "신규").nth(1).getByRole("button").click();
    const same = feedbackDrawerOf(page, "기능 제안");
    const link = same.getByRole("link", { name: sameOriginUrl });
    await expect(link).toHaveAttribute("href", sameOriginUrl);
    await expect(link).not.toHaveAttribute("target", "_blank");
    await clickDim(page);
    await expect(same).toBeHidden();
  });
});

function mobileList(page: Page) {
  return page.getByRole("list", { name: "제보 목록" });
}

function mobileCards(page: Page) {
  return mobileList(page).getByRole("listitem");
}

async function expectTouchTarget(button: Locator) {
  const box = await button.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
}

test.describe("제보함 — 모바일", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("M2: 등록 요청 상세 하단 바는 거절·승인이고, 데스크톱과 같은 로직으로 승인된다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    seedRequests(state);
    await page.goto("/admin/dashboard/inbox");
    await mobileCards(page).first().getByRole("button").click();
    const drawer = drawerOf(page);
    await expect(drawer.getByLabel("시설 유형 *")).toHaveValue("elevator");

    const reject = drawer.getByRole("button", { name: "거절", exact: true });
    const approve = drawer.getByRole("button", { name: "승인하고 등록" });
    await expectTouchTarget(reject);
    await expectTouchTarget(approve);
    const rejectBox = (await reject.boundingBox())!;
    const approveBox = (await approve.boundingBox())!;
    expect(approveBox.width).toBeGreaterThan(rejectBox.width);
    expect(approveBox.y + approveBox.height).toBeLessThanOrEqual(844 - 58);

    const confirm = drawer.getByRole("group", { name: "거절 확인" });
    await reject.click();
    await expect(confirm).toBeVisible();
    await expect(approve).toHaveCount(0);
    await expectTouchTarget(confirm.getByRole("button", { name: "취소" }));
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(approve).toBeVisible();
    expect(state.facilityRequests[0].status).toBe("new");

    await drawer.getByLabel("층 정보 (선택)").fill("4층");
    await drawer.getByRole("checkbox", { name: "사진 2 공개" }).uncheck();
    await expect(drawer.getByText("사진 1/2장 공개")).toBeVisible();
    const map = drawer.locator(".leaflet-container");
    await map.scrollIntoViewIfNeeded();
    const mapBox = (await map.boundingBox())!;
    expect(mapBox.height).toBe(190);
    await map.click({ position: { x: 60, y: 50 } });
    await expect(drawer.getByText("지도에서 고른 위치예요")).toBeVisible();

    await approve.click();
    await expect(drawer.getByText("승인되어 시설로 등록됐어요")).toBeVisible();
    await expect(page.getByText("등록했어요!")).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel("시설 유형 *")).toBeDisabled();
    const created = state.facilities.find((facility) =>
      String(facility.id).startsWith("f-approved"),
    );
    expect(created).toMatchObject({ floor_info: "4층" });
    expect(Number(created!.lat)).not.toBeCloseTo(37.5894, 4);
    expect(Number(created!.lng)).not.toBeCloseTo(127.0325, 4);
    expect(
      state.facilityPhotos.filter((photo) => photo.facility_id === created!.id),
    ).toHaveLength(1);
  });
});
