// MB1 — acțiunile din fișa proprietății în aplicația de telefon: drepturi, fiecare acțiune, confirmarea la ștergere și
// contractul operațiilor (numai adăugiri). Doar date inventate; nicio trimitere reală (funcțiile site-ului sunt simulate).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  active: vi.fn(async () => undefined),
  offerDraft: vi.fn(), offerPreview: vi.fn(), offerSend: vi.fn(),
  collabDraft: vi.fn(), collabLink: vi.fn(), collabRevoke: vi.fn(), collabPreview: vi.fn(), collabSend: vi.fn(),
  duplicate: vi.fn(), archiveState: vi.fn(), archive: vi.fn(), unarchive: vi.fn(), remove: vi.fn(), reassign: vi.fn(), stats: vi.fn(),
  panel: vi.fn(), saveSetting: vi.fn(), generate: vi.fn(), links: vi.fn(), sendNow: vi.fn(), skip: vi.fn(), markWhatsapp: vi.fn(),
}));
vi.mock("@/lib/mobile-api.server", () => ({
  assertMobileOrgActive: core.active,
  userMessage: (problem: unknown, fallback: string) => {
    if (problem instanceof Error && "status" in problem) throw problem;
    return problem instanceof Error && problem.message ? problem.message : fallback;
  },
}));
vi.mock("@/lib/offer-client.server", () => ({ offerClientDraftCore: core.offerDraft, previewOfferClientCore: core.offerPreview, sendOfferClientCore: core.offerSend }));
vi.mock("@/lib/neutral-offer.server", () => ({
  collaboratorOfferDraftCore: core.collabDraft, createCollaboratorOfferLinkCore: core.collabLink, revokeCollaboratorOfferLinkCore: core.collabRevoke,
  previewCollaboratorOfferCore: core.collabPreview, sendCollaboratorOfferCore: core.collabSend,
}));
vi.mock("@/lib/property-duplicate.server", () => ({ duplicatePropertyCore: core.duplicate }));
vi.mock("@/lib/property-archive.server", () => ({ propertyArchiveStateCore: core.archiveState, archivePropertyCore: core.archive, unarchivePropertyCore: core.unarchive }));
vi.mock("@/lib/property-delete.server", () => ({ deletePropertyForUser: core.remove }));
vi.mock("@/lib/property-agent.server", () => ({ reassignPropertiesForUser: core.reassign }));
vi.mock("@/lib/partner-api/property-statistics.server", () => ({ propertyPortalStatisticsCore: core.stats }));
vi.mock("@/lib/owner-reports/owner-reports.server", () => ({
  ownerReportPanelCore: core.panel, saveOwnerReportSettingsCore: core.saveSetting, generateOwnerReportNowCore: core.generate, ownerReportLinksCore: core.links,
  sendOwnerReportNowCore: core.sendNow, skipOwnerReportCore: core.skip, markOwnerReportSentWhatsappCore: core.markWhatsapp,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { ArchiveState, OfferDraft, OfferSend, OwnerReports, PortalStats, PropertyActions, PropertyAgents, PropertyDocuments } from "@/lib/api-schemas/mobile-property-actions";
import {
  docPathBelongs, documentSize, mobileDocPath, mobileOfferChannels, MOBILE_DOCS_BUCKET, MOBILE_DOCUMENT_TEXT, MOBILE_OFFER_TEXT, MOBILE_OWNER_REPORT_TEXT, MOBILE_PROPERTY_TEXT,
  MOBILE_STATS_TEXT, offerDoneNotice, propertyActionRights, reassignOutcome, searchOfferRecipients, toMobileOwnerReport,
} from "@/lib/mobile-property-actions";
import * as actions from "@/lib/mobile-property-actions.server";
import { DELETE_PROPERTY_TEXT } from "@/lib/property-delete-rules";
import { DOCS_BUCKET, docPath } from "@/lib/storage";

const ORG = "11111111-1111-4111-8111-111111111111", OTHER_ORG = "99999999-9999-4999-8999-999999999999";
const AGENT = "22222222-2222-4222-8222-222222222222", COLLEAGUE = "33333333-3333-4333-8333-333333333333", ADMIN = "44444444-4444-4444-8444-444444444444";
const PROPERTY = "55555555-5555-4555-8555-555555555555", DOC = "66666666-6666-4666-8666-666666666666", KEY = "77777777-7777-4777-8777-777777777777";

type World = { role: "agent" | "admin" | "superadmin"; org: string; property: Record<string, unknown> | null; docs: Record<string, unknown>[]; members: Record<string, unknown>[]; stored: string[]; removed: string[]; inserted: unknown[]; deleted: number };
let world: World;
const baseProperty = () => ({ id: PROPERTY, organization_id: ORG, title: "Apartament inventat", reference: "HB-0001", status: "active", publish_status: "published", deleted_at: null, assigned_to: AGENT });

/** Un client fals, cu regula bazei de date: proprietatea altei agenții nu se vede deloc. */
function fakeDb(userId: string) {
  const from = (table: string) => {
    const q: any = { filters: {} as Record<string, unknown>, op: "select" };
    const result = () => {
      if (table === "properties") return { data: world.property && world.property["organization_id"] === world.org ? world.property : null, error: null };
      if (table === "profiles") return q.single ? { data: { full_name: "Agent Inventat" }, error: null } : { data: world.members, error: null };
      if (table === "documents") {
        if (q.op === "insert") return { data: null, error: null };
        if (q.op === "delete") return { data: world.deleted ? [{ id: DOC }] : [], error: null };
        if (q.head) return { count: world.docs.length, error: null };
        const rows = world.docs.filter((d) => (q.filters["id"] ? d["id"] === q.filters["id"] : true) && (q.filters["storage_path"] ? d["storage_path"] === q.filters["storage_path"] : true));
        return q.single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
      }
      return { data: null, error: null };
    };
    Object.assign(q, {
      select: (_c?: string, o?: { head?: boolean }) => { if (o?.head) q.head = true; return q; },
      insert: (row: unknown) => { q.op = "insert"; world.inserted.push(row); return q; },
      delete: () => { q.op = "delete"; return q; },
      eq: (k: string, v: unknown) => { q.filters[k] = v; return q; },
      is: () => q, order: () => q,
      maybeSingle: async () => { q.single = true; return result(); },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok),
    });
    return q;
  };
  const storage = {
    from: (bucket: string) => ({
      createSignedUploadUrl: async (path: string) => ({ data: { signedUrl: `https://exemplu.invalid/${bucket}/${path}?token=t` }, error: null }),
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://exemplu.invalid/${bucket}/${path}?semnat=1` } }),
      list: async (_dir: string, o: { search: string }) => ({ data: world.stored.includes(o.search) ? [{ name: o.search, metadata: { size: 2048, mimetype: "image/jpeg" } }] : [] }),
      remove: async (paths: string[]) => { world.removed.push(...paths); return { error: null }; },
    }),
  };
  const rpc = async (name: string) => ({ data: name === "is_superadmin" ? world.role === "superadmin" : name === "is_org_admin" ? world.role === "admin" : null, error: null });
  return { supabase: { from, storage, rpc } as never, userId };
}
const agent = () => fakeDb(AGENT), admin = () => { world.role = "admin"; return fakeDb(ADMIN); };
const status = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; message?: string }) => `${e.status}: ${e.message}`);

beforeEach(() => {
  for (const fn of Object.values(core)) fn.mockReset();
  core.active.mockResolvedValue(undefined);
  core.panel.mockResolvedValue({ allowed: true, hasOwner: true, ownerHasEmail: true, canAutoSend: false, enabled: true, autoSend: false, reports: [] });
  world = { role: "agent", org: ORG, property: baseProperty(), docs: [], members: [], stored: [], removed: [], inserted: [], deleted: 1 };
});

describe("MB1 drepturile din fișă", () => {
  it("agentul responsabil clonează, arhivează și șterge anunțul lui, dar nu schimbă agentul", () => {
    expect(propertyActionRights({ userId: AGENT, isAdmin: false, isSuperadmin: false }, baseProperty())).toEqual({ clone: true, remove: true, archive: true, archived: false, changeAgent: false });
  });
  it("alt agent din agenție nu clonează, nu arhivează, nu șterge și nu schimbă agentul", () => {
    expect(propertyActionRights({ userId: COLLEAGUE, isAdmin: false, isSuperadmin: false }, baseProperty())).toEqual({ clone: false, remove: false, archive: false, archived: false, changeAgent: false });
  });
  it("administratorul agenției și superadministratorul le pot face pe toate", () => {
    for (const who of [{ userId: ADMIN, isAdmin: true, isSuperadmin: false }, { userId: ADMIN, isAdmin: true, isSuperadmin: true }]) {
      expect(propertyActionRights(who, { ...baseProperty(), status: "archived" })).toEqual({ clone: true, remove: true, archive: true, archived: true, changeAgent: true });
    }
  });
  it("prezentarea acțiunilor: motivele ofertei, drepturile, agentul, documentele și raportul", async () => {
    world.docs = [{ id: DOC }, { id: "alt" }];
    const out = PropertyActions.parse(await actions.mobilePropertyActions(agent(), PROPERTY));
    expect(out).toMatchObject({ offer: { reason: null }, collaborator: { reason: null }, clone: true, archive: { can: true, archived: false }, agent: { name: "Agent Inventat", canChange: false }, documents: 2, ownerReport: true });
    expect(out.remove).toEqual({ can: true, question: "Ștergi anunțul?", text: DELETE_PROPERTY_TEXT, confirm: "Șterge anunțul" });
    world.property = { ...baseProperty(), status: "draft", publish_status: null };
    const draft = await actions.mobilePropertyActions(agent(), PROPERTY);
    expect(draft.offer.reason).toBe("Proprietatea nu e activă, linkul nu se deschide");
    expect(draft.collaborator.reason).toBe("Proprietatea nu e activă, linkul nu se deschide");
  });
  it("proprietatea altei agenții nu există pentru cel care cere: nicio acțiune nu pornește", async () => {
    world.property = { ...baseProperty(), organization_id: OTHER_ORG };
    const ctx = agent();
    const tries = [
      actions.mobilePropertyActions(ctx, PROPERTY), actions.mobileArchiveState(ctx, PROPERTY), actions.mobileArchiveProperty(ctx, PROPERTY, true), actions.mobileDeleteProperty(ctx, PROPERTY, true),
      actions.mobilePropertyAgents(ctx, PROPERTY), actions.mobileReassignProperty(ctx, PROPERTY, COLLEAGUE), actions.mobilePropertyDocuments(ctx, PROPERTY), actions.mobileStartDocument(ctx, PROPERTY, "act.jpg"),
      actions.mobilePortalStats(ctx, PROPERTY), actions.mobileOwnerReports(ctx, PROPERTY),
    ];
    for (const attempt of tries) expect(await status(attempt)).toBe("404: Proprietatea nu a fost găsită.");
    for (const fn of [core.archiveState, core.archive, core.remove, core.reassign, core.stats]) expect(fn).not.toHaveBeenCalled();
  });
  it("agenția suspendată nu poate scrie din telefon", async () => {
    const refusal = Object.assign(new Error("Contul agenției nu are acces."), { status: 403 });
    core.active.mockRejectedValue(refusal);
    const ctx = agent();
    for (const attempt of [actions.mobileCloneProperty(ctx, PROPERTY), actions.mobileDeleteProperty(ctx, PROPERTY, true), actions.mobileArchiveProperty(ctx, PROPERTY, true), actions.mobileOfferSend(ctx, send("client")), actions.mobileStartDocument(ctx, PROPERTY, "a.jpg")]) {
      expect(await status(attempt)).toBe("403: Contul agenției nu are acces.");
    }
    for (const fn of [core.duplicate, core.remove, core.archive, core.offerSend]) expect(fn).not.toHaveBeenCalled();
  });
});

const send = (kind: "client" | "collaborator", over: Record<string, unknown> = {}) =>
  OfferSend.parse({ id: PROPERTY, kind, channel: "whatsapp", recipient: " 0700 000 001 ", message: "Mesaj inventat https://exemplu.invalid/o", sendKey: KEY, ...over });

describe("MB1 trimite oferta", () => {
  const draft = {
    property: { id: PROPERTY, title: "Apartament inventat", public_link: "https://exemplu.invalid/o", price: 85000, currency: "EUR", city: "Orașul Fictiv", district: null, rooms: 2, surface: 54, land_surface: null, property_type: "apartment", transaction_kind: "sale" },
    agentName: "Agent Inventat", agencyName: "Agenția Inventată", reason: null, message: "Mesaj pregătit https://exemplu.invalid/o", link: "https://exemplu.invalid/o",
    recipients: [
      { key: "c1", name: "Ștefan Inventat", phone: "0700000001", email: "stefan@exemplu.invalid", contactId: "c1", leadId: null },
      { key: "l1", name: "Maria Inventată", phone: null, email: null, contactId: null, leadId: "l1" },
    ],
  };
  it("motivul pentru care nu se poate trimite ajunge pe telefon, ca pe site", async () => {
    core.offerDraft.mockResolvedValue({ ...draft, reason: "Oferta nu este disponibilă public, linkul nu se deschide", message: "", link: "" });
    const out = OfferDraft.parse(await actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "client" }));
    expect(out.reason).toBe("Oferta nu este disponibilă public, linkul nu se deschide");
    expect(out.link).toBeNull();
  });
  it("căutarea întoarce numai destinatarii potriviți, fără diacritice, iar fără căutare niciunul", async () => {
    core.offerDraft.mockResolvedValue(draft);
    expect((await actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "client" })).recipients).toEqual([]);
    const out = OfferDraft.parse(await actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "client", q: "stefan" }));
    expect(out.recipients.map((r) => [r.key, r.detail])).toEqual([["c1", "Contact"]]);
    expect(out.recipients[0]?.message).toContain("https://exemplu.invalid/o");
    expect(out.channels.map((c) => c.id)).toEqual(["whatsapp", "email", "sms", "copy"]);
    expect(out.handoff).toBe(MOBILE_OFFER_TEXT.handoff);
    expect(core.offerDraft).toHaveBeenCalledWith(expect.objectContaining({ userId: AGENT }), { propertyId: PROPERTY });
  });
  it("lista de căutare are o limită", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ name: `Client ${i}` }));
    expect(searchOfferRecipients(many, "client", (r) => [r.name])).toHaveLength(20);
  });
  it("verificarea dinaintea WhatsApp cheamă previzualizarea site-ului, fără confirmare", async () => {
    core.offerPreview.mockResolvedValue({ message: "Mesaj cu semnătură", link: "https://exemplu.invalid/o", url: "https://wa.me/40700000001?text=x", recipient: "40700000001", channel: "whatsapp" });
    expect(await actions.mobileOfferPrepare(agent(), send("client", { contactId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }))).toEqual({ message: "Mesaj cu semnătură", link: "https://exemplu.invalid/o", phone: "40700000001", url: "https://wa.me/40700000001?text=x" });
    expect(core.offerPreview.mock.calls[0]?.[1]).toEqual({ propertyId: PROPERTY, contactId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", leadId: null, channel: "whatsapp", recipient: "0700 000 001", message: "Mesaj inventat https://exemplu.invalid/o", sendKey: KEY, confirmed: false });
    expect(core.offerSend).not.toHaveBeenCalled();
  });
  it("înregistrarea trimiterii cheamă funcția site-ului cu confirmarea agentului; textul este cel de pe site", async () => {
    core.offerSend.mockResolvedValue({ activityId: "a1", notice: null });
    expect(await actions.mobileOfferSend(agent(), send("client"))).toEqual({ done: true, message: "Activitatea „Ofertă trimisă” a fost salvată." });
    expect(core.offerSend.mock.calls[0]?.[1]).toMatchObject({ propertyId: PROPERTY, channel: "whatsapp", sendKey: KEY, confirmed: true });
    expect(await actions.mobileOfferSend(agent(), send("client", { channel: "email", recipient: "client@exemplu.invalid" }))).toEqual({ done: true, message: "Oferta a fost trimisă." });
    core.offerSend.mockResolvedValue({ activityId: "a1", notice: "E-mailul pleacă în cel mult o oră." });
    expect((await actions.mobileOfferSend(agent(), send("client", { channel: "email", recipient: "client@exemplu.invalid" }))).message).toBe("E-mailul pleacă în cel mult o oră.");
  });
  it("refuzul funcției de pe site ajunge ca propoziție, nu ca eroare tehnică", async () => {
    core.offerSend.mockRejectedValue(new Error("Mesajul trebuie să conțină linkul ofertei."));
    expect(await status(actions.mobileOfferSend(agent(), send("client")))).toBe("400: Mesajul trebuie să conțină linkul ofertei.");
  });
});

describe("MB1 trimite unui colaborator", () => {
  const property = { id: PROPERTY, organization_id: ORG, title: "Apartament inventat", status: "active", deleted_at: null, price: 85000, currency: "EUR", city: "Orașul Fictiv", district: null, collab_commission_percent: 2 };
  const CODE = "a".repeat(48);
  it("fără link cere generarea lui; cu link pregătește mesajul și destinatarii căutați", async () => {
    core.collabDraft.mockResolvedValue({ property, recipients: [], code: null, link: null, missingOriginals: 2 });
    const empty = OfferDraft.parse(await actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "collaborator" }));
    expect(empty).toMatchObject({ needsLink: true, code: null, message: "", note: "2 fotografii nu au original fără watermark disponibil și nu apar în oferta neutră." });
    expect(empty.channels.map((c) => c.id)).toEqual(["whatsapp", "sms", "copy"]);
    core.collabDraft.mockResolvedValue({ property, recipients: [{ user_id: COLLEAGUE, full_name: "Partener Inventat", agency_name: "Altă Agenție Inventată", phone: "0700000003", email: null }], code: CODE, link: `https://exemplu.invalid/o/${CODE}`, missingOriginals: 0 });
    const ready = OfferDraft.parse(await actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "collaborator", q: "partener" }));
    expect(ready.needsLink).toBe(false);
    expect(ready.message).toContain(`https://exemplu.invalid/o/${CODE}`);
    expect(ready.message).toContain("Comision de colaborare: 2%");
    expect(ready.recipients).toEqual([expect.objectContaining({ key: COLLEAGUE, agentId: COLLEAGUE, detail: "Altă Agenție Inventată" })]);
    expect(ready.recipients[0]?.message).toContain("Bună, Partener Inventat!");
  });
  it("motivul („proprietatea nu e activă”) vine ca refuz de la funcția site-ului", async () => {
    core.collabDraft.mockRejectedValue(new Error("Proprietatea nu e activă, linkul nu se deschide"));
    expect(await status(actions.mobileOfferDraft(agent(), { id: PROPERTY, kind: "collaborator" }))).toBe("400: Proprietatea nu e activă, linkul nu se deschide");
  });
  it("generarea și dezactivarea linkului cheamă funcțiile site-ului", async () => {
    core.collabLink.mockResolvedValue({ code: CODE, link: "https://exemplu.invalid/o/x", message: "Mesaj" });
    expect(await actions.mobileCollaboratorLink(agent(), PROPERTY)).toEqual({ code: CODE, link: "https://exemplu.invalid/o/x", message: "Mesaj" });
    core.collabRevoke.mockResolvedValue({ ok: true });
    expect(await actions.mobileCollaboratorLinkRevoke(agent(), PROPERTY, CODE)).toEqual({ done: true, message: "Codul a fost dezactivat." });
    expect(core.collabRevoke.mock.calls[0]?.[1]).toEqual({ propertyId: PROPERTY, code: CODE });
  });
  it("trimiterea trece codul, colaboratorul ales și confirmarea; fără cod este refuzată înainte de orice", async () => {
    core.collabSend.mockResolvedValue({ activityId: "a2" });
    expect(await actions.mobileOfferSend(agent(), send("collaborator", { code: CODE, agentId: COLLEAGUE, recipientName: "Partener Inventat — Altă Agenție Inventată" }))).toEqual({ done: true, message: "Activitatea „Ofertă trimisă colaboratorului” a fost salvată." });
    expect(core.collabSend.mock.calls[0]?.[1]).toMatchObject({ propertyId: PROPERTY, code: CODE, recipientAgentId: COLLEAGUE, recipientName: "Partener Inventat — Altă Agenție Inventată", confirmed: true });
    expect(await status(actions.mobileOfferSend(agent(), send("collaborator")))).toBe("400: Oferta nu mai este disponibilă.");
    expect(core.collabSend).toHaveBeenCalledTimes(1);
  });
});

describe("MB1 clonează, arhivează, dezarhivează, șterge", () => {
  it("clonarea cheamă funcția site-ului și întoarce anunțul nou", async () => {
    core.duplicate.mockResolvedValue({ id: "nou", reference: "HB-0002", imagesCopied: 3, documentsCopied: 1 });
    expect(await actions.mobileCloneProperty(agent(), PROPERTY)).toEqual({ id: "nou", reference: "HB-0002", message: "Anunț clonat: HB-0002" });
    expect(core.duplicate).toHaveBeenCalledWith(expect.objectContaining({ userId: AGENT }), { propertyId: PROPERTY });
  });
  it("starea arhivării: portalurile se retrag singure, Colaborarea blochează", async () => {
    core.archiveState.mockResolvedValue({ propertyId: PROPERTY, reference: "HB-0001", title: "Apartament inventat", status: "active", archived: false, canArchive: true, blockers: [{ kind: "portal", id: "p", name: "Portal Inventat", status: "published", publicUrl: null }] });
    const free = ArchiveState.parse(await actions.mobileArchiveState(agent(), PROPERTY));
    expect(free).toMatchObject({ canArchive: true, blocked: null, title: "Apartament inventat · HB-0001" });
    expect(free.note).toContain("se retrage automat de pe: Portal Inventat.");
    expect(free.note).toContain(MOBILE_PROPERTY_TEXT.archiveNote);
    core.archiveState.mockResolvedValue({ propertyId: PROPERTY, reference: null, title: "Apartament inventat", status: "active", archived: false, canArchive: false, blockers: [{ kind: "collaboration", id: "habitoo_collaboration", name: "Colaborare Habitoo", status: "published", publicUrl: null }] });
    const blocked = await actions.mobileArchiveState(agent(), PROPERTY);
    expect(blocked.blocked).toBe(MOBILE_PROPERTY_TEXT.archiveBlocked);
    expect(blocked.blockers).toEqual([{ id: "habitoo_collaboration", name: "Colaborare Habitoo", status: "Activ", blocks: true }]);
  });
  it("arhivarea și dezarhivarea cheamă funcțiile site-ului, cu textele lui", async () => {
    core.archive.mockResolvedValue({ ok: true, archived: true, reference: "HB-0001", status: "archived" });
    expect(await actions.mobileArchiveProperty(agent(), PROPERTY, true)).toEqual({ status: "archived", message: "Proprietatea a fost arhivată. Datele rămân intacte." });
    core.unarchive.mockResolvedValue({ ok: true, archived: false, reference: "HB-0001", status: "active" });
    expect(await actions.mobileArchiveProperty(agent(), PROPERTY, false)).toEqual({ status: "active", message: "Proprietatea a fost readusă în circulație." });
    core.archive.mockRejectedValue(new Error("Poți arhiva doar proprietățile care îți sunt asignate."));
    expect(await status(actions.mobileArchiveProperty(fakeDb(COLLEAGUE), PROPERTY, true))).toBe("400: Poți arhiva doar proprietățile care îți sunt asignate.");
  });
  it("ștergerea fără confirmare este refuzată pe server și nu șterge nimic", async () => {
    expect(await status(actions.mobileDeleteProperty(agent(), PROPERTY, false))).toBe("400: Confirmă ștergerea anunțului.");
    expect(core.remove).not.toHaveBeenCalled();
    expect(core.active).not.toHaveBeenCalled();
  });
  it("ștergerea confirmată cheamă funcția site-ului și spune câte retrageri au intrat în coadă", async () => {
    core.remove.mockResolvedValue({ ok: true, organizationId: ORG, queued: 2, manual: 1 });
    expect(await actions.mobileDeleteProperty(agent(), PROPERTY, true)).toEqual({ done: true, message: "Anunțul a fost șters.", withdrawals: 3 });
    expect(core.remove).toHaveBeenCalledWith(expect.objectContaining({ userId: AGENT }), PROPERTY);
    core.remove.mockRejectedValue(new Error("Nu poți șterge acest anunț."));
    expect(await status(actions.mobileDeleteProperty(fakeDb(COLLEAGUE), PROPERTY, true))).toBe("400: Nu poți șterge acest anunț.");
  });
  it("avertizarea despre portaluri este textul de pe site", () => {
    expect(MOBILE_PROPERTY_TEXT.deleteText).toBe(DELETE_PROPERTY_TEXT);
    expect(DELETE_PROPERTY_TEXT).toContain("retras de pe toate portalurile");
    expect(readFileSync("src/components/app/DeletePropertyDialog.tsx", "utf8")).toContain('title="Ștergi anunțul?"');
  });
});

describe("MB1 agentul responsabil", () => {
  it("agentul fără drept nu primește lista colegilor", async () => {
    expect(await status(actions.mobilePropertyAgents(agent(), PROPERTY))).toBe("403: Doar administratorul agenției poate schimba agentul responsabil.");
  });
  it("administratorul vede colegii activi, fără agentul de acum", async () => {
    world.members = [{ id: AGENT, full_name: "Agent Inventat" }, { id: COLLEAGUE, full_name: "Coleg Inventat" }, { id: ADMIN, full_name: null }];
    const out = PropertyAgents.parse(await actions.mobilePropertyAgents(admin(), PROPERTY));
    expect(out.current).toEqual({ id: AGENT, name: "Agent Inventat" });
    expect(out.agents).toEqual([{ id: COLLEAGUE, name: "Coleg Inventat" }, { id: ADMIN, name: "—" }]);
    expect(out.confirm).toBe("Confirmă mutarea");
  });
  it("mutarea cheamă funcția site-ului; blocajul și avertismentele ajung pe telefon", async () => {
    core.reassign.mockResolvedValue({ moved: 1, skipped: 0, blocked: [], phoneWarning: "Noul agent nu are telefon.", syncWarning: null });
    expect(await actions.mobileReassignProperty(admin(), PROPERTY, COLLEAGUE)).toEqual({ done: true, message: "Agentul responsabil a fost schimbat.", warnings: ["Noul agent nu are telefon."] });
    expect(core.reassign).toHaveBeenCalledWith(expect.objectContaining({ userId: ADMIN }), { propertyIds: [PROPERTY], toUserId: COLLEAGUE });
    expect(reassignOutcome({ moved: 0, skipped: 1, blocked: [] })).toEqual({ done: true, message: "Anunțul avea deja acest agent.", warnings: [] });
    expect(reassignOutcome({ moved: 0, skipped: 0, blocked: [{ message: "Noul agent nu mai are locuri pe Portal Inventat." }] })).toMatchObject({ done: false, message: "Noul agent nu mai are locuri pe Portal Inventat." });
    core.reassign.mockRejectedValue(new Error("Doar administratorul agenției poate muta anunțuri."));
    expect(await status(actions.mobileReassignProperty(agent(), PROPERTY, COLLEAGUE))).toBe("400: Doar administratorul agenției poate muta anunțuri.");
  });
});

describe("MB1 documentele proprietății", () => {
  it("aceeași cale și același loc ca pe site", () => {
    expect(MOBILE_DOCS_BUCKET).toBe(DOCS_BUCKET);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
    expect(mobileDocPath(ORG, PROPERTY, "Act Proprietate Nr 1.JPG", now)).toBe(docPath(ORG, "property", PROPERTY, "Act Proprietate Nr 1.JPG"));
    vi.restoreAllMocks();
    expect(docPathBelongs(`${ORG}/property/${PROPERTY}/1-act.jpg`, ORG, PROPERTY)).toBe(true);
    for (const bad of [`${OTHER_ORG}/property/${PROPERTY}/1-act.jpg`, `${ORG}/property/${PROPERTY}/../x.jpg`, `${ORG}/contact/${PROPERTY}/1.jpg`, `${ORG}/property/${PROPERTY}/a/b.jpg`]) expect(docPathBelongs(bad, ORG, PROPERTY)).toBe(false);
    expect([documentSize(null), documentSize(512), documentSize(2048), documentSize(3 * 1024 * 1024)]).toEqual(["—", "512 B", "2.0 KB", "3.0 MB"]);
  });
  it("lista, cu mărimea și data ca pe site", async () => {
    world.docs = [{ id: DOC, name: "act.jpg", size_bytes: 2048, created_at: "2026-12-18T13:30:00Z", storage_path: "x" }];
    const out = PropertyDocuments.parse(await actions.mobilePropertyDocuments(agent(), PROPERTY));
    expect(out.documents[0]).toMatchObject({ id: DOC, name: "act.jpg" });
    expect(out.documents[0]?.detail).toMatch(/^2\.0 KB · /);
    expect(out).toMatchObject({ emptyTitle: "Niciun document", emptyNote: "Încarcă contracte, acte sau alte fișiere." });
  });
  it("adăugarea: adresă de încărcare în dosarul proprietății, apoi rândul scris numai dacă fișierul a ajuns", async () => {
    const start = await actions.mobileStartDocument(agent(), PROPERTY, "Document-2027-01-02-1530.jpg");
    expect(start.path.startsWith(`${ORG}/property/${PROPERTY}/`)).toBe(true);
    expect(await status(actions.mobileAddDocument(agent(), { id: PROPERTY, path: start.path, name: "Document.jpg" }))).toBe(`400: ${MOBILE_DOCUMENT_TEXT.notArrived}`);
    expect(world.inserted).toEqual([]);
    world.stored = [start.path.slice(start.path.lastIndexOf("/") + 1)];
    await actions.mobileAddDocument(agent(), { id: PROPERTY, path: start.path, name: "Document.jpg" });
    expect(world.inserted).toEqual([{ organization_id: ORG, entity_type: "property", entity_id: PROPERTY, name: "Document.jpg", storage_path: start.path, mime_type: "image/jpeg", size_bytes: 2048, created_by: AGENT }]);
    expect(await status(actions.mobileAddDocument(agent(), { id: PROPERTY, path: `${OTHER_ORG}/property/${PROPERTY}/1-x.jpg`, name: "x" }))).toBe("400: Documentul nu aparține acestei proprietăți.");
  });
  it("deschiderea dă o adresă temporară; ștergerea scoate fișierul și rândul; fără drept este refuzată", async () => {
    world.docs = [{ id: DOC, name: "act.jpg", size_bytes: 1, created_at: "2026-12-18T13:30:00Z", storage_path: `${ORG}/property/${PROPERTY}/1-act.jpg` }];
    expect(await actions.mobileOpenDocument(agent(), PROPERTY, DOC)).toEqual({ url: `https://exemplu.invalid/crm-documents/${ORG}/property/${PROPERTY}/1-act.jpg?semnat=1`, name: "act.jpg" });
    await actions.mobileRemoveDocument(agent(), PROPERTY, DOC);
    expect(world.removed).toEqual([`${ORG}/property/${PROPERTY}/1-act.jpg`]);
    world.deleted = 0;
    expect(await status(actions.mobileRemoveDocument(fakeDb(COLLEAGUE), PROPERTY, DOC))).toBe(`403: ${MOBILE_DOCUMENT_TEXT.noRight}`);
    expect(await status(actions.mobileOpenDocument(agent(), PROPERTY, "alt-document"))).toBe(`404: ${MOBILE_DOCUMENT_TEXT.gone}`);
  });
});

describe("MB1 statistici și raportul pentru proprietar", () => {
  it("statisticile vin din citirea site-ului, cu aceleași denumiri", async () => {
    core.stats.mockResolvedValue([{ portal: "p", name: "Portal Inventat", views: 120, contacts: 4, favorites: 7, days: [] }]);
    const out = PortalStats.parse(await actions.mobilePortalStats(agent(), PROPERTY));
    expect(out).toEqual({ period: "Ultimele 30 de zile", empty: "Nicio statistică momentan.", portals: [{ id: "p", name: "Portal Inventat", figures: [{ label: "Vizualizări", value: 120 }, { label: "Contacte", value: 4 }, { label: "Favorite", value: 7 }] }] });
    core.stats.mockRejectedValue(new Error("Statisticile portalurilor nu au putut fi citite."));
    expect(await status(actions.mobilePortalStats(agent(), PROPERTY))).toBe("400: Statisticile portalurilor nu au putut fi citite.");
  });
  it("istoricul rapoartelor: doar ciorna cu PDF poate fi trimisă", async () => {
    const row = { id: "r1", week_start: "2026-12-01", week_end: "2026-12-31", status: "draft" as const, is_ai: false, auto_send: false, sent_at: null, sent_via: null, send_error: "Proprietarul nu are email.", short_text: "Text scurt", has_pdf: true };
    core.panel.mockResolvedValue({ allowed: true, hasOwner: true, ownerHasEmail: false, canAutoSend: false, enabled: false, autoSend: false, reports: [row, { ...row, id: "r0", status: "sent", sent_at: "2026-12-03T09:12:00Z", sent_via: "whatsapp", send_error: null }] });
    const out = OwnerReports.parse(await actions.mobileOwnerReports(agent(), PROPERTY));
    expect(out).toMatchObject({ allowed: true, enabled: false, title: "Raport lunar pentru proprietar", note: MOBILE_OWNER_REPORT_TEXT.withOwner, generate: "Generează raport · luna încheiată" });
    expect(out.reports[0]).toMatchObject({ statusLabel: "Ciornă", canSend: true, problem: "Proprietarul nu are email.", detail: "text standard (fără AI)", preview: "Text scurt" });
    expect(out.reports[1]).toMatchObject({ statusLabel: "Trimis", canSend: false, problem: null });
    expect(out.reports[1]?.detail).toMatch(/pe WhatsApp$/);
    expect(toMobileOwnerReport({ ...row, has_pdf: false }, (d) => d).canSend).toBe(false);
    core.panel.mockResolvedValue({ allowed: false, hasOwner: false, ownerHasEmail: false, canAutoSend: false, enabled: false, autoSend: false, reports: [] });
    expect((await actions.mobileOwnerReports(agent(), PROPERTY)).note).toBe(MOBILE_OWNER_REPORT_TEXT.notAllowed);
  });
  it("setarea, generarea și acțiunile cheamă funcțiile site-ului; refuzul lor ajunge ca mesaj", async () => {
    core.saveSetting.mockResolvedValue({ ok: false, message: "Adaugă mai întâi proprietarul." });
    expect(await actions.mobileSaveOwnerReportSetting(agent(), PROPERTY, true)).toEqual({ done: false, message: "Adaugă mai întâi proprietarul." });
    expect(core.saveSetting.mock.calls[0]?.[1]).toEqual({ propertyId: PROPERTY, enabled: true, autoSend: false });
    core.generate.mockResolvedValue({ ok: true, message: "Raportul PDF este gata pentru revizuire." });
    expect(await actions.mobileGenerateOwnerReport(agent(), PROPERTY)).toEqual({ done: true, message: "Raportul PDF este gata pentru revizuire." });
    core.sendNow.mockResolvedValue({ ok: true }); core.skip.mockResolvedValue({ ok: true }); core.markWhatsapp.mockResolvedValue({ ok: false, message: "Raportul nu mai este o ciornă." });
    expect(await actions.mobileOwnerReportAction(agent(), "r1", "email")).toEqual({ done: true, message: "Trimiterea a fost înregistrată în istoricul proprietarului." });
    expect(await actions.mobileOwnerReportAction(agent(), "r1", "skip")).toEqual({ done: true, message: "Raportul nu se trimite." });
    expect(await actions.mobileOwnerReportAction(agent(), "r1", "whatsapp")).toEqual({ done: false, message: "Raportul nu mai este o ciornă." });
    core.links.mockResolvedValue({ ok: true, pdfUrl: "https://exemplu.invalid/r.pdf", text: "Text", phone: "0700000009" });
    expect(await actions.mobileOwnerReportLinks(agent(), "r1")).toEqual({ pdfUrl: "https://exemplu.invalid/r.pdf", text: "Text", phone: "0700000009" });
    core.links.mockResolvedValue({ ok: false, message: "PDF-ul nu este disponibil." });
    expect(await status(actions.mobileOwnerReportLinks(agent(), "r1"))).toBe("400: PDF-ul nu este disponibil.");
  });
});

describe("MB1 textele sunt cele de pe site", () => {
  const has = (file: string, ...texts: string[]) => { const source = readFileSync(file, "utf8").replace(/\s+/g, " "); for (const text of texts) expect([file, text, source.includes(text)]).toEqual([file, text, true]); };
  it("oferta, arhivarea, agentul, documentele, statisticile și raportul", () => {
    has("src/components/app/SendOfferDialog.tsx", MOBILE_OFFER_TEXT.sentEmail, MOBILE_OFFER_TEXT.savedClient, MOBILE_OFFER_TEXT.handoff, MOBILE_OFFER_TEXT.failed, MOBILE_OFFER_TEXT.loadFailed);
    has("src/components/app/SendCollaboratorOfferDialog.tsx", MOBILE_OFFER_TEXT.savedCollaborator, MOBILE_OFFER_TEXT.revoked, "fotografii nu au original fără watermark disponibil și nu apar în oferta neutră.");
    has("src/components/app/ArchivePropertyDialog.tsx", MOBILE_PROPERTY_TEXT.archived, MOBILE_PROPERTY_TEXT.archiveNote, MOBILE_PROPERTY_TEXT.archiveBlocked, "Selectat pentru publicare");
    has("src/routes/_authenticated/app.properties.$id.tsx", MOBILE_PROPERTY_TEXT.unarchived);
    has("src/components/app/properties/ClonePropertyMenuItem.tsx", "Anunț clonat: ");
    has("src/components/app/ReassignPropertiesDialog.tsx", MOBILE_PROPERTY_TEXT.agentLabel, MOBILE_PROPERTY_TEXT.agentNote, MOBILE_PROPERTY_TEXT.agentConfirm);
    has("src/components/app/DocumentsPanel.tsx", MOBILE_DOCUMENT_TEXT.emptyTitle, MOBILE_DOCUMENT_TEXT.emptyNote, MOBILE_DOCUMENT_TEXT.removed, MOBILE_DOCUMENT_TEXT.deleteQuestion, "va fi șters definitiv. Această acțiune nu poate fi anulată.", MOBILE_DOCUMENT_TEXT.linkFailed);
    has("src/components/app/PropertyPortalStatistics.tsx", MOBILE_STATS_TEXT.period, MOBILE_STATS_TEXT.empty, MOBILE_STATS_TEXT.failed, ...MOBILE_STATS_TEXT.labels);
    has("src/components/app/owner-reports/OwnerReportsPanel.tsx", MOBILE_OWNER_REPORT_TEXT.title, MOBILE_OWNER_REPORT_TEXT.withOwner, MOBILE_OWNER_REPORT_TEXT.withoutOwner, MOBILE_OWNER_REPORT_TEXT.notAllowed, MOBILE_OWNER_REPORT_TEXT.generate, MOBILE_OWNER_REPORT_TEXT.empty, MOBILE_OWNER_REPORT_TEXT.standard, MOBILE_OWNER_REPORT_TEXT.skipped, MOBILE_OWNER_REPORT_TEXT.recorded);
  });
  it("canalele sunt cele ale ferestrei de pe site; colaboratorul nu are e-mail", () => {
    expect(mobileOfferChannels("client")).toEqual([{ id: "whatsapp", label: "WhatsApp" }, { id: "email", label: "Email" }, { id: "sms", label: "SMS" }, { id: "copy", label: "Distribuie linkul" }]);
    expect(mobileOfferChannels("collaborator").map((c) => c.id)).toEqual(["whatsapp", "sms", "copy"]);
    expect(offerDoneNotice("collaborator", "copy")).toBe(MOBILE_OFFER_TEXT.savedCollaborator);
  });
  it("funcțiile site-ului cheamă aceeași logică pe care o cheamă telefonul", () => {
    const pairs: [string, string[]][] = [
      ["src/lib/offer-client.functions.ts", ["offerClientDraftCore", "previewOfferClientCore", "sendOfferClientCore"]],
      ["src/lib/neutral-offer.functions.ts", ["collaboratorOfferDraftCore", "createCollaboratorOfferLinkCore", "revokeCollaboratorOfferLinkCore", "previewCollaboratorOfferCore", "sendCollaboratorOfferCore"]],
      ["src/lib/property-duplicate.functions.ts", ["duplicatePropertyCore"]],
      ["src/lib/property-archive.functions.ts", ["propertyArchiveStateCore", "archivePropertyCore", "unarchivePropertyCore"]],
      ["src/lib/property-delete.functions.ts", ["deletePropertyForUser"]],
      ["src/lib/property-agent.functions.ts", ["buildReassignPorts"]],
      ["src/lib/partner-api/feedback.functions.ts", ["propertyPortalStatisticsCore"]],
      ["src/lib/owner-reports/owner-reports.functions.ts", ["ownerReportPanelCore", "saveOwnerReportSettingsCore", "generateOwnerReportNowCore", "ownerReportLinksCore", "sendOwnerReportNowCore", "skipOwnerReportCore", "markOwnerReportSentWhatsappCore"]],
    ];
    const phone = readFileSync("src/lib/mobile-property-actions.server.ts", "utf8");
    for (const [file, names] of pairs) {
      const site = readFileSync(file, "utf8");
      for (const name of names) expect([file, name, site.includes(name)]).toEqual([file, name, true]);
    }
    for (const name of pairs.flatMap(([, names]) => names).filter((n) => n !== "buildReassignPorts")) expect([name, phone.includes(name)]).toEqual([name, true]);
    expect(phone).toContain("reassignPropertiesForUser");
    // Telefonul nu scrie singur în tabelele acestor acțiuni: o face numai logica site-ului.
    expect(phone).not.toMatch(/from\("(properties|portal_publications|portal_listings|offer_client_deliveries|collaborator_offer_deliveries|owner_reports|audit_logs)"\)\s*\.\s*(update|insert|delete|upsert)/);
    expect(phone).not.toContain("supabaseAdmin");
  });
});

describe("MB1 contractul operațiilor pentru telefon: numai adăugiri", () => {
  type Op = { name: string; method: string; path: string; input?: unknown; output?: unknown; public?: boolean };
  const NEW = [
    "getMobilePropertyActions", "getMobilePropertyOffer", "prepareMobilePropertyOffer", "sendMobilePropertyOffer", "createMobileCollaboratorLink", "revokeMobileCollaboratorLink", "cloneMobileProperty",
    "getMobilePropertyArchive", "archiveMobileProperty", "unarchiveMobileProperty", "deleteMobileProperty", "getMobilePropertyAgents", "reassignMobileProperty", "listMobilePropertyDocuments",
    "startMobilePropertyDocument", "addMobilePropertyDocument", "openMobilePropertyDocument", "removeMobilePropertyDocument", "getMobilePropertyPortalStats", "getMobileOwnerReports",
    "saveMobileOwnerReportSetting", "generateMobileOwnerReport", "getMobileOwnerReportLinks", "actMobileOwnerReport",
  ];
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: Op[] };
  // Versiunea publicată: `6dda6f2f`. Dacă istoricul nu o mai are, se compară cu ultima versiune salvată.
  const before = JSON.parse(execSync("git show 6dda6f2f:expo/lib/api-contract.json 2>/dev/null || git show HEAD:expo/lib/api-contract.json", { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: Op[] };
  const shape = (op: Op) => ({ method: op.method, path: op.path, input: op.input, output: op.output, public: op.public });

  it("nicio operație a versiunii publicate nu lipsește și nu s-a schimbat", () => {
    const current = new Map(now.operations.map((op) => [op.name, op]));
    const changed = before.operations.filter((op) => !current.has(op.name) || JSON.stringify(shape(current.get(op.name)!)) !== JSON.stringify(shape(op))).map((op) => op.name);
    expect(changed).toEqual([]);
    expect(now.apiVersion).toEqual(before.apiVersion);
  });
  it("operațiile noi sunt exact cele ale acestei lucrări, toate cu autentificare", () => {
    const old = new Set(before.operations.map((op) => op.name));
    expect(now.operations.filter((op) => !old.has(op.name)).map((op) => op.name).sort()).toEqual([...NEW].sort());
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect([op.name, op.public]).toEqual([op.name, false]);
  });
  it("versiunea aplicației nu s-a schimbat", () => {
    const app = JSON.parse(readFileSync("expo/app.json", "utf8")) as { expo: { version: string; android: { versionCode: number } } };
    expect([app.expo.version, app.expo.android.versionCode]).toEqual(["2.0.4", 1789278004]);
  });
});
