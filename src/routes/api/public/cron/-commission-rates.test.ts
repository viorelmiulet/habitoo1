// CR5: rularea zilnică a cursurilor pornește și verificarea firmelor la ANAF. Totul este simulat: nicio întrebare
// reală la ANAF sau la BNR.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  recheck: vi.fn(async (_db: unknown, _options: { stopAt?: number }) => ({ due: 2, checked: 2, unavailable: 0, statusChanged: 0, dataNotices: 0 })),
  rows: { data: [] as unknown[] | null, error: null as unknown } as { data: unknown[] | null; error: unknown },
  auth: vi.fn(async (): Promise<Response | null> => null),
}));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock("@/integrations/supabase/cron-auth", () => ({ authenticateCronRequest: mocks.auth }));
vi.mock("@/lib/commissions-rates.server", () => ({ completeMissingCommissionRates: async () => 0, getRonEurRateForDate: async () => null }));
vi.mock("@/lib/company-recheck.server", () => ({ recheckCompanies: mocks.recheck }));
vi.mock("@/integrations/supabase/client.server", () => {
  const chain: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => Promise.resolve(mocks.rows).then(resolve) };
  for (const method of ["select", "is", "order", "limit", "gt"]) chain[method] = () => chain;
  return { supabaseAdmin: { from: () => chain } };
});
import { Route } from "./commission-rates";

const post = () => (Route as unknown as { options: { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } } })
  .options.server.handlers.POST({ request: new Request("https://example.test/cron", { method: "POST" }) });

describe("rularea zilnică: cursuri și verificarea firmelor la ANAF", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.rows = { data: [], error: null }; mocks.auth.mockResolvedValue(null); });

  it("pornește verificarea firmelor, cu o limită de timp, și îi întoarce rezumatul", async () => {
    const before = Date.now();
    const answer = await (await post()).json();
    expect(answer).toEqual({ ok: true, updated: 0, companies: { due: 2, checked: 2, unavailable: 0, statusChanged: 0, dataNotices: 0 } });
    expect(mocks.recheck).toHaveBeenCalledTimes(1);
    const stopAt = mocks.recheck.mock.calls[0]![1].stopAt!;
    expect(stopAt - before).toBeGreaterThanOrEqual(25_000);
    expect(stopAt - before).toBeLessThan(26_000);
  });

  it("un eșec al verificării firmelor nu strică rularea cursurilor", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.recheck.mockRejectedValueOnce(new Error("probă"));
    expect(await (await post()).json()).toEqual({ ok: true, updated: 0, companies: null });
  });

  it("un eșec al cursurilor nu oprește verificarea firmelor și rămâne raportat ca eșec", async () => {
    mocks.rows = { data: null, error: new Error("cursuri indisponibile") };
    await expect(post()).rejects.toThrow("cursuri indisponibile");
    expect(mocks.recheck).toHaveBeenCalledTimes(1);
  });

  it("un apelant neautentificat nu pornește nimic", async () => {
    mocks.auth.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));
    expect((await post()).status).toBe(401);
    expect(mocks.recheck).not.toHaveBeenCalled();
  });
});
