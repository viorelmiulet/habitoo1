import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  assistantPageContext,
  assistantSuggestions,
  isLegacyAssistantPath,
  legacyAssistantTarget,
  LEGACY_ASSISTANT_PATHS,
  MAX_ASSISTANT_SUGGESTIONS,
  routeAssistantMessage,
} from "./assistant";
import { AI_FEATURES, AI_FEATURE_KEYS, AI_FEATURE_LABELS } from "@/lib/ai/features/keys";

const PROPERTY = "11111111-2222-4333-8444-555555555555";
const LEAD = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const labels = (pathname: string, search: Record<string, unknown> = {}) =>
  assistantSuggestions(assistantPageContext(pathname, search)).map((item) => item.label);

describe("sugestiile asistentului după pagină", () => {
  it("Acasă", () => {
    expect(labels("/app")).toEqual(["Ce am de făcut azi?", "Lead-uri fără follow-up"]);
  });
  it("fișa proprietății știe proprietatea curentă", () => {
    const page = assistantPageContext(`/app/properties/${PROPERTY}`);
    expect(page).toMatchObject({ kind: "property", propertyId: PROPERTY });
    expect(assistantSuggestions(page).map((item) => item.label)).toEqual([
      "Verifică anunțul",
      "Scrie descriere",
      "Postare pentru social media",
    ]);
  });
  it("lead și contact", () => {
    const expected = ["Propune răspuns", "Ce proprietăți i se potrivesc?"];
    expect(labels("/app/leads", { lead: LEAD })).toEqual(expected);
    expect(labels(`/app/contacts/${LEAD}`)).toEqual(expected);
    expect(assistantPageContext("/app/leads", { lead: LEAD }).leadId).toBe(LEAD);
    expect(assistantPageContext(`/app/contacts/${LEAD}`).contactId).toBe(LEAD);
  });
  it("restul paginilor și limita de 4", () => {
    expect(labels("/app/calendar")).toEqual(["Prioritățile mele", "Clienții mei activi"]);
    expect(labels("/app/leads")).toEqual(["Prioritățile mele", "Clienții mei activi"]);
    for (const path of ["/app", `/app/properties/${PROPERTY}`, "/app/reports"]) {
      expect(labels(path).length).toBeLessThanOrEqual(MAX_ASSISTANT_SUGGESTIONS);
    }
  });
});

describe("rutarea mesajelor către funcțiile existente", () => {
  const home = assistantPageContext("/app");
  const property = assistantPageContext(`/app/properties/${PROPERTY}`);
  it("textele de marketing merg la proprietatea curentă", () => {
    expect(routeAssistantMessage("Scrie o descriere mai caldă", property)).toEqual({
      kind: "marketing",
      contentType: "listing",
      channel: "site",
    });
    expect(routeAssistantMessage("Fă o postare de Facebook", property)).toMatchObject({
      kind: "marketing",
      contentType: "social_post",
    });
    expect(routeAssistantMessage("Scrie o descriere pentru HB-120", home)).toEqual({ kind: "manager" });
  });
  it("acțiunile și lead-urile merg la agentul cu aprobare", () => {
    expect(routeAssistantMessage("Creează un follow-up pentru mâine", home)).toEqual({ kind: "crm" });
    expect(routeAssistantMessage("Ce i-aș putea spune?", assistantPageContext("/app/leads", { lead: LEAD }))).toEqual({ kind: "crm" });
  });
  it("ACP merge la manager, întrebările generale la conversație", () => {
    expect(routeAssistantMessage("Fă o analiză ACP pentru HB-120", home)).toEqual({ kind: "manager" });
    expect(routeAssistantMessage("Ce apartamente cu 3 camere am?", home)).toEqual({ kind: "chat" });
    expect(routeAssistantMessage("Ce am de făcut azi?", home)).toEqual({ kind: "chat" });
  });
});

describe("linkurile vechi", () => {
  it("cele patru pagini vechi sunt recunoscute", () => {
    expect([...LEGACY_ASSISTANT_PATHS]).toEqual(["/app/ai", "/app/ai-crm", "/app/ai-manager", "/app/ai-marketing"]);
    for (const path of LEGACY_ASSISTANT_PATHS) expect(isLegacyAssistantPath(path)).toBe(true);
    expect(isLegacyAssistantPath("/app/ai-media")).toBe(false);
  });
  it("duc la pagina anterioară sau la Acasă", () => {
    expect(legacyAssistantTarget("/app/leads?lead=x")).toBe("/app/leads?lead=x");
    expect(legacyAssistantTarget(null)).toBe("/app");
    expect(legacyAssistantTarget("/app/ai-crm")).toBe("/app");
    expect(legacyAssistantTarget("/superadmin")).toBe("/app");
  });
});

describe("un singur comutator pentru asistent", () => {
  it("SuperAdmin vede un comutator „Habi – asistentul AI”, fără Habitoo Manager", () => {
    const keys = AI_FEATURES.map((feature) => feature.key);
    expect(keys.filter((key) => key === "ai_assistant")).toHaveLength(1);
    expect(keys).not.toContain("ai_manager");
    expect(AI_FEATURE_LABELS.ai_assistant).toBe("Habi – asistentul AI");
    for (const key of ["ai_media", "ai_description", "ai_marketing"] as const) expect(keys).toContain(key);
    for (const key of AI_FEATURE_KEYS) expect(AI_FEATURE_LABELS[key]).toBeTruthy();
  });
  it("funcțiile de server ale asistentului verifică același comutator", () => {
    for (const path of [
      "src/lib/ai/ai.functions.ts",
      "src/lib/ai/agents/crm/crm.functions.ts",
      "src/lib/ai/agents/manager/manager.functions.ts",
    ]) {
      expect(readFileSync(path, "utf8")).toContain('const AI_FEATURE: AiFeatureKey = "ai_assistant"');
    }
    expect(readFileSync("src/lib/ai/agents/marketing/marketing.functions.ts", "utf8")).toContain(
      "features[AI_FEATURE] || features.ai_assistant",
    );
  });
});

describe("migrarea comutatorului unic", () => {
  const org = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  let db: PGlite;
  const state = async (n: number, key: string) => {
    const result = await db.query<{ enabled: boolean }>(
      "select enabled from public.organization_ai_features where organization_id=$1 and feature_key=$2",
      [org(n), key],
    );
    return result.rows[0]?.enabled ?? null;
  };
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create table public.organization_ai_features(
      organization_id uuid not null, feature_key text not null, enabled boolean not null default false,
      unique(organization_id, feature_key));`);
    const rows: [number, string, boolean][] = [
      // 1: asistent oprit, AI CRM activ → primește asistentul
      [1, "ai_assistant", false], [1, "ai_crm", true], [1, "ai_manager", false], [1, "ai_marketing", false],
      // 2: toate patru oprite → rămâne oprit
      [2, "ai_assistant", false], [2, "ai_crm", false], [2, "ai_manager", false], [2, "ai_marketing", false],
      // 3: asistent oprit, celelalte fără rând (active implicit) → primește asistentul
      [3, "ai_assistant", false], [3, "ai_media", false],
      // 4: fără rând pentru asistent → rămâne fără rând (activ implicit)
      [4, "ai_crm", false],
    ];
    for (const [n, key, enabled] of rows) {
      await db.query("insert into public.organization_ai_features values($1,$2,$3)", [org(n), key, enabled]);
    }
    await db.exec(readFileSync("drizzle/migrations/0379_assistant_single_switch.sql", "utf8"));
  });
  it("activează asistentul doar unde era activă o funcție veche", async () => {
    expect(await state(1, "ai_assistant")).toBe(true);
    expect(await state(2, "ai_assistant")).toBe(false);
    expect(await state(3, "ai_assistant")).toBe(true);
    expect(await state(4, "ai_assistant")).toBeNull();
  });
  it("nu schimbă alte comutatoare", async () => {
    expect(await state(1, "ai_manager")).toBe(false);
    expect(await state(1, "ai_marketing")).toBe(false);
    expect(await state(3, "ai_media")).toBe(false);
    expect(await state(4, "ai_crm")).toBe(false);
  });
});
