import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PORTALS } from "@/lib/portals/registry";
import { DEALALERT_PORTAL_ID, PORTAL_ACTIVATION_CONSENT, portalActivationConsent } from "@/lib/portals/activation-consent";
import { buildDynamicIntegrationPage } from "@/lib/portals/integration-pages";
import { dynamicPortalDefinition } from "@/lib/dynamic-feed-portals";

const CONSENT = "Prin activare, ești de acord ca anunțurile bifate să apară pe DealAlert: site, aplicații, WhatsApp și conectorul pentru ChatGPT și Claude, precum și în motoarele de căutare, ca Google, cu pozele și datele de contact ale agenției și ale agentului.";
const OLD = "Fiecare anunț va apărea cu numele și datele de contact ale agenției tale.";
const NEW = "Anunțurile vor apărea pe site-ul și în aplicațiile DealAlert, în asistentul DealAlert de pe WhatsApp și în conectorul DealAlert pentru ChatGPT și Claude, cu pozele, numele și datele de contact ale agenției și ale agentului.";
const before = `DealAlert se pregătește să preia anunțurile. Integrarea este în teste.\n\nDupă lansare, vei introduce proprietatea o singură dată în Habitoo. ${OLD}\n\nDealAlert afișează apartamente.`;
const MIGRATION = readFileSync("drizzle/migrations/0478_da4_dealalert_public_description.sql", "utf8");
const DA5_MIGRATION = readFileSync("drizzle/migrations/0482_da5_dealalert_active_description.sql", "utf8");
const DA5_TEXT = [
  "DealAlert preia anunțurile agențiilor din Habitoo și le arată cumpărătorilor care caută cu ajutorul inteligenței artificiale. Integrarea este activă în România.",
  "DealAlert este o platformă internațională de căutare imobiliară, disponibilă pe site și în aplicații de telefon. Cumpărătorii descriu în cuvintele lor ce caută, compară proprietăți și văd cum se poziționează un anunț față de altele asemănătoare.",
  "Introduci proprietatea o singură dată în Habitoo, iar modificările de preț, poze și descriere ajung automat pe DealAlert. Cererile cumpărătorilor intră direct în Habitoo, ca lead-uri. Anunțurile apar pe site-ul și în aplicațiile DealAlert, în asistentul DealAlert de pe WhatsApp și în conectorul DealAlert pentru ChatGPT și Claude, cu pozele, numele și datele de contact ale agenției și ale agentului. Ele pot apărea și în motoarele de căutare, ca Google.",
  "DealAlert afișează apartamente, garsoniere, penthouse-uri, duplexuri, case și vile, de vânzare sau de închiriat. Terenurile și spațiile comerciale, de birouri sau industriale nu sunt preluate.",
].join("\n\n");
const STALE = ["în teste", "se pregătește", "După lansare", "vor apărea", "vor ajunge", "în curând", "în pregătire"];

describe("DA4 — textul de dinaintea activării DealAlert", () => {
  it("apare la dealalert, cu textul exact, și dispare după activare", () => {
    expect(portalActivationConsent(DEALALERT_PORTAL_ID)).toBe(CONSENT);
    expect(CONSENT).toContain("precum și în motoarele de căutare, ca Google,");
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
});

describe("DA5 — DealAlert este activ", () => {
  async function run(rows: [string, string | null][]) {
    const db = new PGlite();
    try {
      await db.exec("create table public.dynamic_feed_portals(slug text primary key, public_description text, updated_at int not null default 0);"
        + "create function bump() returns trigger language plpgsql as $$ begin new.updated_at := old.updated_at + 1; return new; end $$;"
        + "create trigger t before update on public.dynamic_feed_portals for each row execute function bump();");
      for (const [slug, text] of rows) await db.query("insert into public.dynamic_feed_portals(slug, public_description) values($1,$2)", [slug, text]);
      await db.exec(DA5_MIGRATION);
      await db.exec(DA5_MIGRATION);
      const r = await db.query<{ slug: string; public_description: string | null; updated_at: number }>("select * from public.dynamic_feed_portals order by slug");
      return Object.fromEntries(r.rows.map((x) => [x.slug, x]));
    } finally { await db.close(); }
  }

  it("pune textul exact numai la dealalert, iar a doua rulare nu mai scrie nimic", async () => {
    const out = await run([["dealalert", before], ["cauta-ro", before], ["fara-text", null]]);
    expect(out["dealalert"]?.public_description).toBe(DA5_TEXT);
    expect(out["dealalert"]?.updated_at).toBe(1);
    expect(out["cauta-ro"]).toMatchObject({ public_description: before, updated_at: 0 });
    expect(out["fara-text"]).toMatchObject({ public_description: null, updated_at: 0 });
  });

  it("nu scrie nimic dacă textul nou este deja acolo", async () => {
    expect((await run([["dealalert", DA5_TEXT]]))["dealalert"]).toMatchObject({ public_description: DA5_TEXT, updated_at: 0 });
  });

  it("textul nou nu mai spune că integrarea este în teste sau că urmează", () => {
    for (const part of STALE) expect(DA5_TEXT, part).not.toContain(part);
    expect(DA5_TEXT.split("\n\n")).toHaveLength(4);
  });

  it("pagina publică: titlul, descrierea pentru căutare și întrebările nu contrazic textul nou", () => {
    const page = buildDynamicIntegrationPage(dynamicPortalDefinition({
      slug: "dealalert", display_name: "DealAlert", key_prefix: "hbde_", website: "https://dealalert.ai", logo_path: null,
      xml_enabled: false, active: true, show_public: true, integration_mode: "api", public_description: DA5_TEXT,
    }));
    expect(page.intro).toEqual(DA5_TEXT.split("\n\n"));
    expect(page.title).toBe("Integrare DealAlert cu CRM imobiliar | Habitoo");
    expect(page.description).toBe(page.intro[0]);
    expect(page.description).toContain("Integrarea este activă în România.");
    const rest = [page.title, page.description, ...page.notes, ...(page.canDo ?? []), ...(page.dailyWork ?? []), page.activationText ?? "", ...page.faq.flatMap((f) => [f.q, f.a])].join("\n");
    for (const part of STALE) expect(rest, part).not.toContain(part);
    for (const part of ["WhatsApp", "ChatGPT și Claude", "motoarele de căutare, ca Google", "ca lead-uri"]) expect(page.intro.join("\n")).toContain(part);
  });
});
