import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";
type Box = { x: number; y: number; width: number; height: number };

function trigger(page: Page, name = "글자 크기") {
  return page
    .locator(".ku-map-actions")
    .getByRole("button", { name, exact: true });
}

function slider(page: Page, name = "글자 크기") {
  return page.getByRole("slider", { name, exact: true });
}

function popover(page: Page) {
  return page.locator(".ku-font-scale-popover");
}

function menuNav(page: Page) {
  return page.getByRole("navigation", { name: "지도 메뉴" });
}

function htmlScale(page: Page) {
  return page.evaluate(() =>
    document.documentElement.getAttribute("data-font-scale"),
  );
}

function storedScale(page: Page) {
  return page.evaluate(() => localStorage.getItem("ku_font_scale"));
}

function fontPx(locator: Locator) {
  return locator.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  );
}

function overlaps(a: Box, b: Box) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

async function seedFavorite(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem(
      "ku_favorites",
      JSON.stringify([
        { id: 1, name: "중앙도서관", name_en: "Central Library" },
      ]),
    ),
  );
}

/** check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean, name = "경사도") {
  // 모바일의 경사도는 상단 줄에 있다
  const button = page
    .locator(".ku-quick-bar")
    .getByRole("button", { name, exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

function visibleActionNames(page: Page) {
  return page
    .locator(".ku-map-actions button")
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => element.getAttribute("aria-label")),
    );
}

test.describe("글자 크기 — 버튼", () => {
  const MOBILE_NAMES = [
    "확대",
    "축소",
    "글자 크기",
    "현 위치",
    "피드백 보내기",
  ];
  const PLACES = [
    {
      name: "모바일",
      viewport: { width: 390, height: 844 },
      expandMapMenu: true,
      names: MOBILE_NAMES,
      whole: true,
      slope: false,
      landscape: false,
    },
  ];
  for (const place of PLACES) {
    test(`${place.name}: 자리, 키보드로 열고 움직이고 Esc로 닫는다`, async ({
      page,
    }) => {
      await installMockBackend(page, { expandMapMenu: place.expandMapMenu });
      await page.setViewportSize(place.viewport);
      await page.goto("/");
      await expect(trigger(page)).toBeVisible();
      const names = await visibleActionNames(page);
      expect(place.whole ? names : names.slice(-place.names.length)).toEqual(
        place.names,
      );
      if (place.slope) await setSlope(page, true);

      const panel = page.locator(".ku-menu-panel");
      if (!place.expandMapMenu) {
        await menuNav(page)
          .getByRole("button", { name: "필터", exact: true })
          .click();
        await expect(panel).toBeVisible();
      }

      await trigger(page).focus();
      await page.keyboard.press("Enter");
      await expect(trigger(page)).toHaveAttribute("aria-expanded", "true");
      const popoverId = await popover(page).getAttribute("id");
      expect(popoverId).toBeTruthy();
      await expect(trigger(page)).toHaveAttribute("aria-controls", popoverId!);
      await expect(slider(page)).toBeFocused();
      await expect(slider(page)).toHaveValue("100");
      await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");

      // 칸은 화면 안이고 지도 버튼·범례를 덮지 않는다(설계 4.3)
      const box = (await popover(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(place.viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(place.viewport.height);
      const buttons = page.locator(".ku-map-actions button");
      for (let index = 0; index < (await buttons.count()); index += 1) {
        const button = await buttons.nth(index).boundingBox();
        if (button) expect(overlaps(box, button), `버튼 ${index}`).toBe(false);
      }
      if (place.slope) {
        const legend = (await page.locator(".ku-slope-legend").boundingBox())!;
        expect(overlaps(box, legend), "범례").toBe(false);
      }
      if (place.landscape) {
        // 범례까지 담은 묶음 위에 연다
        const corner = (await page.locator(".ku-map-corner").boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(corner.y);
      } else {
        const button = (await trigger(page).boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(button.x);
      }

      await page.keyboard.press("ArrowRight");
      await expect(page.locator("html")).toHaveAttribute(
        "data-font-scale",
        "110",
      );
      expect(await storedScale(page)).toBe("110");
      await expect(slider(page)).toHaveAttribute("aria-valuetext", "110%");
      await expect(popover(page).locator(".ku-font-scale-value")).toHaveText(
        "110%",
      );
      await page.keyboard.press("End");
      await expect(page.locator("html")).toHaveAttribute(
        "data-font-scale",
        "150",
      );
      await page.keyboard.press("Home");
      await expect(page.locator("html")).toHaveAttribute(
        "data-font-scale",
        "90",
      );
      await page.keyboard.press("ArrowLeft");
      await expect(slider(page)).toHaveValue("90");
      expect(await storedScale(page)).toBe("90");

      await page.keyboard.press("Escape");
      await expect(popover(page)).toHaveCount(0);
      await expect(trigger(page)).toHaveAttribute("aria-expanded", "false");
      await expect(trigger(page)).not.toHaveAttribute("aria-controls");
      await expect(trigger(page)).toBeFocused();
      await expect(trigger(page)).toHaveAccessibleDescription("글자 크기 90%");
      if (!place.expandMapMenu) await expect(panel).toBeVisible();
    });
  }

  for (const { stored, attribute } of [
    { stored: "130", attribute: "130" },
  ] as const) {
    test(`저장된 ${stored}는 앱 JS 없이도 첫 그리기 전에 ${attribute}로 걸리고 다크도 함께 걸린다`, async ({
      page,
    }) => {
      await installMockBackend(page, { fontScale: stored, theme: "dark" });
      await page.route("**/_next/static/**/*.js", (route) => route.abort());
      await page.goto("/", { waitUntil: "domcontentloaded" });
      expect(await htmlScale(page)).toBe(attribute);
      expect(
        await page.evaluate(() =>
          document.documentElement.getAttribute("data-theme"),
        ),
      ).toBe("dark");
    });
  }
});

test.describe("글자 크기 — 커지는 글자와 그대로인 글자", () => {
  test("관리자 화면 글자는 저장 값이 150이어도, 옛 크게여도 그대로다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    const sample = async () => {
      await page.goto("/admin/dashboard/buildings");
      await expect(page.locator(".ku-admin-header")).toBeVisible();
      const header = await fontPx(page.locator(".ku-admin-header"));
      await page.goto("/admin/buildings/1");
      await page.getByRole("button", { name: "+ 시설 추가" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator(".bldg-label").first()).toBeAttached();
      return [
        header,
        await fontPx(dialog.locator("label").first()),
        await fontPx(dialog.locator("input").first()),
        await fontPx(dialog.locator(".bldg-label").first()),
      ];
    };
    const normal = await sample();
    for (const [stored, attribute] of [
      ["150", "150"],
      ["large", "120"],
    ]) {
      await page.evaluate(
        (value) => localStorage.setItem("ku_font_scale", value),
        stored,
      );
      const scaled = await sample();
      await expect(page.locator("html")).toHaveAttribute(
        "data-font-scale",
        attribute,
      );
      expect(scaled, stored).toEqual(normal);
    }
  });
});

test.describe("글자 크기 — 150%에서 넘치지 않는다", () => {
  /** 대상 안에서 잘린 글. 스크롤 상자, 일부러 자르는 글(줄 수 제한·말줄임), 숨김 글, 피드백 함정 칸, 모달 위치 지도는 뺀다 */
  function clippedText(region: Locator) {
    return region.evaluate((root) => {
      const skip =
        ".ku-visually-hidden, .ku-feedback-honeypot, .leaflet-container";
      const scrolls = (value: string) => value === "auto" || value === "scroll";
      return [root, ...Array.from(root.querySelectorAll("*"))]
        .filter(
          (element): element is HTMLElement =>
            element instanceof HTMLElement &&
            !element.closest(skip) &&
            element.getClientRects().length > 0,
        )
        .filter((element) => {
          const style = getComputedStyle(element);
          if (scrolls(style.overflowX) || scrolls(style.overflowY))
            return false;
          if (
            style.webkitLineClamp !== "none" ||
            style.textOverflow === "ellipsis"
          )
            return false;
          return (
            (style.overflowY !== "visible" &&
              element.scrollHeight > element.clientHeight + 1) ||
            element.scrollWidth > element.clientWidth + 1
          );
        })
        .map(
          (element) =>
            `${element.className || element.tagName}: ${(element.textContent ?? "").trim().slice(0, 30)}`,
        );
    });
  }

  async function expectNoOverflow(label: string, locator: Locator) {
    const [scrollWidth, clientWidth] = await locator.evaluate((element) => [
      element.scrollWidth,
      element.clientWidth,
    ]);
    expect(scrollWidth, label).toBeLessThanOrEqual(clientWidth);
    const [pageWidth, viewportWidth] = await locator
      .page()
      .evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
    expect(pageWidth, `${label} 문서`).toBeLessThanOrEqual(viewportWidth);
    expect(await clippedText(locator), `${label} 잘린 글`).toEqual([]);
  }

  const LANGS = [
    {
      lang: "en",
      menu: "Map menu",
      filter: "Filters",
      panels: [/^Search/, /^Favorites/, /^List/],
      sections: ["Accessible facilities", "Campus Areas"],
      slope: "Slope",
      ramp: "Ramp",
      fontScale: "Text size",
      placeholder: "Search buildings...",
      library: "Central Library",
      request: "Suggest a facility",
    },
  ];
  const VIEWPORTS = [{ width: 360, height: 780 }];

  for (const names of LANGS)
    for (const viewport of VIEWPORTS) {
      const where = `${names.lang} ${viewport.width}×${viewport.height}`;

      test(`${where}: 메뉴 줄 이름은 그대로고 패널·칩·범례·칸이 넘치지 않으며 서로 덮지 않는다`, async ({
        page,
      }) => {
        await seedFavorite(page);
        await page.addInitScript(
          (value) => localStorage.setItem("ku_map_lang", value),
          names.lang,
        );
        await installMockBackend(page, { fontScale: "150" });
        await page.setViewportSize(viewport);
        await page.goto("/");
        const nav = page.getByRole("navigation", { name: names.menu });
        await expect(nav).toBeVisible();
        expect(await fontPx(nav.getByRole("button").first())).toBe(12);
        await nav.getByRole("button", { name: names.filter }).click();
        const sheet = page.getByRole("dialog", { name: names.filter });
        for (const section of names.sections)
          await expect(sheet).toContainText(section);
        // 글자가 아니라 넓혀 둔 누를 자리가 넘침으로 잡힌다
        await page.addStyleTag({
          content: ".ku-filter-sheet ::after { content: none !important; }",
        });
        await expectNoOverflow("필터", sheet);
        await page.keyboard.press("Escape");
        const panel = page.locator(".ku-menu-panel");
        for (const name of names.panels) {
          await nav.getByRole("button", { name }).click();
          await expect(panel).toBeVisible();
          await expectNoOverflow(String(name), panel);
          await nav.getByRole("button", { name }).click();
          await expect(panel).toHaveCount(0);
        }

        const ramp = page
          .locator(".ku-quick-bar")
          .getByRole("button", { name: names.ramp });
        await ramp.click();
        const checkBox = (await ramp.locator(".ku-type-check").boundingBox())!;
        const nameBox = (await ramp.getByText(names.ramp).boundingBox())!;
        expect(overlaps(checkBox, nameBox), "✓와 이름").toBe(false);

        await setSlope(page, true, names.slope);
        const legend = page.locator(".ku-slope-legend");
        await expect(legend).toBeVisible();
        await expectNoOverflow("범례", legend);
        await trigger(page, names.fontScale).click();
        await expectNoOverflow("칸", popover(page));
        const box = (await popover(page).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        const legendBox = (await legend.boundingBox())!;
        expect(overlaps(box, legendBox), "칸과 범례").toBe(false);
        const buttons = page.locator(".ku-map-actions button");
        for (let index = 0; index < (await buttons.count()); index += 1) {
          const button = await buttons.nth(index).boundingBox();
          if (!button) continue;
          expect(overlaps(box, button), `칸과 버튼 ${index}`).toBe(false);
          expect(overlaps(legendBox, button), `범례와 버튼 ${index}`).toBe(
            false,
          );
        }
      });
    }
});
