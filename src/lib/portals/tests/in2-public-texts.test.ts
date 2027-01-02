/**
 * IN2: niciun portal pe care administratorul îl activează singur nu mai spune că echipa Habitoo aprobă; starea și
 * linkul anunțului sunt promise numai la portalurile care le trimit. Rândurile de mai jos sunt cele publice din
 * „Portaluri API” la 2 ianuarie 2027, cu ce a trimis fiecare înapoi (numai da/nu).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publicPortalDefinition } from "@/lib/public-feed-portals.server";
import { contentModified } from "@/lib/marketing/content-revisions";
import { isActivationNoticePortal } from "../activation-notice";
import { isKeyRequestPortal } from "../imospot-key-request";
import { INTEGRATION_PAGES, buildDynamicIntegrationPage, integrationPageBySlug, portalFeedbackTexts, type IntegrationPage } from "../integration-pages";
import DESCRIPTIONS from "./in1-public-descriptions.json";

const texts = DESCRIPTIONS as Record<string, string>;
const all = (p: IntegrationPage) => [p.description, ...p.intro, p.activationText, ...p.notes, ...p.canDo, ...p.dailyWork, ...p.faq.flatMap((f) => [f.q, f.a])].join(" ");
const APPROVES = /echipa Habitoo (o |le |îl )?aprobă|aprobată de echipa|aprobarea cererii|solicită activarea|cere activarea/;
/** Portalurile fixe la care chiar rămâne un pas al portalului sau al echipei (AP1). */
const TEAM_STEP = new Set(["homezz", "ofera", "mvaimobiliare"]);

describe("IN2 — activarea", () => {
  const direct = INTEGRATION_PAGES.filter((p) => !isKeyRequestPortal(p.portalId) && !isActivationNoticePortal(p.portalId) && !TEAM_STEP.has(p.portalId));
  it.each(direct.map((p) => [p.slug, p] as const))("%s nu spune că echipa Habitoo aprobă", (_slug, p) => {
    expect(all(p)).not.toMatch(APPROVES);
  });
  it.each(["imove", "publi24-romimo", "primulanunt"])("%s: administratorul introduce datele și activează singur", (slug) => {
    const p = integrationPageBySlug(slug)!;
    expect(p.activationText).toContain("activează singur portalul");
    expect(p.activationText).toContain("Nu trebuie să aștepte aprobarea echipei Habitoo.");
    expect(p.activationText).toContain("Setări → Portaluri");
    expect(contentModified(`/integrari/${slug}`)).toBe("2027-01-02");
  });
  it("fiecare spune de unde vin datele de acces", () => {
    expect(integrationPageBySlug("imove")!.activationText).toContain("contul agenției de pe iMove.ro");
    expect(integrationPageBySlug("publi24-romimo")!.activationText).toContain("emailul contului agenției");
    expect(integrationPageBySlug("primulanunt")!.activationText).toContain("„Integrare CRM”");
  });
  it("portalurile cu cerere de cheie își păstrează textul", () => {
    for (const slug of ["imospot", "vdi"]) expect(integrationPageBySlug(slug)!.activationText).toContain("solicită activarea");
  });
});

const row = (slug: string, display_name: string, extra: Record<string, unknown> = {}) => ({
  slug, display_name, key_prefix: "hbxx_", website: `https://${display_name.toLowerCase()}/`, logo_path: null, xml_enabled: false, active: true, show_public: true,
  integration_mode: "api", public_description: texts[slug] ?? null, activation_mode: "approval", activation_config: {}, ...extra,
});
const BOTH = { status: true, link: true };
const SENT: Record<string, { status: boolean; link: boolean }> = {
  "cauta-ro": BOTH, dealalert: BOTH, imox: BOTH, "vind-ro": BOTH, "propri-ro": { status: true, link: false }, "vand-ro": { status: false, link: false },
};
const NAMES: Record<string, string> = { "cauta-ro": "cauta.ro", dealalert: "DealAlert", imox: "imox.ro", "vind-ro": "vind.ro", "propri-ro": "propri.ro", "vand-ro": "vand.ro" };
const page = (slug: string, feedback: { status: boolean; link: boolean } | undefined = SENT[slug]) =>
  buildDynamicIntegrationPage(publicPortalDefinition(row(slug, NAMES[slug]!, slug === "imox" ? { activation_mode: "portal_confirmation" } : {}) as never, feedback));
const LINK = /link/i;
const STATUS = /raportează|starea publicării apare|dacă anunțul a fost publicat, cu|publicat sau respins|respins, cu motivul/;

describe("IN2 — starea și linkul anunțului", () => {
  it("vand.ro: nu trimite nici stare, nici link, deci agenția verifică pe vand.ro", () => {
    const p = page("vand-ro");
    const answer = p.faq.find((f) => f.q === "Cum aflu dacă anunțul a fost publicat?")!.a;
    expect(answer).toBe("vand.ro nu trimite înapoi în Habitoo starea sau linkul anunțului. Verifici pe vand.ro dacă anunțul a apărut.");
    expect(p.canDo).toContain("Verifici pe vand.ro dacă anunțul a apărut: portalul nu trimite înapoi în Habitoo starea sau linkul.");
    expect(p.dailyWork[1]).toBe("După activare, vand.ro preia anunțurile și actualizările lor. Dacă anunțul a apărut verifici pe vand.ro.");
    expect(all(p)).not.toMatch(STATUS);
    expect(all(p).replace(/starea sau linkul/g, "")).not.toMatch(LINK);
  });
  it("propri.ro: starea da, linkul nu", () => {
    const p = page("propri-ro");
    expect(p.faq.find((f) => f.q === "Cum aflu dacă anunțul a fost publicat?")!.a).toBe("propri.ro trimite înapoi starea: publicat sau respins, cu motivul. O vezi în Habitoo. Linkul anunțului nu îl trimite, așa că anunțul îl cauți pe propri.ro.");
    expect(all(p)).not.toMatch(/cu linkul/);
    expect(p.dailyWork[1]).toContain("starea trimisă de portal apare în Habitoo");
  });
  it.each(["cauta-ro", "dealalert", "imox", "vind-ro"])("%s trimite starea și linkul: textele rămân cele de până acum", (slug) => {
    const p = page(slug);
    expect(p.faq.find((f) => f.q === "Cum aflu dacă anunțul a fost publicat?")!.a).toBe(`${NAMES[slug]} raportează înapoi starea: publicat, cu linkul anunțului, sau respins, cu motivul. Le vezi în Habitoo.`);
    expect(p.canDo).toContain("Vezi în Habitoo dacă anunțul a fost publicat, cu linkul lui, sau respins, cu motivul.");
  });
  it("fără citirea răspunsurilor nu se promite nimic", () => {
    const p = buildDynamicIntegrationPage(publicPortalDefinition(row("cauta-ro", "cauta.ro") as never));
    expect(p.canDo.join(" ")).not.toMatch(STATUS);
    expect(portalFeedbackTexts("x.ro")).toEqual(portalFeedbackTexts("x.ro", { status: false, link: false }));
  });
  it("regula este generală: orice portal fără răspunsuri primește textul fără promisiuni, și în descrierea generată", () => {
    const def = publicPortalDefinition(row("nou-ro", "nou.ro", { public_description: null }) as never, { status: false, link: false });
    const p = buildDynamicIntegrationPage(def);
    expect(p.description).toBe("Integrare Habitoo CRM cu nou.ro: portalul preia anunțurile agențiilor care îl activează și primește actualizările lor.");
    expect(p.intro[1]).toBe("nou.ro nu trimite înapoi în Habitoo starea sau linkul anunțului. Dacă anunțul a apărut verifici pe nou.ro. Când retragi anunțul din Habitoo, acesta este scos de pe nou.ro.");
    const sent = buildDynamicIntegrationPage({ ...def, feedback: BOTH });
    expect(sent.description).toBe("Integrare Habitoo CRM cu nou.ro: portalul preia anunțurile agențiilor care îl activează, primește actualizările și raportează starea publicării.");
  });
  it("descrierile proprii nu promit mai mult decât trimite portalul", () => {
    expect(texts["vand-ro"]).not.toMatch(/link|starea/);
    expect(texts["propri-ro"]).not.toMatch(/link/);
  });
  it("citirea publică întoarce numai da/nu pe portal și nu schimbă nimic", () => {
    const sql = readFileSync("drizzle/migrations/0510_in2_public_partner_portal_feedback.sql", "utf8");
    expect(sql).toMatch(/RETURNS TABLE \(slug text, reports_status boolean, reports_link boolean\)/);
    expect(sql).toMatch(/environment = 'live'/);
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|ALTER|DROP)\b/);
    const loader = readFileSync("src/lib/public-feed-portals.server.ts", "utf8");
    expect(loader).toContain('db.rpc("public_partner_portal_feedback")');
  });
});
