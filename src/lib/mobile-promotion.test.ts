// MB2 — fila „Promovare” în aplicația de telefon: drepturi, confirmarea înainte de postare, oferta nepublică, agenția fără
// pagină conectată, Google oprit și contractul operațiilor (numai adăugiri). Doar date inventate; nicio postare reală:
// nucleele site-ului care vorbesc cu Facebook, Instagram, Google și AI sunt simulate.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  active: vi.fn(async () => undefined),
  promotion: vi.fn(), context: vi.fn(), facebook: vi.fn(), instagram: vi.fn(), aiOn: vi.fn(async () => true), marketing: vi.fn(),
  googleContext: vi.fn(), googlePublish: vi.fn(), googleEdit: vi.fn(), googleDelete: vi.fn(),
  upload: vi.fn(), download: vi.fn(), tempRows: [] as unknown[],
}));
class GooglePostFailure extends Error {
  kind: string;
  constructor(message: string, kind = "refused") { super(message); this.kind = kind; }
}
vi.mock("@/lib/mobile-api.server", () => ({
  assertMobileOrgActive: core.active,
  userMessage: (problem: unknown, fallback: string) => {
    if (problem instanceof Error && "status" in problem) throw problem;
    return problem instanceof Error && problem.message ? problem.message : fallback;
  },
  signPhotoPaths: async (_db: unknown, paths: string[]) => new Map(paths.map((p) => [p, `https://exemplu.invalid/semnat/${p}`])),
}));
vi.mock("@/lib/property-promotion.server", () => ({ propertyPromotionFor: core.promotion }));
vi.mock("@/lib/meta/post-handlers.server", () => ({ metaPostingContextFor: core.context, publishMetaPostFor: core.facebook }));
vi.mock("@/lib/meta/instagram-handlers.server", () => ({ publishInstagramPostFor: core.instagram }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: core.aiOn }));
vi.mock("@/lib/ai/assistant/cores.server", () => ({ marketingTurnForUser: core.marketing }));
vi.mock("@/lib/google-business/google-post.server", () => ({
  GooglePostFailure, googlePostingContext: core.googleContext, publishGooglePost: core.googlePublish, editGooglePost: core.googleEdit, deleteGooglePost: core.googleDelete,
}));
vi.mock("@/lib/google-business/google-post.functions", () => ({
  googlePostDeps: async () => ({ db: {}, fetch: () => { throw new Error("niciun apel real"); }, env: {} }),
  googlePostCaller: async (ctx: { userId: string }) => ({ userId: ctx.userId, role: world.role, property: world.property, offerLink: world.offerLink }),
}));
vi.mock("@/lib/meta/post.functions", () => ({
  loadProperty: async () => {
    if (!world.property || world.property.organization_id !== world.org) throw new Error("Anunțul nu există sau nu ai acces la el.");
    return world.property;
  },
  roleOf: async () => world.role,
  offerLinkFor: async () => world.offerLink,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: { from: () => ({ createSignedUploadUrl: core.upload, download: core.download }) },
    from: () => ({ insert: async (row: unknown) => { core.tempRows.push(row); return { error: null }; } }),
  },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { PromoGoogle, PromoGoogleDone, PromoPosted, Promotion } from "@/lib/api-schemas/mobile-promotion";
import { GOOGLE_POST_NOT_PUBLIC, GOOGLE_POST_OWN_ONLY, type GooglePostingContext } from "@/lib/google-business/google-post";
import { IG_NO_ACCOUNT_MESSAGE } from "@/lib/meta/instagram-core";
import type { MetaPostingContext } from "@/lib/meta/post.functions";
import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";
import { MOBILE_PROMO_TEXT, PROMO_SHARE_ACTIONS, facebookView, googleView, instagramView, promoFileBelongs, promoFilePath, promoNetworks, rewriteOutcome, rewriteRequest } from "@/lib/mobile-promotion";
import * as promo from "@/lib/mobile-promotion.server";
import { parseStudioAsk, studioSettings, studioUrl } from "@/lib/phone-studio";
import type { PropertyPromotion } from "@/lib/property-promotion.functions";
import { SHARE_NOT_PUBLIC } from "@/lib/share";
import { buildSocialPostText, SOCIAL_CHAR_LIMITS } from "@/lib/social-post";
import { posterDefaults, posterRenderOptions, posterWithTransaction, type PosterListing } from "@/lib/social-poster-settings";

const ORG = "11111111-1111-4111-8111-111111111111", OTHER_ORG = "99999999-9999-4999-8999-999999999999";
const AGENT = "22222222-2222-4222-8222-222222222222", COLLEAGUE = "33333333-3333-4333-8333-333333333333", ADMIN = "44444444-4444-4444-8444-444444444444";
const PROPERTY = "55555555-5555-4555-8555-555555555555", PHOTO_A = "66666666-6666-4666-8666-666666666661", PHOTO_B = "66666666-6666-4666-8666-666666666662";
const UNIQUE = "77777777-7777-4777-8777-777777777777";
const LINK = "https://www.exemplu.invalid/oferta/apartament-inventat";

type World = { role: "agent" | "agency_admin" | "superadmin" | null; org: string; offerLink: string | null; property: { id: string; organization_id: string; assigned_to: string | null } | null; audit: unknown[] };
let world: World;

const post: PropertyPromotion["post"] = { propertyType: "apartment", transactionKind: "sale", rooms: 3, district: "Cartier Inventat", city: "Oraș Inventat", floor: 2, floorLabel: null, usableSurface: 70, features: ["Balcon"], price: 100000, currency: "EUR", agentName: "Agent Inventat", agentPhone: "0700000001" };
const promotion = (over: Partial<PropertyPromotion> = {}): PropertyPromotion => ({
  agencyName: "Agenția Inventată", post, photos: [{ id: PHOTO_A, storagePath: "a.jpg", url: null, alt: null }, { id: PHOTO_B, storagePath: "b.jpg", url: null, alt: null }],
  catalog: { enabled: false, included: false, reason: null }, offerLink: LINK, ...over,
});
const context = (over: Partial<MetaPostingContext> = {}): MetaPostingContext => ({
  status: "connected", defaultPageId: "pagina-1", pages: [{ pageId: "pagina-1", name: "Pagina Inventată", pictureUrl: null }], lastPost: null,
  instagram: [{ igUserId: "ig-1", username: "cont.inventat", pictureUrl: null }], lastInstagramPost: null, agentPhone: "0700000001", offerLink: LINK, ...over,
});

/** Un client fals cu regula bazei de date: proprietatea altei agenții nu se vede deloc. */
function fakeDb(userId: string) {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    const result = () => {
      if (table === "properties") return { data: world.property && world.property.organization_id === world.org ? { ...world.property, title: "Apartament inventat", district: "Cartier Inventat", city: "Oraș Inventat", rooms: 3, usable_surface: 70, floor: 2, floor_label: null, for_sale: true, for_rent: false, transaction_kind: "sale", sale_price: 100000, rent_price: null, price: 100000, currency: "EUR", sale_currency: "EUR", rent_currency: null } : null, error: null };
      if (table === "property_images") return { data: [{ url: null, storage_path: "a.jpg", position: 0 }, { url: null, storage_path: "b.jpg", position: 1 }], error: null };
      if (table === "organizations") return { data: { logo_path: "sigla.png" }, error: null };
      if (table === "profiles") return { data: { full_name: "Agent Inventat", phone: "0700000001", avatar_url: null }, error: null };
      return { data: null, error: null };
    };
    Object.assign(q, {
      select: () => q, eq: () => q, is: () => q, order: () => q,
      insert: async (row: unknown) => { world.audit.push(row); return { error: null }; },
      maybeSingle: async () => result(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok),
    });
    return q;
  };
  const storage = { from: (bucket: string) => ({ createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://exemplu.invalid/${bucket}/${path}` } }) }) };
  return { supabase: { from, storage } as never, userId };
}
const agent = () => fakeDb(AGENT), colleague = () => fakeDb(COLLEAGUE), admin = () => { world.role = "agency_admin"; return fakeDb(ADMIN); };
const status = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; message?: string }) => `${e.status}: ${e.message}`);
const request = new Request("https://crm.habitoo.ro/api/public/mobile/properties/x/promotion");
const fb = (over: Record<string, unknown> = {}) => ({ id: PROPERTY, pageId: "pagina-1", kind: "photos" as const, message: "Text inventat", photoIds: [PHOTO_A, PHOTO_B], confirmed: true, ...over });
const ig = (over: Record<string, unknown> = {}) => ({ id: PROPERTY, accountId: "ig-1", kind: "ig_photo" as const, text: "Descriere inventată", files: [promoFilePath(ORG, AGENT, UNIQUE, "jpeg")], confirmed: true, ...over });
const google = (over: Partial<Extract<GooglePostingContext, { available: true }>> = {}): GooglePostingContext => ({ available: true, connection: "connected", isAdmin: false, canPost: true, offerLink: LINK, profile: { name: "Agenția Inventată", address: "Strada Inventată 1", hasPhone: false }, post: null, ...over });

beforeEach(() => {
  for (const fn of Object.values(core)) if (typeof fn === "function") fn.mockReset();
  core.tempRows.length = 0;
  core.active.mockResolvedValue(undefined);
  core.aiOn.mockResolvedValue(true);
  core.promotion.mockResolvedValue(promotion());
  core.context.mockResolvedValue(context());
  core.facebook.mockResolvedValue({ ok: true, permalink: "https://exemplu.invalid/postare", pageName: "Pagina Inventată", publishedAt: "2027-01-02T10:00:00.000Z" });
  core.instagram.mockResolvedValue({ ok: true, background: false, username: "cont.inventat", permalink: "https://exemplu.invalid/ig", publishedAt: "2027-01-02T10:00:00.000Z" });
  core.upload.mockImplementation(async (path: string) => ({ data: { signedUrl: `https://exemplu.invalid/incarcare/${path}` }, error: null }));
  core.download.mockResolvedValue({ data: new Blob([new Uint8Array([1, 2, 3])]), error: null });
  core.googleContext.mockResolvedValue(google());
  world = { role: "agent", org: ORG, offerLink: LINK, property: { id: PROPERTY, organization_id: ORG, assigned_to: AGENT }, audit: [] };
});

describe("MB2 ecranul „Promovare”: aceleași texte și limite ca pe site", () => {
  it("textul fiecărei rețele este cel al site-ului, cu limita lui de caractere", async () => {
    const out = Promotion.parse(await promo.mobilePromotion(agent(), PROPERTY, request));
    expect(out.networks.map((n) => [n.id, n.limit, n.text])).toEqual((["facebook", "instagram", "whatsapp"] as const).map((n) => [n, SOCIAL_CHAR_LIMITS[n], buildSocialPostText(n, post)]));
    expect(out.networks.find((n) => n.id === "whatsapp")?.hashtags).toEqual([]);
    expect(out.networks[0]?.overLimit).toBe("Textul depășește limita recomandată pentru Facebook.");
    expect(promoNetworks(post)).toHaveLength(3);
  });
  it("fotografiile sunt cele publicabile, cu adrese semnate; primele cinci sunt alese, cel mult zece", async () => {
    const out = await promo.mobilePromotion(agent(), PROPERTY, request);
    expect(out.photos).toEqual([{ id: PHOTO_A, url: "https://exemplu.invalid/semnat/a.jpg" }, { id: PHOTO_B, url: "https://exemplu.invalid/semnat/b.jpg" }]);
    expect([out.defaultPhotoIds, out.maxPhotos]).toEqual([[PHOTO_A, PHOTO_B], 10]);
  });
  it("„Generează alt text” apare numai cu funcția AI de marketing pornită pentru agenție", async () => {
    expect((await promo.mobilePromotion(agent(), PROPERTY, request)).rewrite).toBe("Generează alt text");
    core.aiOn.mockResolvedValue(false);
    expect((await promo.mobilePromotion(agent(), PROPERTY, request)).rewrite).toBeNull();
  });
  it("posterul primește modelele, formatele și setările implicite ale site-ului și adresa paginii de desen de pe crm.habitoo.ro", async () => {
    const out = await promo.mobilePromotion(agent(), PROPERTY, request);
    expect(out.poster.pageUrl).toBe("https://crm.habitoo.ro/telefon/atelier");
    expect(out.poster.templates.map((t) => t.label)).toEqual(["Clasic", "Split", "Editorial", "Spotlight", "Colaj", "Mozaic"]);
    expect(out.poster.formats.map((f) => `${f.label} ${f.width}×${f.height}`)).toEqual(["Pătrat (Feed) 1080×1080", "Story / Reel 1080×1920", "Landscape 1200×628", "Postare 1080×1350"]);
    expect(out.poster.settings).toEqual(posterDefaults(out.poster.listing));
    expect(out.poster.settings).toMatchObject({ template: "classic", format: "square", labelText: "De vânzare", overtitleText: "Ofertă exclusivă", title: "Apartament inventat", locationText: "Cartier Inventat, Oraș Inventat" });
    expect(out.poster.photos).toEqual(["https://exemplu.invalid/semnat/a.jpg", "https://exemplu.invalid/semnat/b.jpg"]);
    expect(out.poster.options.find((o) => o.key === "bigPhotoOn")).toMatchObject({ disabled: true, help: "Adaugă o poză în Setări → Profil" });
    expect(out.poster.options.find((o) => o.key === "logoOn")).toMatchObject({ disabled: false });
    expect(out.poster.transactions).toEqual([]);
  });
  it("proprietatea altei agenții nu există pentru cel care cere", async () => {
    world.org = OTHER_ORG;
    expect(await status(promo.mobilePromotion(agent(), PROPERTY, request))).toBe(`404: ${MOBILE_PROMO_TEXT.notFound}`);
    expect(await status(promo.mobileFacebookPost(agent(), fb()))).toBe(`404: ${MOBILE_PROMO_TEXT.notFound}`);
    expect(await status(promo.mobileGooglePost(agent(), PROPERTY))).toBe(`404: ${MOBILE_PROMO_TEXT.notFound}`);
    expect(core.facebook).not.toHaveBeenCalled();
  });
});

describe("MB2 drepturi: agentul doar pe proprietățile lui, administratorul pe toate", () => {
  it("agentul responsabil postează; cererea ajunge la nucleul site-ului neschimbată", async () => {
    const out = PromoPosted.parse(await promo.mobileFacebookPost(agent(), fb()));
    expect(out).toEqual({ message: "Postat pe Pagina Inventată.", url: "https://exemplu.invalid/postare" });
    expect(core.facebook).toHaveBeenCalledWith(expect.objectContaining({ userId: AGENT }), { propertyId: PROPERTY, pageId: "pagina-1", kind: "photos", message: "Text inventat", photoIds: [PHOTO_A, PHOTO_B], file: null, musicTrackId: null });
  });
  it("alt agent din agenție este refuzat, cu propoziția site-ului, înainte de orice apel", async () => {
    expect(await status(promo.mobileFacebookPost(colleague(), fb()))).toBe("403: Poți posta doar pentru proprietățile tale.");
    expect(await status(promo.mobileInstagramPost(colleague(), ig()))).toBe("403: Poți posta doar pentru proprietățile tale.");
    expect(await status(promo.mobileStartPromoFile(colleague(), PROPERTY, "png"))).toBe("403: Poți posta doar pentru proprietățile tale.");
    expect([core.facebook.mock.calls.length, core.instagram.mock.calls.length, core.upload.mock.calls.length]).toEqual([0, 0, 0]);
    const view = await promo.mobilePromotion(colleague(), PROPERTY, request);
    expect([view.facebook.reason, view.instagram.reason]).toEqual([MOBILE_PROMO_TEXT.ownOnly, MOBILE_PROMO_TEXT.ownOnly]);
  });
  it("administratorul agenției postează pentru orice proprietate a agenției", async () => {
    expect(await status(promo.mobileFacebookPost(admin(), fb()))).toBe(200);
    expect((await promo.mobilePromotion(admin(), PROPERTY, request)).facebook.reason).toBeNull();
  });
  it("agenția suspendată nu postează și nu cere text de la AI", async () => {
    core.active.mockRejectedValue(Object.assign(new Error("Contul agenției nu are acces."), { status: 403 }));
    expect(await status(promo.mobileFacebookPost(agent(), fb()))).toBe("403: Contul agenției nu are acces.");
    expect(await status(promo.mobilePromoRewrite(agent(), PROPERTY, "facebook"))).toBe("403: Contul agenției nu are acces.");
    expect([core.facebook.mock.calls.length, core.marketing.mock.calls.length]).toEqual([0, 0]);
  });
});

describe("MB2 nimic nu se postează fără confirmarea agentului", () => {
  it("fără `confirmed` serverul refuză postarea pe Facebook, Instagram și Google și ștergerea de pe Google", async () => {
    const refusal = `400: ${MOBILE_PROMO_TEXT.confirmRequired}`;
    expect(await status(promo.mobileFacebookPost(agent(), fb({ confirmed: false })))).toBe(refusal);
    expect(await status(promo.mobileInstagramPost(agent(), ig({ confirmed: false })))).toBe(refusal);
    expect(await status(promo.mobileGooglePublish(agent(), { id: PROPERTY, text: "Text", cta: "learn_more", imageId: PHOTO_A, edit: false, confirmed: false }))).toBe(refusal);
    expect(await status(promo.mobileGoogleDelete(agent(), { id: PROPERTY, confirmed: false }))).toBe(refusal);
    expect([core.facebook, core.instagram, core.googlePublish, core.googleEdit, core.googleDelete, core.download].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("forma cererilor cere `confirmed` la fiecare postare", () => {
    const contract = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { operations: (ContractOp & { input?: { required?: string[] } })[] };
    for (const name of ["postMobilePropertyToFacebook", "postMobilePropertyToInstagram", "postMobilePropertyToGoogle", "deleteMobilePropertyGooglePost"]) {
      expect([name, contract.operations.find((op) => op.name === name)?.input?.required?.includes("confirmed")]).toEqual([name, true]);
    }
  });
  it("ecranul telefonului nu are cerere fără răspunsul agentului, iar butonul doar întreabă", () => {
    const rules = readFileSync("expo/lib/promotion.ts", "utf8");
    for (const name of ["facebookRequest", "instagramRequest", "googleRequest"]) expect(rules).toMatch(new RegExp(`export function ${name}\\([^]*?if \\(!confirmed`));
    const screen = readFileSync("expo/app/property-post.tsx", "utf8");
    expect(screen).toContain('setAsking("post")');
    expect(screen).toContain("Da, publică");
    // Postarea pornește numai din întrebarea afișată.
    expect(screen.match(/onPress=\{[^\n]*\b(?:post|postGoogle|removeGoogle)\}/g)).toEqual(['onPress={asking === "remove" ? removeGoogle : target === "google" ? postGoogle : post}']);
    expect(screen.indexOf("{asking === null ? (")).toBeLessThan(screen.indexOf('onPress={asking === "remove" ? removeGoogle'));
    const promotion = readFileSync("expo/app/property-promotion.tsx", "utf8");
    for (const call of ["postToFacebook", "postToInstagram", "postToGoogle", "deleteGooglePost"]) expect(promotion).not.toContain(call);
  });
});

describe("MB2 oferta care nu este publică", () => {
  beforeEach(() => {
    world.offerLink = null;
    core.promotion.mockResolvedValue(promotion({ offerLink: null }));
    core.context.mockResolvedValue(context({ offerLink: null }));
  });
  it("ecranul arată motivul site-ului și nu dă niciun link", async () => {
    const out = await promo.mobilePromotion(agent(), PROPERTY, request);
    expect([out.notPublic, out.offerLink, out.facebook.reason]).toEqual([SHARE_NOT_PUBLIC, null, SHARE_NOT_PUBLIC]);
    expect(readFileSync("src/components/app/PropertyPromotionTab.tsx", "utf8")).toContain("SHARE_NOT_PUBLIC");
  });
  it("refuzul nucleului ajunge la agent ca propoziție", async () => {
    core.facebook.mockRejectedValue(new Error("Oferta nu este publică."));
    expect(await status(promo.mobileFacebookPost(agent(), fb()))).toBe("400: Oferta nu este publică.");
  });
  it("cardul Google spune „Oferta nu este publică.”", () => {
    expect(googleView(google({ offerLink: null }), { text: "T", photoIds: [PHOTO_A] })?.reason).toBe(GOOGLE_POST_NOT_PUBLIC);
  });
});

describe("MB2 agenția fără pagină conectată", () => {
  it("Facebook: mesajul existent al site-ului, fără pagini de ales", () => {
    const none = facebookView(context({ status: "none", pages: [], defaultPageId: null }), { canPost: true });
    expect([none.pages, none.note, none.defaultPageId]).toEqual([[], "Conectează pagina din Setări → Promovare", null]);
    expect(facebookView(context({ status: "expired", pages: [] }), { canPost: true }).note).toBe("Conexiunea a expirat. Reconectează pagina din Setări → Promovare");
    const web = readFileSync("src/components/app/PropertyPromotionTab.tsx", "utf8");
    expect(web).toContain("Conectează pagina din Setări → Promovare");
    expect(web).toContain("Conexiunea a expirat. Reconectează pagina din Setări → Promovare");
  });
  it("Instagram: mesajul existent al site-ului", () => {
    const view = instagramView(context({ instagram: [] }), { canPost: true }, "Text");
    expect([view.accounts, view.note]).toEqual([[], IG_NO_ACCOUNT_MESSAGE]);
  });
  it("cu pagină conectată: pagina implicită, ultima postare cu ora României și linkul ei", () => {
    const view = facebookView(context({ lastPost: { pageName: "Pagina Inventată", permalink: "https://exemplu.invalid/p", publishedAt: "2027-01-02T10:00:00.000Z" } }), { canPost: true });
    expect([view.defaultPageId, view.note, view.reason]).toEqual(["pagina-1", null, null]);
    expect(view.lastPost).toEqual({ line: "Postat pe Pagina Inventată · 2 ian. 2027, 12:00", url: "https://exemplu.invalid/p" });
    expect(view.kinds.map((k) => k.label)).toEqual(["Poze", "Poster", "Doar link"]);
  });
  it("refuzul Facebook (pagină deconectată) ajunge ca propoziție, fără cod", async () => {
    core.facebook.mockResolvedValue({ ok: false, error: "Reconectează pagina din Setări → Promovare.", kind: "expired" });
    expect(await status(promo.mobileFacebookPost(agent(), fb()))).toBe("400: Reconectează pagina din Setări → Promovare.");
  });
});

describe("MB2 cardul „Google”", () => {
  it("funcția oprită pentru agenție: nu există card, iar postarea este refuzată", async () => {
    core.googleContext.mockResolvedValue({ available: false });
    expect(PromoGoogle.parse(await promo.mobileGooglePost(agent(), PROPERTY))).toEqual({ google: null });
    expect(googleView({ available: false }, { text: "", photoIds: [] })).toBeNull();
    core.googlePublish.mockRejectedValue(new GooglePostFailure("Postările pe Google nu sunt disponibile.", "disabled"));
    expect(await status(promo.mobileGooglePublish(agent(), { id: PROPERTY, text: "Text", cta: "learn_more", imageId: PHOTO_A, edit: false, confirmed: true }))).toBe("403: Postările pe Google nu sunt disponibile.");
  });
  it("telefonul nu arată nimic fără card: un server mai vechi sau o citire eșuată dau tot „fără card”", () => {
    const store = readFileSync("expo/lib/promotion-store.ts", "utf8");
    expect(store).toMatch(/getMobilePropertyGooglePost\(\{ id \}\)\.then\(\s*\(answer\) => answer\.google,\s*\(\) => null,/);
    expect(readFileSync("expo/app/property-promotion.tsx", "utf8")).toContain("{google ? (");
  });
  it("funcția pornită: textul pregătit fără telefon, starea, butoanele site-ului; „Sună acum” doar cu telefon în profil", async () => {
    const out = PromoGoogle.parse(await promo.mobileGooglePost(agent(), PROPERTY)).google;
    expect(out).toMatchObject({ title: "Google", state: "Nepostat încă", posted: false, reason: null, max: 1500, actions: { publish: "Postează pe Google", confirm: "Publică pe Google", remove: null } });
    expect(out?.draft).toMatchObject({ cta: "learn_more", imageId: PHOTO_A });
    expect(out?.draft.text).not.toContain("0700000001");
    expect(out?.ctas.map((c) => c.id)).toEqual(["learn_more"]);
    expect(googleView(google({ profile: { name: "A", address: "B", hasPhone: true } }), { text: "T", photoIds: [PHOTO_A] })?.ctas.map((c) => c.label)).toEqual(["Află mai multe", "Sună acum"]);
  });
  it("alt agent vede motivul site-ului; profilul neconectat trimite la site", () => {
    expect(googleView(google({ canPost: false }), { text: "T", photoIds: [PHOTO_A] })?.reason).toBe(GOOGLE_POST_OWN_ONLY);
    expect(googleView(google({ connection: "none", profile: null, isAdmin: true }), { text: "T", photoIds: [PHOTO_A] })?.reason).toBe("Agenția nu și-a conectat încă profilul. Conectarea se face pe site, din Setări → Promovare.");
    expect(googleView(google({ connection: "none", profile: null }), { text: "T", photoIds: [PHOTO_A] })?.reason).toBe("Agenția nu și-a conectat încă profilul. Doar administratorul poate conecta.");
  });
  it("publicarea, modificarea și ștergerea cheamă nucleul site-ului, cu drepturile celui care cere", async () => {
    core.googlePublish.mockResolvedValue({ ok: true, gone: false, post: null });
    core.googleEdit.mockResolvedValue({ ok: true, gone: false, post: null });
    core.googleDelete.mockResolvedValue({ ok: true, gone: true, post: null });
    const input = { id: PROPERTY, text: "Text inventat", cta: "learn_more" as const, imageId: PHOTO_A, confirmed: true };
    expect(PromoGoogleDone.parse(await promo.mobileGooglePublish(agent(), { ...input, edit: false })).gone).toBe(false);
    expect(core.googlePublish).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: AGENT, role: "agent" }), { text: "Text inventat", cta: "learn_more", imageId: PHOTO_A });
    await promo.mobileGooglePublish(agent(), { ...input, edit: true });
    expect(core.googleEdit).toHaveBeenCalledTimes(1);
    expect((await promo.mobileGoogleDelete(agent(), { id: PROPERTY, confirmed: true })).gone).toBe(true);
    core.googlePublish.mockRejectedValue(new GooglePostFailure("Google nu acceptă numere de telefon în text."));
    expect(await status(promo.mobileGooglePublish(agent(), { ...input, edit: false }))).toBe("400: Google nu acceptă numere de telefon în text.");
  });
});

describe("MB2 posterul și fotografiile pentru postare", () => {
  it("fișierul se încarcă în dosarul agenției, cu utilizatorul în nume, și se șterge singur după o zi", async () => {
    const out = await promo.mobileStartPromoFile(agent(), PROPERTY, "png");
    expect(out.path).toMatch(new RegExp(`^${ORG}/tel-${AGENT}-[0-9a-f-]{36}\\.png$`));
    expect(out.uploadUrl).toContain(out.path);
    expect(core.tempRows).toEqual([{ path: out.path, organization_id: ORG }]);
    expect(promoFileBelongs(out.path, ORG, AGENT)).toBe(true);
  });
  it("un fișier al altui utilizator sau al altei agenții nu poate fi postat", async () => {
    for (const path of [promoFilePath(ORG, COLLEAGUE, UNIQUE, "png"), promoFilePath(OTHER_ORG, AGENT, UNIQUE, "png"), `${ORG}/altceva.png`, `${ORG}/tel-${AGENT}-${UNIQUE}.png/../x`]) {
      expect(await status(promo.mobileFacebookPost(agent(), fb({ kind: "poster", file: path })))).toBe(`403: ${MOBILE_PROMO_TEXT.fileForeign}`);
    }
    expect([core.download.mock.calls.length, core.facebook.mock.calls.length]).toEqual([0, 0]);
  });
  it("posterul fără fișier și fișierul care nu a ajuns sunt refuzate", async () => {
    expect(await status(promo.mobileFacebookPost(agent(), fb({ kind: "poster" })))).toBe(`400: ${MOBILE_PROMO_TEXT.posterFirst}`);
    core.download.mockResolvedValue({ data: null, error: new Error("lipsă") });
    expect(await status(promo.mobileFacebookPost(agent(), fb({ kind: "poster", file: promoFilePath(ORG, AGENT, UNIQUE, "png") })))).toBe(`400: ${MOBILE_PROMO_TEXT.fileMissing}`);
    expect(core.facebook).not.toHaveBeenCalled();
  });
  it("posterul ajunge la nucleu ca fișier PNG; la „Doar link” nu pleacă nicio fotografie", async () => {
    await promo.mobileFacebookPost(agent(), fb({ kind: "poster", file: promoFilePath(ORG, AGENT, UNIQUE, "png") }));
    const sent = core.facebook.mock.calls[0]?.[1] as { file: Blob; photoIds: string[]; kind: string };
    expect([sent.kind, sent.file.type, sent.file.size, sent.photoIds]).toEqual(["poster", "image/png", 3, []]);
    await promo.mobileFacebookPost(agent(), fb({ kind: "link" }));
    expect((core.facebook.mock.calls[1]?.[1] as { photoIds: string[]; file: unknown })).toMatchObject({ photoIds: [], file: null });
  });
  it("Instagram primește imagini JPEG și descrierea site-ului, cu „Detalii: telefonul agentului” o singură dată", async () => {
    const out = await promo.mobileInstagramPost(agent(), ig({ text: "Descriere inventată https://exemplu.invalid/x" }));
    expect(out).toEqual({ message: "Postat pe @cont.inventat.", url: "https://exemplu.invalid/ig" });
    const sent = core.instagram.mock.calls[0]?.[1] as { caption: string; images: Blob[]; kind: string; video: unknown };
    expect([sent.kind, sent.caption, sent.images.map((f) => f.type), sent.video]).toEqual(["ig_photo", "Descriere inventată\n\nDetalii: 0700000001", ["image/jpeg"], null]);
    const view = instagramView(context(), { canPost: true }, "Descriere inventată");
    expect(view.caption).toBe("Descriere inventată\n\nDetalii: 0700000001");
    expect(view.kinds.map((k) => k.id)).toEqual(["ig_poster", "ig_album", "ig_photo", "ig_story"]);
  });
  it("pagina de desen primește numai cereri cunoscute și adrese https; setările greșite rămân cele implicite", () => {
    const listing: PosterListing = { title: "Apartament inventat", location: "Oraș Inventat", rooms: 3, surface: 70, floor: "2", forSale: true, forRent: true, salePrice: 100000, rentPrice: 500, saleCurrency: "EUR", rentCurrency: "EUR", phone: null, agentName: null };
    const ask = parseStudioAsk(JSON.stringify({ id: "a1", type: "poster", listing, settings: { template: "mosaic", format: "uriaș", stampOn: "da", photoIndex: 1, title: "Titlu scris de agent" }, media: { photos: ["https://exemplu.invalid/a.jpg", "javascript:alert(1)", "file:///etc/passwd", "https://exemplu.invalid/b.jpg"], logoUrl: "data:text/html,x", avatarUrl: null }, maxWidth: 99999, background: "red" }));
    expect(ask).toMatchObject({ type: "poster", maxWidth: 1200, background: null, media: { photos: ["https://exemplu.invalid/a.jpg", "https://exemplu.invalid/b.jpg"], logoUrl: null } });
    if (ask?.type !== "poster") throw new Error("cerere greșită");
    expect(ask.settings).toMatchObject({ template: "mosaic", format: "square", stampOn: false, photoIndex: 1, title: "Titlu scris de agent" });
    expect(studioSettings(null, listing)).toEqual(posterDefaults(listing));
    for (const bad of ["", "nu e json", JSON.stringify({ type: "poster" }), JSON.stringify({ id: "a", type: "altceva" }), JSON.stringify({ id: "a", type: "photo-jpeg", url: "http://exemplu.invalid/a.jpg" })]) expect(parseStudioAsk(bad)).toBeNull();
    expect(parseStudioAsk({ id: "a2", type: "photo-jpeg", url: "https://exemplu.invalid/a.jpg", ratio: "9:16" })).toEqual({ id: "a2", type: "photo-jpeg", url: "https://exemplu.invalid/a.jpg", ratio: null });
    expect([studioUrl("https://exemplu.invalid/a.jpg"), studioUrl("http://localhost:8081/a.jpg"), studioUrl("http://exemplu.invalid/a.jpg")]).toEqual(["https://exemplu.invalid/a.jpg", "http://localhost:8081/a.jpg", null]);
  });
  it("desenul pleacă din aceleași setări ca fereastra de pe site", () => {
    const listing: PosterListing = { title: "Apartament inventat", location: "Oraș Inventat", rooms: 1, surface: 34.6, floor: "2", forSale: true, forRent: true, salePrice: 100000, rentPrice: 500, saleCurrency: "EUR", rentCurrency: "EUR", phone: "0700000001", agentName: "Agent Inventat" };
    const base = posterDefaults(listing);
    const media = { photos: ["https://exemplu.invalid/a.jpg", "https://exemplu.invalid/b.jpg"], logoUrl: "https://exemplu.invalid/sigla.png", avatarUrl: null };
    expect(posterRenderOptions({ ...base, photoIndex: 1, agentOn: true, stampOn: true, stamp: "exclusive" }, listing, media)).toMatchObject({
      template: "classic", format: "square", photoUrl: "https://exemplu.invalid/b.jpg", photoUrls: ["https://exemplu.invalid/b.jpg", "https://exemplu.invalid/a.jpg"], logoUrl: "https://exemplu.invalid/sigla.png",
      label: "De vânzare", overtitle: "Ofertă exclusivă", title: "Apartament inventat", location: "Oraș Inventat", oldPrice: null, viewing: null, details: ["1 cameră", "35 mp", "Etaj 2"],
      agent: { name: "Agent Inventat", phone: "0700000001", photoUrl: null }, bigAgentPhotoUrl: null, stamp: "Exclusiv", titleScale: 1,
    });
    const rent = posterWithTransaction(base, listing, "rent");
    expect([rent.labelText, rent.priceText !== base.priceText]).toEqual(["De închiriat", true]);
    expect(posterWithTransaction({ ...base, labelText: "Scris de agent" }, listing, "rent").labelText).toBe("Scris de agent");
    const dialog = readFileSync("src/components/app/SocialPosterDialog.tsx", "utf8");
    for (const shared of ["posterDefaults(props)", "posterRenderOptions(", "posterWithTransaction("]) expect(dialog).toContain(shared);
  });
});

describe("MB2 text nou cu AI și jurnalul distribuirilor", () => {
  it("cererea către AI este cea a site-ului; textul este doar propus", async () => {
    expect(rewriteRequest(PROPERTY, "instagram")).toEqual({ propertyIds: [PROPERTY], channel: "instagram", contentType: "social_post", tone: "professional", length: "short" });
    expect(rewriteRequest(PROPERTY, "whatsapp")).toMatchObject({ channel: "facebook", length: "standard" });
    core.marketing.mockResolvedValue({ status: "ok", run: { results: [{ content: { body: "Text propus", hashtags: ["#unu", "#doi"] }, validationStatus: "valid" }] } });
    expect(await promo.mobilePromoRewrite(agent(), PROPERTY, "facebook")).toEqual({ text: "Text propus\n\n#unu #doi" });
    expect(await promo.mobilePromoRewrite(agent(), PROPERTY, "whatsapp")).toEqual({ text: "Text propus" });
    expect(core.marketing).toHaveBeenCalledWith(AGENT, rewriteRequest(PROPERTY, "facebook"));
  });
  it("refuzul AI (funcție oprită, credite) ajunge ca propoziție; un text nevalid nu este propus", async () => {
    core.marketing.mockResolvedValue({ status: "failed", run: null, message: "Ai folosit toate creditele AI din această lună." });
    expect(await status(promo.mobilePromoRewrite(agent(), PROPERTY, "facebook"))).toBe("400: Ai folosit toate creditele AI din această lună.");
    expect(rewriteOutcome({ status: "ok", run: { results: [{ content: { body: "X" }, validationStatus: "invalid" }] } }, "facebook")).toEqual({ refusal: MOBILE_PROMO_TEXT.aiFailed });
  });
  it("cererea de text trece prin acordul pentru AI, pe server și pe telefon", () => {
    const route = readFileSync("src/routes/api/public/mobile/properties.$id.promotion.ts", "utf8");
    expect(route.indexOf("assertMobileAiConsent")).toBeGreaterThan(0);
    expect(route.indexOf("assertMobileAiConsent")).toBeLessThan(route.indexOf("mobilePromoRewrite"));
    const store = readFileSync("expo/lib/store.tsx", "utf8");
    const body = store.slice(store.indexOf("const rewritePromotionText = useCallback"));
    expect(body.indexOf("requireAiConsent()")).toBeLessThan(body.indexOf("rewriteMobilePromotionText("));
  });
  it("jurnalul primește numai texte dintr-o listă închisă, cu cel care a distribuit", async () => {
    await promo.mobilePromoShared(agent(), PROPERTY, "phone");
    await promo.mobilePromoShared(agent(), PROPERTY, "poster");
    expect(world.audit).toEqual([
      { organization_id: ORG, actor_id: AGENT, action: "Distribuit din telefon", entity: "property", entity_id: PROPERTY },
      { organization_id: ORG, actor_id: AGENT, action: "Poster deschis din Promovare", entity: "property", entity_id: PROPERTY },
    ]);
    expect(Object.keys(PROMO_SHARE_ACTIONS)).toEqual(["phone", "poster", "poster_shared"]);
  });
});

describe("MB2 site-ul neschimbat: funcțiile de server cheamă aceleași nuclee", () => {
  it("fila „Promovare”, Facebook și Instagram de pe site trec prin nucleele folosite și de telefon", () => {
    expect(readFileSync("src/lib/property-promotion.functions.ts", "utf8")).toContain("propertyPromotionFor(");
    const fbFns = readFileSync("src/lib/meta/post.functions.ts", "utf8");
    expect(fbFns).toContain("metaPostingContextFor(");
    expect(fbFns).toContain("publishMetaPostFor(");
    expect(readFileSync("src/lib/meta/instagram.functions.ts", "utf8")).toContain("publishInstagramPostFor(");
    const server = readFileSync("src/lib/mobile-promotion.server.ts", "utf8");
    for (const coreName of ["propertyPromotionFor", "metaPostingContextFor", "publishMetaPostFor", "publishInstagramPostFor", "googlePostingContext", "publishGooglePost", "editGooglePost", "deleteGooglePost", "marketingTurnForUser", "assertMobileOrgActive"]) expect(server).toContain(coreName);
    // Agenția demonstrativă și oferta publică se verifică în nuclee, deci și pentru telefon.
    const fbCore = readFileSync("src/lib/meta/post-handlers.server.ts", "utf8");
    expect(fbCore).toContain("assertReviewDemoAllows");
    expect(fbCore).toContain("Oferta nu este publică.");
    expect(readFileSync("src/lib/meta/instagram-handlers.server.ts", "utf8")).toContain("assertReviewDemoAllows");
  });
});

describe("MB2 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const MB1 = [
    "getMobilePropertyActions", "getMobilePropertyOffer", "prepareMobilePropertyOffer", "sendMobilePropertyOffer", "createMobileCollaboratorLink", "revokeMobileCollaboratorLink", "cloneMobileProperty",
    "getMobilePropertyArchive", "archiveMobileProperty", "unarchiveMobileProperty", "deleteMobileProperty", "getMobilePropertyAgents", "reassignMobileProperty", "listMobilePropertyDocuments",
    "startMobilePropertyDocument", "addMobilePropertyDocument", "openMobilePropertyDocument", "removeMobilePropertyDocument", "getMobilePropertyPortalStats", "getMobileOwnerReports",
    "saveMobileOwnerReportSetting", "generateMobileOwnerReport", "getMobileOwnerReportLinks", "actMobileOwnerReport",
  ];
  const NEW = [
    "getMobilePropertyPromotion", "rewriteMobilePromotionText", "logMobilePromotionShare", "startMobilePromotionFile", "postMobilePropertyToFacebook", "postMobilePropertyToInstagram",
    "getMobilePropertyGooglePost", "postMobilePropertyToGoogle", "deleteMobilePropertyGooglePost",
  ];
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };
  // Versiunea publicată (`6e1a6d19`) și cea salvată după MB1 (`05a14af1`).
  const published = read("6e1a6d19"), afterMb1 = read("05a14af1");

  it("nimic din ce folosesc versiunile instalate nu lipsește și nu s-a schimbat", () => {
    expect(contractBreaks(published, now)).toEqual([]);
    expect(contractBreaks(afterMb1, now)).toEqual([]);
    expect(now.apiVersion).toEqual(published.apiVersion);
  });
  it("operațiile noi sunt exact cele ale MB1 și MB2, toate cu autentificare", () => {
    const old = new Set(published.operations.map((op) => op.name));
    // Comparat cu contractul salvat la MB2 (`42e1ea3e`): operațiile adăugate după el au testele lor.
    expect(read("42e1ea3e").operations.filter((op) => !old.has(op.name)).map((op) => op.name).sort()).toEqual([...MB1, ...NEW].sort());
    for (const name of [...MB1, ...NEW]) expect([name, now.operations.some((op) => op.name === name)]).toEqual([name, true]);
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect([op.name, op.public]).toEqual([op.name, false]);
  });
  it("operațiile existente au primit doar câmpuri noi în răspuns: `promotion` și `studioUrl`", () => {
    const before = new Map(afterMb1.operations.map((op) => [op.name, JSON.stringify([op.input, op.output])]));
    const touched = now.operations.filter((op) => before.has(op.name) && before.get(op.name) !== JSON.stringify([op.input, op.output])).map((op) => op.name);
    // MB3 a adăugat câmpuri opționale la portalurile anunțului, iar DU1 la profil; testele lor verifică separat că sunt numai adăugiri.
    expect(touched.filter((name) => name !== "getMobilePropertyPortals" && name !== "getMobileProfile").sort()).toEqual(["getMobileLinks", "getMobilePropertyActions"]);
  });
  it("compararea chiar prinde o schimbare care ar strica o versiune instalată", () => {
    const op = (over: Partial<ContractOp> = {}): ContractOp => ({ name: "x", method: "GET", path: "/x", public: false, input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }, output: { type: "object", properties: { a: { type: "string" }, k: { type: "string", enum: ["u"] } }, required: ["a"] }, ...over });
    const breaks = (next: ContractOp[]) => contractBreaks({ operations: [op()] }, { operations: next });
    expect(breaks([])).toEqual(["x: a dispărut"]);
    expect(breaks([op({ output: { type: "object", properties: { k: { type: "string", enum: ["u"] } }, required: [] } })])).toEqual(["x.output.a: a dispărut", "x.output.a: nu mai este garantat"]);
    expect(breaks([op({ input: { type: "object", properties: { id: { type: "string" }, nou: { type: "string" } }, required: ["id", "nou"] } })])).toEqual(["x.input.nou: a devenit obligatoriu"]);
    expect(breaks([op({ output: { type: "object", properties: { a: { type: "number" }, k: { type: "string", enum: ["u", "v"] } }, required: ["a"] } })])).toEqual(["x.output.a.type: s-a schimbat", "x.output.k: valoare nouă „v”"]);
    expect(breaks([op({ path: "/y" })])).toEqual(["x: adresa, metoda sau accesul s-au schimbat"]);
    expect(breaks([op({ input: { type: "object", properties: { id: { type: "string" }, nou: { type: "string" } }, required: ["id"] }, output: { type: "object", properties: { a: { type: "string" }, k: { type: "string", enum: ["u"] }, b: { type: "boolean" } }, required: ["a", "b"] } })])).toEqual([]);
  });
  it("versiunea aplicației nu s-a schimbat și nu a fost cerut niciun drept periculos", () => {
    const app = JSON.parse(readFileSync("expo/app.json", "utf8")) as { expo: { version: string; android: { versionCode: number; permissions?: string[] }; plugins: unknown[] } };
    expect([app.expo.version, app.expo.android.versionCode]).toEqual(["2.0.4", 1789278004]);
    expect(app.expo.android.permissions ?? []).toEqual([]);
    const plugins = app.expo.plugins.map((p) => (Array.isArray(p) ? String(p[0]) : String(p)));
    for (const forbidden of ["expo-media-library", "expo-sharing", "react-native-share"]) expect(plugins).not.toContain(forbidden);
  });
});
