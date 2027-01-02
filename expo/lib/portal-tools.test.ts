// SA2 — the phone's own rules for the administrator's portal tools: nothing with a question leaves without its
// confirmation, a secret left empty is not sent, and a new key is kept nowhere but on the screen that shows it.
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import { PLATFORM_GROUPS } from "./platform";
import { TOOL_NAMES, type ToolForm, type ToolItem, addRows, canRevoke, fieldShown, filtersOf, formDirty, formRequest, formStart, formValues, isToolName, itemRequest, logoSlug, targetOf, toolAsk, toolParams, typedMatches } from "./portal-tools";
import { samplePortalTool, samplePortalToolAct } from "./sample-portal-tools";

const AGENCY = "00000000-0000-4000-8000-000000001000";
const item = (over: Partial<ToolItem>): ToolItem => ({ kind: "action", id: "do", label: "Fă", detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const ASK = { question: "Sigur?", warning: null, confirm: "Da", busy: "…", typed: null };
const API = { tool: "api-portal" as const, id: "portal-proba", agencyId: null };
const SCREENS = ["app/platform/portal-tools/[tool].tsx", "app/platform/portal-form.tsx", "components/app/ToolListScreen.tsx", "components/app/ToolFormScreen.tsx", "components/app/HtmlPreview.tsx", "lib/comm-tools-store.ts", "lib/comm-tools.ts", "components/app/PortalToolParts.tsx", "lib/portal-tools-store.ts", "lib/portal-tools.ts", "lib/screen-guard.ts"];
const source = (path: string) => readFileSync(path, "utf8");

describe("Acasă: grupul „Portaluri”, ca în meniul site-ului", () => {
  test("uneltele noi stau în ordinea meniului și deschid ecranul lor", () => {
    const group = PLATFORM_GROUPS.find((entry) => entry.title === "Portaluri");
    expect(group?.items.map((entry) => [entry.label, "screen" in entry.target ? entry.target.screen : null])).toEqual([
      ["Activări portaluri", "/platform/portals"],
      ["Portaluri", "/platform/portal-tools/agencies"],
      ["Portaluri cu feed", "/platform/portal-tools/feed"],
      ["Portaluri API", "/platform/portal-tools/api"],
      ["Setări portaluri", "/platform/portal-tools/settings"],
      ["Jurnal portaluri", "/platform/portal-tools/logs"],
      ["Importuri IMMOFLUX", "/platform/portal-tools/immoflux"],
    ]);
    for (const entry of group?.items.slice(1) ?? []) expect(isToolName(("screen" in entry.target ? entry.target.screen : "").split("/").pop())).toBe(true);
  });
  test("un ecran necunoscut acestei versiuni nu se deschide", () => {
    expect(targetOf({ tool: "ceva-nou" })).toBeNull();
    expect(targetOf({ tool: "agency-portal", id: "imo24", agencyId: AGENCY })).toEqual({ tool: "agency-portal", id: "imo24", agencyId: AGENCY });
    expect(toolParams({ tool: "agency", id: null, agencyId: AGENCY })).toEqual({ tool: "agency", agencyId: AGENCY });
    expect(TOOL_NAMES.length).toBe(11);
  });
});

describe("ce cere telefonul", () => {
  test("căutarea și filtrele goale nu se trimit", () => {
    expect(toolAsk({ tool: "logs", id: null, agencyId: null }, { search: "  ", filters: { status: "", org: "all" }, offset: 0 })).toEqual({ tool: "logs", filters: { org: "all" } });
    expect(toolAsk(API, { search: " /listings ", filters: { environment: "test" }, offset: 50, form: "api-edit" })).toEqual({ tool: "api-portal", id: "portal-proba", search: "/listings", offset: 50, filters: { environment: "test" }, form: "api-edit" });
  });
  test("pagina următoare se adaugă fără rânduri duble", () => {
    const rows = samplePortalTool({ tool: "logs" }).rows;
    expect(addRows(rows.slice(0, 3), rows.slice(2)).map((row) => row.id)).toEqual(rows.map((row) => row.id));
  });
});

describe("acțiunile: nimic cu întrebare nu pleacă fără confirmare", () => {
  test("o acțiune fără întrebare pleacă direct, cu filtrele ecranului", () => {
    expect(itemRequest(API, item({ id: "webhook-test" }), { environment: "test", status: "" })).toEqual({ tool: "api-portal", id: "portal-proba", filters: { environment: "test" }, action: "webhook-test" });
  });
  test("o acțiune cu întrebare nu dă nicio cerere până la confirmare", () => {
    const revoke = item({ kind: "key", id: "revoke", target: "cheie-1", ask: ASK });
    expect(itemRequest(API, revoke, {})).toBeNull();
    expect(itemRequest(API, revoke, {}, { confirmed: false })).toBeNull();
    expect(itemRequest(API, revoke, {}, { confirmed: true })).toEqual({ tool: "api-portal", id: "portal-proba", action: "revoke", target: "cheie-1", confirmed: true });
  });
  test("ștergerea cere și cuvântul scris exact", () => {
    const remove = item({ id: "delete", danger: true, ask: { ...ASK, typed: "portal-proba" } });
    expect(itemRequest(API, remove, {}, { confirmed: true })).toBeNull();
    expect(itemRequest(API, remove, {}, { confirmed: true, typed: "portal-prob" })).toBeNull();
    expect(itemRequest(API, remove, {}, { confirmed: true, typed: " portal-proba " })).toEqual({ tool: "api-portal", id: "portal-proba", action: "delete", confirmed: true, typed: "portal-proba" });
    expect([typedMatches("x", "x"), typedMatches("x", "X"), typedMatches(null, "")]).toEqual([true, false, true]);
  });
  test("un rând care spune de ce nu se poate apăsa, un rând de text sau o legătură nu dau cerere", () => {
    expect(itemRequest(API, item({ refusal: "Activează modul API pentru portal." }), {})).toBeNull();
    for (const kind of ["line", "text", "copy", "open"]) expect(itemRequest(API, item({ kind }), {}, { confirmed: true })).toBeNull();
    expect([canRevoke(item({ kind: "key", ask: ASK })), canRevoke(item({ kind: "key" })), canRevoke(item({ kind: "action", ask: ASK }))]).toEqual([true, false, false]);
  });
  test("în exemplu, fiecare rând cu întrebare o are scrisă și numește ce schimbă", () => {
    for (const ask of [{ tool: "agency-portal" as const, id: "exemplu-imobiliare", agencyId: AGENCY }, { tool: "api-portal" as const, id: "portal-proba" }, { tool: "feed-portal" as const, id: "portal-exemplu" }]) {
      const asks = samplePortalTool(ask).sections.flatMap((section) => section.items).filter((entry) => entry.ask);
      expect(asks.length).toBeGreaterThan(0);
      for (const entry of asks) expect(entry.ask?.question.endsWith("?")).toBe(true);
    }
  });
});

describe("formularele: secretele se înlocuiesc, nu se citesc", () => {
  const form = samplePortalTool({ tool: "agency-portal", id: "exemplu-imobiliare", agencyId: AGENCY, form: "connection" }).form as ToolForm;
  test("un secret vine gol, cu „setat” sau „nesetat”", () => {
    expect(form.sections[0]?.fields.map((field) => [field.kind, field.value, field.set])).toEqual([["text", "CONT-4821", null], ["secret", "", true], ["secret", "", false]]);
  });
  test("un formular neatins nu se trimite; un secret lăsat gol nu pleacă deloc", () => {
    const start = formStart(form);
    expect(formDirty(form, start)).toBe(false);
    expect(formValues(form, { ...start, account: " CONT-9 " })).toEqual({ account: "CONT-9" });
    expect(formDirty(form, { ...start, api_key: "x" })).toBe(true);
    expect(formValues(form, { ...start, api_key: " cheie-noua ", altceva: "nu" })).toEqual({ account: "CONT-4821", api_key: "cheie-noua" });
    expect(formRequest({ tool: "agency-portal", id: "exemplu-imobiliare", agencyId: AGENCY }, form, start, null)).toEqual({ tool: "agency-portal", id: "exemplu-imobiliare", agencyId: AGENCY, action: "connection", values: { account: "CONT-4821" } });
  });
  test("câmpurile confirmării apar numai la „Cu confirmarea portalului”; prima alegere este activarea directă", () => {
    const api = samplePortalTool({ tool: "api", form: "api-new" }).form as ToolForm;
    const fields = api.sections.flatMap((section) => section.fields);
    const mode = fields.find((field) => field.key === "activation_mode");
    expect([mode?.value, mode?.choices.map((choice) => choice.label)]).toEqual(["approval", ["Direct de agenție, fără aprobare", "Cu confirmarea portalului"]]);
    const start = formStart(api);
    expect(fields.filter((field) => fieldShown(field, start)).some((field) => field.key === "account_url")).toBe(false);
    expect(fields.filter((field) => fieldShown(field, { ...start, activation_mode: "portal_confirmation" })).some((field) => field.key === "account_url")).toBe(true);
    expect(fields.find((field) => field.key === "agency_visible")).toMatchObject({ kind: "switch", value: "true", label: "Vizibil agențiilor" });
  });
  test("sigla merge în folderul portalului: identificatorul editat sau cel scris, numai dacă este valid", () => {
    expect(logoSlug(API, {})).toBe("portal-proba");
    expect(logoSlug({ tool: "api", id: null, agencyId: null }, { slug: "portal-nou" })).toBe("portal-nou");
    expect(logoSlug({ tool: "api", id: null, agencyId: null }, { slug: "Portal Nou" })).toBeNull();
    expect(formDirty(form, formStart(form), true)).toBe(true);
    expect(formRequest({ tool: "api", id: null, agencyId: null }, samplePortalTool({ tool: "api", form: "api-new" }).form as ToolForm, {}, "portal-nou/x.jpg").logoPath).toBe("portal-nou/x.jpg");
  });
  test("filtrele ecranului pornesc de la ce arată CRM-ul ca ales", () => {
    expect(filtersOf(samplePortalTool({ tool: "api-portal", id: "portal-proba" }))).toEqual({ environment: "live" });
  });
});

describe("cheia nouă: o singură dată, numai pe ecran", () => {
  test("vine numai în răspunsul acțiunii care a creat-o; ecranul de după arată doar prefixul", () => {
    const made = samplePortalToolAct({ tool: "api-portal", id: "portal-proba", action: "generate-live" });
    expect(made.secret?.warning).toBe("Nu va mai fi afișată");
    const value = made.secret?.value ?? "";
    expect(value.length).toBeGreaterThan(20);
    expect(JSON.stringify(made.view)).not.toContain(value);
    expect(JSON.stringify(samplePortalTool({ tool: "api-portal", id: "portal-proba" }))).not.toContain(value);
    // Cheia din exemplu spune singură că nu este o cheie.
    expect(value).toContain("EXEMPLU-INVENTAT");
  });
  test("niciun ecran nu o scrie pe disc, în jurnale, în notificări sau în adresa ecranului", () => {
    for (const path of SCREENS) {
      const text = source(path);
      expect(text, path).not.toMatch(/AsyncStorage|SecureStore|expo-file-system|expo-notifications|localStorage|sessionStorage|console\.|Sentry|analytics/i);
      expect(text, path).not.toMatch(/supabase\.(from|rpc)\(|\bfetch\(|error\.message/);
    }
    // Cheia stă numai într-o stare a ecranului și nu pleacă în parametrii altui ecran.
    // Din SA3 cele două ecrane sunt desenate de componentele comune uneltelor de portaluri și de comunicare.
    for (const path of ["components/app/ToolListScreen.tsx", "components/app/ToolFormScreen.tsx"]) {
      const text = source(path);
      expect(text).toContain("useState<ToolSecret | null>(null)");
      expect(text).toContain("setSecret(null)");
      expect(text).not.toMatch(/params:[^\n]*secret/);
      expect(text).not.toMatch(/toast\.(show|error)\([^\n]*secret/);
    }
    expect(source("lib/portal-tools-store.ts")).not.toMatch(/useRef|useState|new Map|cache/i);
  });
  test("fereastra cheii se închide numai din butonul ei și blochează capturile cât este deschisă", () => {
    const sheet = source("components/app/PortalToolParts.tsx");
    expect(sheet).toContain("void guardScreen(true);");
    expect(sheet).toContain("return () => void guardScreen(false);");
    expect(sheet).toContain("onRequestClose={() => undefined}");
    expect(sheet).toContain("copyText(secret.value)");
    const guard = source("lib/screen-guard.ts");
    // Piesa care blochează capturile se încarcă numai dacă aplicația instalată o are.
    expect(guard).toContain('requireOptionalNativeModule("ExpoScreenCapture")');
    expect(guard).not.toMatch(/^import .* from "expo-screen-capture"/m);
    expect(guard).toContain("preventScreenCaptureAsync");
    expect(guard).toContain("allowScreenCaptureAsync");
  });
  test("ce este scris peste un secret stă ascuns până la „Arată”", () => {
    const form = source("components/app/ToolFormScreen.tsx");
    expect(form).toContain("secureTextEntry={secretField && revealed[field.key] !== true}");
    expect(form).toContain('autoComplete="off"');
  });
});
