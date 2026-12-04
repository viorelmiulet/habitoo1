import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
import { FACEBOOK_SOURCE_REJECTED, Route } from "@/routes/api/public/listings/upsert";
import { Route as RequestsRoute } from "@/routes/api/public/requests/upsert";

type Handler = { options: { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } } };
const post = (listings: unknown[]) =>
  (Route as unknown as Handler).options.server.handlers.POST({
    request: new Request("https://example.test/api/public/listings/upsert", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-scraper-secret": "test-only-secret" },
      body: JSON.stringify({ listings }),
    }),
  });

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("importul hbsync nu mai acceptă Facebook (fără scrieri reale)", () => {
  it("respinge rândul Facebook cu mesaj în română și importă restul lotului", async () => {
    vi.stubEnv("HBSYNC_SECRET", "test-only-secret");
    vi.stubEnv("SCRAPER_SECRET", "");
    const upsert = vi.fn(() => ({ select: async () => ({ data: [{ id: "l1", images: null }], error: null }) }));
    mocks.from.mockReturnValue({ select: () => ({ in: async () => ({ data: [] }) }), upsert });
    const response = await post([
      { source: "facebook", external_id: "fb1", phone: "0744555666", is_owner: true, url: "https://www.facebook.com/groups/123/posts/456/" },
      { source: "anuntul", external_id: "a1", phone: "0744555666", is_owner: true },
    ]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true, inserted: 1, images_queued: 0, rejected: 1,
      errors: [{ reference: "fb1", message: FACEBOOK_SOURCE_REJECTED }],
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    const rows = (upsert.mock.calls[0] as unknown[])[0] as { source: string }[];
    expect(rows.map((row) => row.source)).toEqual(["anuntul"]);
  });

  it("un lot doar cu Facebook este refuzat fără nicio scriere", async () => {
    vi.stubEnv("HBSYNC_SECRET", "test-only-secret");
    vi.stubEnv("SCRAPER_SECRET", "");
    const response = await post([{ source: "facebook", external_id: "fb1" }, { source: "facebook", external_id: "fb2" }]);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      success: false, inserted: 0, rejected: 2,
      errors: [{ reference: "fb1", message: FACEBOOK_SOURCE_REJECTED }, { reference: "fb2", message: FACEBOOK_SOURCE_REJECTED }],
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("importul cererilor din Facebook este retras", async () => {
    const response = await (RequestsRoute as unknown as Handler).options.server.handlers.POST({
      request: new Request("https://example.test/api/public/requests/upsert", { method: "POST", body: "{}" }),
    });
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ success: false, error: "import_retired" });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
