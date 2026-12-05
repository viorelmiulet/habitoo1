import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ olx: vi.fn(), build: vi.fn() }));
vi.mock("./oauth.server", () => ({
  storiaAppConfigured: () => true, loadStoriaTokens: async () => ({ access_token: "SECRET-ACCESS-TOKEN" }),
  readStoriaOAuthMeta: () => null, olxAuthorizedRequest: mocks.olx,
}));
vi.mock("./payload.server", () => ({ buildStoriaPayload: mocks.build }));
import { storiaAdapter } from "../adapters/storia.server";
import type { PortalContext } from "../adapter";
import { portalResponseLog } from "../errors";
import { storiaJournal, storiaSendEntry, storiaTransactionId } from "./journal";

const ctx = { organizationId: "org", allowLiveRequests: true } as PortalContext;
const media = (id: string) => `https://crm.habitoo.ro/api/public/sites/v1/media/${id}_3a0083b02e22`;
const advert = (n: number, plan: boolean) => ({
  title: "Apartament", description: "Descriere completă", auto_extend: false,
  contact: { name: "Ana Popescu", email: "ana@test.ro", phone: "0722333444" },
  images: Array.from({ length: n }, (_, i) => ({ url: media(`p${i}`) })),
  ...(plan ? { floor_plan: media("plan") } : {}),
});
type Call = [string, string, string, unknown?];
/** Simulează OLX: /meta răspunde „active”, scrierile răspund cu `write`. */
const olx = (write: { status: number; body: Record<string, unknown> | null; raw?: string }) =>
  mocks.olx.mockImplementation(async (...[, method]: Call) =>
    method === "GET"
      ? { status: 200, body: { data: { last_action_status: "ACTIVE", state: { code: "active" } } }, raw: "" }
      : { raw: "", ...write });
/** Ce ajunge în coloanele jurnalului, exact ca în `logOperation`. */
const logged = (r: Awaited<ReturnType<NonNullable<typeof storiaAdapter.updateListing>>>) => {
  const status = r.ok ? (r.data.httpStatus ?? null) : (r.httpStatus ?? r.journalHttpStatus ?? null);
  const body = r.ok ? (r.data.portalResponse ?? null) : (r.portalResponse ?? null);
  return { http_status: status, portal_response: portalResponseLog({ status, body }) as { body: Record<string, any> } | null };
};

beforeEach(() => vi.clearAllMocks());

describe("Jurnal Storia: trimiteri reușite", () => {
  it("un update reușit scrie statusul, transaction_id, numărul de poze, floor_plan și primele 3 adrese", async () => {
    mocks.build.mockResolvedValue({ ok: true, warnings: [], listings: [{ transaction: "sale", advert: advert(20, true) }] });
    olx({ status: 202, body: { transaction_id: "053b6129-a05a-45b1-bb6d-5cbf766014ed", data: { uuid: "sale-id" } } });
    const r = await storiaAdapter.updateListing!(ctx, { propertyId: "property", externalId: "SALE:sale-id" });
    expect(r.ok).toBe(true);
    const log = logged(r);
    expect(log.http_status).toBe(202);
    expect(log.portal_response?.body).toMatchObject({
      images_count: 20, floor_plan: true, transaction_id: "053b6129-a05a-45b1-bb6d-5cbf766014ed",
      image_urls: [media("p0"), media("p1"), media("p2")],
      sends: [{ transaction: "sale", action: "update", http_status: 202, images_count: 20, floor_plan: true }],
    });
    // Payloadul trimis la Storia rămâne neschimbat.
    const put = mocks.olx.mock.calls.find((c) => c[1] === "PUT") as Call;
    expect(put[2]).toBe("/advert/v1/sale-id");
    expect(put[3]).toEqual(advert(20, true));
  });

  it("fără releveu scrie floor_plan false; două tranzacții = două trimiteri", async () => {
    mocks.build.mockResolvedValue({ ok: true, warnings: [], listings: [{ transaction: "sale", advert: advert(2, false) }, { transaction: "rent", advert: advert(2, false) }] });
    olx({ status: 200, body: { data: { uuid: "x" } } });
    const log = logged(await storiaAdapter.updateListing!(ctx, { propertyId: "property", externalId: "SALE:sale-id|RENT:rent-id" }));
    expect(log.http_status).toBe(200);
    expect(log.portal_response?.body).toMatchObject({ images_count: 2, floor_plan: false, image_urls: [media("p0"), media("p1")] });
    expect(log.portal_response?.body["sends"].map((s: { transaction: string }) => s.transaction)).toEqual(["sale", "rent"]);
    expect("transaction_id" in log.portal_response!.body).toBe(false);
  });

  it("publicarea nouă (create) scrie statusul și rezumatul galeriei", async () => {
    mocks.build.mockResolvedValue({ ok: true, warnings: [], listings: [{ transaction: "sale", advert: advert(5, true) }] });
    olx({ status: 202, body: { transaction_id: "tx-create", data: { uuid: "new-id" } } });
    const r = await storiaAdapter.publishListing!(ctx, { propertyId: "property", externalId: null });
    const log = logged(r);
    expect(log.http_status).toBe(202);
    expect(log.portal_response?.body).toMatchObject({ images_count: 5, floor_plan: true, transaction_id: "tx-create", sends: [{ action: "create", http_status: 202 }] });
  });
});

describe("Jurnal Storia: eșec", () => {
  it("scrie statusul HTTP și mesajul OLX, cu același cod și mesaj pentru utilizator", async () => {
    mocks.build.mockResolvedValue({ ok: true, warnings: [], listings: [{ transaction: "sale", advert: advert(3, false) }] });
    olx({ status: 400, body: { title: "Validation failed", validation: [{ field: "images", message: "invalid image url" }] } });
    const r = await storiaAdapter.updateListing!(ctx, { propertyId: "property", externalId: "SALE:sale-id" });
    expect(r).toMatchObject({ ok: false, code: "VALIDATION_ERROR", message: "Storia a respins anunțul: Validation failed · images: invalid image url." });
    // Statusul merge doar în jurnal: regulile de reîncercare rămân ca înainte.
    expect(r.ok === false && r.httpStatus).toBeUndefined();
    const log = logged(r);
    expect(log.http_status).toBe(400);
    expect(log.portal_response?.body).toMatchObject({
      error: { http_status: 400, message: "Validation failed · images: invalid image url" },
      images_count: 3, floor_plan: false, sends: [{ action: "update", http_status: 400 }],
    });
  });
});

describe("Jurnal Storia: fără secrete sau date personale", () => {
  it("nu apar tokenuri, headere de autorizare sau datele de contact", async () => {
    mocks.build.mockResolvedValue({ ok: true, warnings: [], listings: [{ transaction: "sale", advert: advert(4, true) }] });
    olx({ status: 202, body: { transaction_id: "tx", access_token: "SECRET-ACCESS-TOKEN", data: { uuid: "sale-id", authorization: "Bearer SECRET-ACCESS-TOKEN" } } });
    const ok = JSON.stringify(logged(await storiaAdapter.updateListing!(ctx, { propertyId: "property", externalId: "SALE:sale-id" })));
    olx({ status: 401, body: { message: "Unauthorized" } });
    const failed = JSON.stringify(logged(await storiaAdapter.updateListing!(ctx, { propertyId: "property", externalId: "SALE:sale-id" })));
    for (const text of [ok, failed]) {
      expect(text).not.toMatch(/SECRET-ACCESS-TOKEN|Bearer|authorization|x-api-key|access_token/i);
      expect(text).not.toMatch(/Ana Popescu|ana@test\.ro|0722333444/);
    }
  });

  it("adresele din jurnal nu păstrează parametri de interogare", () => {
    const entry = storiaSendEntry("sale", "update", { images: [{ url: "https://x.test/a.jpg?token=abc#f" }] });
    expect(entry.image_urls).toEqual(["https://x.test/a.jpg"]);
    expect(entry.floor_plan).toBe(false);
  });

  it("transaction_id se citește de la rădăcină sau din data; fără trimiteri nu se scrie nimic", () => {
    expect(storiaTransactionId({ transaction_id: "a" })).toBe("a");
    expect(storiaTransactionId({ data: { transaction_id: "b" } })).toBe("b");
    expect(storiaTransactionId({ data: { uuid: "x" } })).toBeNull();
    expect(storiaTransactionId(null)).toBeNull();
    expect(storiaJournal([])).toEqual({});
  });
});
