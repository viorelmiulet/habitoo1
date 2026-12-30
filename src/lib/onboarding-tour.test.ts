/** TR2 — regulile ghidurilor de pagină: pași, texte, roluri, ancore în componentele reale, replica de primă deschidere și ajutorul lui Habi. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AppRole } from "@/hooks/use-session";
import type { AiFeatureMap } from "@/lib/ai/features/keys";
import { AI_FEATURE_KEYS } from "@/lib/ai/features/keys";
import { guidesOfMessage, helpIndexFor, helpSources, searchHelp } from "@/lib/ai/assistant/help";
import { buildConversationHistory, parseAiSources } from "@/lib/ai/memory/history";
import {
  GUIDE_HINT_MS,
  GUIDE_HINT_TEXT,
  GUIDE_IDS,
  GUIDE_MAX_STEPS,
  GUIDE_SHOW_LABEL,
  accessibleGuides,
  guideCanStartFrom,
  guideForPath,
  guideHintAllowed,
  guideIsShown,
  guidePathMatches,
  guidesForContext,
  implementedGuides,
  stepsForUser,
} from "./onboarding-tour";

const features = (on: boolean, except: string[] = []) => Object.fromEntries(AI_FEATURE_KEYS.map((key) => [key, except.includes(key) ? !on : on])) as AiFeatureMap;
const ALL_ON = features(true);
const guide = (id: string) => {
  const found = implementedGuides.find((g) => g.id === id);
  if (!found) throw new Error(`ghid lipsă: ${id}`);
  return found;
};
const idsFor = (role: AppRole, map: AiFeatureMap = ALL_ON) => accessibleGuides(implementedGuides, role, map).map((g) => g.id);

/* ---------- sursele reale ale platformei, fără teste și fără definițiile ghidurilor ---------- */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) out.push(readFileSync(path, "utf8"));
  }
  return out;
}
const CODE = [...sources(join(process.cwd(), "src/components")), ...sources(join(process.cwd(), "src/routes"))].join("\n");
/** `data-tour={`settings-tab-${value}`}` devine o regulă pentru orice nume de acea formă. */
const TEMPLATES = [...CODE.matchAll(/data-tour=\{`([^`]+)`\}/g)].map((m) => new RegExp(`^${m[1]!.replace(/[.*+?^()|[\]\\]/g, "\\$&").replace(/\$\{[^}]*\}/g, ".+")}$`));
const CONDITIONAL = CODE.split("\n").filter((line) => line.includes("data-tour={"));
function anchorInCode(name: string): boolean {
  if (CODE.includes(`data-tour="${name}"`) || CODE.includes(`dataTour="${name}"`)) return true;
  if (TEMPLATES.some((rule) => rule.test(name))) return true;
  return CONDITIONAL.some((line) => line.includes(`"${name}"`) || line.includes(`'${name}'`));
}
/** Fiecare bucată a unui selector trebuie să existe în componentele reale. */
function missingInCode(selector: string): string[] {
  const missing: string[] = [];
  for (const [, name] of selector.matchAll(/\[data-tour="([^"]+)"\]/g)) if (!anchorInCode(name!)) missing.push(`data-tour ${name}`);
  for (const [, attr, value] of selector.matchAll(/\[(data-tour-key|data-testid|role)="([^"]+)"\]/g)) {
    const known = attr === "role" ? value === "alertdialog" && CODE.includes("AlertDialogContent") : CODE.includes(`${attr}="${value}"`);
    if (!known) missing.push(`${attr} ${value}`);
  }
  for (const [, id] of selector.matchAll(/#([\w-]+)/g)) if (!new RegExp(`id=["{']+${id}["}']`).test(CODE) && !CODE.includes(`id="${id}"`)) missing.push(`#${id}`);
  for (const [, cls] of selector.matchAll(/\.([\w-]+)/g)) if (!new RegExp(`["\\s\`]${cls}["\\s\`]`).test(CODE)) missing.push(`.${cls}`);
  return missing;
}

describe("ghidurile de pagină (TR2)", () => {
  it("fiecare ghid are între unu și patru pași, cu identificatori unici și acceptați de server", () => {
    expect(GUIDE_MAX_STEPS).toBe(4);
    const ids = implementedGuides.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of implementedGuides) {
      expect(GUIDE_IDS, g.id).toContain(g.id);
      expect(g.steps.length, g.id).toBeGreaterThanOrEqual(1);
      expect(g.steps.length, g.id).toBeLessThanOrEqual(GUIDE_MAX_STEPS);
      expect(new Set(g.steps.map((s) => s.id)).size, g.id).toBe(g.steps.length);
      for (const s of g.steps) {
        expect(s.selector.trim(), `${g.id}/${s.id}`).not.toBe("");
        expect(s.title.trim(), `${g.id}/${s.id}`).not.toBe("");
      }
    }
  });

  it("paginile care nu aveau ghid îl au acum: WhatsApp, Ansambluri, Floor Planner, Potriviri noi și „Asistentul meu”", () => {
    expect(guideForPath("/app/whatsapp")?.title).toBe("WhatsApp");
    expect(guideForPath("/app/developments")?.title).toBe("Ansambluri");
    expect(guideForPath("/app/floor-planner")?.title).toBe("Floor Planner");
    expect(guideForPath("/app/potriviri-noi")?.title).toBe("Potriviri noi");
    expect(guidesForContext("/app/settings", "settings:profile").map((g) => g.title)).toContain("Asistentul meu");
  });

  it("textele pentru Acasă, Proprietăți și Lead-uri sunt cele din `PG`, cuvânt cu cuvânt", () => {
    const model = readFileSync(join(process.cwd(), "docs/model-tur.md"), "utf8");
    const pg = model.slice(model.indexOf("const PG="));
    const read = (key: string) => {
      const start = pg.indexOf(`${key}:[[`);
      return [...pg.slice(start, pg.indexOf("]]", start)).matchAll(/'[^']*','([^']*)','([^']*)'/g)].map((m) => [m[1], m[2]]);
    };
    for (const [key, id] of [["hom", "first-steps"], ["pro", "properties-list"], ["lea", "leads-list"]] as const) {
      const want = read(key);
      expect(want.length, key).toBe(3);
      expect(guide(id).steps.map((s) => [s.title, s.text]), id).toEqual(want);
    }
  });

  it("textele sunt scurte, la persoana a doua, fără „nu salvăm nimic” la fiecare pas", () => {
    const banned = [/nu salv[ăa]m/i, /nu trimitem/i, /nu public[ăa]m/i, /ghidul nu/i, /ghidul se opre[sș]te/i, /ne oprim/i, /nu [sș]tergem/i, /arat[ăa]-mi/i, /\bsari pasul\b/i];
    const problems: string[] = [];
    for (const g of implementedGuides) {
      for (const s of g.steps) {
        const where = `${g.id}/${s.id}: ${s.text}`;
        if (banned.some((rule) => rule.test(s.text))) problems.push(`interzis — ${where}`);
        // O frază sau două.
        if (s.text.split(/[.!?](?:\s|$)/).filter((part) => part.trim() !== "").length > 2) problems.push(`peste două fraze — ${where}`);
        if (s.text.length > 190) problems.push(`prea lung — ${where}`);
        if (!/[.!?]$/.test(s.text)) problems.push(`fără punct — ${where}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("fiecare pas arată un element care există în componentele reale", () => {
    const problems = implementedGuides.flatMap((g) => g.steps.flatMap((s) => missingInCode(s.selector).map((what) => `${g.id}/${s.id}: ${what}`)));
    expect(problems).toEqual([]);
    // Regula chiar prinde o ancoră inventată.
    expect(missingInCode('[data-tour="ancora-care-nu-exista"]')).toEqual(["data-tour ancora-care-nu-exista"]);
    expect(missingInCode(".clasa-care-nu-exista-nicaieri")).toEqual([".clasa-care-nu-exista-nicaieri"]);
  });

  it("agentul și administratorul primesc ghidurile rolului lor, fiecare cu cel puțin un pas", () => {
    const agent = idsFor("agent");
    const adminIds = idsFor("agency_admin");
    for (const id of ["reports", "goals", "team", "team-member", "settings-integrations", "abonament"]) {
      expect(agent, id).not.toContain(id);
      expect(adminIds, id).toContain(id);
    }
    for (const id of ["first-steps", "properties-list", "leads-list", "whatsapp", "developments", "floor-planner", "active-matches", "my-habi", "comisioane", "settings"]) {
      expect(agent, id).toContain(id);
      expect(adminIds, id).toContain(id);
    }
    for (const role of ["agent", "agency_admin"] as const) {
      for (const g of accessibleGuides(implementedGuides, role, ALL_ON)) expect(stepsForUser(g, role, ALL_ON).length, `${role}/${g.id}`).toBeGreaterThanOrEqual(1);
    }
    // „Setări”: agentul vede doar profilul lui, administratorul și agenția cu brandingul.
    expect(stepsForUser(guide("settings"), "agent", ALL_ON).map((s) => s.id)).toEqual(["profile"]);
    expect(stepsForUser(guide("settings"), "agency_admin", ALL_ON).map((s) => s.id)).toEqual(["profile", "agency", "branding"]);
  });

  it("o funcție oprită pe agenție își ascunde ghidul", () => {
    const off = features(false);
    for (const id of ["ai-media", "floor-planner"]) {
      expect(idsFor("agent", off), id).not.toContain(id);
      expect(idsFor("agent"), id).toContain(id);
    }
    expect(idsFor("agent", off)).toContain("properties-list");
  });

  it("potrivirea cu pagina: `:id` ține locul oricărei valori, iar ghidurile de filă se aleg după context", () => {
    expect(guidePathMatches("/app/properties/:id", "/app/properties/abc")).toBe(true);
    expect(guidePathMatches("/app/properties/:id", "/app/properties")).toBe(false);
    expect(guidePathMatches("/app/*", "/app/leads")).toBe(true);
    expect(guideForPath("/app/properties/abc")?.id).toBe("property-detail");
    expect(guidesForContext("/app/properties/abc", "property-tab:publishing").map((g) => g.id)).toEqual(["property-publishing", "property-promotions", "property-video-social"]);
    expect(guidesForContext("/app/leads", "property-tab:publishing")).toEqual([]);
  });

  it("un ghid nu pornește singur: replica de primă deschidere apare o dată, numai cu ghidurile automate pornite", () => {
    expect(GUIDE_HINT_TEXT).toBe("Prima dată aici? Îți arăt.");
    expect(GUIDE_HINT_MS).toBe(8000);
    const g = guide("properties-list");
    expect(guideHintAllowed({ guide: g, autoStart: true, progress: [], tourOffered: false })).toBe(true);
    // Deja văzut, sărit sau terminat: nu se mai propune.
    expect(guideHintAllowed({ guide: g, autoStart: true, progress: [{ guide_id: "properties-list" }], tourOffered: true })).toBe(false);
    // Cine a oprit ghidurile automate nu o vede.
    expect(guideHintAllowed({ guide: g, autoStart: false, progress: [], tourOffered: true })).toBe(false);
    // Pe Acasă vine abia după ce turul cu Habi a fost propus.
    expect(guideHintAllowed({ guide: guide("first-steps"), autoStart: true, progress: [], tourOffered: false })).toBe(false);
    expect(guideHintAllowed({ guide: guide("first-steps"), autoStart: true, progress: [], tourOffered: true })).toBe(true);
    // Bara de sus e în turul cu Habi; ferestrele nu pot fi arătate cu mâna.
    expect(guideHintAllowed({ guide: guide("topbar-tools"), autoStart: true, progress: [], tourOffered: true })).toBe(false);
    for (const id of ["contact-create", "anunturi-import"]) {
      expect(guideIsShown(guide(id)), id).toBe(false);
      expect(guideHintAllowed({ guide: guide(id), autoStart: true, progress: [], tourOffered: true }), id).toBe(false);
    }
  });

  it("de unde poate fi pornit un ghid la cerere", () => {
    // O pagină din meniu: de oriunde.
    expect(guideCanStartFrom(guide("calendar"), "/app/leads")).toBe(true);
    // O înregistrare sau o filă: numai de pe pagina ei.
    expect(guideCanStartFrom(guide("property-detail"), "/app/leads")).toBe(false);
    expect(guideCanStartFrom(guide("property-detail"), "/app/properties/abc")).toBe(true);
    expect(guideCanStartFrom(guide("property-publishing"), "/app/properties")).toBe(false);
    expect(guideCanStartFrom(guide("topbar-tools"), "/app/leads")).toBe(true);
    expect(guideCanStartFrom(guide("contact-create"), "/app/contacts")).toBe(false);
  });
});

describe("ajutorul lui Habi folosește aceleași texte", () => {
  it("pașii din conversație sunt pașii ghidului, pentru rolul celui care întreabă", () => {
    for (const role of ["agent", "admin"] as const) {
      const appRole = role === "agent" ? "agent" : "agency_admin";
      const index = helpIndexFor(role, ALL_ON);
      expect(index.map((g) => g.id).sort()).toEqual(idsFor(appRole).sort());
      for (const entry of index) {
        expect(entry.steps, entry.id).toEqual(stepsForUser(guide(entry.id), appRole, ALL_ON).map((s) => ({ title: s.title, text: s.text })));
      }
    }
    // Ghidurile ferestrelor rămân în ce știe Habi, deși nu se arată cu mâna.
    expect(helpIndexFor("agent", ALL_ON).map((g) => g.id)).toContain("contact-create");
  });

  it("găsește ghidul potrivit întrebării și îl trimite conversației ca sursă pentru „Arată-mi”", () => {
    expect(GUIDE_SHOW_LABEL).toBe("Arată-mi");
    const agent = helpIndexFor("agent", ALL_ON);
    expect(searchHelp(agent, "cum adaug un ansamblu")[0]?.id).toBe("developments");
    expect(searchHelp(agent, "unde văd conversațiile de WhatsApp")[0]?.id).toBe("whatsapp");
    expect(searchHelp(agent, "cum trimit un contract la semnat").map((g) => g.id)).toContain("contract-detail");
    // Ghidul echipei este al administratorului.
    expect(searchHelp(agent, "cum adaug un agent in echipa").map((g) => g.id)).not.toContain("team");
    expect(searchHelp(helpIndexFor("admin", ALL_ON), "cum adaug un agent").map((g) => g.id)).toContain("team");
    expect(searchHelp(agent, "zbor cu elicopterul")).toEqual([]);

    const found = searchHelp(agent, "cum adaug un ansamblu").slice(0, 1);
    expect(helpSources(found)).toEqual([{ type: "guide", id: "developments", label: "Ansambluri" }]);
    expect(guidesOfMessage([{ type: "property", id: "p-1", label: "HB-0001" }, ...helpSources(found)])).toEqual([{ id: "developments", label: "Ansambluri" }]);
    expect(guidesOfMessage(undefined)).toEqual([]);
  });

  it("sursa de tip ghid se păstrează la recitirea conversației, dar nu i se amintește modelului ca înregistrare", () => {
    const saved = parseAiSources([{ type: "guide", id: "calendar", label: "Calendar" }, { type: "necunoscut", id: "x", label: "" }]);
    expect(saved).toEqual([{ type: "guide", id: "calendar", label: "Calendar" }]);
    const history = buildConversationHistory([
      { role: "user", content: "cum programez o vizionare", createdAt: "2026-01-01T10:00:00Z" },
      { role: "assistant", content: "Din Calendar.", createdAt: "2026-01-01T10:00:05Z", sources: [...saved, { type: "property", id: "p-1", label: "HB-0001" }] },
    ]);
    expect(history.references).toEqual([{ type: "property", id: "p-1", label: "HB-0001" }]);
  });
});
