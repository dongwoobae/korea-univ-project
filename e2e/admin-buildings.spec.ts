import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

test.describe("건물 관리자 흐름", () => {
  test("건물 목록을 서버 페이지 단위로 조회하고 모바일에서 이동한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.buildings.push(
      ...Array.from({ length: 20 }, (_, index) => ({
        id: index + 2,
        name: `추가 건물 ${String(index + 1).padStart(2, "0")}`,
        name_en: `Extra building ${index + 1}`,
        campus: null,
        college_id: null,
        is_deleted: false,
        geojson: state.buildings[0].geojson,
        last_updated: "2026-07-23",
      })),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/dashboard/buildings");

    await expect(
      page.getByRole("status", { name: "총 21개 중 현재 20개 표시" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "1 페이지" }),
    ).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "2 페이지" }).click();
    await expect(
      page.getByRole("status", { name: "총 21개 중 현재 1개 표시" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "2 페이지" }),
    ).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "이전" }).click();
    await expect(
      page.getByRole("button", { name: "1 페이지" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("건물 생성 필수값을 검증하고 폴리곤을 그려 저장한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/buildings/new");

    await page.getByRole("button", { name: "건물 저장" }).click();
    await expect(page.getByText("건물 이름을 입력해주세요")).toBeVisible();

    await page.getByPlaceholder("예: 신공학관").fill("E2E 신관");
    await page.getByRole("button", { name: "건물 저장" }).click();
    await expect(
      page.getByText("폴리곤을 그려주세요", { exact: true }),
    ).toBeVisible();

    const map = page.locator(".leaflet-container");
    // 관리자 지도에는 공개 지도의 .ku-attribution 오버레이가 없다. 기본 컨트롤이
    // 유일한 표기 수단이므로 눈에 보여야 한다.
    const adminAttribution = page.locator(".leaflet-control-attribution");
    await expect(adminAttribution).toBeVisible();
    await expect(adminAttribution).toContainText("OpenStreetMap");
    await expect(adminAttribution).toContainText("CARTO");
    await expect(adminAttribution).toContainText("Leaflet");

    await page.locator(".leaflet-pm-icon-polygon").locator("..").click();
    await expect(map).toHaveClass(/geoman-draw-cursor/);
    const points = [
      { x: 350, y: 100 },
      { x: 500, y: 100 },
      { x: 500, y: 250 },
      { x: 350, y: 250 },
    ];
    for (const position of points) await map.click({ position });
    await map.click({ position: points[0] });

    await expect(
      page.getByText(
        "✅ 폴리곤 입력 완료 — 아래 건물 저장 버튼으로 함께 저장됩니다.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "폴리곤 변경 저장" }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "폴리곤 지우고 다시 그리기" })
      .click();
    const resetConfirm = page
      .getByText("그린 폴리곤을 지우고 다시 그릴까요?")
      .locator("..");
    await expect(resetConfirm).toBeVisible();
    await resetConfirm
      .getByRole("button", { name: "취소", exact: true })
      .click();
    await expect(
      page.getByText(
        "✅ 폴리곤 입력 완료 — 아래 건물 저장 버튼으로 함께 저장됩니다.",
      ),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "폴리곤 지우고 다시 그리기" })
      .click();
    const confirmedReset = page
      .getByText("그린 폴리곤을 지우고 다시 그릴까요?")
      .locator("..");
    await confirmedReset
      .getByRole("button", { name: "지우고 다시 그리기", exact: true })
      .click();
    await expect(
      page.getByText(
        "✅ 폴리곤 입력 완료 — 아래 건물 저장 버튼으로 함께 저장됩니다.",
      ),
    ).toHaveCount(0);
    await expect(map).toHaveClass(/geoman-draw-cursor/);

    const replacementPoints = [
      { x: 360, y: 110 },
      { x: 490, y: 110 },
      { x: 490, y: 240 },
      { x: 360, y: 240 },
    ];
    for (const position of replacementPoints) await map.click({ position });
    await map.click({ position: replacementPoints[0] });
    await expect(
      page.getByText(
        "✅ 폴리곤 입력 완료 — 아래 건물 저장 버튼으로 함께 저장됩니다.",
      ),
    ).toBeVisible();

    await page.getByRole("button", { name: "건물 저장" }).click();
    await expect(page).toHaveURL(/admin\/buildings\/-\d+$/);
    expect(
      state.buildings.some((building) => building.name === "E2E 신관"),
    ).toBeTruthy();
  });

  test("건물명 수정과 소프트 삭제·복원을 수행한다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    // 공개 시설 목록은 삭제된 건물의 시설을 빼고 캐시된다 — 삭제·복구가 캐시를 비워야 한다.
    let facilityRevalidations = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/revalidate-facilities"))
        facilityRevalidations += 1;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/buildings/1");

    const nameCard = page.locator("#building-name");
    await nameCard.locator("input").first().fill("중앙도서관 E2E");
    await expect(
      page.getByRole("status", { name: "저장하지 않은 변경 1개" }),
    ).toBeVisible();
    await expect(nameCard.getByText("저장 안 됨")).toBeVisible();

    await page.getByRole("button", { name: "지도 보기" }).click();
    await expect(
      page.getByText("저장하지 않은 변경사항이 있어요"),
    ).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(page).toHaveURL(/admin\/buildings\/1$/);

    await nameCard.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("건물명이 저장되었어요!")).toBeVisible();
    await expect(
      page.getByRole("status", { name: "저장하지 않은 변경 1개" }),
    ).toHaveCount(0);
    await expect(nameCard.getByText("저장 안 됨")).toHaveCount(0);
    expect(state.buildings[0].name).toBe("중앙도서관 E2E");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "건물 삭제" }).click();
    await page.getByText(/건물을 삭제 처리할까요/).waitFor();
    await page
      .getByRole("button", { name: "삭제", exact: true })
      .last()
      .click();
    await page.getByRole("button", { name: "복구", exact: true }).click();
    await expect(page.getByRole("button", { name: /건물 복구/ })).toBeVisible();
    expect(facilityRevalidations).toBe(1);

    await page.getByRole("button", { name: /건물 복구/ }).click();
    await expect(page.getByRole("button", { name: "건물 삭제" })).toBeVisible();
    await expect.poll(() => facilityRevalidations).toBe(2);

    await page.getByRole("button", { name: /중앙 엘리베이터/ }).click();
    const dialog = page.getByRole("dialog", { name: "중앙 엘리베이터" });
    await expect(
      dialog.getByRole("status", { name: "현재 상태: 설치" }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "미설치로 변경" }).click();
    await expect(
      dialog.getByRole("status", { name: "현재 상태: 미설치" }),
    ).toBeVisible();
  });

  test("한 칸을 저장해도 다른 칸에 입력하던 값은 남는다", async ({ page }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.buildings[0].college_id = null;
    await page.goto("/admin/buildings/1");

    const nameInput = page.locator("#building-name input").first();
    const collegeCard = page.locator("#building-college");
    const collegeSelect = collegeCard.getByLabel("소속 단과대학 선택");

    await nameInput.fill("중앙도서관 고치는 중");
    await collegeSelect.selectOption({ label: "문과대학" });
    await collegeCard.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("소속 단과대학이 저장되었어요!")).toBeVisible();
    await expect(nameInput).toHaveValue("중앙도서관 고치는 중");
    await expect(
      page.getByRole("status", { name: "저장하지 않은 변경 1개" }),
    ).toBeVisible();

    await collegeSelect.selectOption({ label: "선택 안 함" });
    await page
      .locator("#building-name")
      .getByRole("button", { name: "저장" })
      .click();
    await expect(page.getByText("건물명이 저장되었어요!")).toBeVisible();
    await expect(collegeSelect).toHaveValue("");
    await expect(
      page.getByRole("status", { name: "저장하지 않은 변경 1개" }),
    ).toBeVisible();
    expect(state.buildings[0].name).toBe("중앙도서관 고치는 중");
    expect(state.buildings[0].college_id).toBe(1);
  });

  test("건물 사진의 파일별 성공·실패를 표시하고 실패만 재시도한다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, {
      authenticated: true,
      failPhotoUploads: 1,
    });
    await page.goto("/admin/buildings/1");
    const photoSection = page.locator("#building-photos");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9WlAAAAABJRU5ErkJggg==",
      "base64",
    );

    await photoSection.locator('input[type="file"]').setInputFiles([
      { name: "정문.png", mimeType: "image/png", buffer: png },
      { name: "후문.png", mimeType: "image/png", buffer: png },
    ]);

    const progress = photoSection.getByLabel("사진 업로드 진행 상황");
    await expect(progress.getByText("정문.png")).toBeVisible();
    await expect(progress.getByText("후문.png")).toBeVisible();
    await expect(progress.getByText("실패 · 테스트 업로드 실패")).toBeVisible();
    await expect(progress.getByText("완료", { exact: true })).toBeVisible();
    await expect(
      progress.getByRole("status", { name: /성공 1개 · 실패 1개/ }),
    ).toBeVisible();
    await progress
      .getByRole("button", { name: "실패한 사진 다시 시도" })
      .click();

    await expect(
      progress.getByRole("status", { name: /성공 2개 · 실패 0개/ }),
    ).toBeVisible();
    await expect(
      progress.getByRole("button", { name: "실패한 사진 다시 시도" }),
    ).toHaveCount(0);
    await expect(
      progress.getByRole("button", { name: "업로드 결과 닫기" }),
    ).toBeVisible();
    expect(state.photoUploadAttempts).toBe(3);
    expect(state.photos).toHaveLength(3);
  });
});
