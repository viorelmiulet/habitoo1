// WB1 — meniul platformei: grupurile din model, nicio pagină pierdută, drepturi neschimbate, insigne reale.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agencyNav, agencyNavFor, navLabelByPath, superadminNav, withMarketDataNav, type NavGroup } from "./AppSidebar";
import {
  activeNavigationId, activeNavigationItem, activeNavigationPath, activeTab, filterAiNavigation, AI_NAV_FEATURE,
  menuBadges, navItemId, reachablePaths, shellBadges, topbarPaths,
} from "./sidebar-navigation";
import { collectCounts, countOrNothing, MENU_COUNT_TARGET } from "@/lib/menu-counts";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import type { AiFeatureMap } from "@/lib/ai/features/keys";

const model = readFileSync(resolve(process.cwd(), "docs/model-web.html"), "utf8");
type ModelMenu = [title: string, items: [glyph: string, label: string, badge?: string][]][];
const modelMenus = new Function(`return ${/const N=(\{[\s\S]*?\]\]\]\});/.exec(model)?.[1] ?? "{}"}`)() as { ag: ModelMenu; sa: ModelMenu };
const shape = (groups: NavGroup[]) => groups.map((group) => [group.title ?? "", group.items.map((item) => [item.icon, item.label])]);
const modelShape = (menu: ModelMenu) => menu.map(([title, items]) => [title, items.map(([glyph, label]) => [glyph, label])]);
const all = (groups: NavGroup[]) => groups.flatMap((group) => group.items);
const ALL_AI = { ai_media: true, ai_floor_planner: true } as AiFeatureMap;

/** Meniul de dinainte de WB1, pe roluri: fiecare adresă trebuie să rămână la îndemână. */
const OLD_AGENCY_ADMIN = [
  "/app", "/app/whatsapp", "/app/properties", "/app/developments", "/app/properties/new", "/app/clipurile-mele", "/app/leads",
  "/app/contacts", "/app/requests", "/app/potriviri-noi", "/app/contracts", "/app/calendar", "/app/activities", "/app/matching",
  "/app/collaboration", "/app/anunturi-particulari", "/app/acp/new", "/app/acp", "/app/ai-media", "/app/floor-planner",
  "/app/comisioane", "/app/reports", "/app/goals", "/app/settings", "/app/team", "/app/notifications", "/app/support", "/abonament",
];
const OLD_AGENT = OLD_AGENCY_ADMIN.filter((path) => path !== "/app/team" && path !== "/abonament");
const OLD_PLATFORM = [
  "/superadmin", "/superadmin/agencies", "/superadmin/stare-agentii", "/superadmin/cereri-abonament", "/superadmin/users",
  "/superadmin/portals", "/superadmin/portaluri-feed", "/superadmin/portaluri-api", "/superadmin/setari-portaluri",
  "/superadmin/portal-logs", "/superadmin/importuri-immoflux", "/superadmin/ai-features", "/superadmin/mail",
  "/superadmin/campanii-email", "/superadmin/comunicari", "/superadmin/reclame", "/superadmin/blog", "/superadmin/noutati",
  "/superadmin/muzica", "/superadmin/support", "/superadmin/nomenclator", "/superadmin/qa", "/superadmin/audit", "/superadmin/deleted",
  "/app", // „Înapoi la CRM”
];

describe("WB1 — meniul are grupurile, ordinea, denumirile și desenele din model", () => {
  it("meniul agenției", () => {
    expect(shape(agencyNav)).toEqual(modelShape(modelMenus.ag));
  });
  it("meniul SuperAdmin", () => {
    expect(shape(superadminNav)).toEqual(modelShape(modelMenus.sa));
  });
  it.each([["agenție, administrator", agencyNavFor(true)], ["agenție, agent", agencyNavFor(false)], ["SuperAdmin", superadminNav]] as const)(
    "%s: fiecare intrare are desenul ei, fără două la fel în același meniu", (_name, groups) => {
      const glyphs = all(groups).map((item) => item.icon);
      for (const glyph of glyphs) expect(HB_GLYPHS[glyph]).toBeTruthy();
      expect(new Set(glyphs).size).toBe(glyphs.length);
      const ids = all(groups).map(navItemId);
      expect(new Set(ids).size).toBe(ids.length);
    });
});

describe("WB1 — nicio pagină nu se pierde", () => {
  const reach = (groups: NavGroup[], top: Parameters<typeof topbarPaths>[0]) => new Set([...reachablePaths(groups), ...topbarPaths(top)]);

  it("administratorul agenției ajunge la fiecare pagină din meniul vechi", () => {
    const now = reach(filterAiNavigation(agencyNavFor(true), ALL_AI), { variant: "agency", isSuperadmin: false, canAddDevelopment: true });
    expect(OLD_AGENCY_ADMIN.filter((path) => !now.has(path))).toEqual([]);
  });
  it("agentul ajunge la fiecare pagină din meniul lui vechi și nu primește nimic în plus", () => {
    const groups = filterAiNavigation(agencyNavFor(false), ALL_AI);
    const now = reach(groups, { variant: "agency", isSuperadmin: false });
    expect(OLD_AGENT.filter((path) => !now.has(path))).toEqual([]);
    expect(reachablePaths(groups).sort()).toEqual(OLD_AGENT.filter((path) => path !== "/app/properties/new").sort());
    expect([...now]).not.toContain("/app/team");
    expect([...now]).not.toContain("/abonament");
    expect([...now]).not.toContain("/superadmin");
  });
  it("SuperAdmin în CRM: paginile agenției, „Date piață” și panoul platformei din meniul contului", () => {
    const groups = withMarketDataNav(filterAiNavigation(agencyNavFor(true), ALL_AI), true);
    const now = reach(groups, { variant: "agency", isSuperadmin: true, canAddDevelopment: true });
    expect([...OLD_AGENCY_ADMIN, "/app/acp/date-piata", "/superadmin"].filter((path) => !now.has(path))).toEqual([]);
  });
  it("SuperAdmin pe platformă: toate paginile vechi, plus „Înapoi la CRM” în meniul contului", () => {
    const now = reach(superadminNav, { variant: "platform", isSuperadmin: true });
    expect(OLD_PLATFORM.filter((path) => !now.has(path))).toEqual([]);
  });
  it("submeniurile vechi sunt file, cu adresele neschimbate", () => {
    const tabs = (to: string, groups = agencyNav) => all(groups).find((item) => item.to === to)?.tabs?.map((tab) => [tab.label, tab.to]);
    expect(tabs("/app/contacts")).toEqual([["Contacte", "/app/contacts"], ["Cereri", "/app/requests"]]);
    expect(tabs("/app/matching")).toEqual([["Potriviri noi", "/app/potriviri-noi"], ["Matching", "/app/matching"]]);
    expect(tabs("/app/calendar")).toEqual([["Calendar", "/app/calendar"], ["Activități", "/app/activities"]]);
    expect(tabs("/app/acp")).toEqual([["Analiză nouă", "/app/acp/new"], ["Analize salvate", "/app/acp"]]);
    expect(tabs("/app/settings")).toEqual([["Setări agenție", "/app/settings"], ["Notificări", "/app/notifications"], ["Abonament", "/abonament"]]);
    expect(tabs("/app/settings", agencyNavFor(false))).toEqual([["Profilul meu", "/app/settings"], ["Notificări", "/app/notifications"]]);
    expect(navLabelByPath["/app/requests"]).toBe("Cereri");
    expect(navLabelByPath["/app/acp/date-piata"]).toBe("Date piață");
    expect(navLabelByPath["/superadmin/agencies"]).toBe("Agenții");
  });
  it("filele apar numai pe paginile care sunt chiar o filă, cu fila curentă marcată", () => {
    const clients = all(agencyNav).find((item) => item.to === "/app/contacts");
    expect(activeTab("/app/requests", clients)).toMatchObject({ shown: true, current: { label: "Cereri" } });
    expect(activeTab("/app/contacts/", clients)).toMatchObject({ shown: true, current: { label: "Contacte" } });
    expect(activeTab("/app/contacts/123", clients).shown).toBe(false);
    expect(activeTab("/app/leads", all(agencyNav).find((item) => item.to === "/app/leads")).shown).toBe(false);
    const acp = all(withMarketDataNav(agencyNav, true)).find((item) => item.to === "/app/acp");
    expect(activeTab("/app/acp/date-piata", acp)).toMatchObject({ shown: true, current: { label: "Date piață" } });
  });
});

describe("WB1 — drepturile rămân cele de până acum", () => {
  const paths = (admin: boolean) => reachablePaths(agencyNavFor(admin));
  it("agentul nu vede Agenți, Setări agenție sau abonamentul; își păstrează profilul", () => {
    expect(paths(false)).not.toContain("/app/team");
    expect(paths(false)).not.toContain("/abonament");
    expect(all(agencyNavFor(false)).find((item) => item.to === "/app/settings")?.label).toBe("Profilul meu");
    expect(all(agencyNavFor(false)).map((item) => item.label)).not.toContain("Setări agenție");
  });
  it("administratorul vede Agenți, Setări agenție și abonamentul", () => {
    expect(paths(true)).toContain("/app/team");
    expect(paths(true)).toContain("/abonament");
    expect(all(agencyNavFor(true)).find((item) => item.to === "/app/settings")?.label).toBe("Setări agenție");
  });
  it("Studio AI și Floor Planner urmează fiecare comutatorul lui", () => {
    const visible = (features: Partial<AiFeatureMap>) => all(filterAiNavigation(agencyNav, features as AiFeatureMap)).map((item) => item.label);
    expect(visible({})).not.toContain("Studio AI");
    expect(visible({ ai_assistant: true })).not.toContain("Studio AI");
    expect(visible({ ai_media: true })).toContain("Studio AI");
    expect(visible({ ai_media: true, ai_floor_planner: false })).not.toContain("Floor Planner");
    expect(visible({ ai_media: false, ai_floor_planner: true })).toContain("Floor Planner");
    expect(AI_NAV_FEATURE).toEqual({ "/app/ai-media": "ai_media", "/app/floor-planner": "ai_floor_planner" });
    for (const path of ["/app/ai", "/app/ai-crm", "/app/ai-manager", "/app/ai-marketing"]) expect(reachablePaths(agencyNav)).not.toContain(path);
  });
  it("Date piață rămâne numai pentru SuperAdmin", () => {
    expect(reachablePaths(withMarketDataNav(agencyNav, false))).not.toContain("/app/acp/date-piata");
    expect(reachablePaths(withMarketDataNav(agencyNav, true))).toContain("/app/acp/date-piata");
  });
  it("„+ Adaugă” oferă Ansamblu numai rolului care are dreptul, iar platforma nu are „+ Adaugă”", () => {
    expect(topbarPaths({ variant: "agency", isSuperadmin: false })).toEqual(["/app/settings", "/app/properties/new"]);
    expect(topbarPaths({ variant: "agency", isSuperadmin: false, canAddDevelopment: true })).toContain("/app/developments/new");
    expect(topbarPaths({ variant: "platform", isSuperadmin: true })).toEqual(["/app/settings", "/app"]);
  });
});

describe("WB1 — rândul activ", () => {
  it("o singură intrare activă, și pe paginile filelor și pe fișe", () => {
    expect(activeNavigationId("/app", "", agencyNav)).toBe("/app");
    expect(activeNavigationId("/app/properties/new", "", agencyNav)).toBe("/app/properties");
    expect(activeNavigationId("/app/requests/abc", "", agencyNav)).toBe("/app/contacts");
    expect(activeNavigationId("/app/potriviri-noi", "", agencyNav)).toBe("/app/matching");
    expect(activeNavigationId("/app/activities", "", agencyNav)).toBe("/app/calendar");
    expect(activeNavigationId("/app/acp/new", "", agencyNav)).toBe("/app/acp");
    expect(activeNavigationId("/app/notifications", "", agencyNav)).toBe("/app/settings");
    expect(activeNavigationId("/abonament", "", agencyNav)).toBe("/app/settings");
    expect(activeNavigationPath("/app/acp", agencyNav)).toBe("/app/acp");
    expect(activeNavigationItem("/app/altceva", "", agencyNav)).toBeUndefined();
  });
  it("„Cereri de înscriere” și „Agenții” duc la aceeași pagină; activă e cea cu ancora din adresă", () => {
    expect(activeNavigationId("/superadmin/agencies", "", superadminNav)).toBe("/superadmin/agencies");
    expect(activeNavigationId("/superadmin/agencies", "cereri-inscriere", superadminNav)).toBe("/superadmin/agencies#cereri-inscriere");
    expect(activeNavigationId("/superadmin/agencies/abc", "", superadminNav)).toBe("/superadmin/agencies");
    expect(activeNavigationId("/superadmin", "", superadminNav)).toBe("/superadmin");
  });
});

describe("WB1 — insignele arată numere reale", () => {
  it("zero, lipsă sau o valoare stricată înseamnă fără insignă", () => {
    expect(menuBadges({ a: 0, b: undefined, c: null, d: Number.NaN, e: -2, f: 3, g: 2.9 })).toEqual({ f: 3, g: 2 });
    expect(shellBadges({ whatsapp: 0, counts: { leads: 0, contracts: 0 } })).toEqual({});
    expect(shellBadges({})).toEqual({});
  });
  it("cererea eșuată (fără cifre) nu arată nicio insignă, dar WhatsApp își păstrează numărul", () => {
    expect(shellBadges({ whatsapp: 2, counts: undefined })).toEqual({ "/app/whatsapp": 2 });
  });
  it("fiecare cifră ajunge pe intrarea ei din meniu", () => {
    expect(shellBadges({ whatsapp: 2, counts: { leads: 4, contracts: 1 } })).toEqual({ "/app/whatsapp": 2, "/app/leads": 4, "/app/contracts": 1 });
    expect(shellBadges({ counts: { registrations: 3, subscriptions: 2, tickets: 5 } })).toEqual({
      "/superadmin/agencies#cereri-inscriere": 3, "/superadmin/cereri-abonament": 2, "/superadmin/support": 5,
    });
    const ids = new Set([...all(agencyNav), ...all(superadminNav)].map(navItemId));
    for (const target of Object.values(MENU_COUNT_TARGET)) expect(ids.has(target), target).toBe(true);
  });
  it("o numărătoare eșuată lipsește din răspuns, fără să le strice pe celelalte", async () => {
    expect(await countOrNothing(() => Promise.resolve({ count: 4, error: null }))).toBe(4);
    expect(await countOrNothing(() => Promise.resolve({ count: 4, error: { message: "x" } }))).toBeUndefined();
    expect(await countOrNothing(() => Promise.resolve({ count: null, error: null }))).toBeUndefined();
    expect(await countOrNothing(() => Promise.reject(new Error("fără rețea")))).toBeUndefined();
    expect(await collectCounts({
      leads: () => Promise.resolve({ count: 0, error: null }),
      contracts: () => Promise.reject(new Error("fără rețea")),
    })).toEqual({ leads: 0 });
  });
});
