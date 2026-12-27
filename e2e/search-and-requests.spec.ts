import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend, type MockState } from "./support/mockBackend";
import { mapPlace } from "./support/mapPlace";

// 설계: docs/specs/2026-12-27-search-empty-feedback-design.md

const WEB = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 667 };

const LOUNGE = {
  code: "student_lounge",
  label: "장애학생 휴게실",
  label_en: "Lounge for students with disabilities",
  label_zh: "残疾学生休息室",
  icon: "sofa",
  color: "#2E7D32",
  sort_order: 4,
};
const MISSING = "아직 등록된 휴게실이 없어요";

type MockOptions = NonNullable<Parameters<typeof installMockBackend>[1]>;

async function openMap(
  page: Page,
  size: { width: number; height: number },
  {
    lang,
    edit,
    ...options
  }: MockOptions & {
    lang?: "en" | "zh";
    edit?: (state: MockState) => void;
  } = {},
) {
  const state = await installMockBackend(page, options);
  state.facilityTypes.push({ ...LOUNGE });
  edit?.(state);
  if (lang)
    await page.addInitScript(
      (value) => localStorage.setItem("ku_map_lang", value),
      lang,
    );
  await page.setViewportSize(size);
  await page.goto("/");
  await expect(page.locator(".ku-quick-bar")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
  return state;
}

const quick = (page: Page, name: string) =>
  page.locator(".ku-quick-bar").getByRole("button", { name });
const menu = (page: Page, name: RegExp) =>
  page.locator(".ku-menu-nav").getByRole("button", { name });
const card = (page: Page) => page.locator(".ku-missing-notice");
const popup = (page: Page) => page.locator(".leaflet-popup-content");
const dialog = (page: Page) => page.locator(".ku-feedback-modal");
const input = (page: Page) => page.getByRole("combobox");
const options = (page: Page) => page.getByRole("option");
const pin = (page: Page, id: string) =>
  page.getByTestId(`facility-marker-${id}`);

async function rect(target: Locator) {
  const { x, y, width, height } = (await target.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height };
}

/** 시설 하나를 이름과 자리만 바꿔 더한다 */
function addFacility(state: MockState, changes: Record<string, unknown>) {
  state.facilities.push({
    ...state.facilities.find(({ id }) => id === "f-installed"),
    ...changes,
  });
}

/** 건물 상세에만 있고 지도에는 자리가 없는 시설 */
function addUnplaced(
  state: MockState,
  id: string,
  type: { code: unknown },
  floor: string | null = null,
) {
  state.facilities.push({
    ...state.facilities.find((row) => row.id === "f-building"),
    id,
    facility_code: type.code,
    facility_types: type,
    name: null,
    name_en: null,
    name_zh: null,
    floor_info: floor,
    lat: null,
    lng: null,
  });
}

/** 같은 건물의 다른 엘리베이터와 묶이면 핀이 없다 */
const onlyOneElevator = (state: MockState) => {
  state.facilities = state.facilities.filter(
    ({ id }) => id !== "f-building-untranslated",
  );
};

test.describe("없는 시설 안내", () => {
  test("켠 종류가 한 곳도 없으면 알리고, 등록 요청의 첫 줄에 종류를 적는다", async ({
    page,
  }) => {
    const state = await openMap(page, MOBILE);
    await expect(card(page)).toHaveCount(0);
    await quick(page, "경사로").click();
    await expect(card(page)).toHaveCount(0);
    await quick(page, "휴게실").click();
    await expect(card(page)).toContainText(MISSING);

    const request = card(page).getByRole("button", { name: "등록 요청하기" });
    await request.click();
    await expect(dialog(page)).toContainText("장애학생 휴게실");
    await expect(
      dialog(page).getByRole("button", { name: "시설 정보 수정" }),
    ).toHaveAttribute("aria-pressed", "true");
    const send = dialog(page).getByRole("button", { name: "제출하기" });
    await expect(send).toBeDisabled();
    await dialog(page).getByLabel("내용").fill("도서관 2층에 있어요");
    await send.click();
    await expect(dialog(page)).toContainText("피드백이 접수되었습니다");
    expect(state.feedbackSubmissions).toEqual([
      expect.objectContaining({
        type: "facility",
        content: "[등록 요청] 장애학생 휴게실\n도서관 2층에 있어요",
      }),
    ]);
    await dialog(page).getByRole("button", { name: "확인" }).click();
    await expect(request).toBeFocused();
    await expect(card(page)).toBeVisible();
  });

  test("✕로 닫으면 켠 버튼으로 초점이 가고, 껐다 켜면 다시 나온다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await quick(page, "휴게실").click();
    await card(page).getByRole("button", { name: "닫기" }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(quick(page, "휴게실")).toBeFocused();
    await quick(page, "휴게실").click();
    await expect(card(page)).toHaveCount(0);
    await quick(page, "휴게실").click();
    await expect(card(page)).toBeVisible();
    await quick(page, "휴게실").click();
    await expect(card(page)).toHaveCount(0);
  });

  test("전체 선택으로 켤 때는 띄우지 않고, 필터 창에서 켜면 창을 닫은 뒤 보인다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await menu(page, /^필터/).click();
    const sheet = page.getByRole("dialog", { name: "필터" });
    const all = sheet.getByRole("button", {
      name: "배리어프리 시설 전체 선택",
    });
    await all.click();
    await page.keyboard.press("Escape");
    await expect(quick(page, "휴게실")).toHaveAttribute("aria-pressed", "true");
    await expect(card(page)).toHaveCount(0);

    await menu(page, /^필터/).click();
    await all.click();
    await sheet.getByRole("button", { name: "휴게실" }).click();
    await expect(card(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeVisible();
  });

  test("정보창이 열린 동안 가렸다가 닫으면 다시 보인다", async ({ page }) => {
    await openMap(page, MOBILE);
    await quick(page, "경사로").click();
    await quick(page, "휴게실").click();
    await expect(card(page)).toBeVisible();
    await pin(page, "f-installed").click();
    await expect(popup(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible();
  });

  test("시설을 받지 못했으면 없다고 하지 않고, 받은 뒤에 알린다", async ({
    page,
  }) => {
    let fail = true;
    await installMockBackend(page).then((state) =>
      state.facilityTypes.push({ ...LOUNGE }),
    );
    await page.route("**/api/facilities", (route) =>
      fail ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
    );
    await page.setViewportSize(MOBILE);
    await page.goto("/");
    const error = page.locator(".ku-map-error");
    await expect(error).toBeVisible();
    // 시설을 받지 못하면 상단 줄이 없어 필터 창에서 켠다
    // 개발 서버의 오류 표시가 아래 메뉴를 덮어 키보드로 누른다
    await menu(page, /^필터/).press("Enter");
    await page
      .getByRole("dialog", { name: "필터" })
      .getByRole("button", { name: "휴게실" })
      .click();
    await page.keyboard.press("Escape");
    await expect(error).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    fail = false;
    await error.getByRole("button", { name: "다시 시도" }).click();
    await expect(card(page)).toBeVisible();
    await expect(error).toHaveCount(0);
  });

  for (const width of [1280, 900])
    test(`PC ${width}px: 시설 줄 아래, 왼쪽 패널 오른쪽에 있고 오류 배너와 겹치지 않는다`, async ({
      page,
    }) => {
      const state = await installMockBackend(page);
      state.facilityTypes.push({ ...LOUNGE });
      await page.route("**/api/slopes", (route) =>
        route.fulfill({ status: 500, body: "{}" }),
      );
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await quick(page, "휴게실").click();
      const box = await rect(card(page));
      const error = await rect(page.locator(".ku-map-error"));
      const panel = await rect(page.locator(".ku-home-panel"));
      const bar = await rect(page.locator(".ku-quick-bar-track"));
      expect(box.left).toBeGreaterThan(panel.right);
      expect(error.left).toBeGreaterThan(panel.right);
      expect(error.top).toBeGreaterThanOrEqual(bar.bottom);
      expect(box.top).toBeGreaterThanOrEqual(error.bottom);
      expect(box.right).toBeLessThanOrEqual(width);
      // 빈 자리는 지도가 눌린다
      expect(
        await page.evaluate(
          ([x, y]) =>
            document.elementFromPoint(x, y)?.closest(".leaflet-container") !==
            null,
          [box.right + 6, box.top + 6],
        ),
      ).toBe(true);
    });

  test("키보드로 켠 다음 바로 이어서 안내 카드로 간다", async ({ page }) => {
    await openMap(page, WEB);
    await quick(page, "휴게실").focus();
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(
      card(page).getByRole("button", { name: "닫기" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      card(page).getByRole("button", { name: "등록 요청하기" }),
    ).toBeFocused();
  });

  test("창이 열린 동안 연 버튼이 사라지면 초점은 피드백 버튼으로 간다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await quick(page, "휴게실").click();
    await menu(page, /^목록/).click();
    await page
      .locator(".ku-map-browse-empty")
      .getByRole("button", { name: "등록 요청하기" })
      .click();
    await dialog(page).getByLabel("내용").fill("쓰던 글");
    await page.setViewportSize(WEB);
    await expect(page.locator(".ku-map-browse-empty")).toHaveCount(0);
    await expect(dialog(page).getByLabel("내용")).toHaveValue("쓰던 글");
    await page.keyboard.press("Escape");
    await expect(page.getByTitle("피드백 보내기")).toBeFocused();
  });

  test("목록에서도 없다고 말하고 바로 요청한다", async ({ page }) => {
    await openMap(page, MOBILE);
    await quick(page, "휴게실").click();
    await menu(page, /^목록/).click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText(MISSING);
    const request = empty.getByRole("button", { name: "등록 요청하기" });
    await request.click();
    await expect(dialog(page)).toContainText("장애학생 휴게실");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(request).toBeFocused();
  });
});

test.describe("시설 검색", () => {
  test("종류로 찾아 고르면 종류가 켜지고 정보창이 열리며 검색어는 남는다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await menu(page, /^검색/).click();
    await input(page).fill("엘레베이터");
    await expect(options(page)).toHaveText([
      /중앙도서관.*엘리베이터 · /,
      /중앙도서관.*엘리베이터 · /,
    ]);
    await expect(page.locator(".ku-search-count")).toHaveText("2개 결과");
    await options(page).filter({ hasText: "1층 · 중앙" }).click();
    await expect(popup(page)).toContainText("1층 · 중앙");
    await expect(popup(page)).toBeFocused();
    await expect(quick(page, "엘리베이터")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await menu(page, /^검색/).click();
    await expect(input(page)).toHaveValue("엘레베이터");
    await expect(options(page)).toHaveCount(2);
  });

  test("건물이 앞이고 시설은 모두 나와 끝까지 방향키로 간다", async ({
    page,
  }) => {
    await openMap(page, WEB, {
      edit(state) {
        for (let index = 0; index < 20; index += 1)
          addFacility(state, {
            id: `f-many-${index}`,
            name: `경사로 ${index}번`,
            lat: 37.589 + index * 0.0002,
          });
        state.buildings.push({
          ...state.buildings[0],
          id: 2,
          name: "경사로 연구소",
          name_en: null,
        });
      },
    });
    await input(page).fill("경사로");
    await expect(options(page)).toHaveCount(22);
    await expect(options(page).first()).toHaveText(/경사로 연구소/);
    await expect(page.locator(".ku-search-count")).toHaveText("22개 결과");
    // 건물과 명소가 8개를 넘지 않는다
    await expect(page.locator(".ku-search-note")).toHaveCount(0);
    await input(page).press("End");
    const last = options(page).last();
    await expect(last).toHaveAttribute("aria-selected", "true");
    const list = await rect(page.locator(".ku-search-results"));
    const row = await rect(last);
    expect(row.bottom).toBeLessThanOrEqual(list.bottom + 1);
    expect(row.top).toBeGreaterThanOrEqual(list.top);
    await input(page).press("Enter");
    await expect(popup(page)).toContainText("경사로 19번");
    await expect(page.locator(".ku-search-results")).toHaveCount(0);
  });

  test("다른 곳을 눌러 닫은 목록은 옆 버튼에 초점이 가도 다시 펼쳐지지 않는다", async ({
    page,
  }) => {
    await openMap(page, WEB);
    await input(page).fill("엘리베이터");
    await expect(options(page)).toHaveCount(2);
    await page.getByRole("button", { name: "캠퍼스 영역 전체 선택" }).focus();
    await expect(options(page)).toHaveCount(0);
    await page.getByRole("button", { name: "메뉴 접기" }).focus();
    await page.waitForTimeout(200);
    await expect(options(page)).toHaveCount(0);
    await input(page).focus();
    await expect(options(page)).toHaveCount(2);
  });

  test("즐겨찾기만 보는 중에 담은 시설을 골라도 보기가 끝나지 않는다", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "ku_favorites",
        JSON.stringify([{ id: 1, name: "중앙도서관" }]),
      ),
    );
    await openMap(page, WEB);
    await quick(page, "경사로").click();
    await pin(page, "f-installed").click();
    await popup(page)
      .getByRole("button", { name: /즐겨찾기$/ })
      .click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "메뉴 접기" }).click();
    await menu(page, /^즐겨찾기/).click();
    await page.getByRole("button", { name: "즐겨찾기만 보기" }).click();
    await expect(page.locator(".ku-favorites-only")).toBeVisible();
    await menu(page, /^검색/).click();
    await input(page).fill("중앙광장 경사로");
    await options(page).click();
    await expect(popup(page)).toContainText("중앙광장 경사로");
    await expect(page.locator(".ku-favorites-only")).toBeVisible();
  });

  test("시설을 받는 중이거나 받지 못했으면 없다고 하지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page);
    let answer: "wait" | "fail" | "pass" = "wait";
    let release = () => {};
    await page.route("**/api/facilities", async (route) => {
      if (answer === "wait")
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (answer === "pass") return route.fallback();
      return route.fulfill({ status: 500, body: "{}" });
    });
    await page.setViewportSize(WEB);
    await page.goto("/");
    await expect(page.locator(".ku-map-loading")).toHaveCount(0);
    const gap = page.locator(".ku-search-gap");
    await input(page).fill("엘리베이터");
    await expect(gap).toContainText("시설을 불러오는 중이에요");
    await expect(page.getByText("검색 결과가 없어요")).toHaveCount(0);
    answer = "fail";
    release();
    await expect(gap).toContainText("시설 정보를 불러오지 못했어요");
    answer = "pass";
    await gap.getByRole("button", { name: "다시 시도" }).click();
    await expect(options(page)).toHaveCount(2);
    await expect(gap).toHaveCount(0);
  });

  test("한 곳도 없는 종류는 요청할 수 있고, 맞는 곳만 없으면 결과가 없다고 한다", async ({
    page,
  }) => {
    await openMap(page, WEB);
    await input(page).fill("휴게실");
    const gap = page.locator(".ku-search-gap");
    await expect(gap).toContainText(MISSING);
    // 키보드로도 버튼에 닿는다
    const request = gap.getByRole("button", { name: "등록 요청하기" });
    for (let step = 0; step < 4; step += 1) {
      await page.keyboard.press("Tab");
      if (await request.evaluate((node) => node === document.activeElement))
        break;
    }
    await expect(request).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toContainText("장애학생 휴게실");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(input(page)).toBeFocused();
    await expect(gap).toBeVisible();

    await input(page).fill("없는건물 엘리베이터");
    await expect(gap).toHaveCount(0);
    await expect(page.getByText("검색 결과가 없어요")).toBeVisible();
  });
});

test.describe("좌표가 없는 시설", () => {
  const RESTROOM = {
    ...LOUNGE,
    code: "restroom",
    label: "장애인용 화장실",
    label_en: "Accessible Restroom",
    label_zh: "无障碍卫生间",
    sort_order: 5,
  };

  for (const [name, size] of [
    ["PC", WEB],
    ["모바일", MOBILE],
  ] as const)
    test(`${name}: 검색에 나오고, 고르면 건물 상세가 열리며 필터는 그대로다`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await openMap(page, size, {
        edit(state) {
          state.facilityTypes.push(RESTROOM);
          addUnplaced(state, "f-unplaced", RESTROOM, "지하 1층");
          addFacility(state, {
            id: "f-placed",
            facility_code: "restroom",
            facility_types: RESTROOM,
            name: "광장 화장실",
          });
        },
      });
      if (size === MOBILE) await menu(page, /^검색/).click();
      await input(page).fill("화장실");
      await expect(options(page)).toHaveCount(2);
      const row = options(page).filter({ hasText: "중앙도서관" });
      await expect(row).toContainText("장애인 화장실 · 지하 1층 · 위치 미등록");
      await expect(
        options(page).filter({ hasText: "광장 화장실" }),
      ).not.toContainText("위치 미등록");
      await row.click();
      const detail = page.getByLabel("중앙도서관 접근성 정보");
      await expect(detail).toBeVisible();
      await expect(detail).toContainText("지하 1층");
      await expect(popup(page)).toHaveCount(0);
      await expect(page.locator(".ku-search-results")).toHaveCount(0);
      if (size === WEB) {
        // 초점이 입력창에 남아 있어도 이어서 다시 찾는다
        await input(page).click();
        await expect(options(page)).toHaveCount(2);
        await page.keyboard.press("Escape");
        await expect(options(page)).toHaveCount(0);
        await page.keyboard.press("ArrowDown");
        await expect(options(page)).toHaveCount(2);
        await row.click();
        await expect(options(page)).toHaveCount(0);
        await page.keyboard.type(" ");
        await expect(options(page)).toHaveCount(2);
        await page.keyboard.press("Escape");
        await expect(quick(page, "화장실")).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        // 지도와 목록은 자리가 있는 것만 낸다
        await quick(page, "화장실").click();
        await expect(pin(page, "f-placed")).toBeVisible();
        await expect(page.locator(".ku-results li")).toHaveCount(1);
      }
      expect(errors).toEqual([]);
    });

  test("건물에만 있는 종류를 켜면 등록이 없다고 하지 않고 검색을 알려 준다", async ({
    page,
  }) => {
    await openMap(page, MOBILE, {
      edit: (state) => addUnplaced(state, "f-lounge", LOUNGE),
    });
    const text = "지도에 표시된 휴게실이 없어요. 검색하면 있는 건물이 나와요.";
    await quick(page, "휴게실").click();
    await expect(card(page)).toContainText(text);
    await expect(
      card(page).getByRole("button", { name: "등록 요청하기" }),
    ).toHaveCount(0);
    await menu(page, /^목록/).click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText(text);
    await expect(empty.getByRole("button")).toHaveCount(0);
    await menu(page, /^검색/).click();
    await input(page).fill("휴게실");
    await expect(options(page)).toHaveText(/중앙도서관.*휴게실 · 위치 미등록/);
  });
});

test.describe("정보 수정 요청", () => {
  test("정보창에서 열고 Esc로 닫으면 정보창과 지도가 그대로이고 초점이 버튼에 있다", async ({
    page,
  }) => {
    const state = await openMap(page, WEB, { edit: onlyOneElevator });
    await quick(page, "엘리베이터").click();
    await pin(page, "f-building").click();
    const edit = popup(page).getByRole("button", { name: "정보 수정 요청" });
    await expect(edit).toBeVisible();
    await page.waitForTimeout(400);
    const place = await mapPlace(page);
    await edit.click();
    await expect(dialog(page)).toContainText(
      "중앙도서관 · 엘리베이터 · 1층 · 중앙",
    );
    await expect(dialog(page).getByLabel("내용")).toBeFocused();
    await dialog(page).getByLabel("내용").fill("고장 났어요");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(popup(page)).toBeVisible();
    await expect(edit).toBeFocused();
    expect(await mapPlace(page)).toEqual(place);

    // 다시 열면 쓰던 글이 있고, 보내면 비운다
    await edit.click();
    await expect(dialog(page).getByLabel("내용")).toHaveValue("고장 났어요");
    const mail = await dialog(page)
      .getByRole("link", { name: "메일 앱으로 피드백 보내기" })
      .getAttribute("href");
    expect(new URLSearchParams(mail!.split("?")[1]).get("body")).toContain(
      "[정보 수정 요청] 중앙도서관 · 엘리베이터 · 1층 · 중앙\n고장 났어요",
    );
    await dialog(page).getByRole("button", { name: "제출하기" }).click();
    await dialog(page).getByRole("button", { name: "확인" }).click();
    expect(state.feedbackSubmissions[0]).toMatchObject({
      type: "facility",
      content:
        "[정보 수정 요청] 중앙도서관 · 엘리베이터 · 1층 · 중앙\n고장 났어요",
    });
    await edit.click();
    await expect(dialog(page).getByLabel("내용")).toHaveValue("");
    expect(await mapPlace(page)).toEqual(place);
  });

  test("대상마다 글이 따로 남고, 보내지 못해도 남는다", async ({ page }) => {
    await openMap(page, WEB);
    await page.route("**/api/feedback", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    const content = dialog(page).getByLabel("내용");
    const close = () =>
      dialog(page).getByRole("button", { name: "닫기" }).click();

    await page.getByTitle("피드백 보내기").click();
    await expect(dialog(page)).not.toContainText("대상");
    await expect(
      dialog(page).getByRole("button", { name: "오류 제보" }),
    ).toHaveAttribute("aria-pressed", "true");
    await content.fill("일반 의견");
    await close();

    await quick(page, "휴게실").click();
    const request = card(page).getByRole("button", { name: "등록 요청하기" });
    await request.click();
    await expect(content).toHaveValue("");
    await content.fill("휴게실이 필요해요");
    await dialog(page).getByRole("button", { name: "제출하기" }).click();
    await expect(dialog(page).getByRole("alert")).toBeVisible();
    await expect(content).toHaveValue("휴게실이 필요해요");
    await close();

    await page.getByTitle("피드백 보내기").click();
    await expect(content).toHaveValue("일반 의견");
    await expect(dialog(page).getByRole("alert")).toHaveCount(0);
    await close();
    await request.click();
    await expect(content).toHaveValue("휴게실이 필요해요");
  });

  test("첫 줄까지 2000자를 넘게 쓸 수 없다", async ({ page }) => {
    const state = await openMap(page, WEB);
    await quick(page, "휴게실").click();
    await card(page).getByRole("button", { name: "등록 요청하기" }).click();
    const content = dialog(page).getByLabel("내용");
    await content.fill("가".repeat(2000));
    await dialog(page).getByRole("button", { name: "제출하기" }).click();
    await expect(dialog(page)).toContainText("피드백이 접수되었습니다");
    expect(state.feedbackSubmissions[0].content).toHaveLength(2000);
  });

  for (const { width, height, fontScale } of [
    { ...MOBILE, fontScale: "normal" },
    { ...MOBILE, fontScale: "150" },
    { width: 740, height: 360, fontScale: "normal" },
    { width: 740, height: 360, fontScale: "150" },
  ] as const)
    test(`${width}×${height} 글자 ${fontScale}: 정보창의 버튼은 44px로 눌리고 화면 안에 있다`, async ({
      page,
    }) => {
      await openMap(
        page,
        { width, height },
        { fontScale, edit: onlyOneElevator },
      );
      await quick(page, "엘리베이터").click();
      await pin(page, "f-building").click();
      const edit = popup(page).getByRole("button", { name: "정보 수정 요청" });
      expect(
        Math.round((await edit.boundingBox())!.height),
      ).toBeGreaterThanOrEqual(44);
      // 상단 시설 줄 아래로 지도가 비켜 설 때까지 기다린다
      await expect
        .poll(async () => {
          const { top, bottom } = await rect(popup(page));
          return top >= 48 && bottom <= height;
        })
        .toBe(true);
      expect(
        await popup(page).evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ),
      ).toBe(false);
      await edit.click();
      await expect(dialog(page)).toBeVisible();
    });
});

test.describe("피드백 창 번역", () => {
  for (const { lang, open, facility, edit, submit, about } of [
    {
      lang: "en",
      open: "Send feedback",
      facility: "Facility info",
      edit: "Suggest an edit",
      submit: "Submit",
      about: "Central Library · Elevator · Floor 1 · Central",
    },
    {
      lang: "zh",
      open: "发送反馈",
      facility: "设施信息修改",
      edit: "申请修改信息",
      submit: "提交",
      about: "电梯 · 1层 · 中央",
    },
  ] as const)
    test(`${lang}: 창에 한국어가 없고, 보내는 첫 줄은 한국어다`, async ({
      page,
    }) => {
      const state = await openMap(page, WEB, { lang, edit: onlyOneElevator });
      // 대상의 건물명은 번역이 없으면 한국어다
      const korean = () =>
        dialog(page).evaluate((element) =>
          [
            (element as HTMLElement).innerText.replace("중앙도서관", ""),
            ...[...element.querySelectorAll("*")].flatMap((node) =>
              ["placeholder", "aria-label", "title"].map(
                (name) => node.getAttribute(name) ?? "",
              ),
            ),
          ].filter((text) => /[가-힣]/.test(text)),
        );
      await page.getByTitle(open).click();
      expect(await korean()).toEqual([]);
      await page.keyboard.press("Escape");

      await quick(page, lang === "en" ? "Elevator" : "电梯").click();
      await pin(page, "f-building").click();
      await popup(page).getByRole("button", { name: edit }).click();
      await expect(dialog(page)).toContainText(about);
      await expect(
        dialog(page).getByRole("button", { name: facility }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(await korean()).toEqual([]);
      await dialog(page).getByRole("textbox").first().fill("broken");
      await dialog(page)
        .getByRole("button", { name: submit, exact: true })
        .click();
      await expect(dialog(page).locator("[data-kind=success]")).toBeVisible();
      expect(await korean()).toEqual([]);
      expect(state.feedbackSubmissions[0]).toMatchObject({
        type: "facility",
        content:
          "[정보 수정 요청] 중앙도서관 · 엘리베이터 · 1층 · 중앙\nbroken",
      });
    });
});

test.describe("경사도 범례의 말", () => {
  const COLORS = [
    "#2E7D32",
    "#8BC34A",
    "#FFD600",
    "#FF9800",
    "#E53935",
    "#6A1B9A",
  ];
  const bands = (count: number) => ({
    bands: COLORS.slice(0, count).map((color, index) => ({
      name: `구간 ${index + 1}`,
      upperPercent: index === count - 1 ? null : 5.56 + index * 2.78,
      color,
      description: "",
    })),
  });

  for (const count of [2, 4, 6])
    for (const lang of [undefined, "en", "zh"] as const)
      test(`구간 ${count}개 ${lang ?? "ko"}: 눈금과 겹치지 않는다`, async ({
        page,
      }) => {
        await openMap(
          page,
          { width: 320, height: 640 },
          {
            lang,
            edit(state) {
              state.slopeBands = bands(count);
            },
          },
        );
        const [toggle, gentle, steep, stairs] = {
          ko: ["경사도", "완만", "가파름", "계단"],
          en: ["Slope", "Gentle", "Steep", "Stairs"],
          zh: ["坡度", "平缓", "陡峭", "台阶"],
        }[lang ?? "ko"];
        await page
          .locator(".ku-map-actions")
          .getByRole("button", { name: toggle, exact: true })
          .click();
        const legend = page.locator(".ku-slope-legend");
        await expect(legend.getByRole("button")).toHaveCount(count + 1);
        for (const width of [320, 375]) {
          await page.setViewportSize({ width, height: 640 });
          expect((await legend.boundingBox())!.height).toBe(56);
          const words = await legend
            .locator(".ku-slope-bands-ends span, .ku-slope-bands-stairs span")
            .evaluateAll((items) =>
              items
                .map((item) => {
                  const { left, right, top, bottom } =
                    item.getBoundingClientRect();
                  return { text: item.textContent, left, right, top, bottom };
                })
                .sort((a, b) => a.left - b.left),
            );
          expect(words.map(({ text }) => text)).toEqual(
            expect.arrayContaining([gentle, steep, stairs]),
          );
          const degrees = words.filter(({ text }) => text?.endsWith("°"));
          expect(degrees).toHaveLength(count > 4 ? 0 : count - 1);
          const box = await rect(legend);
          for (const [index, word] of words.entries()) {
            expect(word.left).toBeGreaterThanOrEqual(box.left);
            expect(word.right).toBeLessThanOrEqual(box.right);
            for (const other of words.slice(index + 1))
              if (other.top < word.bottom && word.top < other.bottom)
                expect(
                  other.left - word.right,
                  `${width}px ${word.text}|${other.text}`,
                ).toBeGreaterThanOrEqual(2);
          }
        }
      });

  test("구간을 누르면 범위도 나온다", async ({ page }) => {
    await openMap(page, MOBILE);
    await page
      .locator(".ku-map-actions")
      .getByRole("button", { name: "경사도", exact: true })
      .click();
    await page.getByRole("button", { name: /^보도 기준 이내/ }).click();
    await expect(page.getByRole("tooltip")).toHaveText(
      /보도 기준 이내.*5\.56% 이하 \(3\.18°\).*보도 기준 1\/18 이하/,
    );
    await page.getByRole("button", { name: /^초과/ }).click();
    await expect(page.getByRole("tooltip")).toContainText("12.5% 초과");
  });
});

for (const theme of [undefined, "dark"] as const)
  test(`글자 150% ${theme ?? "light"}: 안내 카드와 검색 줄이 잘리지 않는다`, async ({
    page,
  }) => {
    await openMap(page, MOBILE, {
      fontScale: "150",
      theme,
      edit: (state) =>
        addFacility(state, {
          id: "f-long",
          building_id: 1,
          name: "대강당과 SK미래관 사이 지하 연결통로 경사로",
          floor_info: "지하 1층~지상 4층",
          buildings: { name: "하나스퀘어 유리건물 이공캠 정문쪽" },
        }),
    });
    const cut = (target: Locator) =>
      target.evaluate((root) =>
        [root, ...root.querySelectorAll("*")].flatMap((node) =>
          node.scrollWidth > node.clientWidth + 1 &&
          getComputedStyle(node).display !== "inline"
            ? [`${node.className}: ${node.textContent}`]
            : [],
        ),
      );
    await quick(page, "휴게실").click();
    await expect(card(page)).toBeVisible();
    const box = await rect(card(page));
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(MOBILE.width);
    expect(await cut(card(page))).toEqual([]);

    await menu(page, /^검색/).click();
    await input(page).fill("경사로");
    await expect(options(page)).toHaveCount(2);
    expect(await cut(page.locator(".ku-search-results"))).toEqual([]);
    await input(page).fill("휴게실");
    await expect(page.locator(".ku-search-gap")).toBeVisible();
    expect(await cut(page.locator(".ku-search-gap"))).toEqual([]);
  });
