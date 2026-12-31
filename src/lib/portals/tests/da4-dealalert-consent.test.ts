import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PORTALS } from "@/lib/portals/registry";
import { DEALALERT_PORTAL_ID, PORTAL_ACTIVATION_CONSENT, portalActivationConsent } from "@/lib/portals/activation-consent";
import { buildDynamicIntegrationPage } from "@/lib/portals/integration-pages";
import { dynamicPortalDefinition } from "@/lib/dynamic-feed-portals";

const CONSENT = "Prin activare, ești de acord ca anunțurile bifate să apară pe DealAlert: site, aplicații, WhatsApp și conectorul pentru ChatGPT și Claude, cu pozele și datele de contact ale agenției și ale agentului.";
const OLD = "Fiecare anunț va apărea cu numele și datele de contact ale agenției tale.";
const NEW = "Anunțurile vor apărea pe site-ul și în aplicațiile DealAlert, în asistentul DealAlert de pe WhatsApp și în conectorul DealAlert pentru ChatGPT și Claude, cu pozele, numele și datele de contact ale agenției și ale agentului.";
const before = `DealAlert se pregătește să preia anunțurile. Integrarea este în teste.\n\nDupă lansare, vei introduce proprietatea o singură dată în Habitoo. ${OLD}\n\nDealAlert afișează apartamente.`;
const MIGRATION = readFileSync("drizzle/migrations/0478_da4_dealalert_public_description.sql", "utf8");

describe("DA4 — textul de dinaintea activării DealAlert", () => {
  it("apare la dealalert, cu textul exact, și dispare după activare", () => {
    expect(portalActivationConsent(DEALALERT_PORTAL_ID)).toBe(CONSENT);
    expect(portalActivationConsent(DEALALERT_PORTAL_ID, true)).toBeNull();
  });

  it("nu apare la niciun alt portal", () => {
    expect(Object.keys(PORTAL_ACTIVATION_CONSENT)).toEqual(["dealalert"]);
    for (const p of PORTALS) if (p.id !== "dealalert") expect(portalActivationConsent(p.id), p.id).toBeNull();
    for (const id of ["propertybook-ro", "toString", "constructor", ""]) expect(portalActivationConsent(id)).toBeNull();
  });

  it("pagina de activare îl primește prin textul de portal existent, înaintea butonului", () => {
    const setup = readFileSync("src/lib/agency-portal-setup.functions.ts", "utf8");
    expect(setup).toContain("instructions: portalActivationConsent(definition.id, row?.activated === true)");
    const page = readFileSync("src/components/app/AgencyPortalSetupPage.tsx", "utf8");
    expect(page.indexOf("data-portal-instructions")).toBeGreaterThan(0);
    expect(page.indexOf("data-portal-instructions")).toBeLessThan(page.indexOf("Activează portalul"));
  });
});

describe("DA4 — descrierea publică DealAlert", () => {
  async function run(rows: [string, string][]) {
    const db = new PGlite();
    try {
      await db.exec("create table public.dynamic_feed_portals(slug text primary key, public_description text);");
      for (const [slug, text] of rows) await db.query("insert into public.dynamic_feed_portals values($1,$2)", [slug, text]);
      await db.exec(MIGRATION);
      await db.exec(MIGRATION);
      const r = await db.query<{ slug: string; public_description: string }>("select * from public.dynamic_feed_portals order by slug");
      return Object.fromEntries(r.rows.map((x) => [x.slug, x.public_description]));
    } finally { await db.close(); }
  }

  it("înlocuiește numai propoziția veche, numai la dealalert, și păstrează restul", async () => {
    const out = await run([["dealalert", before], ["alt-portal", before]]);
    expect(out["dealalert"]).toBe(before.replace(OLD, NEW));
    expect(out["dealalert"]).toContain("Integrarea este în teste.");
    expect(out["dealalert"]).not.toContain(OLD);
    expect(out["alt-portal"]).toBe(before);
  });

  it("nu schimbă nimic dacă propoziția veche nu mai există", async () => {
    const edited = "Text scris între timp de proprietar. Integrarea este în teste.";
    expect((await run([["dealalert", edited]]))["dealalert"]).toBe(edited);
  });

  it("pagina publică arată canalele noi și statutul „în teste”", () => {
    const page = buildDynamicIntegrationPage(dynamicPortalDefinition({
      slug: "dealalert", display_name: "DealAlert", key_prefix: "hbde_", website: "https://dealalert.ai", logo_path: null,
      xml_enabled: false, active: true, show_public: true, integration_mode: "api", public_description: before.replace(OLD, NEW),
    }));
    const text = page.intro.join("\n");
    for (const part of ["WhatsApp", "ChatGPT și Claude", "ale agenției și ale agentului", "Integrarea este în teste."]) expect(text).toContain(part);
    expect(page.intro.some((p) => p.endsWith(NEW))).toBe(true);
  });
});
