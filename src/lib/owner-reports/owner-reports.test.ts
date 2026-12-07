import { describe, expect, it, vi } from "vitest";
import { buildReportData, canAutoSend, previousWeek, reportLines, validateNarrative, templateNarrative, type RawReportInput } from "./report";
import { generateOwnerReport, ownerEmailBody, ownerEmailSubject, sendOwnerReport, type GenerateDeps, type SendDeps } from "./run.server";
import { propertyName } from "@/lib/property-naming";
import { publicOfferLink } from "@/lib/marketing/offer-link";
import { estimatePrice, type PriceComparable, type PriceSubject } from "./price";

vi.mock("@/lib/ai/credits/credits", () => ({ AiCreditsExhaustedError: class extends Error {} }));

const week = { start: "2026-11-02", end: "2026-11-08" };
const UUID = "614b08b7-704f-4b90-8787-8b670118bcbe";
const LINK = "https://www.habitoo.ro/oferta/apartament-2-camere-militari-bucuresti-hb-1528";
const offer = { id: UUID, public_slug: "apartament-2-camere-militari-bucuresti-hb-1528", publish_status: "published", status: "active", deleted_at: null, archived_at: null, property_type: "apartment", rooms: 2, surface: 57, land_surface: null, city: "București", district: "Militari" };
function raw(over: Partial<RawReportInput> = {}): RawReportInput {
  return {
    week, property: { title: "Apartament 2 camere Militari", reference: "HB1", price: 80000, currency: "EUR", city: "București" },
    siteVisits: [], portalStats: [], publishedPortals: ["imobiliare"],
    leads: [{ source: "imobiliare" }, { source: "imobiliare" }, { source: "website" }],
    inboundMessages: 4,
    viewings: [{ status: "done", description: "Ion Popescu a zis că e luminos" }, { status: "planned", description: null }],
    acp: null, agent: { name: "Agent Test", phone: null, email: "a@x.ro" }, agency: { name: "Agenția Test", accent: null }, ...over,
  };
}
const loaded = (r = raw()) => ({ raw: r, forbiddenNames: ["Ion Popescu"], feedbackNotes: ["Ion Popescu a zis că e luminos"], ownerContactId: "c1", agentId: "u1", logo: null });

function genDeps(over: Partial<GenerateDeps> = {}) {
  const claimed = new Set<string>();
  const finalize = vi.fn(async () => {});
  const notify = vi.fn(async () => {});
  const deps: GenerateDeps = {
    claim: async (t, w) => { const k = `${t.property_id}:${w.start}`; if (claimed.has(k)) return null; claimed.add(k); return "r1"; },
    loadRaw: async () => loaded(),
    isFeatureEnabled: async () => true,
    creditsBlocked: async () => null,
    withCredits: async (_a, run) => run(),
    provider: { generate: vi.fn(async () => ({ text: JSON.stringify(templateNarrative(buildReportData(raw()))) })) } as never,
    renderPdf: async () => new Uint8Array([1]), savePdf: async () => "p.pdf", finalize, release: async () => {}, notify, ...over,
  };
  return { deps, finalize, notify };
}
const target = { property_id: "p1", organization_id: "o1", auto_send: false };

describe("raport proprietar", () => {
  it("3 lead-uri și 2 vizionări, fără nume de clienți", async () => {
    const d = buildReportData(raw());
    expect(d.leads.total).toBe(3);
    expect(d.viewings).toMatchObject({ done: 1, planned: 1 });
    const { deps, finalize } = genDeps();
    expect(await generateOwnerReport(deps, target, week)).toBe("created");
    const patch = (finalize.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(JSON.stringify(patch)).not.toMatch(/Popescu/);
    expect(patch.is_ai).toBe(true);
  });
  it("fără vizualizări: rândul lipsește", () => {
    const lines = reportLines(buildReportData(raw()));
    expect(lines.find((l) => l.label === "Vizualizări")).toBeUndefined();
  });
  it("cifră inventată sau nume → text AI respins", () => {
    const d = buildReportData(raw());
    expect(validateNarrative({ intro: "Au fost 57 vizualizări.", conclusion: "x", recommendation: "y" }, d, [])).toBe(false);
    expect(validateNarrative({ intro: "Ion a venit.", conclusion: "x", recommendation: "y" }, d, ["Ion Popescu"])).toBe(false);
  });
  it("Trimite automat cere email și consimțământ activ", () => {
    expect(canAutoSend({ email: null, gdpr_consent: true, gdpr_withdrawn_at: null })).toBe(false);
    expect(canAutoSend({ email: "o@x.ro", gdpr_consent: false, gdpr_withdrawn_at: null })).toBe(false);
    expect(canAutoSend({ email: "o@x.ro", gdpr_consent: true, gdpr_withdrawn_at: "2026-01-01" })).toBe(false);
    expect(canAutoSend({ email: "o@x.ro", gdpr_consent: true, gdpr_withdrawn_at: null })).toBe(true);
  });
  it("generarea creează ciornă și nu trimite email", async () => {
    const { deps, finalize, notify } = genDeps();
    await generateOwnerReport(deps, target, week);
    const patch = (finalize.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(patch.status).toBeUndefined();
    expect(patch.sent_via).toBeUndefined();
    expect(notify).toHaveBeenCalledOnce();
  });
  it("trimiterea are loc o singură dată pe ciornă", async () => {
    let locked = false;
    const sendEmail = vi.fn(async () => ({ ok: true }));
    const deps: SendDeps = {
      lockDraft: async () => { if (locked) return null; locked = true; return { id: "r1", organization_id: "o1", property_id: "p1", owner_contact_id: "c1", agent_id: "u1", pdf_path: "p.pdf", data: buildReportData(raw()), narrative: { intro: "a", conclusion: "b", recommendation: "c" } }; },
      unlock: async () => {}, loadRecipients: async () => ({ ownerEmail: "o@x.ro", ownerFirstName: "Ana", agentEmail: "a@x.ro" }),
      loadOffer: async () => ({ subject: "garsoniera dumneavoastră din Militari", link: LINK }),
      loadPdf: async () => new Uint8Array([1]), sendEmail, markSent: async () => {}, logActivity: vi.fn(async () => {}),
    };
    expect((await sendOwnerReport(deps, "r1", { userId: "u1", via: "email" })).ok).toBe(true);
    expect((await sendOwnerReport(deps, "r1", { userId: "u1", via: "email" })).ok).toBe(false);
    expect(sendEmail).toHaveBeenCalledOnce();
    expect(sendEmail.mock.calls[0]).toBeDefined();
    const mail = (sendEmail.mock.calls[0] as unknown as [{ subject: string; text: string }])[0];
    expect(mail.subject).toBe("Actualizare despre garsoniera dumneavoastră din Militari");
    expect(mail.text).toContain(`Anunțul poate fi văzut aici: ${LINK}`);
  });
  it("email: ton natural, denumire corectă, aceleași cifre, link doar pentru anunț public", () => {
    const d = buildReportData(raw({ siteVisits: [{ source: "site", views: 1234 }], portalStats: [{ portal: "imobiliare", views: 56 }] }));
    const n = templateNarrative(d);
    const name = (p: Record<string, unknown>) => propertyName(p as never, "definite", "din", true);
    const link = publicOfferLink(offer);
    const mail = ownerEmailBody(d, n, "Dan", { subject: name(offer), link });
    const paras = mail.text.split("\n\n");
    expect(paras[0]).toBe("Bună ziua, Dan,");
    expect(paras[1]).toBe("Vă trimitem o scurtă actualizare despre apartamentul dumneavoastră cu 2 camere din Militari, pentru perioada 02.11.2026 – 08.11.2026:");
    // Cifrele sunt exact rândurile calculate ale raportului.
    expect(paras[2]).toBe(reportLines(d).map((l) => `• ${l.label}: ${l.value}`).join("\n"));
    expect(paras[2]).toContain("Vizualizări: 1.290");
    expect(paras[2]).toContain("Solicitări noi: 3");
    expect(mail.text).toContain(n.conclusion);
    expect(mail.text).toContain(n.recommendation);
    expect(mail.text).not.toContain("Raport pentru Apartament 2 camere Militari");
    expect(mail.text).toContain(`Anunțul poate fi văzut aici: ${LINK}`);
    expect(mail.text).not.toContain(UUID);
    expect(mail.text).toContain("Vă stăm la dispoziție pentru orice întrebare.");
    expect(mail.text.endsWith("Agent Test\nAgenția Test")).toBe(true);
    expect(mail.html).toContain(`<p>Anunțul poate fi văzut aici: ${LINK}</p>`);
    expect(ownerEmailSubject({ subject: name(offer) })).toBe("Actualizare despre apartamentul dumneavoastră cu 2 camere din Militari");

    // Garsonieră, casă, teren: denumite ca la un agent, niciodată „1 cameră”.
    const studio = ownerEmailBody(d, n, null, { subject: name({ ...offer, rooms: 1 }) }).text;
    expect(studio).toContain("despre garsoniera dumneavoastră din Militari,");
    expect(studio).not.toMatch(/\b(?:o|1|una)\s+camer/i);
    expect(studio.startsWith("Bună ziua,\n\n")).toBe(true);
    expect(ownerEmailSubject({ subject: name({ ...offer, property_type: "house", rooms: 4 }) })).toBe("Actualizare despre casa dumneavoastră din Militari");
    expect(ownerEmailSubject({ subject: name({ ...offer, property_type: "land", rooms: null, land_surface: 500 }) })).toMatch(/^Actualizare despre terenul dumneavoastră de 500 mp/);

    // Anunț nepublic sau fără slug: niciun link.
    for (const off of [{ publish_status: "draft" }, { public_slug: null }, { public_slug: UUID }, { status: "sold" }]) {
      const hidden = ownerEmailBody(d, n, "Dan", { subject: name(offer), link: publicOfferLink({ ...offer, ...off }) }).text;
      expect(hidden).not.toMatch(/https?:|\/oferta\//);
    }
    expect(ownerEmailBody(d, n, "Dan").text).toContain("despre proprietatea dumneavoastră,");
    expect(ownerEmailSubject()).toBe("Actualizare despre proprietatea dumneavoastră");
  });
  it("email: fără „Habitoo” în corp, cu aceleași prețuri comparabile; introducerea AI se păstrează", () => {
    const subject: PriceSubject = { id: "p", type: "apartment", transaction: "sale", city: "București", area: 60, rooms: 2, currency: "EUR" };
    const rows: PriceComparable[] = [80000, 90000, 100000, 110000, 120000].map((price, i) => ({ ...subject, id: `c${i}`, price, title: `Apartament ${i}`, source: i === 0 ? "Habitoo" : "Habitoo · ofertele accesibile ale agenției", url: i === 1 ? "https://www.habitoo.ro/oferta/apartament-1" : null }));
    const d = buildReportData(raw({ estimate: estimatePrice(subject, rows) }));
    const lines = reportLines(d).map((l) => `${l.label}: ${l.value}`).join("\n");
    expect(lines).toMatch(/Habitoo/);
    const mail = ownerEmailBody(d, { ...templateNarrative(d), intro: "Interesul a rămas constant." }, "Dan", { subject: "apartamentul dumneavoastră", link: LINK });
    const body = mail.text.slice(0, mail.text.lastIndexOf("\n\n"));
    expect(body.replace(/https:\/\/www\.habitoo\.ro\/\S+/g, "")).not.toMatch(/habitoo/i);
    expect(body).toContain("ofertele agenției");
    expect(body).toContain("https://www.habitoo.ro/oferta/apartament-1");
    expect(body).toContain("Interesul a rămas constant.");
    // Toate cifrele din rândurile raportului se regăsesc neschimbate.
    for (const num of lines.match(/\d[\d.]*/g) ?? []) expect(body).toContain(num);
  });
  it("fără credite → șablon ne-AI și agent anunțat", async () => {
    const { deps, finalize, notify } = genDeps({ creditsBlocked: async () => "Ai folosit creditele AI" });
    await generateOwnerReport(deps, target, week);
    const patch = (finalize.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(patch.is_ai).toBe(false);
    expect((deps.provider?.generate as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    expect(JSON.stringify(notify.mock.calls[0])).toMatch(/Fără text AI/);
  });
  it("nu se dublează în aceeași săptămână", async () => {
    const { deps } = genDeps();
    expect(await generateOwnerReport(deps, target, week)).toBe("created");
    expect(await generateOwnerReport(deps, target, week)).toBe("duplicate");
  });
  it("săptămâna anterioară luni–duminică, ora României", () => {
    expect(previousWeek(new Date("2026-11-09T06:00:00Z"))).toEqual(week);
    expect(previousWeek(new Date("2026-11-08T22:30:00Z"))).toEqual(week);
  });
});
