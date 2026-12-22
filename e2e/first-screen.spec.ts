import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-22-ux-improvements-design.md 10.2의 PR 1

/** 로딩 막을 기다리는 까닭은 e2e/font-scale.spec.ts의 openMap */
async function openMap(page: Page) {
  await page.goto("/");
  await expect(page.locator(".ku-font-scale")).toBeVisible();
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
}

function menuButton(page: Page, name: RegExp) {
  return page
    .getByRole("navigation", { name: "지도 메뉴" })
    .getByRole("button", { name });
}

function filterPanel(page: Page) {
  return page.locator("#map-filter-panel");
}

function mapButton(page: Page, name: string) {
  return page
    .locator(".ku-map-actions")
    .getByRole("button", { name, exact: true });
}

const landmark = (page: Page) =>
  page.locator('[data-testid^="landmark-marker-"]');

async function rect(locator: Locator) {
  return locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  });
}

test.describe("필터와 명소(설계 2·3장)", () => {
  test("375×667: 필터는 시설이 위인 두 칸을 펼쳐 시작하고 밀지 않고 다 보인다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    // 운영과 같은 여섯 종류
    state.facilityTypes.push(
      ...["장애인용 화장실", "자동문", "장애학생 휴게실"].map(
        (label, index) => ({
          ...state.facilityTypes[0],
          code: `extra_${index}`,
          label,
          sort_order: 10 + index,
        }),
      ),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^필터/).click();
    const headings = filterPanel(page).locator(".ku-filter-heading");
    await expect(headings).toHaveText(["배리어프리 시설", "캠퍼스 영역"]);
    for (const heading of await headings.all())
      await expect(heading).toHaveAttribute("aria-expanded", "true");
    await expect(filterPanel(page).locator(".ku-chip")).toHaveCount(10);
    await expect(filterPanel(page).getByRole("checkbox")).toHaveCount(0);
    await expect(filterPanel(page)).toContainText("지도 오른쪽 버튼에서");
    const overflow = await page
      .locator(".ku-menu-panel")
      .evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("첫 화면에 명소가 없고 지도 버튼이 켜고 끈다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await expect(landmark(page)).toHaveCount(0);
    const button = mapButton(page, "명소");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(landmark(page)).toHaveCount(1);
    await button.click();
    await expect(landmark(page)).toHaveCount(0);
  });

  test("명소를 검색해 고르면 명소가 켜진다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^검색/).click();
    await page.getByPlaceholder("건물 검색...").fill("다람쥐길");
    await page.locator('.ku-search-result[data-kind="landmark"]').click();
    await expect(landmark(page)).toHaveCount(1);
    await expect(mapButton(page, "명소")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("목록은 아무것도 켜지 않은 때와 화면 안에 없는 때를 구별하고 0을 보이지 않는다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    for (const facility of state.facilities)
      if (facility.id === "f-installed") facility.lat = 37.5999;
    await openMap(page);
    const trigger = page.locator(".ku-map-browse-trigger");
    await expect(trigger).toHaveText("현재 지도 목록");
    await trigger.click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText("위쪽 버튼이나 필터에서 시설을 고르면");
    await filterPanel(page)
      .getByRole("button", { name: /경사로/ })
      .click();
    await expect(empty).toContainText("현재 화면과 선택한 필터에 해당하는");
  });

  test("시설을 받지 못하면 목록이 다시 시도를 보이고, 성공하면 고르라고 안내한다", async ({
    page,
  }) => {
    await installMockBackend(page);
    let fail = true;
    await page.route("**/api/facilities", (route) =>
      fail ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^목록/).click();
    const empty = page.locator(".ku-map-browse-empty");
    await expect(empty).toContainText("시설 정보를 불러오지 못했어요");
    fail = false;
    await empty.getByRole("button", { name: "다시 시도" }).click();
    await expect(empty).toContainText("위쪽 버튼이나 필터에서 시설을 고르면");
  });

  test("펼친 웹 1024×600: 필터가 목록 버튼과 로고를 덮지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 1024, height: 600 });
    await openMap(page);
    const { bottom } = await rect(page.locator(".ku-filter-panel"));
    expect(bottom).toBeLessThanOrEqual(
      (await rect(page.locator(".ku-map-browse-trigger"))).top,
    );
    expect(bottom).toBeLessThanOrEqual(
      (await rect(page.locator(".ku-attribution"))).top,
    );
  });
});

function quickBar(page: Page) {
  return page.getByRole("group", { name: /^(배리어프리 시설|Accessible fac)/ });
}

function overlaps(
  a: Awaited<ReturnType<typeof rect>>,
  b: Awaited<ReturnType<typeof rect>>,
) {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

const mapPosition = (page: Page) =>
  page
    .locator(".leaflet-map-pane")
    .evaluate((element) => (element as HTMLElement).style.transform);

test.describe("상단 시설 줄(설계 1장)", () => {
  test("필터와 양쪽으로 이어지고, 지도에 없는 종류는 필터에만 있다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    state.facilityTypes.push({
      ...state.facilityTypes[0],
      code: "student_lounge",
      label: "장애학생 휴게실",
      sort_order: 10,
    });
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    const inBar = quickBar(page).getByRole("button", { name: "경사로" });
    await expect(
      quickBar(page).getByRole("button", { name: "장애학생 휴게실" }),
    ).toHaveCount(0);
    await inBar.click();
    await expect(inBar).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toBeVisible();

    await menuButton(page, /^필터/).click();
    await expect(
      filterPanel(page).getByRole("button", { name: "장애학생 휴게실" }),
    ).toBeVisible();
    const inFilter = filterPanel(page).getByRole("button", { name: "경사로" });
    await expect(inFilter).toHaveAttribute("aria-pressed", "true");
    await inFilter.click();
    await expect(inBar).toHaveAttribute("aria-pressed", "false");
  });

  for (const lang of ["ko", "en"])
    for (const viewport of [
      { width: 375, height: 667 },
      { width: 375, height: 550 },
      { width: 360, height: 780 },
      { width: 740, height: 360 },
    ])
      test(`${viewport.width}×${viewport.height} ${lang} 150%: 한 줄이고 언어·지도 버튼과 겹치지 않는다`, async ({
        page,
      }) => {
        await page.addInitScript(
          (value) => localStorage.setItem("ku_map_lang", value),
          lang,
        );
        await installMockBackend(page, { fontScale: "150" });
        await page.setViewportSize(viewport);
        await openMap(page);
        const chips = await quickBar(page)
          .getByRole("button")
          .evaluateAll((buttons) =>
            buttons.map((button) => {
              const { top, height } = button.getBoundingClientRect();
              return { top, height };
            }),
          );
        expect(chips.length).toBeGreaterThan(1);
        for (const chip of chips) {
          expect(chip.top).toBe(chips[0].top);
          expect(chip.height).toBeGreaterThanOrEqual(44);
        }
        const bar = await rect(quickBar(page));
        expect(
          overlaps(bar, await rect(page.locator(".ku-language-trigger"))),
        ).toBe(false);
        for (const button of await page
          .locator(".ku-map-actions button:visible")
          .all())
          expect(overlaps(bar, await rect(button))).toBe(false);
      });

  test("버튼 사이 틈에서 밀어도 줄만 움직이고, 끝까지 밀면 마지막 버튼이 다 보인다", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await installMockBackend(page, { fontScale: "150" });
    await openMap(page);
    const track = quickBar(page);
    const first = await rect(track.getByRole("button").first());
    const before = await mapPosition(page);
    const cdp = await context.newCDPSession(page);
    const start = {
      x: first.right + 4,
      y: (first.top + first.bottom) / 2,
    };
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      touchPoints: { x: number; y: number }[],
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", [start]);
    for (let step = 1; step <= 10; step++)
      await touch("touchMove", [{ x: start.x - step * 8, y: start.y }]);
    await touch("touchEnd", []);
    await expect
      .poll(() => track.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(20);
    expect(await mapPosition(page)).toBe(before);

    await track.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    const last = await rect(track.getByRole("button").last());
    expect(last.right).toBeLessThanOrEqual((await rect(track)).right - 24 + 1);
    await context.close();
  });

  test("모바일은 검색 패널과 상세가 열린 동안 없다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await expect(quickBar(page)).toBeVisible();
    await menuButton(page, /^검색/).click();
    await expect(quickBar(page)).toHaveCount(0);
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByRole("option").first().click();
    await expect(page.locator(".ku-side-panel")).toBeVisible();
    await expect(quickBar(page)).toHaveCount(0);
    await page.locator(".ku-side-close").click();
    await expect(quickBar(page)).toBeVisible();
  });

  test("시설을 받지 못하면 없다", async ({ page }) => {
    await installMockBackend(page);
    await page.route("**/api/facilities", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    await openMap(page);
    await expect(page.getByText("시설 정보를 불러오지 못했어요")).toBeVisible();
    await expect(quickBar(page)).toHaveCount(0);
  });

  for (const expandMapMenu of [false, true])
    test(`웹 1280×800 ${expandMapMenu ? "펼침" : "접힘"}: 운영과 같은 다섯 종류가 밀지 않고 다 보인다`, async ({
      page,
    }) => {
      const state = await installMockBackend(page, { expandMapMenu });
      const base = state.facilities.find(({ id }) => id === "f-installed")!;
      const names = ["장애인용 화장실", "장애인 주차", "자동문"];
      state.facilityTypes.splice(2, 1);
      names.forEach((label, index) => {
        const code = `extra_${index}`;
        state.facilityTypes.push({
          ...state.facilityTypes[0],
          code,
          label,
          sort_order: 10 + index,
        });
        state.facilities.push({
          ...base,
          id: `f-${code}`,
          facility_code: code,
          facility_types: { code, label },
        });
      });
      await page.setViewportSize({ width: 1280, height: 800 });
      await openMap(page);
      await expect(quickBar(page).getByRole("button")).toHaveCount(5);
      const hidden = await quickBar(page).evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(hidden).toBeLessThanOrEqual(0);
      const bar = await rect(quickBar(page));
      expect(bar.right).toBeLessThanOrEqual(
        (await rect(page.locator(".ku-language"))).left,
      );
      expect(bar.left).toBeGreaterThanOrEqual(
        (
          await rect(
            page.locator(expandMapMenu ? ".ku-search-control" : ".ku-menu-nav"),
          )
        ).right,
      );
    });

  for (const viewport of [
    { width: 768, height: 800 },
    { width: 1024, height: 768 },
  ])
    test(`웹 ${viewport.width} 펼침: 상세를 열면 자리가 없어 빠지고 닫으면 돌아온다`, async ({
      page,
    }) => {
      await installMockBackend(page);
      await page.setViewportSize(viewport);
      await openMap(page);
      if (viewport.width === 1024) await expect(quickBar(page)).toBeVisible();
      await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
      await page.getByRole("option").first().click();
      await expect(page.locator(".ku-side-panel")).toBeVisible();
      await expect(quickBar(page)).toBeHidden();
      await page.locator(".ku-side-close").click();
      await expect(page.locator(".ku-side-panel")).toHaveCount(0);
      if (viewport.width === 1024) await expect(quickBar(page)).toBeVisible();
    });
});

test.describe("모바일 지도 버튼(설계 4장)", () => {
  for (const { size, missing } of [
    { size: { width: 375, height: 550 }, missing: [] },
    { size: { width: 375, height: 530 }, missing: ["피드백 보내기"] },
    {
      size: { width: 375, height: 480 },
      missing: ["위성 지도로 전환", "피드백 보내기"],
    },
    { size: { width: 740, height: 360 }, missing: [] },
    { size: { width: 568, height: 320 }, missing: [] },
  ])
    test(`${size.width}×${size.height}: 확대·축소가 듣고 버튼이 언어 버튼(가로는 출처 표기도)과 겹치지 않는다`, async ({
      page,
    }) => {
      await installMockBackend(page);
      await page.setViewportSize(size);
      await openMap(page);
      const buttons = page.locator(".ku-map-actions button:visible");
      const names = await buttons.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("aria-label")),
      );
      expect(names).toEqual(
        [
          "확대",
          "축소",
          "글자 크기",
          "현 위치",
          "위성 지도로 전환",
          "경사도",
          "명소",
          "피드백 보내기",
        ].filter((name) => !(missing as string[]).includes(name)),
      );
      const language = await rect(page.locator(".ku-language-trigger"));
      const attribution = await rect(page.locator(".ku-attribution"));
      for (const button of await buttons.all()) {
        const box = await rect(button);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
        expect(box.right - box.left).toBeGreaterThanOrEqual(44);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(overlaps(box, language)).toBe(false);
        // 세로에서는 표기의 빈 끝이 열에 닿는다. 링크가 가리지 않는지는 font-scale.spec.ts가 본다
        if (size.width > size.height)
          expect(overlaps(box, attribution)).toBe(false);
      }

      const shell = page.locator(".ku-map-shell");
      await mapButton(page, "확대").click();
      await expect(shell).toHaveAttribute(
        "data-building-labels-visible",
        "true",
      );
      await mapButton(page, "축소").click();
      await expect(shell).toHaveAttribute(
        "data-building-labels-visible",
        "false",
      );
    });
});

test.describe("정보창과 오류 배너(설계 1.4·1.5장)", () => {
  const CASES = [
    {
      name: "375×550 오른쪽 끝의 사진 명소",
      size: { width: 375, height: 550 },
      at: { lat: 37.5893, lng: 127.0344 },
    },
    {
      name: "375×550 위쪽 끝의 사진 명소",
      size: { width: 375, height: 550 },
      at: { lat: 37.5925, lng: 127.0327 },
    },
    {
      name: "740×360 사진 명소",
      size: { width: 740, height: 360 },
      at: { lat: 37.5893, lng: 127.0327 },
    },
    {
      name: "웹 1024×600 펼침 오른쪽 끝의 사진 명소",
      size: { width: 1024, height: 600 },
      at: { lat: 37.5893, lng: 127.0378 },
    },
  ];
  for (const { name, size, at } of CASES)
    test(`${name}: 떠 있는 것과 겹치지 않고 닫기가 눌린다`, async ({
      page,
    }) => {
      const state = await installMockBackend(page);
      Object.assign(state.landmarks[0], at);
      await page.setViewportSize(size);
      await openMap(page);
      await mapButton(page, "명소").click();
      await landmark(page)
        .locator("..")
        .evaluate((marker: HTMLElement) => marker.click());
      const popup = page.locator(".leaflet-popup-content-wrapper");
      await expect(popup).toContainText("다람쥐길");
      await expect
        .poll(async () => {
          const box = await rect(popup);
          const covered: string[] = [];
          if (box.top < 0 || box.left < 0 || box.right > size.width)
            covered.push("화면 밖");
          for (const selector of [
            ".ku-quick-bar-track",
            ".ku-menu-nav--bar",
            ".ku-language",
            ".ku-map-actions button:visible",
            ".ku-filter-panel",
          ])
            for (const element of await page.locator(selector).all())
              if (overlaps(box, await rect(element))) covered.push(selector);
          return covered;
        })
        .toEqual([]);
      if (size.width > size.height && size.height < 500)
        await expect(page.locator(".ku-map-actions")).toBeHidden();
      await page.locator(".leaflet-popup-close-button").click();
      await expect(page.locator(".leaflet-popup")).toHaveCount(0);
      await expect(page.locator(".ku-map-actions")).toBeVisible();
    });

  test("오류 배너는 상단 시설 줄 아래에 뜬다", async ({ page }) => {
    await installMockBackend(page);
    await page.route("**/api/slopes", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    const banner = page.getByRole("status").filter({ hasText: "다시 시도" });
    await expect(banner).toBeVisible();
    expect((await rect(banner)).top).toBeGreaterThanOrEqual(
      (await rect(quickBar(page))).bottom,
    );
  });
});
