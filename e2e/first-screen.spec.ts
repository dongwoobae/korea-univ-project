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

/** 모바일의 명소는 필터 창에 있다 */
async function turnOnLandmarks(page: Page) {
  await menuButton(page, /^필터/).click();
  await page.getByRole("switch", { name: "캠퍼스 명소" }).click();
  await page.keyboard.press("Escape");
}

const landmark = (page: Page) =>
  page.locator('[data-testid^="landmark-marker-"]');

async function rect(locator: Locator) {
  return locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  });
}

// 설계: docs/specs/2026-12-23-ux-mockup-match-design.md
test.describe("시안의 첫 화면", () => {
  /** 운영과 같은 여섯 종류 */
  function sixTypes(state: Awaited<ReturnType<typeof installMockBackend>>) {
    state.facilityTypes.push(
      ...[
        ["restroom", "장애인용 화장실"],
        ["automatic_door", "자동문"],
        ["student_lounge", "장애학생 휴게실"],
      ].map(([code, label], index) => ({
        ...state.facilityTypes[0],
        code,
        label,
        sort_order: 10 + index,
      })),
    );
  }

  test("말풍선은 처음 온 사람에게 한 번만 뜨고, 다녀간 사람에게는 뜨지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page, { firstVisit: true });
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    const tip = page.locator(".ku-filter-tip");
    await expect(tip).toContainText("배리어프리 시설과 경사도를");
    const reopen = async () => {
      await page.reload();
      await expect(page.locator(".ku-quick-bar")).toBeVisible();
      await expect(page.locator(".ku-map-loading")).toHaveCount(0);
    };
    // 확인을 누르지 않고 떠나도 다시 뜨지 않는다
    await reopen();
    await expect(tip).toHaveCount(0);

    await page.evaluate(() => localStorage.clear());
    await reopen();
    await tip.getByRole("button", { name: "확인" }).click();
    await expect(tip).toContainText("건물을 누르면");
    await tip.getByRole("button", { name: "확인" }).click();
    await expect(tip).toHaveCount(0);

    // 말풍선이 생기기 전에 다녀간 사람
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem("ku_map_lang", "ko");
    });
    await reopen();
    await expect(tip).toHaveCount(0);
  });

  test.describe("한국어 휴대폰", () => {
    test.use({ locale: "ko-KR", viewport: { width: 375, height: 667 } });
    test("상단 언어 버튼이 없고, 필터 창에서 다른 언어로 바꾸면 나온다", async ({
      page,
    }) => {
      sixTypes(await installMockBackend(page));
      await openMap(page);
      const button = page.locator(".ku-language-trigger");
      await expect(button).toHaveCount(0);
      await menuButton(page, /^필터/).click();
      const sheet = page.getByRole("dialog");
      expect(
        await sheet.evaluate(
          (element) => element.scrollHeight - element.clientHeight,
        ),
      ).toBeLessThanOrEqual(0);
      await sheet.getByRole("button", { name: "EN", exact: true }).click();
      await expect(sheet).toHaveAccessibleName("Filters");
      await page.keyboard.press("Escape");
      await button.click();
      await page.getByRole("option", { name: "한국어" }).click();
      await expect(button).toHaveCount(0);
    });
  });

  test("375×667: 필터 창이 밀지 않고 다 보이고, 경사도·위성·명소를 켠다", async ({
    page,
  }) => {
    sixTypes(await installMockBackend(page));
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await expect(landmark(page)).toHaveCount(0);
    await menuButton(page, /^필터/).click();
    const sheet = page.getByRole("dialog", { name: "필터" });
    await expect(sheet.locator("h3")).toHaveText([
      "캠퍼스 영역",
      "배리어프리 시설",
    ]);
    await expect(sheet.locator(".ku-facility-tile")).toHaveCount(6);
    expect(
      await sheet.evaluate(
        (element) => element.scrollHeight - element.clientHeight,
      ),
    ).toBeLessThanOrEqual(0);

    await sheet.getByRole("switch", { name: "경사도 표시" }).click();
    await expect(page.locator(".ku-slope-legend")).toBeAttached();
    await sheet.getByRole("button", { name: "위성" }).click();
    await expect(page.locator(".ku-attribution")).toContainText("Esri");
    await sheet.getByRole("switch", { name: "캠퍼스 명소" }).click();
    await expect(landmark(page)).toHaveCount(1);

    await page.mouse.click(180, 40);
    await expect(sheet).toHaveCount(0);
    await expect(menuButton(page, /^필터/)).toBeFocused();
    // 경사도는 시설이 아니라 보기 방식이라 시설 줄에 없다(docs/specs/2026-12-24-ux-remaining-design.md 2장)
    await expect(quickBar(page).getByRole("button")).toHaveCount(6);
    const slope = mapButton(page, "경사도");
    await expect(slope).toHaveAttribute("aria-pressed", "true");
    await slope.click();
    await expect(page.locator(".ku-slope-legend")).toHaveCount(0);

    // 필터를 연 채 아래 메뉴를 누르면 바로 넘어간다
    await menuButton(page, /^필터/).click();
    await expect(
      sheet.getByRole("switch", { name: "경사도 표시" }),
    ).not.toBeChecked();
    await menuButton(page, /^검색/).click();
    await expect(page.getByPlaceholder("건물 검색...")).toBeFocused();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("#map-search-panel")).toBeVisible();
  });

  test("캠퍼스는 모두 켜진 채 시작하고, 전체 선택은 그 칸만 모두 켜고 끈다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^필터/).click();
    const campus = filterPanel(page).locator(".ku-campus-chip");
    const facility = filterPanel(page).locator(".ku-facility-tile");
    const pressed = page.locator("[aria-pressed=true]");
    const boundary = page.locator(
      '.leaflet-overlay-pane path[stroke-dasharray="5 4"]',
    );
    await expect(campus.and(pressed)).toHaveCount(4);
    await expect(facility.and(pressed)).toHaveCount(0);
    const drawn = await boundary.count();
    expect(drawn).toBeGreaterThan(0);

    const all = (section: string) =>
      filterPanel(page).getByRole("button", { name: `${section} 전체 선택` });
    await all("배리어프리 시설").click();
    await expect(facility.and(pressed)).toHaveCount(3);
    await expect(campus.and(pressed)).toHaveCount(4);
    await campus.first().click();
    await expect(all("캠퍼스 영역")).toHaveAttribute("aria-pressed", "false");
    expect(await boundary.count()).toBeLessThan(drawn);
    await all("캠퍼스 영역").click();
    await expect(campus.and(pressed)).toHaveCount(4);
    await all("캠퍼스 영역").click();
    await expect(campus.and(pressed)).toHaveCount(0);
    await expect(facility.and(pressed)).toHaveCount(3);
  });

  test("1280×800: 펼친 패널에서 시설을 켜면 목록이 나오고, 마커와 서로 강조하며, 즐겨찾기가 남는다", async ({
    page,
  }) => {
    sixTypes(await installMockBackend(page));
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMap(page);
    const panel = page.locator(".ku-home-panel");
    await expect(quickBar(page).getByRole("button")).toHaveCount(6);
    const mapButtons = await page
      .locator(".ku-map-actions button")
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("aria-label")),
      );
    expect(mapButtons.slice(0, 3)).toEqual(["확대", "축소", "경사도"]);
    await panel.getByRole("button", { name: "휴게실" }).click();
    await expect(panel.locator(".ku-results h3")).toHaveText(
      "장애학생 휴게실 0곳",
    );
    await panel.getByRole("button", { name: "경사로" }).click();
    const row = panel
      .locator(".ku-results li")
      .filter({ hasText: "중앙광장 경사로" });

    await page.locator('[data-testid="facility-marker-f-installed"]').hover();
    await expect(row).toHaveAttribute("data-selected", "true");
    await expect(page.locator(".ku-marker-label")).toContainText(
      "중앙광장 경사로",
    );
    await page.mouse.move(700, 700);
    await expect(row).toHaveAttribute("data-selected", "false");

    await row.locator(".ku-results-row").click();
    await expect(page.locator(".leaflet-popup-content")).toBeFocused();
    await expect(row).toHaveAttribute("data-selected", "true");
    const logo = await rect(page.locator(".ku-attribution"));
    expect((await rect(panel)).bottom).toBeLessThanOrEqual(logo.top);

    const star = row.getByRole("button", { name: /즐겨찾기/ });
    const toast = page.locator(".ku-toast");
    await star.click();
    await expect(toast).toContainText("이 브라우저에 저장돼요");
    await toast.getByRole("button").click();
    await star.click();
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect(toast).toHaveCount(0);
    await page.reload();
    await page.getByRole("button", { name: "메뉴 접기" }).click();
    await menuButton(page, /^즐겨찾기/).click();
    await page
      .locator("#map-favorites-panel")
      .getByRole("button", { name: "중앙광장 경사로" })
      .click();
    await expect(page.locator(".leaflet-popup-content")).toContainText(
      "중앙광장 경사로",
    );
  });

  test("명소를 검색해 고르면 명소가 켜진다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await menuButton(page, /^검색/).click();
    await page.getByPlaceholder("건물 검색...").fill("다람쥐길");
    await page.locator('.ku-search-result[data-kind="landmark"]').click();
    await expect(landmark(page)).toHaveCount(1);
  });

  test("시설 종류를 받지 못해 시설 줄이 없어도 경사도는 켤 수 있다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.route("**/rest/v1/facility_types*", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await expect(page.locator(".ku-map-error")).toBeVisible();
    await expect(page.locator(".ku-quick-bar")).toHaveCount(0);
    await mapButton(page, "경사도").click();
    await expect(page.locator(".ku-slope-legend")).toBeVisible();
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
    await expect(empty).toContainText("시설을 켜면 여기에");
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
  test("필터와 양쪽으로 이어진다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    const inBar = quickBar(page).getByRole("button", { name: "경사로" });
    await inBar.click();
    await expect(inBar).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('[data-testid="facility-marker-f-installed"]'),
    ).toBeVisible();

    await menuButton(page, /^필터/).click();
    const inFilter = filterPanel(page).getByRole("button", { name: "경사로" });
    await expect(inFilter).toHaveAttribute("aria-pressed", "true");
    await inFilter.click();
    await expect(inBar).toHaveAttribute("aria-pressed", "false");
  });

  // docs/specs/2026-12-24-ux-remaining-design.md 1장
  test("켠 시설은 지도와 같은 색 테두리와 ✓로 알아본다", async ({ page }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    const colors = {
      경사로: "rgb(178, 86, 23)",
      엘리베이터: "rgb(45, 95, 176)",
    };
    const expectColored = async (scope: Locator) => {
      for (const [name, color] of Object.entries(colors)) {
        const button = scope.getByRole("button", { name });
        await expect(button).toHaveCSS("border-top-color", color);
        await expect(button.locator(".ku-type-check")).toBeVisible();
      }
    };
    await expect(page.locator(".ku-type-check")).toHaveCount(0);
    for (const name of Object.keys(colors))
      await quickBar(page).getByRole("button", { name }).click();
    await expectColored(quickBar(page));
    // 줄이 넘친 것을 잘라 위로 나온 ✓가 깎이지 않아야 한다
    const check = await rect(quickBar(page).locator(".ku-type-check").first());
    const track = await rect(quickBar(page));
    expect(check.top).toBeGreaterThanOrEqual(track.top);

    await menuButton(page, /^필터/).click();
    await expectColored(filterPanel(page));
  });

  for (const lang of ["en"])
    for (const viewport of [
      { width: 375, height: 550 },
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
        for (const chip of chips) expect(chip.top).toBe(chips[0].top);
        // 보이는 높이는 시안대로 낮고, 누를 자리는 44px이다
        const first = quickBar(page).getByRole("button").first();
        expect(
          await first.evaluate((button) => {
            const { left, top, bottom } = button.getBoundingClientRect();
            const middle = (top + bottom) / 2;
            return [-21.5, 21.5].every((offset) =>
              button.contains(
                document.elementFromPoint(left + 20, middle + offset),
              ),
            );
          }),
        ).toBe(true);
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
    await expect(quickBar(page)).toBeHidden();
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByRole("option").first().click();
    await expect(page.locator(".ku-side-panel")).toBeVisible();
    await expect(quickBar(page)).toBeHidden();
    await page.locator(".ku-side-close").click();
    await expect(quickBar(page)).toBeVisible();
  });

  for (const viewport of [{ width: 1024, height: 768 }])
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
  for (const size of [
    { width: 375, height: 480 },
    { width: 568, height: 320 },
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
      expect(names).toEqual([
        "확대",
        "축소",
        "경사도",
        "글자 크기",
        "현 위치",
        "피드백 보내기",
      ]);
      const language = await rect(page.locator(".ku-language-trigger"));
      const attribution = await rect(page.locator(".ku-attribution"));
      for (const button of await buttons.all()) {
        const box = await rect(button);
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
      name: "740×360 사진 명소",
      size: { width: 740, height: 360 },
      at: { lat: 37.5893, lng: 127.0327 },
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
      await turnOnLandmarks(page);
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
});

test.describe("정보창을 연 채 다음 행동(설계 1.5)", () => {
  async function openLandmark(page: Page) {
    await turnOnLandmarks(page);
    await landmark(page)
      .locator("..")
      .evaluate((marker: HTMLElement) => marker.click());
    await expect(page.locator(".leaflet-popup-content-wrapper")).toBeVisible();
  }

  /** 자동 이동과 관성이 끝나 두 번 잰 자리가 같을 때까지 기다린다 */
  async function settledMap(page: Page) {
    let previous = "";
    await expect
      .poll(
        async () => {
          const current = await mapPosition(page);
          const settled = current === previous;
          previous = current;
          return settled;
        },
        { intervals: [250] },
      )
      .toBe(true);
    return previous;
  }

  async function drag(page: Page, x: number, y: number) {
    await page.mouse.move(200, 250);
    await page.mouse.down();
    await page.mouse.move(200 + x, 250 + y, { steps: 6 });
    await page.waitForTimeout(150);
    await page.mouse.up();
  }

  test("지도를 끌고 다른 시설을 켜도 지도가 정보창으로 돌아가지 않고, 화면 밖으로 나간 정보창은 닫혀 가로 버튼이 돌아온다", async ({
    page,
  }) => {
    const state = await installMockBackend(page);
    // 켜는 시설이 가까우면 한 묶음이 되어 정보창이 닫힌다
    for (const facility of state.facilities)
      if (facility.facility_code === "elevator") facility.lat = 37.587;
    await page.setViewportSize({ width: 740, height: 360 });
    await openMap(page);
    await quickBar(page).getByRole("button", { name: "경사로" }).click();
    await page
      .locator('[data-testid="facility-marker-f-installed"]')
      .locator("..")
      .evaluate((marker: HTMLElement) => marker.click());
    await expect(page.locator(".leaflet-popup-content-wrapper")).toBeVisible();
    await settledMap(page);
    // 왼쪽 끝이 화면 밖으로 조금 나간 만큼만 끈다
    for (let step = 0; step < 2; step++) await drag(page, -170, 0);
    const moved = await settledMap(page);
    await expect(page.locator(".leaflet-popup")).toHaveCount(1);
    await quickBar(page).getByRole("button", { name: "엘리베이터" }).click();
    expect(await settledMap(page)).toBe(moved);
    await expect(page.locator(".leaflet-popup")).toHaveCount(1);

    for (let step = 0; step < 2; step++) await drag(page, -170, 0);
    await settledMap(page);
    await expect(page.locator(".leaflet-popup")).toHaveCount(0);
    await expect(page.locator(".ku-map-actions")).toBeVisible();
  });

  test("가장 멀리 본 채 열거나 화면을 돌려도 정보창 위쪽이 시설 줄 아래에 있다", async ({
    page,
  }) => {
    await installMockBackend(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openMap(page);
    await mapButton(page, "축소").click();
    await openLandmark(page);
    const popup = page.locator(".leaflet-popup-content-wrapper");
    const underBar = async () =>
      (await rect(popup)).top >= (await rect(quickBar(page))).bottom;
    await settledMap(page);
    await expect.poll(underBar).toBe(true);

    await page.setViewportSize({ width: 667, height: 375 });
    await settledMap(page);
    await expect.poll(underBar).toBe(true);
    expect((await rect(popup)).bottom).toBeLessThanOrEqual(375 - 60);
  });
});
