import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";
import {
  leaveDialog,
  adminNav,
  detailPanel,
  serverError,
} from "./support/adminWorkspace";

function listPanel(page: Page) {
  return page.getByRole("region", { name: "독립 시설", exact: true });
}

function listRow(page: Page, name: string) {
  return listPanel(page).getByRole("button", { name: new RegExp(name) });
}

function facilitiesRequest(url: URL) {
  return url.pathname.endsWith("/rest/v1/building_facilities");
}

function deletePhotosRequest(url: URL) {
  return url.pathname === "/api/delete-facility-photos";
}

// 목업이 unpkg(ffmpeg 코어)를 끊어 변환은 항상 실패한다. 재생 가능한 원본으로
// 대체되는 경로를 타려면 더미 바이트가 아닌 실제 H.264 파일이 필요하다.
const PLAYABLE_VIDEO = path.join(__dirname, "fixtures/tiny-h264.mp4");

async function openNewFacility(page: Page) {
  await listPanel(page).getByRole("button", { name: "＋ 시설 추가" }).click();
  return detailPanel(page, "시설 추가");
}

test.describe("독립 시설 작업 화면 — 목록과 지도", () => {
  test("칩·검색·유형·정렬로 목록을 좁히고 칩 개수는 전체 기준이다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    const list = listPanel(page);

    await expect(list.getByRole("status")).toHaveText("2개 표시");
    await expect(
      list.getByRole("button", { name: "전체 2개" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      list.getByRole("button", { name: "미설치 1개" }),
    ).toBeVisible();
    await expect(
      list.getByRole("button", { name: "번역 필요 0개" }),
    ).toBeVisible();
    await expect(
      list.getByRole("button", { name: "동영상 없음 2개" }),
    ).toBeVisible();
    // 유형별 클래스까지 봐야 모든 행이 폴백 아이콘으로 떨어지는 회귀를 잡는다.
    await expect(
      listRow(page, "중앙광장 경사로").locator("svg.lucide-trending-up"),
    ).toHaveCount(1);
    await expect(
      listRow(page, "공사 중 주차구역").locator("svg.lucide-square-parking"),
    ).toHaveCount(1);
    await expect(listRow(page, "공사 중 주차구역")).toContainText("미설치");

    await list.getByRole("button", { name: "미설치 1개" }).click();
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "공사 중 주차구역",
    ]);
    await expect(list.getByRole("status")).toHaveText("1개 표시");

    await list.getByRole("button", { name: "전체 2개" }).click();
    const search = list.getByRole("searchbox", { name: "독립 시설 검색" });
    await search.fill("공사");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "공사 중 주차구역",
    ]);
    await expect(
      list.getByRole("button", { name: "미설치 1개" }),
    ).toBeVisible();
    // 거른 결과는 1개다. 전체 칩이 2를 유지해야 개수가 전체 기준임이 드러난다
    await expect(list.getByRole("button", { name: "전체 2개" })).toBeVisible();

    await search.fill("없는 시설");
    await expect(list.getByText("조건에 맞는 항목이 없어요")).toBeVisible();

    await search.fill("");
    await list.getByLabel("독립 시설 정렬").selectOption("name");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "공사 중 주차구역",
      "중앙광장 경사로",
    ]);

    await list.getByLabel("시설 유형 필터").selectOption("ramp");
    await expect(list.getByTestId("admin-list-item-name")).toHaveText([
      "중앙광장 경사로",
    ]);
  });

  test("목록을 받지 못하면 패널 안에 오류와 다시 시도를 보인다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    let failNext = true;
    await page.route(facilitiesRequest, async (route) => {
      if (failNext && route.request().method() === "GET") {
        failNext = false;
        return serverError(route);
      }
      return route.fallback();
    });
    await page.goto("/admin/dashboard/facilities");
    const list = listPanel(page);

    await expect(
      list.getByText("시설 목록을 불러오지 못했어요."),
    ).toBeVisible();
    await list.getByRole("button", { name: "다시 시도" }).click();
    await expect(list.getByTestId("admin-list-item-name")).toHaveCount(2);
  });
});

test.describe("독립 시설 작업 화면 — 상세 패널", () => {
  test("인라인 확인을 거쳐 시설을 삭제한다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    await listRow(page, "공사 중 주차구역").click();
    const detail = detailPanel(page, "공사 중 주차구역");

    await detail.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(
      detail.getByText("삭제한 시설은 복구할 수 없어요."),
    ).toBeVisible();
    // ConfirmModal을 띄우지 않는다(설계 2026-10-14 4.2)
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await detail.getByRole("button", { name: "취소" }).click();
    await expect(
      detail.getByText("삭제한 시설은 복구할 수 없어요."),
    ).toHaveCount(0);

    await detail.getByRole("button", { name: "삭제", exact: true }).click();
    await detail
      .getByRole("group", { name: "삭제 확인" })
      .getByRole("button", { name: "삭제" })
      .click();
    await expect(page.getByText("시설이 삭제되었어요")).toBeVisible();
    await expect(detail).toHaveCount(0);
    await expect(listRow(page, "공사 중 주차구역")).toHaveCount(0);
    expect(
      state.facilities.some((facility) => facility.id === "f-uninstalled"),
    ).toBe(false);
  });

  test("저장 뒤 목록을 다시 받지 못하면 저장 성공 토스트가 아니라 불러오기 오류가 남는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    await listRow(page, "중앙광장 경사로").click();
    const detail = detailPanel(page, "중앙광장 경사로");
    let failNext = true;
    await page.route(facilitiesRequest, async (route) => {
      if (failNext && route.request().method() === "GET") {
        failNext = false;
        return serverError(route);
      }
      return route.fallback();
    });

    await detail.getByLabel("시설 이름 (선택)").fill("고친 경사로");
    await detail.getByRole("button", { name: "저장" }).click();

    await expect(
      page
        .locator(".ku-toast[role='alert']")
        .filter({ hasText: "시설 목록을 새로 불러오지 못했어요" }),
    ).toBeVisible();
    await expect(page.getByText("시설이 수정되었어요!")).toHaveCount(0);
    expect(
      state.facilities.find((facility) => facility.id === "f-installed")!.name,
    ).toBe("고친 경사로");
  });

  test("삭제를 기다리다 다른 화면으로 떠나도 끝난 삭제가 그 화면의 선택과 입력을 건드리지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    let releaseDelete = () => {};
    const deleteHeld = new Promise<void>(
      (resolve) => (releaseDelete = resolve),
    );
    await page.route(deletePhotosRequest, async (route) => {
      await deleteHeld;
      return route.fallback();
    });
    await page.goto("/admin/dashboard/facilities");
    await listRow(page, "공사 중 주차구역").click();
    const deleting = detailPanel(page, "공사 중 주차구역");
    await deleting.getByRole("button", { name: "삭제", exact: true }).click();
    await deleting
      .getByRole("group", { name: "삭제 확인" })
      .getByRole("button", { name: "삭제" })
      .click();
    await expect(
      deleting.getByRole("button", { name: "삭제 중..." }),
    ).toBeDisabled();

    await adminNav(page).getByRole("link", { name: "명소" }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard\/landmarks$/);
    await page
      .getByRole("region", { name: "명소", exact: true })
      .getByRole("button", { name: /다람쥐길/ })
      .click();
    const landmark = detailPanel(page, "다람쥐길");
    const name = landmark.getByLabel("이름 *");
    await name.fill("입력 중인 명소");
    releaseDelete();

    // 삭제 요청이 실제로 끝난 뒤를 본다
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(
      /\/landmarks\?id=11111111-1111-1111-1111-111111111111$/,
    );
    await expect(landmark).toBeVisible();
    await expect(name).toHaveValue("입력 중인 명소");
  });

  test("시설 동영상을 업로드하고 캡션 저장 후 삭제한다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    await listRow(page, "중앙광장 경사로").click();
    await detailPanel(page, "중앙광장 경사로")
      .getByRole("button", { name: "＋ 동영상 연결" })
      .click();
    await expect(page.getByText("동영상 관리")).toBeVisible();

    await expect(page.getByText("가로 영상을 추천드려요")).toBeVisible();
    await page
      .locator('input[type="file"][accept^="video/"]')
      .setInputFiles(PLAYABLE_VIDEO);
    await expect(
      page.getByText("용량을 줄이지 못해 원본을 올렸어요"),
    ).toBeVisible();
    await expect(page.locator("video")).toBeVisible();
    expect(
      state.facilities.find((facility) => facility.id === "f-installed")
        ?.video_poster_url,
    ).toBe("https://cdn.test/video.jpg");
    await expect
      .poll(() => state.activityReports.map((report) => report.action))
      .toContain("facility_video.transcode");

    const caption = page.getByPlaceholder("동영상 설명 추가...");
    await caption.fill("정문 방향 경사로 영상");
    await caption.blur();
    await expect
      .poll(
        () =>
          state.facilities.find((facility) => facility.id === "f-installed")
            ?.video_caption,
      )
      .toBe("정문 방향 경사로 영상");

    await page.getByRole("button", { name: "동영상 삭제" }).click();
    await page.getByText("동영상을 삭제할까요?").waitFor();
    await page
      .getByRole("dialog", { name: "동영상을 삭제할까요?" })
      .getByRole("button", { name: "삭제" })
      .click();
    await expect(page.getByText(/동영상 추가/)).toBeVisible();
  });

  test("새 시설을 현 위치에 만들어 저장하면 그 시설의 상세로 바뀐다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    const detail = await openNewFacility(page);
    await expect(page).toHaveURL(/\?new=1$/);

    // 저장 전에는 사진·동영상을 올릴 수 없다(설계 2026-10-14 4.2)
    await expect(
      detail.getByRole("button", { name: "＋ 동영상 연결" }),
    ).toBeDisabled();
    await detail.getByLabel("시설 유형 *").selectOption("ramp");
    await detail.getByLabel("시설 이름 (선택)").fill("E2E 경사로");
    await detail.getByRole("button", { name: "현 위치로 찍기" }).click();
    await expect(
      page.getByText("현재 위치를 지도에 표시했어요."),
    ).toBeVisible();
    await detail.getByRole("button", { name: "저장" }).click();

    await expect(page.getByText("시설이 추가되었어요!")).toBeVisible();
    await expect(detailPanel(page, "E2E 경사로")).toBeVisible();
    await expect(page).toHaveURL(/\?id=f-created$/);
    expect(
      state.facilities.find((facility) => facility.name === "E2E 경사로"),
    ).toMatchObject({
      building_id: null,
      facility_code: "ramp",
      is_installed: true,
      floor_info: null,
    });
  });

  test("현 위치를 기다리는 사이 지도를 찍으면 늦게 온 위치가 덮지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page, {
      authenticated: true,
      geolocationDelayMs: 1000,
    });
    await page.goto("/admin/dashboard/facilities");
    const detail = await openNewFacility(page);
    await detail.getByRole("button", { name: "현 위치로 찍기" }).click();
    await page.mouse.click(640, 600);
    const coords = detail.locator(".ku-detail-coords");
    await expect(coords).toBeVisible();
    const picked = await coords.innerText();
    await page.waitForTimeout(1200);
    await expect(coords).toHaveText(picked);
    await expect(
      detail.getByRole("button", { name: "현 위치로 찍기" }),
    ).toBeEnabled();
    await expect(page.getByText("현재 위치를 지도에 표시했어요.")).toHaveCount(
      0,
    );
  });

  test("저장과 자동 번역 실패를 나누어 알리고 재번역한다", async ({ page }) => {
    const state = await installMockBackend(page, {
      authenticated: true,
      failTranslations: 1,
    });
    await page.goto("/admin/dashboard/facilities");
    const draft = await openNewFacility(page);
    await draft.getByLabel("시설 유형 *").selectOption("ramp");
    await draft.getByLabel("시설 이름 (선택)").fill("번역 실패 경사로");
    await draft.getByRole("button", { name: "현 위치로 찍기" }).click();
    await draft.getByRole("button", { name: "저장" }).click();

    await expect(
      page.getByText(
        "시설은 저장했지만 자동 번역에 실패했어요. 상세에서 재번역해 주세요.",
      ),
    ).toBeVisible();
    const detail = detailPanel(page, "번역 실패 경사로");
    await expect(detail.getByText("영문·중문 번역 필요")).toBeVisible();
    expect(
      state.facilities.find((facility) => facility.name === "번역 실패 경사로")
        ?.translation_status,
    ).toBe("failed");

    await detail.getByRole("button", { name: "재번역" }).click();
    await expect(page.getByText("시설 번역을 완료했어요")).toBeVisible();
    await expect(detail.getByText("✓ 영문·중문 번역 완료")).toBeVisible();
    expect(
      state.facilities.find((facility) => facility.name === "번역 실패 경사로")
        ?.name_en,
    ).toBe("EN 번역 실패 경사로");
  });
});

test.describe("독립 시설 작업 화면 — 저장 안 한 변경", () => {
  async function editName(page: Page) {
    await listRow(page, "중앙광장 경사로").click();
    const detail = detailPanel(page, "중앙광장 경사로");
    await detail.getByLabel("시설 이름 (선택)").fill("고치는 중");
    return detail;
  }

  test("다른 항목을 고르기 전에 묻고, 취소하면 입력이 남는다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    const detail = await editName(page);

    await listRow(page, "공사 중 주차구역").click();
    const confirm = leaveDialog(page);
    await expect(confirm).toContainText("지금 나가면 입력한 값이 사라져요");
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(detail.getByLabel("시설 이름 (선택)")).toHaveValue(
      "고치는 중",
    );
    await expect(page).toHaveURL(/\?id=f-installed$/);

    await listRow(page, "공사 중 주차구역").click();
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(detailPanel(page, "공사 중 주차구역")).toBeVisible();
    await expect(page).toHaveURL(/\?id=f-uninstalled$/);
  });

  test("브라우저 뒤로가기 전에 묻는다", async ({ page }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/buildings");
    await adminNav(page).getByRole("link", { name: "독립 시설" }).click();
    const detail = await editName(page);

    await page.evaluate(() => window.history.back());
    const confirm = leaveDialog(page);
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(page).toHaveURL(
      /\/admin\/dashboard\/facilities\?id=f-installed$/,
    );
    await expect(detail.getByLabel("시설 이름 (선택)")).toHaveValue(
      "고치는 중",
    );

    await page.evaluate(() => window.history.back());
    await leaveDialog(page).getByRole("button", { name: "나가기" }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard\/buildings$/);
  });
});

test.describe("독립 시설 작업 화면 — 모바일", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("바텀시트에서 행을 누르면 지도 띠를 남긴 전체 화면 상세가 열린다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities");
    const sheet = listPanel(page);

    const handle = sheet.getByRole("button", { name: "목록 펼치기" });
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await handle.click();
    await expect(
      sheet.getByRole("button", { name: "목록 접기" }),
    ).toHaveAttribute("aria-expanded", "true");

    await page.getByRole("searchbox", { name: "독립 시설 검색" }).fill("공사");
    await expect(sheet.getByTestId("admin-list-item-name")).toHaveText([
      "공사 중 주차구역",
    ]);
    const row = listRow(page, "공사 중 주차구역");
    const rowBox = await row.boundingBox();
    expect(rowBox!.height).toBeGreaterThanOrEqual(64);
    await row.click();

    const detail = detailPanel(page, "공사 중 주차구역");
    await expect(
      detail.getByRole("heading", { name: "공사 중 주차구역" }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
    // 상세 위쪽 띠로 작업 화면의 지도가 보인다(설계 2026-10-14 2.5)
    const strip = await detail.locator(".ku-detail-panel-strip").boundingBox();
    expect(strip?.height).toBe(190);

    await detail.getByRole("button", { name: "목록으로" }).click();
    await expect(detail).toHaveCount(0);
    await expect(sheet).toBeVisible();
  });
});
