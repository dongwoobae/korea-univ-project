import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-10-26-facility-type-management-design.md 3장·4.2

const FACILITIES_PATH = "/admin/dashboard/facilities";
const UNUSED = {
  code: "type_unused01",
  label: "안 쓰는 종류",
  label_en: null,
  label_zh: null,
  icon: "info",
  color: "#475569",
  sort_order: 4,
};

function listPanel(page: Page) {
  return page.getByRole("region", { name: "독립 시설", exact: true });
}

async function openTypesModal(page: Page) {
  await listPanel(page).getByRole("button", { name: "종류 관리" }).click();
  const dialog = page.getByRole("dialog", { name: "시설 종류 관리" });
  await expect(dialog).toBeVisible();
  return dialog;
}

function typeRow(dialog: Locator, label: string) {
  return dialog.locator(".ku-types-modal-row").filter({
    has: dialog
      .page()
      .locator(".ku-types-modal-label")
      .getByText(label, { exact: true }),
  });
}

async function expectLabels(dialog: Locator, labels: string[]) {
  await expect(dialog.locator(".ku-types-modal-label")).toHaveText(labels);
}

function moveButton(
  dialog: Locator,
  label: string,
  direction: "위로" | "아래로",
) {
  return dialog.getByRole("button", {
    name: `${label} ${direction} 옮기기`,
    exact: true,
  });
}

function toast(page: Page, role: "status" | "alert", text: string) {
  return page.locator(`.ku-toast[role='${role}']`).filter({ hasText: text });
}

test.describe("시설 종류 관리 — 추가·수정", () => {
  test("자동번역·아이콘·색으로 새 종류를 추가하면 맨 뒤에 붙고 공개 필터에도 나온다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto(FACILITIES_PATH);
    const dialog = await openTypesModal(page);
    await dialog.getByRole("button", { name: "＋ 종류 추가" }).click();
    await expect(
      dialog.getByRole("heading", { name: "종류 추가" }),
    ).toBeVisible();
    await expect(dialog.getByLabel("한국어 이름")).toBeFocused();

    await dialog.getByLabel("한국어 이름").fill("수유실");
    await dialog.getByRole("button", { name: "자동번역 채우기" }).click();
    await expect(dialog.getByLabel("영어 이름")).toHaveValue("EN 수유실");
    await expect(dialog.getByLabel("중국어 이름")).toHaveValue("ZH 수유실");
    await dialog.getByTitle("수유·기저귀", { exact: true }).click();
    await expect(
      dialog.getByRole("radio", { name: "수유·기저귀" }),
    ).toBeChecked();
    await dialog.getByTitle("분홍", { exact: true }).click();
    await expect(dialog.getByRole("radio", { name: "분홍" })).toBeChecked();

    const preview = dialog.getByRole("group", { name: "미리보기" });
    await expect(preview.locator(".ku-types-form-preview-marker")).toHaveCSS(
      "background-color",
      "rgb(190, 24, 93)",
    );
    await expect(preview.locator(".ku-types-form-preview-chip")).toContainText(
      "수유실",
    );
    await expect(preview.locator("svg.lucide-baby")).toHaveCount(2);

    await dialog.getByRole("button", { name: "저장" }).click();
    await expect(toast(page, "status", "종류를 추가했어요")).toBeVisible();
    await expectLabels(dialog, [
      "엘리베이터",
      "경사로",
      "장애인 주차",
      "수유실",
    ]);
    await expect(typeRow(dialog, "수유실")).toContainText("쓰는 시설 없음");
    const created = state.facilityTypes.at(-1)!;
    expect(created).toMatchObject({
      label: "수유실",
      label_en: "EN 수유실",
      label_zh: "ZH 수유실",
      icon: "baby",
      color: "#BE185D",
      sort_order: 4,
    });
    expect(String(created.code)).toMatch(/^type_[a-z0-9]{8}$/);

    await page.goto("/");
    await expect(
      page
        .locator("#map-filter-panel")
        .getByRole("button", { name: /수유실/ })
        .locator("svg.lucide-baby"),
    ).toHaveCount(1);
  });
});

test.describe("시설 종류 관리 — 삭제", () => {
  test("쓰는 시설이나 검토 대기 요청이 있으면 삭제를 끄고 이유를 보여 준다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.facilityTypes.push({ ...UNUSED });
    state.facilityRequests.push(
      {
        id: "00000000-0000-4000-8000-000000000101",
        building_id: 1,
        facility_code: UNUSED.code,
        status: "reviewing",
        created_at: "2026-10-20T00:00:00Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000102",
        building_id: 1,
        facility_code: UNUSED.code,
        status: "approved",
        created_at: "2026-10-19T00:00:00Z",
      },
    );
    await page.goto(FACILITIES_PATH);
    const dialog = await openTypesModal(page);

    const unused = typeRow(dialog, UNUSED.label);
    await expect(unused).toContainText(
      "검토 대기 요청 1건이 이 종류로 들어왔어요",
    );
    await expect(
      unused.getByRole("button", { name: `${UNUSED.label} 삭제` }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "장애인 주차 삭제" }),
    ).toBeDisabled();
  });

  test("센 뒤에 그 종류로 시설이 생기면 지우지 않고 알린 뒤 수를 다시 보여 준다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.facilityTypes.push({ ...UNUSED });
    await page.goto(FACILITIES_PATH);
    const dialog = await openTypesModal(page);
    const unused = typeRow(dialog, UNUSED.label);
    await expect(unused).toContainText("쓰는 시설 없음");
    // 다른 관리자가 그사이 이 종류로 시설을 등록했다
    state.facilities.push({
      ...state.facilities[0],
      id: "f-race",
      facility_code: UNUSED.code,
    });

    await unused.getByRole("button", { name: `${UNUSED.label} 삭제` }).click();
    await page
      .getByRole("dialog", { name: "종류를 삭제할까요?" })
      .getByRole("button", { name: "삭제", exact: true })
      .click();

    await expect(
      toast(
        page,
        "status",
        "그사이 이 종류를 쓰는 시설이 생겨 지우지 못했어요",
      ),
    ).toBeVisible();
    await expect(unused).toContainText("시설 1곳이 이 종류를 써요");
    await expect(
      unused.getByRole("button", { name: `${UNUSED.label} 삭제` }),
    ).toBeDisabled();
    expect(state.facilityTypes.map((type) => type.code)).toContain(UNUSED.code);
    await expect.poll(() => state.activityReports.length).toBe(1);
    expect(state.activityReports[0]).toMatchObject({
      action: "facility_types.delete",
      target_table: "facility_types",
      target_id: UNUSED.code,
    });
  });
});

test.describe("시설 종류 관리 — 순서", () => {
  test("▲▼로 이웃 종류와 자리를 바꾸고 화면 순서대로 저장해 다시 열어도 그 순서다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto(FACILITIES_PATH);
    let dialog = await openTypesModal(page);
    await expect(moveButton(dialog, "엘리베이터", "위로")).toBeDisabled();
    await expect(moveButton(dialog, "장애인 주차", "아래로")).toBeDisabled();

    await moveButton(dialog, "장애인 주차", "위로").click();
    await expectLabels(dialog, ["엘리베이터", "장애인 주차", "경사로"]);
    await expect
      .poll(() => state.facilityTypeSwapRequests)
      .toEqual([{ p_first: "ramp", p_second: "parking" }]);

    await page.reload();
    dialog = await openTypesModal(page);
    await expectLabels(dialog, ["엘리베이터", "장애인 주차", "경사로"]);
  });
});
