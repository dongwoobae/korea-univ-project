import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/queryStub";

const from = vi.fn();
const supabaseAdmin = vi.fn(() => ({ from }));
vi.mock("@/lib/server/supabaseAdmin", () => ({ supabaseAdmin }));

const facility = (id: string, buildings: unknown) => ({
  id,
  is_installed: true,
  lat: 37.5,
  lng: 127.0,
  buildings,
});

describe("GET /api/facilities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("소프트 삭제된 건물의 시설은 빼고 독립 시설은 남긴다", async () => {
    from.mockReturnValue(
      queryStub({
        data: [
          facility("alive", { name: "중앙도서관", is_deleted: false }),
          facility("legacy", { name: "아산이학관", is_deleted: null }),
          facility("deleted", { name: "철거동", is_deleted: true }),
          facility("standalone", null),
        ],
        error: null,
      }),
    );
    const { GET } = await import("./route");
    const body = (await (await GET()).json()) as { id: string }[];
    expect(supabaseAdmin).toHaveBeenCalledWith();
    expect(body.map((row) => row.id)).toEqual([
      "alive",
      "legacy",
      "standalone",
    ]);
  });

  // 건물에만 딸린 시설은 검색에서 그 건물로 간다(docs/specs/2026-12-27-search-empty-feedback-design.md 2.1)
  it("좌표가 없어도 건물이 있으면 준다. 둘 다 없으면 갈 곳이 없어 뺀다", async () => {
    const query = queryStub({
      data: [
        { ...facility("indoor", { name: "공학관" }), lat: null, lng: null },
        { ...facility("nowhere", null), lat: null, lng: null },
      ],
      error: null,
    });
    from.mockReturnValue(query);
    const { GET } = await import("./route");
    const body = (await (await GET()).json()) as { id: string }[];
    expect(body.map((row) => row.id)).toEqual(["indoor"]);
    expect(
      query.calls.some(
        ({ args }) => args.includes("lat") || args.includes("lng"),
      ),
    ).toBe(false);
  });

  it("조회가 실패하면 500이다", async () => {
    from.mockReturnValue(queryStub({ data: null, error: { message: "boom" } }));
    const { GET } = await import("./route");
    expect((await GET()).status).toBe(500);
  });
});
