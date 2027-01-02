// IM1 — pașii de activare din setările portalului: pagina publică, întrebarea, datele structurate și llms-full. Date inventate.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dynamicPortalDefinition, type DynamicFeedPortal } from "@/lib/dynamic-feed-portals";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { publicPortalDefinition } from "@/lib/public-feed-portals.server";
import { buildDynamicIntegrationPage, integrationPageText } from "./integration-pages";
import { integrationJsonLd } from "./integration-jsonld";
import {
  ACTIVATION_NOTES_TOO_MANY, ACTIVATION_STEPS_TOO_MANY, PANEL_STEP_OUT_OF_RANGE, cleanLines, confirmationConfig,
  portalConfirmationSettingsSchema, readConfirmationSettings,
} from "./portal-confirmation";

const STEPS = [
  "Agenția își face cont pe imox.ro și cere verificarea firmei.",
  "După verificare, alege „Habitoo” în contul imox.ro, la „Import anunțuri”.",
  "Administratorul activează imox.ro din Setări → Portaluri.",
  "Fără cont verificat, anunțurile nu pot fi preluate.",
];
const NOTE = "Publicarea pe imox.ro este gratuită. Anunțurile noi și modificările apar în cel mult 6 ore.";
const BASE_CONFIG = { account_url: "https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie", rule_cost: "", rule_limit: "", rule_photos: "", rule_bucharest: "", listing_limit: 60, sector_required: true };
const CONFIG = { ...BASE_CONFIG, activation_steps: STEPS, activation_notes: [NOTE], panel_step: 2 };
const row = (over: Partial<DynamicFeedPortal>): DynamicFeedPortal => ({
  slug: "imox", display_name: "imox.ro", key_prefix: "hbim_", website: "https://imox.ro", logo_path: null, xml_enabled: false, active: true, show_public: true,
  integration_mode: "api", activation_mode: "portal_confirmation", activation_config: CONFIG, agency_visible: true, ...over,
});
const page = (over: Partial<DynamicFeedPortal> = {}) => buildDynamicIntegrationPage(dynamicPortalDefinition(row(over)));
const GENERATED_NOTE = "Agenția decide activarea; fără activare, portalul nu preia anunțuri.";

describe("IM1 — textele aprobate de imox.ro", () => {
  it("migrarea scrie exact pașii și nota, numai pentru imox, fără să atingă altceva", () => {
    const sql = readFileSync("drizzle/migrations/0497_im1_imox_activation_steps.sql", "utf8");
    for (const value of [...STEPS, NOTE]) expect(sql).toContain(`'${value}'`);
    expect(sql.indexOf(STEPS[0]!)).toBeLessThan(sql.indexOf(STEPS[1]!));
    expect(sql.indexOf(STEPS[1]!)).toBeLessThan(sql.indexOf(STEPS[2]!));
    expect(sql.indexOf(STEPS[2]!)).toBeLessThan(sql.indexOf(STEPS[3]!));
    expect(sql).toMatch(/'panel_step', 2/);
    expect(sql.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(sql).toContain("WHERE slug = 'imox'");
    expect(sql).toContain("activation_config || jsonb_build_object");
    expect(sql).not.toMatch(/agency_visible|show_public|\bactive\b\s*=|portal_index_keys|portal_activation_requests|portal_connections|INSERT|DELETE/);
  });
  it("setările se citesc în ordine, iar pasul al doilea este cel din panoul agenției", () => {
    expect(readConfirmationSettings(CONFIG)).toMatchObject({ activation_steps: STEPS, activation_notes: [NOTE], panel_step: 2 });
    expect(confirmationConfig(CONFIG)).toMatchObject({ steps: STEPS, notes: [NOTE], panelStep: STEPS[1] });
    expect(portalConfirmationSettingsSchema.parse(CONFIG)).toEqual(CONFIG);
  });
});

describe("IM1 — pagina publică", () => {
  it("pașii apar la „Cum activezi”, în ordine, și în răspunsul la „Cum activez imox.ro?”", () => {
    const p = page();
    expect(p.activationSteps).toEqual(STEPS);
    expect(p.activationText).toBe(STEPS.join(" "));
    expect(p.faq[0]).toEqual({ q: "Cum activez imox.ro?", a: STEPS.join(" ") });
    const text = integrationPageText(p);
    expect(text).toContain(`Cum activezi ${STEPS.join(" ")} Bine de știut`);
  });
  it("nota nouă se adaugă după cea existentă", () => {
    expect(page().notes).toEqual([GENERATED_NOTE, NOTE]);
  });
  it("același text intră în datele structurate și în llms-full", () => {
    const def = dynamicPortalDefinition(row({}));
    const faq = integrationJsonLd(buildDynamicIntegrationPage(def)).find((node) => node["@type"] === "FAQPage") as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faq.mainEntity.find((item) => item.name === "Cum activez imox.ro?")!.acceptedAnswer.text).toBe(STEPS.join(" "));
    const llms = buildLlmsFullTxt(null, undefined, [def]);
    const section = llms.slice(llms.indexOf("/integrari/imox\n"));
    expect(section).toContain(`### Cum activezi\n\n${STEPS.join(" ")}\n\n### Bine de știut\n\n${GENERATED_NOTE}\n\n${NOTE}`);
  });
  it("un portal fără pași proprii rămâne cu textele de până acum", () => {
    const generated = "Administratorul agenției activează imox.ro din Setări → Portaluri.";
    for (const p of [page({ activation_config: BASE_CONFIG }), page({ activation_mode: "approval", activation_config: {} }), page({ activation_mode: "approval", activation_config: CONFIG })]) {
      expect(p.activationSteps).toBeUndefined();
      expect(p.activationText).toBe(generated);
      expect(p.faq[0]).toEqual({ q: "Cum activez imox.ro?", a: `${generated} După activare, portalul preia anunțurile agenției.` });
      expect(p.notes).toEqual([GENERATED_NOTE]);
    }
    const feed = page({ slug: "alt-portal", display_name: "Alt Portal", website: "https://alt-portal.example", integration_mode: "feed", activation_mode: "approval", activation_config: {} });
    expect(feed.activationText).toBe("Administratorul agenției activează Alt Portal din Setări → Portaluri.");
    expect(feed.notes).toEqual(["Portalul preia doar ofertele selectate pentru el, nu toate proprietățile agenției."]);
    expect(integrationPageText(feed)).not.toContain("imox");
  });
});

describe("IM1 — limitele din SuperAdmin", () => {
  it("cel mult 6 pași și 4 rânduri la „Bine de știut”; rândurile goale nu se numără", () => {
    expect(cleanLines(["  Un pas. ", "", "   ", "Alt pas."])).toEqual(["Un pas.", "Alt pas."]);
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `Rândul ${i + 1}.`);
    expect(portalConfirmationSettingsSchema.safeParse({ ...BASE_CONFIG, activation_steps: lines(6), activation_notes: lines(4) }).success).toBe(true);
    const steps = portalConfirmationSettingsSchema.safeParse({ ...BASE_CONFIG, activation_steps: lines(7) });
    expect(steps.success ? "" : steps.error.issues[0]!.message).toBe(ACTIVATION_STEPS_TOO_MANY);
    const notes = portalConfirmationSettingsSchema.safeParse({ ...BASE_CONFIG, activation_notes: lines(5) });
    expect(notes.success ? "" : notes.error.issues[0]!.message).toBe(ACTIVATION_NOTES_TOO_MANY);
    expect(ACTIVATION_STEPS_TOO_MANY).toBe("Scrie cel mult 6 pași de activare, unul pe rând.");
    expect(ACTIVATION_NOTES_TOO_MANY).toBe("Scrie cel mult 4 rânduri la „Bine de știut”, unul pe rând.");
  });
  it("pasul din panou trebuie să existe; setările vechi sau stricate se citesc goale", () => {
    const missing = portalConfirmationSettingsSchema.safeParse({ ...BASE_CONFIG, activation_steps: STEPS.slice(0, 1), panel_step: 2 });
    expect(missing.success ? "" : missing.error.issues[0]!.message).toBe(PANEL_STEP_OUT_OF_RANGE);
    expect(confirmationConfig(BASE_CONFIG)).toMatchObject({ steps: [], notes: [], panelStep: null });
    expect(confirmationConfig({ ...BASE_CONFIG, activation_steps: "un text", activation_notes: [5, " ", "Notă."], panel_step: 3 })).toMatchObject({ steps: [], notes: ["Notă."], panelStep: null });
    expect(readConfirmationSettings({ activation_steps: Array.from({ length: 9 }, (_, i) => `Pas ${i}`) }).activation_steps).toHaveLength(6);
  });
});

describe("IM1 — ce ajunge pe site din setările portalului", () => {
  it("numai pașii și notele; linkul contului, regulile și limita rămân în panoul agenției", () => {
    const def = publicPortalDefinition(row({ activation_config: { ...CONFIG, rule_cost: "Publicarea este gratuită." } }));
    expect(def.confirmation).toEqual({ accountUrl: null, rules: [], listingLimit: null, sectorRequired: false, steps: STEPS, notes: [NOTE], panelStep: null });
    expect(def.activation).toBe("approval");
    expect(JSON.stringify(def)).not.toContain("autentificare");
    const p = buildDynamicIntegrationPage(def);
    expect(p.activationSteps).toEqual(STEPS);
    expect(p.notes.at(-1)).toBe(NOTE);
  });
  it("un portal fără pași proprii are exact definiția publică de până acum", () => {
    const plain = row({ slug: "alt-portal", display_name: "Alt Portal", website: "https://alt-portal.example", activation_mode: "approval", activation_config: {} });
    const { activation_mode: _mode, activation_config: _config, ...before } = plain;
    expect(publicPortalDefinition(plain)).toEqual(dynamicPortalDefinition(before));
    // AP1: un portal cu confirmare nu apare public ca „îl activezi singur”; restul definiției este cea de până acum.
    expect(publicPortalDefinition(row({ activation_config: BASE_CONFIG }))).toEqual({ ...dynamicPortalDefinition({ ...before, slug: "imox", display_name: "imox.ro", website: "https://imox.ro" }), activation: "approval" });
  });
});
