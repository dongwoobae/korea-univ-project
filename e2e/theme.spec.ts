import { expect, test, type Page } from "@playwright/test";
import { FACILITY_COLOR_CHOICES } from "../src/lib/facilityStyleCatalog";
import { installMockBackend } from "./support/mockBackend";

// 설계: docs/specs/2026-10-28-dark-mode-design.md 5.2

const DARK_BG = "rgb(21, 18, 16)";

function menuNav(page: Page) {
  return page.getByRole("navigation", { name: "지도 메뉴" });
}

function htmlTheme(page: Page) {
  return page.evaluate(() =>
    document.documentElement.getAttribute("data-theme"),
  );
}

/** check()·uncheck()처럼 누르기 전과 뒤의 상태를 함께 본다 */
async function setSlope(page: Page, on: boolean) {
  const button = page
    .locator(".ku-map-actions")
    .getByRole("button", { name: "경사도", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

async function seedFavorite(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "ku_favorites",
      JSON.stringify([
        { id: 1, name: "중앙도서관", name_en: "Central Library" },
      ]),
    );
    localStorage.setItem("ku_facility_favorites", '["f-building"]');
  });
}

/** 글자를 직접 가진 보이는 요소의 글자색과, 화면에서 그 밑에 처음 깔린 불투명 바탕의 WCAG 대비(설계 5.2) */
async function lowContrast(page: Page, selector: string) {
  return page.evaluate((selector) => {
    type Rgba = { r: number; g: number; b: number; a: number };
    const parse = (value: string): Rgba | null => {
      const rgb = value.match(/^rgba?\(([^)]+)\)$/);
      if (rgb) {
        const [r, g, b, a = 1] = rgb[1]
          .split(/[\s,/]+/)
          .filter(Boolean)
          .map(Number);
        return { r, g, b, a };
      }
      const srgb = value.match(/^color\(srgb ([^)]+)\)$/);
      if (srgb) {
        const [r, g, b, a = 1] = srgb[1]
          .split(/[\s/]+/)
          .filter(Boolean)
          .map(Number);
        return { r: r * 255, g: g * 255, b: b * 255, a };
      }
      return null;
    };
    const luminance = ({ r, g, b }: Rgba) => {
      const channel = (value: number) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const opaque = (node: Element): Rgba | null | undefined => {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return null;
      const background = parse(style.backgroundColor);
      return background && background.a >= 0.9 ? background : undefined;
    };
    // 절대 위치로 DOM 조상이 아닌 상자 위에 얹힌 글자(팝업 닫기 버튼)가 있어 DOM 조상보다 화면의 쌓임을 먼저 본다
    const backdrop = (element: Element): Rgba | null => {
      const rect = element.getBoundingClientRect();
      const stack = document.elementsFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      const index = stack.indexOf(element);
      const below =
        index >= 0
          ? stack.slice(index)
          : (() => {
              const chain: Element[] = [];
              for (
                let node: Element | null = element;
                node;
                node = node.parentElement
              )
                chain.push(node);
              return chain;
            })();
      for (const node of below) {
        const found = opaque(node);
        if (found !== undefined) return found;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const failures: string[] = [];
    for (const root of Array.from(document.querySelectorAll(selector))) {
      for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
        if (
          element.closest(
            ".leaflet-tile-pane, .leaflet-marker-pane, :disabled, [aria-disabled='true']",
          )
        )
          continue;
        const text = Array.from(element.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent ?? "")
          .join("")
          .trim();
        if (!text) continue;
        if (
          !element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        )
          continue;
        const style = getComputedStyle(element);
        const foreground = parse(style.color);
        const background = backdrop(element);
        if (!foreground || !background) continue;
        const mix = (f: number, b: number) =>
          f * foreground.a + b * (1 - foreground.a);
        const shown = {
          r: mix(foreground.r, background.r),
          g: mix(foreground.g, background.g),
          b: mix(foreground.b, background.b),
          a: 1,
        };
        const [high, low] = [luminance(shown), luminance(background)].sort(
          (x, y) => y - x,
        );
        const ratio = (high + 0.05) / (low + 0.05);
        const size = parseFloat(style.fontSize);
        const large =
          size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5))
          failures.push(
            `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""} "${text.slice(0, 20)}" ${ratio.toFixed(2)}`,
          );
      }
    }
    return failures;
  }, selector);
}

test.describe("다크 모드 — 공개 지도", () => {
  test.use({ colorScheme: "dark" });

  test("저장된 다크는 앱 JS 없이도 첫 그리기 전에 걸린다", async ({ page }) => {
    await installMockBackend(page, { theme: "dark" });
    await page.route("**/_next/static/**/*.js", (route) => route.abort());
    await page.goto("/", { waitUntil: "domcontentloaded" });
    expect(await htmlTheme(page)).toBe("dark");
    await expect(page.locator("body")).toHaveCSS("background-color", DARK_BG);
  });

  test("다크에서 공개 화면 글자가 대비 기준을 지킨다", async ({ page }) => {
    await seedFavorite(page);
    await installMockBackend(page, { theme: "dark", expandMapMenu: false });
    await page.goto("/");
    const nav = menuNav(page);
    const check = async (label: string, selector: string) => {
      const failures = await lowContrast(page, selector);
      // 한 번에 모든 화면의 결과를 보도록 실패해도 끝까지 간다
      expect.soft(failures, `${label}: ${failures.join(", ")}`).toEqual([]);
    };

    await check("접힌 줄", ".ku-menu-nav--rail");
    await nav.getByRole("button", { name: "검색", exact: true }).click();
    await page.getByPlaceholder("건물·시설 검색").fill("중앙");
    await expect(page.getByRole("option").first()).toBeVisible();
    await check("검색", ".ku-menu-panel");
    await nav.getByRole("button", { name: "필터", exact: true }).click();
    await check("필터", ".ku-menu-panel");
    await nav.getByRole("button", { name: /^즐겨찾기/ }).click();
    await check("즐겨찾기", ".ku-menu-panel");
    await nav.getByRole("button", { name: /^목록/ }).click();
    await check("목록", ".ku-menu-panel");

    await nav.getByRole("button", { name: "필터", exact: true }).click();
    await page
      .locator("#map-filter-panel")
      .getByRole("button", { name: /경사로/ })
      .click();
    await page.keyboard.press("Escape");
    await setSlope(page, true);
    await page
      .locator(".ku-map-actions")
      .getByRole("button", { name: "명소", exact: true })
      .click();
    await page.locator('[data-testid="facility-marker-f-installed"]').click();
    await expect(page.locator(".leaflet-popup")).toBeVisible();
    await check("시설 팝업", ".leaflet-popup");
    await page.locator(".leaflet-popup-close-button").click();
    // 닫힌 팝업은 0.2초 동안 흐려지며 남는다(Leaflet 페이드) — 다음 팝업과 겹쳐 잡히지 않게 기다린다
    await expect(page.locator(".leaflet-popup")).toHaveCount(0);
    await page.locator('[data-testid^="landmark-marker-"]').first().click();
    await expect(page.locator(".leaflet-popup")).toBeVisible();
    await check("명소 팝업", ".leaflet-popup");
    // 정보창을 화면에 맞추느라 지도가 미끄러지는 동안 누르면 닫기를 비켜 누른다
    await expect(page.locator(".leaflet-pan-anim")).toHaveCount(0);
    await page.locator(".leaflet-popup-close-button").click();
    await expect(page.locator(".leaflet-popup")).toHaveCount(0);
    await page.locator('.leaflet-overlay-pane path[stroke="#8BC34A"]').click();
    await expect(page.locator(".leaflet-popup")).toContainText("정문-중앙광장");
    await check("경사도 팝업", ".leaflet-popup");
    await page.locator(".leaflet-popup-close-button").click();
    await expect(page.locator(".leaflet-popup")).toHaveCount(0);

    await nav.getByRole("button", { name: "검색", exact: true }).click();
    await page.getByPlaceholder("건물·시설 검색").fill("중앙도서관");
    await page.getByText("중앙도서관", { exact: true }).last().click();
    await expect(page.locator(".ku-side-panel")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await check("건물 상세", ".ku-side-panel");

    await page.getByRole("button", { name: "시설 등록 요청" }).click();
    await expect(
      page.getByRole("dialog", { name: "시설 등록 요청" }),
    ).toBeVisible();
    await check("등록 요청", '[role="dialog"]');
    await page.keyboard.press("Escape");

    await page.getByTitle("피드백 보내기").click();
    await expect(
      page.getByRole("dialog", { name: "피드백 보내기" }),
    ).toBeVisible();
    await check("피드백", '[role="dialog"]');
  });
});

// docs/specs/2026-12-24-ux-remaining-design.md 1장
test.describe("시설 버튼의 색", () => {
  for (const theme of ["dark", undefined] as const)
    test(`관리자가 고를 수 있는 색 10개를 모두 켜도 이름이 읽힌다(${theme ?? "light"})`, async ({
      page,
    }) => {
      const state = await installMockBackend(page, {
        theme,
        expandMapMenu: false,
      });
      const [first] = state.facilityTypes;
      state.facilityTypes.splice(
        0,
        Infinity,
        ...FACILITY_COLOR_CHOICES.map(({ hex, label }, index) => ({
          ...first,
          code: `type_${index}`,
          label,
          color: hex,
          sort_order: index,
        })),
      );
      await page.goto("/");
      await page.getByRole("button", { name: "필터", exact: true }).click();
      await page
        .getByRole("button", { name: "배리어프리 시설 전체 선택" })
        .click();
      // 상단 줄과 필터에 하나씩
      await expect(page.locator(".ku-type-check")).toHaveCount(20);
      // 버튼 색은 0.15초에 걸쳐 바뀐다. 도중에 재면 중간색이 잡힌다
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map(({ finished }) => finished)),
      );
      const failures = await lowContrast(
        page,
        ".ku-facility-tiles, .ku-quick-bar",
      );
      expect(failures, failures.join(", ")).toEqual([]);
    });
});

// docs/specs/2026-12-24-ux-remaining-design.md 4장
test.describe("첫 방문 가이드의 글자", () => {
  for (const theme of ["dark", undefined] as const)
    test(`${theme ?? "light"}에서 읽힌다`, async ({ page }) => {
      // 테마를 저장한 브라우저에는 저절로 뜨지 않는다
      await installMockBackend(page, { theme });
      await page.goto("/");
      await page.getByRole("button", { name: "사용법 다시 보기" }).click();
      const card = page.locator(".ku-guide-card");
      for (const progress of ["1 / 4", "2 / 4", "3 / 4", "4 / 4"]) {
        await expect(card).toContainText(progress);
        await expect(card).toHaveAttribute("data-shown", "true");
        const failures = await lowContrast(page, ".ku-guide-card");
        expect(failures, failures.join(", ")).toEqual([]);
        await card.getByRole("button").last().click();
      }
    });
});

test.describe("다크 모드 — 관리자", () => {
  test("헤더 토글이 모드를 바꾸고 공개 지도와 저장 값을 같이 쓴다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/buildings");
    const header = page.locator(".ku-admin-header");
    await header.getByRole("button", { name: "다크모드", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(
      header.getByRole("button", { name: "라이트모드", exact: true }),
    ).toBeFocused();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
