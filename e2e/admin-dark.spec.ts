import { expect, test } from "@playwright/test";
import { installMockBackend } from "./support/mockBackend";

/**
 * 다크 모드 대비 회귀 가드 (UX-P0-03).
 *
 * 픽셀 스냅샷 대신 computed-style을 스캔한다: 저장 값이 다크(`ku_theme`)일 때
 * 관리자 화면에 (1) 다크 토큰이 실제 적용되고, (2) 미이관 하드코딩
 * 흰 배경(#fff류)이나 (3) 근검정 텍스트(#111류)가 남아 있지 않음을 단언한다.
 * 하드코딩 색상은 다크 토큰으로 반전되지 않으므로 이 스캔에 잡힌다.
 */

interface Violations {
  darkActive: boolean;
  bodyBg: string;
  nearWhiteBg: string[];
  nearBlackText: string[];
}

async function scanContrast(page: import("@playwright/test").Page) {
  return page.evaluate<Violations>(() => {
    const parse = (value: string) => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(",").map((x) => parseFloat(x));
      return {
        r: parts[0],
        g: parts[1],
        b: parts[2],
        a: parts[3] === undefined ? 1 : parts[3],
      };
    };
    const label = (el: Element, extra = "") =>
      `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").trim()}${extra}`;

    const nearWhiteBg: string[] = [];
    const nearBlackText: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      // Leaflet 지도 위젯(타일·툴팁·컨트롤)과 밝게 고정한 관리자 지도(설계 2026-10-28 3.2)는
      // 범위 밖이다. 관리자 콘텐츠만 검사한다.
      if (
        el.closest(".leaflet-container") ||
        el.closest(".leaflet-control") ||
        el.closest(".ku-light-scope")
      )
        continue;
      const cs = getComputedStyle(el);
      const bg = parse(cs.backgroundColor);
      // 불투명한 근백색 배경 = 반전되지 않은 하드코딩 흰색
      if (bg && bg.a === 1 && bg.r >= 245 && bg.g >= 245 && bg.b >= 245) {
        nearWhiteBg.push(label(el));
      }
      // 자기 자신이 직접 텍스트 노드를 가진 요소만 검사
      const ownsText = Array.from(el.childNodes).some(
        (node) => node.nodeType === 3 && (node.textContent ?? "").trim(),
      );
      if (ownsText) {
        const fg = parse(cs.color);
        if (fg && fg.a === 1 && fg.r <= 25 && fg.g <= 25 && fg.b <= 25) {
          nearBlackText.push(
            label(el, ` "${(el.textContent ?? "").trim().slice(0, 24)}"`),
          );
        }
      }
    }
    return {
      darkActive: getComputedStyle(
        document.documentElement,
      ).colorScheme.includes("dark"),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      nearWhiteBg,
      nearBlackText,
    };
  });
}

const SCREENS = [
  { name: "건물 목록", path: "/admin/dashboard/buildings" },
  { name: "시설 목록", path: "/admin/dashboard/facilities" },
  { name: "제보함", path: "/admin/dashboard/inbox" },
  { name: "건물 상세", path: "/admin/buildings/1" },
  { name: "경사도 경로 수정", path: "/admin/dashboard/slopes?id=2&edit=1" },
];

test.describe("관리자 다크 모드 대비 회귀 가드 (P0-03)", () => {
  test.use({ colorScheme: "dark" });

  // 기기 다크만으로는 다크가 되지 않는다(설계 2026-10-28). 시험이 이미 다른 값을 넣었으면 둔다
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem("ku_theme") === null)
        localStorage.setItem("ku_theme", "dark");
    });
  });

  for (const screen of SCREENS) {
    test(`${screen.name} 화면에 하드코딩 밝은 색이 남지 않는다`, async ({
      page,
    }) => {
      await installMockBackend(page, { authenticated: true });
      await page.goto(screen.path);
      await page.waitForLoadState("networkidle");

      const result = await scanContrast(page);
      expect(result.darkActive).toBe(true);
      // 다크 배경이 실제로 적용됨 (밝은 배경이 아님)
      expect(result.bodyBg).not.toBe("rgb(255, 255, 255)");
      expect(
        result.nearWhiteBg,
        `미이관 흰 배경: ${result.nearWhiteBg.join(", ")}`,
      ).toHaveLength(0);
      expect(
        result.nearBlackText,
        `미이관 근검정 텍스트: ${result.nearBlackText.join(", ")}`,
      ).toHaveLength(0);
    });
  }

  test("크림슨 채움은 모드마다 흰 글자 대비를 지키는 값이다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    // 메뉴 배지는 신규 요청이 있을 때만 그려진다.
    state.facilityRequests.push({ id: "dark-badge-request", status: "new" });
    await page.goto("/admin/dashboard/buildings");
    const badge = page.locator(".ku-admin-nav-badge");
    await expect(badge).toHaveCSS("background-color", "rgb(204, 41, 54)");
    await expect(badge).toHaveCSS("color", "rgb(255, 255, 255)");

    await page.goto("/admin/buildings/1");
    const add = page.getByRole("button", { name: "+ 시설 추가" });
    await expect(add).toHaveCSS("background-color", "rgb(204, 41, 54)");
    await expect(add).toHaveCSS("color", "rgb(255, 255, 255)");

    // 건물 상세에는 토글이 없다(설계 2026-10-28 1.3)
    await page.goto("/admin/dashboard/buildings");
    await page
      .locator(".ku-admin-header")
      .getByRole("button", { name: "라이트모드", exact: true })
      .click();
    await page.goto("/admin/buildings/1");
    await expect(add).toHaveCSS("background-color", "rgb(140, 0, 0)");
  });

  test("독립 시설 상세 패널에 하드코딩 밝은 색이 남지 않는다", async ({
    page,
  }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/facilities?id=f-installed");
    await expect(
      page.getByRole("region", { name: "중앙광장 경사로", exact: true }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");

    for (const step of ["보기", "새로 만들기"]) {
      if (step === "새로 만들기") {
        await page.getByRole("button", { name: "＋ 시설 추가" }).click();
        await expect(
          page.getByRole("region", { name: "시설 추가", exact: true }),
        ).toBeVisible();
      }
      const result = await scanContrast(page);
      expect(
        result.nearWhiteBg,
        `${step} — 미이관 흰 배경: ${result.nearWhiteBg.join(", ")}`,
      ).toHaveLength(0);
      expect(
        result.nearBlackText,
        `${step} — 미이관 근검정 텍스트: ${result.nearBlackText.join(", ")}`,
      ).toHaveLength(0);
    }
  });
  test("제보함 등록 요청 드로어에 하드코딩 밝은 색이 남지 않고 승인 버튼 글자 대비를 지킨다", async ({
    page,
  }) => {
    const state = await installMockBackend(page, { authenticated: true });
    state.facilityRequests.push({
      id: "00000000-0000-4000-8000-000000000001",
      building_id: 1,
      facility_code: "elevator",
      name: null,
      description: "엘리베이터가 있어요",
      floor_info: "3층",
      lat: 37.5894,
      lng: 127.0325,
      status: "new",
      created_at: "2026-10-08T00:00:00Z",
      reviewed_at: null,
      facility_id: null,
    });
    await page.goto("/admin/dashboard/inbox");
    await page.getByRole("listitem").first().getByRole("button").click();
    const drawer = page.getByRole("dialog", { name: /등록 요청/ });
    await expect(drawer.getByLabel("시설 유형 *")).toHaveValue("elevator");
    const locate = drawer.locator(".ku-facility-map-locate");
    await expect(locate).toBeVisible();
    await page.waitForLoadState("networkidle");

    const result = await scanContrast(page);
    expect(
      result.nearWhiteBg,
      `미이관 흰 배경: ${result.nearWhiteBg.join(", ")}`,
    ).toHaveLength(0);
    expect(
      result.nearBlackText,
      `미이관 근검정 텍스트: ${result.nearBlackText.join(", ")}`,
    ).toHaveLength(0);
    // 입력은 토큰 색(어두운 면)이고, 위치 버튼은 밝은 지도 범위라 흰 면이다(설계 2026-10-28 3.2).
    await expect(drawer.getByLabel("층 정보 (선택)")).not.toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(locate).toHaveCSS("background-color", "rgb(255, 255, 255)");

    const approve = drawer.getByRole("button", { name: "승인하고 등록" });
    await expect(approve).toHaveCSS("background-color", "rgb(204, 41, 54)");
    await expect(approve).toHaveCSS("color", "rgb(255, 255, 255)");
  });
});

test.describe("관리자 화면은 기기 다크를 따르지 않는다", () => {
  test.use({ colorScheme: "dark" });

  test("저장 값이 없으면 기기가 다크여도 밝게 연다", async ({ page }) => {
    await installMockBackend(page, { authenticated: true });
    await page.goto("/admin/dashboard/buildings");
    await expect(page.locator(".ku-admin-header")).toBeVisible();
    const result = await scanContrast(page);
    expect(result.darkActive).toBe(false);
    expect(result.bodyBg).toBe("rgb(247, 245, 243)");
  });
});
