// GB2 — postarea proprietății pe profilul Google, cu răspunsuri Google simulate și bază în memorie. Niciun apel real, numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/portals/storia/test-db";
import { encryptPortalCredential } from "@/lib/portals/crypto.server";
import { REVIEW_DEMO_MESSAGES } from "@/lib/review-demo";
import type { GoogleBusinessDeps } from "./google-business.server";
import { GOOGLE_BUSINESS_ERRORS, GOOGLE_BUSINESS_EXPIRED, GOOGLE_POSTS_SETTING_KEY } from "./messages";
import {
  GOOGLE_POST_CALL_NO_PHONE,
  GOOGLE_POST_IN_PROGRESS,
  GOOGLE_POST_NOT_PUBLIC,
  GOOGLE_POST_NO_PHONE,
  GOOGLE_POST_OWN_ONLY,
  buildGooglePostText,
  googlePostCounter,
  googlePostTextError,
  googlePostedLine,
  googleTextHasPhone,
} from "./google-post";
import { GOOGLE_POST_STALE_MS, deleteGooglePost, editGooglePost, googlePostingContext, publishGooglePost, type GooglePostCaller } from "./google-post.server";

const ORG = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const AGENT = "33333333-3333-4333-8333-333333333333";
const OTHER_AGENT = "44444444-4444-4444-8444-444444444444";
const PROPERTY = "55555555-5555-4555-8555-555555555555";
const PHOTO = "66666666-6666-4666-8666-666666666666";
const PHOTO_2 = "77777777-7777-4777-8777-777777777777";
const HIDDEN_PHOTO = "88888888-8888-4888-8888-888888888888";
const ENV = { clientId: "client-inventat.apps.example", clientSecret: "secret-inventat" };
const REFRESH = "refresh-token-inventat";
const ACCESS = "access-token-inventat";
const NOW = Date.parse("2027-01-01T10:40:00Z");
const LINK = "https://www.example.test/oferta/apartament-exemplu";
const POST_NAME = "accounts/1/locations/501/localPosts/9001";
const TEXT = "Apartament cu 2 camere, mobilat modern.\n\nSuprafață utilă 54 mp, an 2019, preț 98.500 €.";

beforeAll(() => {
  process.env["PORTAL_CREDENTIALS_KEY"] = "cheie-de-test-inventata";
});

type GoogleOpts = { refresh?: "ok" | "invalid_grant"; create?: { status?: number; body?: unknown }; get?: { status?: number; body?: unknown }; patch?: { status?: number; body?: unknown }; del?: { status?: number } };
function google(opts: GoogleOpts = {}) {
  const calls: { url: string; method: string; body: unknown; auth: string | null }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return opts.refresh === "invalid_grant" ? json({ error: "invalid_grant" }, 400) : json({ access_token: ACCESS, expires_in: 3600 });
    }
    calls.push({ url, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : null, auth: new Headers(init?.headers).get("authorization") });
    if (!url.startsWith("https://mybusiness.googleapis.com/v4/")) return json({ error: { message: "necunoscut" } }, 404);
    if (method === "POST") return json(opts.create?.body ?? { name: POST_NAME, state: "PROCESSING" }, opts.create?.status ?? 200);
    if (method === "PATCH") return json(opts.patch?.body ?? { name: POST_NAME, state: "PROCESSING" }, opts.patch?.status ?? 200);
    if (method === "DELETE") return json({}, opts.del?.status ?? 200);
    return json(opts.get?.body ?? { name: POST_NAME, state: "LIVE", searchUrl: "https://local.google.example/post/9001" }, opts.get?.status ?? 200);
  });
  return { fetch: fetchMock as unknown as typeof fetch, calls };
}

const savedPost = (over: Record<string, unknown> = {}) => ({
  id: "post-1", organization_id: ORG, property_id: PROPERTY, account_id: "1", location_id: "501", google_post_name: POST_NAME, status: "processing",
  summary: TEXT, cta: "learn_more", image_id: PHOTO, search_url: null, posted_by: AGENT, published_at: new Date(NOW - 3600_000).toISOString(), created_at: new Date(NOW - 3600_000).toISOString(), ...over,
});

function world(opts: { mode?: unknown; env?: GoogleBusinessDeps["env"]; google?: GoogleOpts; conn?: Record<string, unknown> | null; post?: Record<string, unknown>; demo?: boolean } = {}) {
  const db = fakeDb({
    platform_settings: opts.mode === null ? [] : [{ key: GOOGLE_POSTS_SETTING_KEY, value: opts.mode ?? { mode: "on", organizationIds: [] } }],
    google_business_connections: opts.conn === null ? [] : [{
      organization_id: ORG, status: "connected", refresh_token_enc: encryptPortalCredential(REFRESH), account_id: "1", location_id: "501",
      location_name: "Agenția Exemplu", location_address: "Strada Exemplului 10, București", location_phone: "0700 000 000", ...opts.conn,
    }],
    google_business_posts: opts.post ? [opts.post] : [],
    property_images: [
      { id: PHOTO, property_id: PROPERTY, include_in_publish: true, is_confidential: false },
      { id: PHOTO_2, property_id: PROPERTY, include_in_publish: true, is_confidential: false },
      { id: HIDDEN_PHOTO, property_id: PROPERTY, include_in_publish: true, is_confidential: true },
    ],
    profiles: [{ id: ADMIN, full_name: "Admin Exemplu" }, { id: AGENT, full_name: "Ana Exemplu" }],
    audit_logs: [],
  });
  const g = google(opts.google);
  const deps: GoogleBusinessDeps = {
    db: db.admin, fetch: g.fetch, env: opts.env ?? ENV, now: () => NOW,
    assertDemoAllows: async () => { if (opts.demo) throw new Error(REVIEW_DEMO_MESSAGES.publish); },
  };
  return {
    deps, calls: g.calls,
    posts: () => db.tables["google_business_posts"] ?? [],
    conn: () => db.tables["google_business_connections"]?.[0] as Record<string, unknown> | undefined,
    audit: () => (db.tables["audit_logs"] ?? []).map((r) => r["action"]),
  };
}

const caller = (over: Partial<GooglePostCaller> = {}): GooglePostCaller => ({
  userId: AGENT, role: "agent", property: { id: PROPERTY, organization_id: ORG, assigned_to: AGENT }, offerLink: LINK, ...over,
});
const input = (over: Record<string, unknown> = {}) => ({ text: TEXT, cta: "learn_more" as const, imageId: PHOTO, ...over });
const refused = (work: Promise<unknown>) => work.then(() => "ok", (e: Error) => e.message);

describe("GB2: telefon în text", () => {
  it("oprește numerele de telefon, oricum ar fi scrise", () => {
    for (const t of ["Sună la 0722 123 456", "tel: 0722.123.456", "0722-123-456", "+40 722 123 456", "0040722123456", "(021) 312 45 67", "contact 0312345678", "scrie-mi pe 722123456", "+40(0)722123456"]) {
      expect(googleTextHasPhone(t), t).toBe(true);
      expect(googlePostTextError(t), t).toBe(GOOGLE_POST_NO_PHONE);
    }
  });

  it("nu confundă suprafața, anul, prețul, etajul sau data cu un telefon", () => {
    for (const t of [
      "Suprafață utilă 54 mp, teren 1.250 mp", "Construit în 2019, renovat în 2024", "Preț: 98.500 €", "125 000 EUR negociabil", "1.250.000 lei",
      "Etaj 3 din 10, 2 camere, 2 băi", "Disponibil din 01.03.2027", "Vizionări pe 07.01.2027 10:00", "Comision 0%", "Cod ofertă 2027-00123", TEXT,
    ]) {
      expect(googleTextHasPhone(t), t).toBe(false);
      expect(googlePostTextError(t), t).toBeNull();
    }
  });

  it("textul completat automat nu conține telefonul sau numele agentului, nici când o dotare ascunde un număr", () => {
    const text = buildGooglePostText({
      propertyType: "apartment", transactionKind: "sale", rooms: 2, district: "Zona Exemplu", city: "București", floor: 3, usableSurface: 54,
      features: ["balcon", "sună la 0722 123 456", "loc de parcare"], price: 98500, currency: "EUR", agentName: "Ana Exemplu", agentPhone: "0722 123 456",
    });
    expect(googleTextHasPhone(text)).toBe(false);
    expect(text).not.toContain("Ana Exemplu");
    expect(text).toContain("54");
    expect(text).toContain("98.500");
    expect(text).toContain("pagina ofertei");
    expect(text.length).toBeLessThanOrEqual(1500);
    expect(googlePostTextError(text)).toBeNull();
  });

  it("limita de 1.500 de caractere și contorul", () => {
    expect(googlePostTextError("a".repeat(1500))).toBeNull();
    expect(googlePostTextError("a".repeat(1501))).toMatch(/1\.500/);
    expect(googlePostTextError("   ")).toBeTruthy();
    expect(googlePostCounter("a".repeat(204))).toBe("204 / 1.500");
  });

  it("serverul oprește textul cu telefon înainte de orice apel către Google", async () => {
    const w = world();
    expect(await refused(publishGooglePost(w.deps, caller(), input({ text: "Detalii la 0722 123 456" })))).toBe(GOOGLE_POST_NO_PHONE);
    expect(await refused(editGooglePost(w.deps, caller(), input({ text: "Detalii la +40 722 123 456" })))).toBe(GOOGLE_POST_NO_PHONE);
    expect(w.calls).toHaveLength(0);
    expect(w.posts()).toHaveLength(0);
  });
});

describe("GB2: publicare", () => {
  it("trimite o postare STANDARD în română, cu o fotografie JPG publică și „Află mai multe” spre oferta publică", async () => {
    const w = world();
    const result = await publishGooglePost(w.deps, caller(), input());
    expect(w.calls).toHaveLength(1);
    const call = w.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://mybusiness.googleapis.com/v4/accounts/1/locations/501/localPosts");
    expect(call.auth).toBe(`Bearer ${ACCESS}`);
    expect(call.body).toEqual({
      languageCode: "ro", topicType: "STANDARD", summary: TEXT,
      callToAction: { actionType: "LEARN_MORE", url: LINK },
      media: [{ mediaFormat: "PHOTO", sourceUrl: expect.stringMatching(new RegExp(`^https://crm\\.[^/]+/api/public/sites/v1/media/${PHOTO}\\.jpg$`)) }],
    });
    // Google nu a confirmat încă: nu apare „publicat”.
    expect(result).toMatchObject({ ok: true, gone: false, post: { status: "processing", searchUrl: null, postedByName: "Ana Exemplu", cta: "learn_more", imageId: PHOTO } });
    expect(w.posts()).toHaveLength(1);
    expect(w.posts()[0]).toMatchObject({ property_id: PROPERTY, organization_id: ORG, google_post_name: POST_NAME, status: "processing", posted_by: AGENT });
    expect(w.audit()).toEqual(["Postat pe Google (Agenția Exemplu)"]);
    expect(JSON.stringify(result)).not.toMatch(/token|refresh|access/i);
  });

  it("„Sună acum” pleacă fără link; fără telefon în profilul Google este refuzat", async () => {
    const w = world();
    await publishGooglePost(w.deps, caller(), input({ cta: "call" }));
    expect((w.calls[0]!.body as { callToAction: unknown }).callToAction).toEqual({ actionType: "CALL" });
    const noPhone = world({ conn: { location_phone: null } });
    expect(await refused(publishGooglePost(noPhone.deps, caller(), input({ cta: "call" })))).toBe(GOOGLE_POST_CALL_NO_PHONE);
    expect(noPhone.calls).toHaveLength(0);
    expect((await googlePostingContext(noPhone.deps, caller())) as { profile: unknown }).toMatchObject({ profile: { hasPhone: false } });
  });

  it("„publicat” apare numai când Google confirmă (LIVE)", async () => {
    const live = world({ google: { create: { body: { name: POST_NAME, state: "LIVE", searchUrl: "https://local.google.example/post/9001" } } } });
    expect((await publishGooglePost(live.deps, caller(), input())).post).toMatchObject({ status: "live", searchUrl: "https://local.google.example/post/9001" });
    const odd = world({ google: { create: { body: { name: POST_NAME, state: "LOCAL_POST_STATE_UNSPECIFIED", searchUrl: "https://local.google.example/x" } } } });
    expect((await publishGooglePost(odd.deps, caller(), input())).post).toMatchObject({ status: "processing", searchUrl: null });
  });

  it("apăsarea dublă creează o singură postare", async () => {
    const w = world();
    const results = await Promise.all([refused(publishGooglePost(w.deps, caller(), input())), refused(publishGooglePost(w.deps, caller(), input()))]);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results).toContain(GOOGLE_POST_IN_PROGRESS);
    expect(w.calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(w.posts()).toHaveLength(1);
    // Și o a treia apăsare, după ce prima s-a terminat, este oprită.
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_POST_IN_PROGRESS);
    expect(w.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("o trimitere întreruptă nu blochează proprietatea pentru totdeauna", async () => {
    const stuck = savedPost({ google_post_name: null, status: "sending", created_at: new Date(NOW - GOOGLE_POST_STALE_MS - 1000).toISOString() });
    const w = world({ post: stuck });
    expect((await publishGooglePost(w.deps, caller(), input())).post?.status).toBe("processing");
    expect(w.posts()).toHaveLength(1);
    const fresh = world({ post: savedPost({ google_post_name: null, status: "sending", created_at: new Date(NOW - 1000).toISOString() }) });
    expect(await refused(publishGooglePost(fresh.deps, caller(), input()))).toBe(GOOGLE_POST_IN_PROGRESS);
    expect(fresh.calls).toHaveLength(0);
  });

  it("un refuz de la Google nu lasă nicio postare în urmă", async () => {
    const w = world({ google: { create: { status: 400, body: { error: { message: "Imagine prea mică" } } } } });
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe("Google a refuzat postarea: Imagine prea mică");
    expect(w.posts()).toHaveLength(0);
    expect(w.audit()).toEqual([]);
  });

  it("fotografia trebuie să fie una publicabilă a proprietății", async () => {
    const w = world();
    for (const imageId of [HIDDEN_PHOTO, "99999999-9999-4999-8999-999999999999"]) {
      expect(await refused(publishGooglePost(w.deps, caller(), input({ imageId })))).toMatch(/Fotografia aleasă/);
    }
    expect(w.calls).toHaveLength(0);
  });
});

describe("GB2: drepturi", () => {
  it("agentul postează doar proprietățile lui; administratorul pe toate", async () => {
    const foreign = world({ post: savedPost() });
    const stranger = caller({ userId: OTHER_AGENT });
    expect(await refused(publishGooglePost(foreign.deps, stranger, input()))).toBe(GOOGLE_POST_OWN_ONLY);
    expect(await refused(editGooglePost(foreign.deps, stranger, input()))).toBe(GOOGLE_POST_OWN_ONLY);
    expect(await refused(deleteGooglePost(foreign.deps, stranger))).toBe(GOOGLE_POST_OWN_ONLY);
    expect(await refused(publishGooglePost(foreign.deps, caller({ role: null }), input()))).toBe(GOOGLE_POST_OWN_ONLY);
    expect(foreign.calls).toHaveLength(0);
    expect(await googlePostingContext(world().deps, stranger)).toMatchObject({ available: true, canPost: false, isAdmin: false });

    const admin = world();
    expect((await publishGooglePost(admin.deps, caller({ userId: ADMIN, role: "agency_admin" }), input())).ok).toBe(true);
    expect(await googlePostingContext(world({ conn: null }).deps, caller({ userId: ADMIN, role: "agency_admin" }))).toMatchObject({ connection: "none", isAdmin: true, canPost: true });
  });

  it("oferta nepublică este refuzată", async () => {
    const w = world();
    expect(await refused(publishGooglePost(w.deps, caller({ offerLink: null }), input()))).toBe(GOOGLE_POST_NOT_PUBLIC);
    expect(w.calls).toHaveLength(0);
    expect(w.posts()).toHaveLength(0);
  });

  it("agenția demonstrativă nu postează", async () => {
    const w = world({ demo: true });
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(REVIEW_DEMO_MESSAGES.publish);
    expect(w.calls).toHaveLength(0);
  });

  it("fără profil conectat nu se trimite nimic", async () => {
    const w = world({ conn: null });
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_ERRORS.not_connected);
    expect(await googlePostingContext(w.deps, caller())).toMatchObject({ available: true, connection: "none", profile: null, post: null });
    expect(w.calls).toHaveLength(0);
  });
});

describe("GB2: funcția oprită", () => {
  it("oprită din SuperAdmin, pentru altă agenție sau fără secrete: starea spune „indisponibil”, iar serverul refuză", async () => {
    const cases = [
      world({ mode: null, post: savedPost() }),
      world({ mode: { mode: "off", organizationIds: [] }, post: savedPost() }),
      world({ mode: { mode: "selected", organizationIds: ["99999999-9999-4999-8999-999999999999"] }, post: savedPost() }),
      world({ env: {}, post: savedPost() }),
      world({ env: { clientId: "doar-unul" }, post: savedPost() }),
    ];
    for (const w of cases) {
      expect(await googlePostingContext(w.deps, caller())).toEqual({ available: false });
      expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_ERRORS.disabled);
      expect(await refused(editGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_ERRORS.disabled);
      expect(await refused(deleteGooglePost(w.deps, caller()))).toBe(GOOGLE_BUSINESS_ERRORS.disabled);
      expect(w.calls).toHaveLength(0);
      expect(w.posts()).toHaveLength(1);
    }
    const chosen = world({ mode: { mode: "selected", organizationIds: [ORG] } });
    expect(await googlePostingContext(chosen.deps, caller())).toMatchObject({ available: true });
  });
});

describe("GB2: starea de la Google, editare și ștergere", () => {
  it("la deschiderea filei starea se recitește: în verificare → publicată", async () => {
    const w = world({ post: savedPost() });
    const ctx = await googlePostingContext(w.deps, caller());
    expect(w.calls).toEqual([expect.objectContaining({ method: "GET", url: `https://mybusiness.googleapis.com/v4/${POST_NAME}` })]);
    expect(ctx).toMatchObject({ available: true, connection: "connected", canPost: true, offerLink: LINK, profile: { name: "Agenția Exemplu", address: "Strada Exemplului 10, București", hasPhone: true } });
    expect((ctx as { post: unknown }).post).toMatchObject({ status: "live", searchUrl: "https://local.google.example/post/9001", postedByName: "Ana Exemplu", text: TEXT });
    expect(w.posts()[0]).toMatchObject({ status: "live" });
    expect(JSON.stringify(ctx)).not.toMatch(/token|refresh_|access-/i);
  });

  it("postare respinsă: stare clară, cu posibilitatea de a edita", async () => {
    const w = world({ post: savedPost(), google: { get: { body: { name: POST_NAME, state: "REJECTED" } } } });
    expect(((await googlePostingContext(w.deps, caller())) as { post: unknown }).post).toMatchObject({ status: "rejected", searchUrl: null });
    const edited = await editGooglePost(w.deps, caller(), input({ text: "Text nou, fără probleme. 54 mp.", imageId: PHOTO_2, cta: "call" }));
    expect(edited.post).toMatchObject({ status: "processing", text: "Text nou, fără probleme. 54 mp.", imageId: PHOTO_2, cta: "call" });
  });

  it("o recitire eșuată păstrează starea știută, fără eroare", async () => {
    const w = world({ post: savedPost({ status: "live", search_url: "https://local.google.example/post/9001" }), google: { get: { status: 500, body: {} } } });
    expect(((await googlePostingContext(w.deps, caller())) as { post: unknown }).post).toMatchObject({ status: "live" });
    expect(w.posts()).toHaveLength(1);
  });

  it("editarea modifică postarea și la Google", async () => {
    const w = world({ post: savedPost({ status: "live" }) });
    const result = await editGooglePost(w.deps, caller({ userId: ADMIN, role: "agency_admin" }), input({ text: "Text actualizat, 60 mp, an 2020." }));
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0]).toMatchObject({ method: "PATCH", url: `https://mybusiness.googleapis.com/v4/${POST_NAME}?updateMask=summary,callToAction,media` });
    expect(w.calls[0]!.body).toMatchObject({ summary: "Text actualizat, 60 mp, an 2020.", topicType: "STANDARD", languageCode: "ro" });
    // Rămâne cel care a postat, nu cel care a editat.
    expect(result.post).toMatchObject({ text: "Text actualizat, 60 mp, an 2020.", status: "processing", postedByName: "Ana Exemplu" });
    expect(w.posts()[0]).toMatchObject({ summary: "Text actualizat, 60 mp, an 2020.", posted_by: AGENT });
    expect(w.audit()).toEqual(["Postare Google editată"]);
  });

  it("ștergerea șterge postarea și de la Google", async () => {
    const w = world({ post: savedPost({ status: "live" }) });
    expect(await deleteGooglePost(w.deps, caller())).toEqual({ ok: true, gone: false, post: null });
    expect(w.calls).toEqual([expect.objectContaining({ method: "DELETE", url: `https://mybusiness.googleapis.com/v4/${POST_NAME}` })]);
    expect(w.posts()).toHaveLength(0);
    expect(w.audit()).toEqual(["Postare Google ștearsă"]);
    const failing = world({ post: savedPost(), google: { del: { status: 500 } } });
    expect(await refused(deleteGooglePost(failing.deps, caller()))).toMatch(/Google nu a răspuns/);
    expect(failing.posts()).toHaveLength(1);
  });

  it("postarea dispărută de la Google: cardul revine la nepostat, fără eroare", async () => {
    const gone = { status: 404, body: { error: { message: "not found" } } };
    const opened = world({ post: savedPost(), google: { get: gone } });
    expect(await googlePostingContext(opened.deps, caller())).toMatchObject({ available: true, connection: "connected", post: null });
    expect(opened.posts()).toHaveLength(0);

    const edited = world({ post: savedPost(), google: { patch: gone } });
    expect(await editGooglePost(edited.deps, caller(), input())).toEqual({ ok: true, gone: true, post: null });
    expect(edited.posts()).toHaveLength(0);

    const deleted = world({ post: savedPost(), google: { del: { status: 404 } } });
    expect(await deleteGooglePost(deleted.deps, caller())).toMatchObject({ ok: true, post: null });
    expect(deleted.posts()).toHaveLength(0);

    // După aceea se poate posta din nou.
    expect((await publishGooglePost(opened.deps, caller(), input())).post?.status).toBe("processing");
  });

  it("token expirat: conexiunea devine expirată, tokenul se șterge și nu rămâne nicio postare pe jumătate", async () => {
    const w = world({ google: { refresh: "invalid_grant" } });
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_EXPIRED);
    expect(w.conn()).toMatchObject({ status: "expired", refresh_token_enc: null });
    expect(w.posts()).toHaveLength(0);
    expect(w.calls).toHaveLength(0);
    expect(await googlePostingContext(w.deps, caller())).toMatchObject({ available: true, connection: "expired", profile: null });
    expect(await refused(publishGooglePost(w.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_EXPIRED);

    const rejected = world({ post: savedPost(), google: { patch: { status: 401, body: {} } } });
    expect(await refused(editGooglePost(rejected.deps, caller(), input()))).toBe(GOOGLE_BUSINESS_EXPIRED);
    expect(rejected.conn()).toMatchObject({ status: "expired", refresh_token_enc: null });
    expect(rejected.posts()).toHaveLength(1);

    const opening = world({ post: savedPost(), google: { refresh: "invalid_grant" } });
    expect(await googlePostingContext(opening.deps, caller())).toMatchObject({ connection: "expired" });
  });
});

describe("GB2: afișare și migrare", () => {
  it("„Postat azi, la 12:40, de Ana Exemplu.” în ora României", () => {
    const now = new Date("2027-01-01T15:00:00Z");
    expect(googlePostedLine("2027-01-01T10:40:00Z", "Ana Exemplu", now)).toBe("Postat azi, la 12:40, de Ana Exemplu.");
    expect(googlePostedLine("2026-12-31T10:40:00Z", "Ana Exemplu", now)).toBe("Postat ieri, la 12:40, de Ana Exemplu.");
    expect(googlePostedLine("2026-12-20T07:05:00Z", null, now)).toBe("Postat pe 20 decembrie 2026, la 09:05.");
  });

  it("tabelul: o postare pe proprietate, citire doar pe agenție, scriere numai de pe server", () => {
    const sql = readFileSync(resolve(__dirname, "../../../drizzle/migrations/0487_gb2_google_business_posts.sql"), "utf8");
    expect(sql).toMatch(/property_id uuid NOT NULL UNIQUE/);
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.google_business_posts FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT SELECT ON public\.google_business_posts TO authenticated/);
    expect(sql).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE|ALL)[^;]*TO[^;]*(authenticated|anon|public)\b/i);
    expect(sql).toMatch(/FOR SELECT TO authenticated\s+USING \(organization_id = public\.current_org\(\)\)/);
    expect(sql.match(/CREATE POLICY/g)).toHaveLength(1);
  });

  it("nimic nu rulează singur și nimic nu scrie tokenuri în jurnale", () => {
    const sources = ["google-post.server.ts", "google-post.functions.ts", "google-post.ts"].map((f) => readFileSync(resolve(__dirname, f), "utf8")).join("\n");
    expect(sources).not.toMatch(/console\.(log|error|warn|info)/);
    expect(sources).not.toMatch(/cron\.schedule|create_http_schedule|setInterval|setTimeout/);
    expect(sources).not.toMatch(/\bGOOGLE_CLIENT_(ID|SECRET)\b/);
  });
});
