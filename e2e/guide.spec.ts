import { expect, test, type Page } from "@playwright/test";
import { mapPlace } from "./support/mapPlace";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-12-24-ux-remaining-design.md 4장

const MOBILE = { width: 375, height: 667 };
const WEB = { width: 1280, height: 800 };
const SK_FUTURE_HALL = 744727180;

type MockOptions = NonNullable<Parameters<typeof installMockBackend>[1]>;

/** 운영처럼 SK미래관이 있는 데이터로 연다 */
async function openMap(
  page: Page,
  size: { width: number; height: number },
  options: MockOptions = { firstVisit: true },
  beforeOpen?: () => Promise<void>,
) {
  const state = await installMockBackend(page, options);
  await beforeOpen?.();
  const [library] = state.buildings;
  const ring = [
    [127.0323, 37.5878],
    [127.0328, 37.5878],
    [127.0328, 37.5882],
    [127.0323, 37.5882],
    [127.0323, 37.5878],
  ];
  state.buildings.push({
    ...library,
    id: SK_FUTURE_HALL,
    name: "SK미래관",
    name_en: "SK Future Hall",
    geojson: {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [ring] },
      properties: {},
    },
  });
  await page.setViewportSize(size);
  await page.goto("/");
  await expect(page.locator(".ku-map-loading")).toHaveCount(0);
  return state;
}

const card = (page: Page) => page.locator(".ku-guide-card");
const next = (page: Page) =>
  card(page).getByRole("button", { name: /^(다음|시작하기|Next|Start)$/ });
const skip = (page: Page) =>
  card(page).getByRole("button", { name: "건너뛰기" });
const panel = (page: Page) => page.locator(".ku-side-panel");
const mapButton = (page: Page, name: string) =>
  page.locator(".ku-map-actions").getByRole("button", { name, exact: true });

async function expectStep(page: Page, progress: string, title: string) {
  await expect(card(page)).toContainText(progress);
  await expect(card(page).getByRole("heading")).toHaveText(title);
  await expect(card(page)).toHaveAttribute("data-shown", "true");
}

/** 카드가 화면 안이고 "다음"이 눌리며, 비춘 곳만 막이 뚫려 있다 */
async function guideState(page: Page, target: string) {
  return page.evaluate((target) => {
    const card = document.querySelector(".ku-guide-card")!;
    const box = card.getBoundingClientRect();
    const button = card.querySelector("button:last-of-type")!;
    const hit = button.getBoundingClientRect();
    const shade = document.querySelector<SVGPathElement>(
      ".ku-guide-shade path",
    )!;
    const covered = (x: number, y: number) => {
      const point = shade.ownerSVGElement!.createSVGPoint();
      point.x = x;
      point.y = y;
      return shade.isPointInFill(point);
    };
    const lit = [...document.querySelectorAll(`[data-guide="${target}"]`)]
      .map((element) => element.getBoundingClientRect())
      .find(({ width }) => width > 0);
    return {
      inside:
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= innerWidth &&
        box.bottom <= innerHeight,
      pressable: button.contains(
        document.elementFromPoint(
          hit.left + hit.width / 2,
          hit.top + hit.height / 2,
        ),
      ),
      lit: Boolean(
        lit && !covered(lit.left + lit.width / 2, lit.top + lit.height / 2),
      ),
      shaded: covered(innerWidth / 2, 2),
      overlaps: Boolean(
        lit &&
        box.left < lit.right &&
        lit.left < box.right &&
        box.top < lit.bottom &&
        lit.top < box.bottom,
      ),
    };
  }, target);
}

const GOOD = {
  inside: true,
  pressable: true,
  lit: true,
  shaded: true,
  overlaps: false,
};

test.describe("첫 방문 가이드", () => {
  for (const [name, size, facilities] of [
    ["모바일", MOBILE, "filter"],
    ["PC", WEB, "facilities"],
  ] as const)
    test(`${name}: 네 단계를 지나면 처음 지도로 돌아오고 다시 뜨지 않는다`, async ({
      page,
    }) => {
      await openMap(page, size);
      await expectStep(page, "1 / 4", "경사도 보기");
      await expect(card(page)).toHaveRole("dialog");
      // 낭독기가 제목부터 읽게 초점을 주지만, 누를 것이 아니라 테두리는 없다
      const heading = card(page).getByRole("heading");
      await expect(heading).toBeFocused();
      await expect(heading).toHaveCSS("outline-style", "none");
      expect(await guideState(page, "slope")).toEqual(GOOD);
      const start = await mapPlace(page);

      await next(page).click();
      await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
      expect(await guideState(page, facilities)).toEqual(GOOD);

      await next(page).click();
      await expectStep(page, "3 / 4", "시설 등록 요청");
      await expect(panel(page).getByRole("heading").first()).toHaveText(
        "SK미래관",
      );
      await expect(
        panel(page).getByRole("button", { name: "시설 등록 요청" }),
      ).toBeEnabled();
      expect(await guideState(page, "request")).toEqual(GOOD);

      await next(page).click();
      await expectStep(page, "4 / 4", "의견 보내기");
      // 상세가 닫히면 웹의 버튼 열이 0.3초 동안 제자리로 미끄러진다. 카드는 다 선 뒤에 나온다
      const place = await card(page).boundingBox();
      await expect(panel(page)).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(await card(page).boundingBox()).toEqual(place);
      expect(await guideState(page, "feedback")).toEqual(GOOD);
      await expect(skip(page)).toHaveCount(0);

      await next(page).click();
      await expect(card(page)).toHaveCount(0);
      await expect.poll(() => mapPlace(page)).toEqual(start);
      await page.reload();
      await expect(page.locator(".ku-map-loading")).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
    });

  /** 가이드에만 있는 글자("법령")의 글꼴이 카드가 생긴 뒤에야 천천히 온다. 처음 온 사람은 글꼴이 저장돼 있지 않아 늘 이렇다 */
  async function slowGuideFont(page: Page) {
    await page.route("**/pretendardvariable-dynamic-subset.min.css", (route) =>
      route.fulfill({
        contentType: "text/css",
        body: `@font-face { font-family: "Pretendard Variable"; src: url("https://cdn.jsdelivr.net/guide-only.woff2"); unicode-range: U+B839; }`,
      }),
    );
    await page.route("**/guide-only.woff2", async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.abort();
    });
  }

  test("처음에는 불러오는 중에서 밝은 지도를 거치지 않고 가이드로 바뀌고, 단계가 바뀌는 동안 막은 그대로다", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const looks: string[] = [];
      Object.assign(window, { guideLooks: looks });
      const opaque = (element: Element | null) =>
        element !== null && getComputedStyle(element).opacity === "1";
      const record = () => {
        requestAnimationFrame(record);
        const card = document.querySelector(".ku-guide-card");
        if (!card) return;
        const shade = opaque(document.querySelector(".ku-guide-shade"));
        const look = document.querySelector(".ku-map-loading")
          ? "불러오는 중"
          : !shade
            ? "밝은 지도"
            : !opaque(card)
              ? "막뿐"
              : // 보이는 카드의 글꼴이 늦게 바뀌면 카드가 두 번 뜬 것처럼 보인다
                document.fonts.status === "loading"
                ? "글꼴이 덜 온 가이드"
                : "가이드";
        if (look !== looks.at(-1)) looks.push(look);
      };
      requestAnimationFrame(record);
    });
    const looks = () =>
      page.evaluate(
        () => (window as unknown as { guideLooks: string[] }).guideLooks,
      );
    await openMap(page, MOBILE, { firstVisit: true }, () =>
      slowGuideFont(page),
    );
    await expectStep(page, "1 / 4", "경사도 보기");
    // 글꼴이 오고도 남을 시간을 둔다
    await page.waitForTimeout(500);
    expect(await looks()).toEqual(["불러오는 중", "가이드"]);

    await next(page).click();
    await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
    expect((await looks()).slice(1).join()).not.toMatch(
      /불러오는 중|밝은 지도/,
    );
  });

  for (const [name, size] of [
    ["모바일", MOBILE],
    ["PC", WEB],
  ] as const)
    test(`${name}: 단계마다 카드는 한 번만 나타난다`, async ({ page }) => {
      await page.addInitScript(() => {
        const seen: Record<string, number[]> = {};
        Object.assign(window, { guideOpacity: seen });
        const record = () => {
          requestAnimationFrame(record);
          const card = document.querySelector(".ku-guide-card");
          if (!card) return;
          const step = card.querySelector("h2")!.textContent!;
          (seen[step] ??= []).push(Number(getComputedStyle(card).opacity));
        };
        requestAnimationFrame(record);
      });
      await openMap(page, size);
      const titles = [
        "경사도 보기",
        "배리어프리 시설 고르기",
        "시설 등록 요청",
        "의견 보내기",
      ];
      for (const [index, title] of titles.entries()) {
        if (index > 0) await next(page).click();
        await expectStep(page, `${index + 1} / 4`, title);
        await expect(card(page)).toHaveCSS("opacity", "1");
      }
      const seen = await page.evaluate(
        () =>
          (window as unknown as { guideOpacity: Record<string, number[]> })
            .guideOpacity,
      );
      for (const title of titles) {
        const opacity = seen[title];
        // 앞 카드가 사라지는 효과가 새 카드에 걸리면 보였다 흐려졌다 다시 보인다
        const fades = opacity.filter(
          (value, index) => index > 0 && value < opacity[index - 1],
        );
        expect({ title, first: opacity[0], fades }).toEqual({
          title,
          first: 0,
          fades: [],
        });
      }
    });

  test("다시 보기에서는 불러오는 중 막이 나오지 않는다", async ({ page }) => {
    await openMap(page, WEB, {});
    await expect(
      page.locator(".leaflet-overlay-pane path.leaflet-interactive"),
    ).not.toHaveCount(0);
    await expect(page.locator(".ku-map-loading")).toHaveCount(0);
    await page.evaluate(() => {
      const seen = { loading: false };
      Object.assign(window, { guideReplay: seen });
      new MutationObserver(() => {
        if (document.querySelector(".ku-map-loading")) seen.loading = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.getByRole("button", { name: "사용법 다시 보기" }).click();
    await expectStep(page, "1 / 4", "경사도 보기");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { guideReplay: { loading: boolean } })
            .guideReplay.loading,
      ),
    ).toBe(false);
  });

  test("다녀간 흔적이 있는 브라우저에는 뜨지 않는다", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ku_map_lang", "ko"));
    await openMap(page, MOBILE);
    await expect(page.locator(".ku-quick-bar")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });

  test("비춘 버튼과 막은 눌리지 않고, Tab은 카드 안에서 돌며, Esc로 끝난다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await expectStep(page, "1 / 4", "경사도 보기");
    const slope = mapButton(page, "경사도");
    const box = (await slope.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.click(180, 100);
    await expect(slope).toHaveAttribute("aria-pressed", "false");
    await expectStep(page, "1 / 4", "경사도 보기");

    for (const button of [skip, next, skip, next]) {
      await page.keyboard.press("Tab");
      await expect(button(page)).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
  });

  for (const how of ["건너뛰기", "움직이는 중의 Esc"])
    test(`등록 요청 단계에서 ${how}: 건물이 닫히고 지도가 처음 자리다`, async ({
      page,
    }) => {
      await openMap(page, MOBILE);
      await expectStep(page, "1 / 4", "경사도 보기");
      const start = await mapPlace(page);
      await next(page).click();
      await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
      await next(page).click();
      if (how === "건너뛰기") {
        await expectStep(page, "3 / 4", "시설 등록 요청");
        await skip(page).click();
      } else await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(panel(page)).toHaveCount(0);
      await expect.poll(() => mapPlace(page)).toEqual(start);
    });

  test("다음을 연달아 두 번 눌러도 등록 요청 단계를 지나치지 않는다", async ({
    page,
  }) => {
    await openMap(page, MOBILE);
    await expectStep(page, "1 / 4", "경사도 보기");
    await next(page).click();
    await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
    await next(page).dblclick();
    await expectStep(page, "3 / 4", "시설 등록 요청");
    await expect(panel(page)).toBeVisible();
  });

  test("SK미래관이 없으면 있는 건물을 연다", async ({ page }) => {
    await installMockBackend(page, { firstVisit: true });
    await page.setViewportSize(MOBILE);
    await page.goto("/");
    await expectStep(page, "1 / 4", "경사도 보기");
    await next(page).click();
    await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
    await next(page).click();
    await expectStep(page, "3 / 4", "시설 등록 요청");
    await expect(panel(page).getByRole("heading").first()).toHaveText(
      "중앙도서관",
    );
  });

  test("건물을 받지 못하면 등록 요청을 빼고 세 단계다", async ({ page }) => {
    await installMockBackend(page, { firstVisit: true });
    await page.route("**/api/buildings", (route) =>
      route.fulfill({ status: 500, body: "{}" }),
    );
    await page.setViewportSize(MOBILE);
    await page.goto("/");
    await expectStep(page, "1 / 3", "경사도 보기");
    await next(page).click();
    await expectStep(page, "2 / 3", "배리어프리 시설 고르기");
    await next(page).click();
    await expectStep(page, "3 / 3", "의견 보내기");
    expect(await guideState(page, "feedback")).toEqual(GOOD);
  });

  for (const { size, large, overlap } of [
    { size: { width: 375, height: 550 } },
    { size: { width: 568, height: 320 } },
    { size: { width: 1024, height: 600 } },
    { size: { width: 768, height: 900 } },
    // 카드가 화면만큼 커져 대상 옆에 다 들어가지 않는 단계가 있다
    { size: { width: 360, height: 780 }, large: true, overlap: true },
  ] as {
    size: typeof MOBILE;
    large?: boolean;
    overlap?: boolean;
  }[])
    test(`${size.width}×${size.height}${large ? " en 150%" : ""}: 모든 단계의 카드가 화면 안이고 버튼이 눌린다`, async ({
      page,
    }) => {
      await openMap(page, size, {
        firstVisit: true,
        ...(large && { fontScale: "150" as const }),
      });
      if (large) {
        // 저장 값이 있으면 다녀간 것으로 본다. 언어를 바꾼 뒤 다시 보기로 연다
        await page.evaluate(() => localStorage.setItem("ku_map_lang", "en"));
        await page.reload();
        await page
          .getByRole("navigation", { name: "Map menu" })
          .getByRole("button", { name: "Filters" })
          .click();
        await page
          .getByRole("button", { name: "Show the guide again" })
          .click();
      }
      const facilities =
        size.width >= 768 && size.height > 500 ? "facilities" : "filter";
      for (const [index, target] of [
        "slope",
        facilities,
        "request",
        "feedback",
      ].entries()) {
        await expect(card(page)).toContainText(`${index + 1} / 4`);
        await expect(card(page)).toHaveAttribute("data-shown", "true");
        const state = await guideState(page, target);
        expect(
          { ...state, overlaps: overlap ? false : state.overlaps },
          target,
        ).toEqual(GOOD);
        await next(page).click();
      }
      await expect(card(page)).toHaveCount(0);
    });

  test("안내 중 창 크기를 바꾸면 비추는 자리가 따라간다", async ({ page }) => {
    await openMap(page, WEB);
    await expectStep(page, "1 / 4", "경사도 보기");
    await page.setViewportSize(MOBILE);
    await expect.poll(() => guideState(page, "slope")).toEqual(GOOD);
    await next(page).click();
    await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
    expect(await guideState(page, "filter")).toEqual(GOOD);
  });
});

test.describe("사용법 다시 보기", () => {
  const replay = (page: Page) =>
    page.getByRole("button", { name: "사용법 다시 보기" });
  const filterButton = (page: Page) =>
    page
      .getByRole("navigation", { name: "지도 메뉴" })
      .getByRole("button", { name: "필터", exact: true });

  test("모바일: 필터 창 맨 아래에서 다시 열고, 끝나면 초점이 필터로 돌아온다", async ({
    page,
  }) => {
    await openMap(page, MOBILE, {});
    await expect(card(page)).toHaveCount(0);
    await filterButton(page).click();
    const sheet = page.getByRole("dialog", { name: "필터" });
    await expect(sheet.getByRole("button").last()).toHaveText(
      "사용법 다시 보기",
    );
    await replay(page).click();
    await expect(sheet).toHaveCount(0);
    await expectStep(page, "1 / 4", "경사도 보기");
    await page.keyboard.press("Escape");
    await expect(filterButton(page)).toBeFocused();
  });

  test("예시 건물을 보다가 다시 열어도, 끝난 뒤 지도를 움직일 때 되돌아가지 않는다", async ({
    page,
  }) => {
    await openMap(page, WEB, {});
    await page.getByPlaceholder("건물 검색...").fill("SK미래관");
    await page.getByRole("option").first().click();
    await expect(panel(page)).toHaveAttribute("data-visible", "true");
    await replay(page).click();
    for (const progress of ["1 / 4", "2 / 4", "3 / 4", "4 / 4"]) {
      await expect(card(page)).toContainText(progress);
      await expect(card(page)).toHaveAttribute("data-shown", "true");
      await next(page).click();
    }
    await expect(card(page)).toHaveCount(0);
    await page.mouse.move(700, 650);
    await page.mouse.down();
    await page.mouse.move(600, 600, { steps: 5 });
    // 손을 멈췄다 놓아 관성으로 더 밀리지 않게 한다
    await page.waitForTimeout(100);
    await page.mouse.up();
    const moved = await mapPlace(page);
    await page.waitForTimeout(500);
    expect(await mapPlace(page)).toEqual(moved);
  });

  test("PC: 연 건물을 닫고 시작하며, 접은 메뉴에서는 필터 버튼을 비춘다", async ({
    page,
  }) => {
    await openMap(page, WEB, {});
    await page.getByPlaceholder("건물 검색...").fill("중앙도서관");
    await page.getByRole("option").first().click();
    await expect(panel(page)).toHaveAttribute("data-visible", "true");
    await replay(page).click();
    await expect(panel(page)).toHaveCount(0);
    await expectStep(page, "1 / 4", "경사도 보기");
    await skip(page).click();

    await page.getByRole("button", { name: "메뉴 접기" }).click();
    await filterButton(page).click();
    await replay(page).click();
    await expectStep(page, "1 / 4", "경사도 보기");
    await next(page).click();
    await expectStep(page, "2 / 4", "배리어프리 시설 고르기");
    expect(await guideState(page, "filter")).toEqual(GOOD);
  });
});
