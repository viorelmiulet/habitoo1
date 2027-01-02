// SA4 — uneltele de sistem ale administratorului de platformă, chemate de telefon: refuz pentru orice cont care nu este
// superadmin înaintea oricărei citiri, regula „contractele și actele de identitate rămân pe Gemini” neschimbată,
// confirmările la ștergere, comparația meniului SuperAdmin cu zona de pe telefon și contractul (numai adăugiri).
// Baza de date și nucleele site-ului sunt simulate: nicio setare AI, niciun credit, nicio piesă și nicio localitate
// reală nu este atinsă, și niciun model AI nu este chemat.
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schemas from "@/lib/api-schemas/mobile-platform-system";
import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";

const ME = "66666666-6666-4666-8666-666666666666";
const ORG = "11111111-1111-4111-8111-111111111111";
const TRACK = "22222222-2222-4222-8222-222222222222";
const TRACK2 = "33333333-3333-4333-8333-333333333333";
const REQUEST = "44444444-4444-4444-8444-444444444444";
const BASE = "https://crm.example.com";

const cores = vi.hoisted(() => ({
  getModels: vi.fn(), saveModels: vi.fn(), testModel: vi.fn(), getCredits: vi.fn(), saveCredits: vi.fn(), usage: vi.fn(), features: vi.fn(), setFeature: vi.fn(),
  orgCredits: vi.fn(), setBonus: vi.fn(), speed: vi.fn(), ads: vi.fn(), stats: vi.fn(), importSiruta: vi.fn(), imobiliare: vi.fn(), index: vi.fn(), indexSync: vi.fn(),
  collector: vi.fn(), collectorSet: vi.fn(), collectorRun: vi.fn(), live: vi.fn(), liveSet: vi.fn(), postal: vi.fn(), deletions: vi.fn(), cancelDeletion: vi.fn(), generate: vi.fn(), impersonation: vi.fn(),
}));
vi.mock("@tanstack/react-start", async (original) => ({ ...(await original<typeof import("@tanstack/react-start")>()), createServerFn: () => { const b = { middleware: () => b, inputValidator: () => b, validator: () => b, handler: (fn: unknown) => fn }; return b; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { privileged: true } }));
vi.mock("@/lib/impersonation.functions", () => ({ assertNoActiveImpersonation: cores.impersonation }));
vi.mock("@/lib/ai/models.server", () => ({ getAiModelSettingsCore: cores.getModels, saveAiModelSettingsCore: cores.saveModels, testAiModelCore: cores.testModel }));
vi.mock("@/lib/ai/credits/credits-admin.server", () => ({ getAiCreditSettingsCore: cores.getCredits, saveAiCreditSettingsCore: cores.saveCredits, listAiCreditUsageCore: cores.usage }));
vi.mock("@/lib/ai/features/features-admin.server", () => ({ listOrganizationAiFeaturesCore: cores.features, setOrganizationAiFeatureCore: cores.setFeature }));
vi.mock("@/lib/superadmin-agency-admin.server", () => ({ readOrganizationAiCredits: cores.orgCredits, setOrganizationBonusCreditsCore: cores.setBonus }));
vi.mock("@/lib/ai/assistant/habi-speed.server", () => ({ loadHabiSpeed: cores.speed }));
vi.mock("@/lib/ads-dashboard.server", () => ({ readAdsDashboard: cores.ads }));
vi.mock("@/lib/siruta-admin.server", () => ({ nomenclatureStatsCore: cores.stats, importSirutaCore: cores.importSiruta }));
vi.mock("@/lib/imobiliare-locations-admin.server", () => ({ imobiliareLocationStatsCore: cores.imobiliare }));
vi.mock("@/lib/market/indices/indices-admin.server", () => ({ marketIndexOverviewCore: cores.index, syncMarketIndicesCore: cores.indexSync }));
vi.mock("@/lib/collector/collector-admin.server", () => ({ listCollectorSourcesCore: cores.collector, setCollectorSourceEnabledCore: cores.collectorSet, runCollectorSourceCore: cores.collectorRun }));
vi.mock("@/lib/acp/market-query/sources-admin.server", () => ({ listMarketQuerySourcesCore: cores.live, setMarketQuerySourceCore: cores.liveSet }));
vi.mock("@/lib/geo/postal-code-backfill.server", () => ({ backfillPostalCodesCore: cores.postal }));
vi.mock("@/lib/account-deletion-requests.server", () => ({ listAccountDeletionRequestsCore: cores.deletions }));
vi.mock("@/lib/account-self-deletion.server", () => ({ cancelSelfDeletion: cores.cancelDeletion }));
vi.mock("@/lib/video-music-ai-admin.server", () => ({ generateVideoMusicCore: cores.generate }));

import { marketDataNavItem, superadminNav } from "@/components/app/AppSidebar";
import { AI_FEATURE_KEYS } from "@/lib/ai/features/keys";
import { aiModelSaveSchema } from "@/lib/ai/model-settings";
import { MUSE_DEFAULT_MODEL, MUSE_STANDARD_MODELS, textProviderChange } from "@/lib/ai/providers/models";
import { DEFAULT_CALCULATOR_CONFIG } from "@/lib/home-calculator";
import { PLATFORM_MENU_EXCEPTIONS, PLATFORM_MENU_ON_PHONE, PLATFORM_PHONE_EXTRAS } from "@/lib/mobile-platform-menu";
import { AI_PROVIDER_FORM_KEYS, AI_TEXT, CALCULATOR_TEXT, DELETION_TEXT, MUSIC_TEXT, SYSTEM_CONFIRM_FIRST, aiProviderForm, calculatorForm, calculatorFormValues, deletionCancelAsk, musicMove, switchTarget, wholeNumber } from "@/lib/mobile-platform-system";
import { mobilePlatformSystemTool, mobilePlatformSystemToolAct, type SystemActAsk, type SystemAsk } from "@/lib/mobile-platform-system.server";

type Account = "superadmin" | "administrator de agenție" | "agent" | "cont fără drepturi";
const ROLE: Record<Account, { data: unknown; error: { message: string } | null }> = {
  superadmin: { data: true, error: null },
  "administrator de agenție": { data: false, error: null },
  agent: { data: false, error: null },
  "cont fără drepturi": { data: null, error: { message: "permission denied" } },
};
const OTHERS: Account[] = ["administrator de agenție", "agent", "cont fără drepturi"];

const track = (id: string, position: number, over: Record<string, unknown> = {}) => ({
  id, title: id === TRACK ? "Piesă inventată" : "A doua piesă inventată", style: "Calm", artist: "Artist de probă", source_url: "https://exemplu.invalid/sursa", license: "Pixabay Content License",
  storage_path: `tracks/${id}.mp3`, duration_sec: 61, certificate_path: id === TRACK ? `certificates/${id}.pdf` : null, active: true, position, original_filename: "proba.mp3", file_size_bytes: 1000, ...over,
});
type State = { tracks: ReturnType<typeof track>[]; calculator: unknown };
const fresh = (): State => ({ tracks: [track(TRACK, 0), track(TRACK2, 1)], calculator: DEFAULT_CALCULATOR_CONFIG });

/** O bază de date simulată: ține minte ce s-a scris și răspunde din `state`. */
function fakeDb(account: Account, state: State = fresh()) {
  const writes: { table: string; op: string; value: unknown; id: unknown }[] = [];
  const from = vi.fn((table: string) => {
    const entry = { table, op: "select", value: undefined as unknown, id: undefined as unknown };
    const q: Record<string, unknown> = {};
    for (const method of ["select", "order", "limit", "ilike", "or", "in", "is"]) q[method] = () => q;
    q["eq"] = (column: string, value: unknown) => { if (column === "id") entry.id = value; return q; };
    for (const write of ["insert", "update", "delete", "upsert"]) q[write] = (value?: unknown) => { entry.op = write; entry.value = value; writes.push(entry); return q; };
    q["maybeSingle"] = async () => ({ data: table === "home_calculator_settings" ? { config: state.calculator } : null, error: null });
    q["then"] = (resolve: (v: unknown) => unknown) =>
      resolve({ data: table === "video_music_tracks" ? state.tracks : table === "ro_localities" ? [{ id: "l1", name: "Localitate Inventată", type: "sat", postal_code: null, siruta_code: 999001, ro_uats: { name: "Comuna Inventată" }, ro_counties: { name: "Județul Probă" } }] : [], error: null });
    return q;
  });
  const rpc = vi.fn(async (name: string) => (name === "is_superadmin" ? ROLE[account] : { data: [], error: null }));
  const signed: string[] = [];
  const removed: string[][] = [];
  const storage = { from: () => ({ createSignedUrl: async (path: string) => { signed.push(path); return { data: { signedUrl: `https://fisiere.example.com/${path}?semnat=1` }, error: null }; }, remove: async (paths: string[]) => { removed.push(paths); return { data: [], error: null }; } }) };
  return { db: { from, rpc, storage } as never, from, rpc, writes, signed, removed, state };
}
const caller = { userId: ME, origin: "https://project--probă.example.com" };
const act = (db: never, input: SystemActAsk) => mobilePlatformSystemToolAct(db, caller, BASE, input);
const status = async (work: Promise<unknown>) => work.then(() => 200, (error: { status?: number; message?: string }) => [error.status, error.message]);

const MODELS = {
  saved: { fast: "", standard: "model-standard-de-proba", fallback: "", image: "", video: "", voice: "", floor_plan: "" },
  defaults: { fast: "implicit-rapid", standard: "implicit-standard", fallback: "implicit-rezerva", image: "implicit-imagini", video: "implicit/video", voice: "implicit-voce", floor_plan: "implicit-plan" },
  falConfigured: true, geminiConfigured: true, mistralConfigured: false, quotaRefusals: {},
  text: { provider: "gemini" as const, museModel: "", museDefault: MUSE_DEFAULT_MODEL, museModels: MUSE_STANDARD_MODELS, museConfigured: false, museTestedModel: null, museTestedAt: null, museHealth: null },
};
const CREDITS = { plans: { solo: 50, basic: 300, pro: 1500, unlimited: 6000 }, costs: { text_fast: 1, text_standard: 2, marketing_image: 10, photo_enhance: 10, photo_video: 40, ai_video_voice: 5, listing_autofill: 5, lead_message_analysis: 1, match_message: 1, owner_report: 3, development_description_research: 10, floor_plan_3d: 20 } };
const AGENCY = { organizationId: ORG, organizationName: "Agenția Inventată", features: Object.fromEntries(AI_FEATURE_KEYS.map((k) => [k, true])), aiEnabled: true, inactive: false };
const REQUEST_ROW = { id: REQUEST, userId: ME, name: "Ana Probă", email: "ana@proba.invalid", agencyName: "Agenția Inventată", organizationId: ORG, kind: "sole_admin" as const, status: "pending" as const, requestedAt: "2026-12-28T10:00:00Z", deadlineAt: "2027-01-27T10:00:00Z", lastError: null };

beforeEach(() => {
  for (const fn of Object.values(cores)) fn.mockReset();
  cores.impersonation.mockResolvedValue(undefined);
  cores.getModels.mockResolvedValue(MODELS);
  cores.saveModels.mockResolvedValue({ ok: true });
  cores.testModel.mockResolvedValue({ ok: true, message: "Test simulat." });
  cores.getCredits.mockResolvedValue(CREDITS);
  cores.saveCredits.mockResolvedValue({ ok: true });
  cores.usage.mockResolvedValue([{ organizationId: ORG, organizationName: "Agenția Inventată", plan: "basic", bonus: 0, used: 30, limit: 300 }]);
  cores.features.mockResolvedValue([AGENCY]);
  cores.setFeature.mockResolvedValue({ ok: true });
  cores.orgCredits.mockResolvedValue({ used: 30, limit: 300, plan: "basic", bonus: 0, monthStart: "2027-01-01", resetOn: "2027-02-01", byAction: {} });
  cores.setBonus.mockResolvedValue({ ok: true });
  cores.speed.mockResolvedValue({ days: 7, firstText: { count: 0, averageMs: null, slowestMs: null }, total: { count: 3, averageMs: 4200, slowestMs: 9000 } });
  cores.ads.mockResolvedValue({ ok: false, reason: "not_configured", message: "Reclamele nu sunt conectate încă." });
  cores.stats.mockResolvedValue({ counties: 42, uats: 3181, localities: 13750, version: "proba-2026", importedAt: "2026-11-12T08:00:00Z", sourceUrl: "https://exemplu.invalid/sursa" });
  cores.importSiruta.mockResolvedValue({ version: "proba", counties: 42, uats: 3181, localities: 13750, skipped: 0, importedAt: "2027-01-02T10:00:00Z", propertiesChecked: 4, propertiesMigrated: 1 });
  cores.imobiliare.mockResolvedValue({ total: 10, zones: 4, syncedAt: null });
  cores.index.mockResolvedValue({ dataset: "proba", unit: "I15_Q", series: [], runs: [] });
  cores.indexSync.mockResolvedValue({ status: "skipped", counts: { received: 1, created: 0, updated: 0, unchanged: 1, invalid: 0 }, errors: [], series: [], seriesList: [] });
  cores.collector.mockResolvedValue([{ key: "sursa-proba", label: "Sursă de probă", baseUrl: "https://exemplu.invalid", enabled: true, crawlDelayMs: 5000, maxPagesPerRun: 3, notes: null, robotsCheckedAt: null, hasAdapter: true, lastRun: null, itemsActive: 0 }]);
  cores.collectorSet.mockResolvedValue({ ok: true, enabled: true });
  cores.collectorRun.mockResolvedValue({ status: "done", pagesFetched: 1, itemsFound: 2, itemsNew: 1, itemsUpdated: 0, stopLabel: null, errors: [] });
  cores.live.mockResolvedValue([{ key: "portal-proba", label: "Portal de probă", baseUrl: "https://exemplu.invalid", enabled: false, timeoutMs: 4000, radiusKm: 5, priceBandPercent: 40, notes: null, hasAdapter: true, answeredCount: 0, emptyCount: 0, timeoutCount: 0, errorCount: 0, lastOutcome: null, lastOutcomeLabel: null, lastQueryAt: null }]);
  cores.liveSet.mockResolvedValue({ ok: true });
  cores.postal.mockResolvedValue({ processed: 0, items: [] });
  cores.deletions.mockResolvedValue([REQUEST_ROW]);
  cores.cancelDeletion.mockResolvedValue(undefined);
  cores.generate.mockResolvedValue({ ok: true, track: { id: TRACK } });
});

const SCREENS: SystemAsk[] = [
  { tool: "ai" }, { tool: "ai", form: "provider" }, { tool: "ai", form: "models" }, { tool: "ai", form: "credits" }, { tool: "ai-agencies" }, { tool: "ai-agency", id: ORG }, { tool: "ads" },
  { tool: "music" }, { tool: "music-item", id: TRACK }, { tool: "nomenclature", search: "Localitate" }, { tool: "calculator" }, { tool: "calculator", form: "rates" }, { tool: "deletion-requests" },
];
const ACTIONS: SystemActAsk[] = [
  { tool: "ai", action: "provider", values: { textProvider: "muse" } }, { tool: "ai", action: "models", values: { fast: "alt-model" } }, { tool: "ai", action: "test", target: "fast" }, { tool: "ai", action: "credits", values: { solo: "1" } },
  { tool: "ai-agency", id: ORG, action: "feature", target: "ai_media:off" }, { tool: "ai-agency", id: ORG, action: "all", target: "all:off", confirmed: true }, { tool: "ai-agency", id: ORG, action: "bonus", values: { bonus: "10" } },
  { tool: "music", action: "generate", confirmed: true, values: { title: "Probă", style: "Calm", durationSec: "30" } }, { tool: "music-item", id: TRACK, action: "delete", confirmed: true }, { tool: "music-item", id: TRACK, action: "active", target: "active:off" },
  { tool: "music-item", id: TRACK, action: "listen" }, { tool: "nomenclature", action: "import", confirmed: true }, { tool: "nomenclature", action: "collector-run", target: "sursa-proba", confirmed: true }, { tool: "nomenclature", action: "live", target: "portal-proba:on" },
  { tool: "calculator", action: "reset", confirmed: true }, { tool: "deletion-requests", action: "cancel", target: REQUEST, confirmed: true },
];

describe("SA4 drepturi: numai superadminul, verificat pe server la fiecare operație", () => {
  it("fiecare unealtă din schemă are cel puțin un ecran încercat", () => {
    expect([...new Set(SCREENS.map((s) => s.tool))].sort()).toEqual([...schemas.SYSTEM_TOOLS].sort());
  });
  for (const account of OTHERS) {
    it(`${account}: niciun ecran nu se deschide și nimic nu este citit`, async () => {
      for (const screen of SCREENS) {
        const fake = fakeDb(account);
        expect(await status(mobilePlatformSystemTool(fake.db, BASE, screen))).toEqual([403, "Acces rezervat administratorului platformei."]);
        expect(fake.from).not.toHaveBeenCalled();
      }
      for (const [name, fn] of Object.entries(cores)) expect([name, fn.mock.calls.length]).toEqual([name, 0]);
    });
    it(`${account}: nicio acțiune nu trece și nimic nu este scris`, async () => {
      for (const action of ACTIONS) {
        const fake = fakeDb(account);
        expect(await status(act(fake.db, action))).toEqual([403, "Acces rezervat administratorului platformei."]);
        expect(fake.from).not.toHaveBeenCalled();
        expect([fake.signed, fake.removed]).toEqual([[], []]);
      }
      for (const [name, fn] of Object.entries(cores)) expect([name, fn.mock.calls.length]).toEqual([name, 0]);
    });
  }
  it("superadminul vede ecranele, iar răspunsurile trec prin schema operației", async () => {
    for (const screen of SCREENS) {
      const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, screen);
      expect(schemas.SystemToolView.safeParse(view).success).toBe(true);
      expect(view.tool).toBe(screen.tool);
      if (screen.form) expect(view.form?.id).toBe(screen.form);
    }
  });
  it("cât timp lucrează pe site în contul altcuiva, nicio acțiune nu trece", async () => {
    cores.impersonation.mockRejectedValue(new Error("Ieși întâi din contul utilizatorului."));
    const fake = fakeDb("superadmin");
    expect(await status(act(fake.db, { tool: "music-item", id: TRACK, action: "delete", confirmed: true }))).toEqual([409, "Ieși întâi din contul utilizatorului."]);
    expect(fake.writes).toEqual([]);
  });
});

describe("SA4 regula furnizorului: contractele și actele de identitate rămân pe Gemini", () => {
  it("setările care se pot salva nu au niciun câmp despre contracte sau acte", () => {
    expect(Object.keys(aiModelSaveSchema.shape).sort()).toEqual(["fallback", "fast", "floor_plan", "image", "museModel", "standard", "textProvider", "video", "voice"]);
    expect([...AI_PROVIDER_FORM_KEYS]).toEqual(["textProvider", "museModel"]);
  });
  it("formularul furnizorului are numai furnizorul pentru text și modelul Muse, cu regula scrisă", async () => {
    const form = aiProviderForm(MODELS);
    expect(form.sections.flatMap((s) => s.fields.map((f) => f.key))).toEqual(["textProvider", "museModel"]);
    expect(form.sections[0]?.fields[0]).toMatchObject({ kind: "choice", choices: [{ value: "gemini", label: "Gemini" }, { value: "muse", label: "Muse" }], hint: AI_TEXT.rule });
    const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "ai" });
    expect(JSON.stringify(view)).toContain("Actele de identitate și contractele rămân întotdeauna pe Gemini, indiferent de alegere.");
  });
  it("orice altă valoare trimisă de telefon este lăsată deoparte: la nucleul site-ului ajung numai setările lui", async () => {
    const fake = fakeDb("superadmin");
    await act(fake.db, { tool: "ai", action: "provider", values: { textProvider: "muse", museModel: "muse-spark-1.3", contractProvider: "muse", idDocumentProvider: "muse", contract_model: "alt-model", fast: "model-strecurat" } });
    expect(cores.saveModels).toHaveBeenCalledTimes(1);
    expect(cores.saveModels.mock.calls[0]?.slice(1)).toEqual([ME, { ...MODELS.saved, textProvider: "muse", museModel: "muse-spark-1.3" }]);
  });
  it("refuzul regulii de pe site ajunge întreg la administrator, iar Muse nu pornește fără cheie și test", async () => {
    // Regula adevărată a site-ului, nesimulată.
    expect(() => textProviderChange({ textProvider: "muse" }, { text_provider: "gemini", muse_model: null, muse_tested_model: null }, false)).toThrow();
    expect(() => textProviderChange({ textProvider: "muse" }, { text_provider: "gemini", muse_model: null, muse_tested_model: null }, true)).toThrow(/Testează/);
    cores.saveModels.mockRejectedValue(new Error(`Testează întâi modelul „${MUSE_DEFAULT_MODEL}”.`));
    expect(await status(act(fakeDb("superadmin").db, { tool: "ai", action: "provider", values: { textProvider: "muse" } }))).toEqual([400, `Testează întâi modelul „${MUSE_DEFAULT_MODEL}”.`]);
  });
  it("formularul modelelor schimbă numai modelele, nu și furnizorul", async () => {
    await act(fakeDb("superadmin").db, { tool: "ai", action: "models", values: { fast: "model-rapid-nou", textProvider: "muse", museModel: "muse-spark-1.3" } });
    expect(cores.saveModels.mock.calls[0]?.[2]).toEqual({ ...MODELS.saved, fast: "model-rapid-nou" });
  });
  it("un nume de model nepermis este refuzat înaintea salvării", async () => {
    expect(await status(act(fakeDb("superadmin").db, { tool: "ai", action: "models", values: { fast: "model cu spații <script>" } }))).toEqual([400, "Numele modelului nu este valid."]);
    expect(cores.saveModels).not.toHaveBeenCalled();
  });
  it("partea de telefon nu atinge regula contractelor", () => {
    for (const file of ["src/lib/mobile-platform-system.ts", "src/lib/mobile-platform-system.server.ts"]) {
      const source = readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "");
      expect(source).not.toMatch(/contract-rule|CONTRACT_AI_CAPABILITIES|isContractTool|registry\.server/);
    }
    // Regula însăși a rămas în codul site-ului, în același loc.
    expect(readFileSync("src/lib/ai/providers/registry.server.ts", "utf8")).toContain("resolveContractAiProvider");
  });
});

describe("SA4 credite și funcții AI pe agenție", () => {
  it("un număr greșit nu salvează nimic; unul bun schimbă numai câmpurile formularului", async () => {
    expect(await status(act(fakeDb("superadmin").db, { tool: "ai", action: "credits", values: { solo: "-5", basic: "300", pro: "1500", unlimited: "6000" } }))).toEqual([400, AI_TEXT.wholeNumber]);
    expect(cores.saveCredits).not.toHaveBeenCalled();
    await act(fakeDb("superadmin").db, { tool: "ai", action: "credits", values: { solo: "60", basic: "300", pro: "1500", unlimited: "6000" } });
    expect(cores.saveCredits.mock.calls[0]?.slice(1)).toEqual([ME, { plans: { ...CREDITS.plans, solo: 60 }, costs: CREDITS.costs }]);
  });
  it("comutatorul unei funcții cheamă nucleul site-ului, cu jurnalul lui, numai pentru o funcție cunoscută", async () => {
    const done = await act(fakeDb("superadmin").db, { tool: "ai-agency", id: ORG, action: "feature", target: "ai_media:off" });
    expect(done.message).toBe(AI_TEXT.off);
    expect(cores.setFeature.mock.calls).toEqual([[ME, { organizationId: ORG, featureKey: "ai_media", enabled: false }]]);
    expect(await status(act(fakeDb("superadmin").db, { tool: "ai-agency", id: ORG, action: "feature", target: "altceva:off" }))).toEqual([400, "Acțiunea nu este cunoscută."]);
    expect(cores.setFeature).toHaveBeenCalledTimes(1);
  });
  it("„Oprește tot” cere confirmarea care numește agenția; „Pornește tot” nu", async () => {
    const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "ai-agency", id: ORG });
    const items = view.sections.flatMap((s) => s.items);
    expect(items.find((i) => i.target === "all:off")?.ask?.question).toBe("Oprești toate funcțiile AI pentru Agenția Inventată?");
    expect(items.find((i) => i.target === "all:on")?.ask).toBeNull();
    expect(await status(act(fakeDb("superadmin").db, { tool: "ai-agency", id: ORG, action: "all", target: "all:off" }))).toEqual([400, SYSTEM_CONFIRM_FIRST]);
    expect(cores.setFeature).not.toHaveBeenCalled();
    await act(fakeDb("superadmin").db, { tool: "ai-agency", id: ORG, action: "all", target: "all:off", confirmed: true });
    expect(cores.setFeature).toHaveBeenCalledTimes(AI_FEATURE_KEYS.length);
  });
  it("o agenție care nu există este refuzată", async () => {
    expect(await status(mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "ai-agency", id: TRACK }))).toEqual([404, AI_TEXT.agencyGone]);
  });
});

describe("SA4 confirmări la ștergere și la acțiunile care nu se pot lua înapoi", () => {
  it("ștergerea unei piese: întrebarea numește piesa; fără confirmare nu se șterge nimic", async () => {
    const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "music-item", id: TRACK });
    const remove = view.sections.flatMap((s) => s.items).find((i) => i.id === "delete");
    expect(remove).toMatchObject({ danger: true, ask: { question: "Ștergi piesa „Piesă inventată”?", confirm: "Șterge" } });
    const fake = fakeDb("superadmin");
    expect(await status(act(fake.db, { tool: "music-item", id: TRACK, action: "delete" }))).toEqual([400, SYSTEM_CONFIRM_FIRST]);
    expect(await status(act(fake.db, { tool: "music-item", id: TRACK, action: "delete", confirmed: false }))).toEqual([400, SYSTEM_CONFIRM_FIRST]);
    expect([fake.writes, fake.removed]).toEqual([[], []]);
  });
  it("cu confirmare se șterg rândul și fișierele lui, iar telefonul se întoarce la listă", async () => {
    const fake = fakeDb("superadmin");
    const done = await act(fake.db, { tool: "music-item", id: TRACK, action: "delete", confirmed: true });
    expect(done).toMatchObject({ done: true, gone: true, view: null, message: MUSIC_TEXT.deleted });
    expect(fake.writes.map((w) => [w.table, w.op, w.id])).toEqual([["video_music_tracks", "delete", TRACK]]);
    expect(fake.removed).toEqual([[`tracks/${TRACK}.mp3`, `certificates/${TRACK}.pdf`]]);
  });
  it("anularea unei cereri de ștergere a contului numește persoana și agenția și cere confirmare", async () => {
    expect(deletionCancelAsk(REQUEST_ROW)).toMatchObject({ question: "Anulezi cererea de ștergere a contului Ana Probă?", warning: "Contul Ana Probă redevine activ, iar agenția Agenția Inventată repornește în starea dinaintea cererii. Anulează numai la cererea omului." });
    expect(await status(act(fakeDb("superadmin").db, { tool: "deletion-requests", action: "cancel", target: REQUEST }))).toEqual([400, SYSTEM_CONFIRM_FIRST]);
    expect(cores.cancelDeletion).not.toHaveBeenCalled();
    const done = await act(fakeDb("superadmin").db, { tool: "deletion-requests", action: "cancel", target: REQUEST, confirmed: true });
    expect(done.message).toBe(DELETION_TEXT.cancelled);
    expect(cores.cancelDeletion.mock.calls[0]?.slice(1)).toEqual([ME, REQUEST, null]);
  });
  it("importul nomenclatorului, lotul de coduri poștale, rularea unei surse, generarea cu AI și valorile din ordin cer confirmare", async () => {
    const asks: SystemActAsk[] = [
      { tool: "nomenclature", action: "import" }, { tool: "nomenclature", action: "postal" }, { tool: "nomenclature", action: "collector-run", target: "sursa-proba" },
      { tool: "music", action: "generate", values: { title: "Probă", style: "Calm", durationSec: "30" } }, { tool: "calculator", action: "reset" },
    ];
    for (const ask of asks) {
      const fake = fakeDb("superadmin");
      expect(await status(act(fake.db, ask))).toEqual([400, SYSTEM_CONFIRM_FIRST]);
      expect(fake.writes).toEqual([]);
    }
    for (const fn of [cores.importSiruta, cores.postal, cores.collectorRun, cores.generate]) expect(fn).not.toHaveBeenCalled();
  });
  it("importul confirmat citește fișierul prin adresa la care a venit cererea, ca pe site", async () => {
    const done = await act(fakeDb("superadmin").db, { tool: "nomenclature", action: "import", confirmed: true });
    expect(cores.importSiruta.mock.calls).toEqual([[ME, caller.origin]]);
    expect(done.message).toBe("Nomenclator actualizat: 42 județe, 3181 UAT-uri, 13750 localități. 1 anunțuri completate din 4 verificate.");
  });
});

describe("SA4 muzică, tarife, reclame și nomenclator", () => {
  it("adresa unei piese se semnează la cerere și pleacă numai în răspunsul acelei apăsări", async () => {
    const fake = fakeDb("superadmin");
    const view = await mobilePlatformSystemTool(fake.db, BASE, { tool: "music-item", id: TRACK });
    expect(JSON.stringify(view)).not.toContain("semnat=1");
    expect(JSON.stringify(view)).not.toContain("tracks/");
    const done = await act(fake.db, { tool: "music-item", id: TRACK, action: "listen" });
    expect(done.open).toBe(`https://fisiere.example.com/tracks/${TRACK}.mp3?semnat=1`);
    expect(JSON.stringify(done.view)).not.toContain("semnat=1");
  });
  it("mutarea schimbă locurile ca pe site, iar capătul listei nu scrie nimic", async () => {
    expect(musicMove([{ id: "a", position: 0 }, { id: "b", position: 1 }], "a", 1)).toEqual({ a: { id: "a", position: 1 }, b: { id: "b", position: 0 } });
    expect(musicMove([{ id: "a", position: 3 }, { id: "b", position: 3 }], "b", -1)).toEqual({ a: { id: "b", position: 0 }, b: { id: "a", position: 1 } });
    expect(musicMove([{ id: "a", position: 0 }], "a", -1)).toBeNull();
    const fake = fakeDb("superadmin");
    expect((await act(fake.db, { tool: "music-item", id: TRACK, action: "move", target: "up" })).done).toBe(false);
    expect(fake.writes).toEqual([]);
    await act(fake.db, { tool: "music-item", id: TRACK, action: "move", target: "down" });
    expect(fake.writes.map((w) => [w.op, w.id, w.value])).toEqual([["update", TRACK, { position: 1 }], ["update", TRACK2, { position: 0 }]]);
  });
  it("editarea unei piese trece prin regula paginii de pe site", async () => {
    const fake = fakeDb("superadmin");
    expect(await status(act(fake.db, { tool: "music-item", id: TRACK, action: "edit", values: { title: "", style: "Calm", sourceUrl: "", licenseKind: "Pixabay Content License" } }))).toEqual([400, "Completează titlul."]);
    expect(fake.writes).toEqual([]);
    await act(fake.db, { tool: "music-item", id: TRACK, action: "edit", values: { title: " Titlu nou de probă ", style: "Modern", artist: "", sourceUrl: "", licenseKind: "Altă licență", licenseOther: "Licență de probă" } });
    expect(fake.writes[0]).toMatchObject({ op: "update", id: TRACK, value: { title: "Titlu nou de probă", style: "Modern", artist: null, source_url: "", license: "Licență de probă" } });
  });
  it("tarifele greșite nu se salvează; cele bune trec prin verificarea site-ului", async () => {
    const good = Object.fromEntries(calculatorForm(DEFAULT_CALCULATOR_CONFIG).sections.flatMap((s) => s.fields.map((f) => [f.key, f.value])));
    expect(calculatorFormValues(good).bands.length).toBe(DEFAULT_CALCULATOR_CONFIG.bands.length);
    const fake = fakeDb("superadmin");
    const refused = await status(act(fake.db, { tool: "calculator", action: "rates", values: { ...good, bands: "abc; 1; 2" } }));
    expect(refused).toEqual([400, `${CALCULATOR_TEXT.refused} Pragul 1: completează toate cele trei valori cu numere.`]);
    expect(fake.writes).toEqual([]);
    const done = await act(fake.db, { tool: "calculator", action: "rates", values: good });
    expect(done.message).toBe(CALCULATOR_TEXT.saved);
    expect(fake.writes[0]).toMatchObject({ table: "home_calculator_settings", op: "upsert", value: { id: true, config: DEFAULT_CALCULATOR_CONFIG, updated_by: ME } });
  });
  it("reclamele: cheile conexiunii nu ajung în răspuns, iar lipsa conexiunii este spusă", async () => {
    const before = { ...process.env };
    process.env["GOOGLE_ADS_API_KEY"] = "cheie-inventata-123";
    process.env["LOVABLE_API_KEY"] = "alta-cheie-inventata-456";
    try {
      const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "ads", filters: { days: "30" } });
      expect(cores.ads.mock.calls[0]?.[0]).toBe(30);
      expect(view.empty).toEqual({ title: "Reclamele nu sunt conectate", description: "Reclamele nu sunt conectate încă." });
      expect(JSON.stringify(view)).not.toMatch(/cheie-inventata/);
      cores.ads.mockRejectedValue(new Error("boom cheie-inventata-123"));
      expect(JSON.stringify(await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "ads" }))).not.toMatch(/boom|cheie-inventata/);
    } finally {
      process.env = before;
    }
  });
  it("nomenclatorul: căutarea este curățată, o sursă oprită nu se rulează, iar un comutator trece la nucleul site-ului", async () => {
    const view = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "nomenclature", search: "Localitate%_';--" });
    expect(view.sections[0]).toMatchObject({ title: "Rezultatele căutării", items: [{ label: "Localitate Inventată, Județul Probă" }] });
    cores.collector.mockResolvedValue([{ key: "sursa-proba", label: "Sursă de probă", baseUrl: "https://exemplu.invalid", enabled: false, crawlDelayMs: 5000, maxPagesPerRun: 3, notes: null, robotsCheckedAt: null, hasAdapter: true, lastRun: null, itemsActive: 0 }]);
    const off = await mobilePlatformSystemTool(fakeDb("superadmin").db, BASE, { tool: "nomenclature" });
    expect(off.sections.flatMap((s) => s.items).find((i) => i.id === "collector-run")?.refusal).toBe("Activează sursa înainte de a o rula.");
    await act(fakeDb("superadmin").db, { tool: "nomenclature", action: "live", target: "portal-proba:on" });
    expect(cores.liveSet.mock.calls).toEqual([[{ key: "portal-proba", enabled: true }]]);
    expect(await status(act(fakeDb("superadmin").db, { tool: "nomenclature", action: "live:portal-proba", values: { timeoutMs: "10", radiusKm: "5", priceBandPercent: "40" } }))).toEqual([400, "Verifică valorile: timpul între 500 și 20000 ms, raza până la 200 km, banda între 5 și 200%."]);
    expect(cores.liveSet).toHaveBeenCalledTimes(1);
  });
  it("țintele și numerele venite de la telefon sunt citite strict", () => {
    expect([switchTarget("ai_media:on"), switchTarget("ai_media:poate"), switchTarget(undefined)]).toEqual([{ key: "ai_media", on: true }, null, null]);
    expect([wholeNumber("12", 0, 100), wholeNumber("-1", 0, 100), wholeNumber("1.5", 0, 100), wholeNumber("101", 0, 100), wholeNumber("", 0, 100)]).toEqual([12, null, null, null, null]);
  });
});

describe("SA4 meniul SuperAdmin de pe site, intrare cu intrare, față de aplicația de telefon", () => {
  const phone = readFileSync("expo/lib/platform.ts", "utf8");
  const phoneScreens = [...phone.matchAll(/screen\("([a-z-]+)",\s*([^,]+),\s*"([^"]+)"\)/g)].map((m) => ({ key: m[1] as string, screen: m[3] as string }));
  const webKey = (item: { to: unknown; hash?: string | undefined }) => `${String(item.to)}${item.hash ? `#${item.hash}` : ""}`;
  const menu = superadminNav.flatMap((group) => group.items.map((item) => ({ key: webKey(item), label: item.label })));
  const pages = readdirSync("src/routes/_authenticated").filter((f) => /^superadmin\.[a-z-]+(\.|$)/.test(f) && !/\.test\./.test(f)).map((f) => f.split(".")[1] as string);
  const pagePaths = [...new Set(pages.map((segment) => (segment === "index" || segment === "tsx" ? "/superadmin" : `/superadmin/${segment}`)))];
  const routeFile = (screen: string) => [`expo/app${screen}.tsx`, `expo/app${screen}/index.tsx`, `expo/app${screen.replace(/\/[^/]+$/, "")}/[tool].tsx`].some((file) => existsSync(file));

  it("fiecare intrare din meniul site-ului are ecran pe telefon sau o excepție scrisă, cu motiv", () => {
    expect(menu.length).toBeGreaterThan(20);
    const missing = menu.filter((item) => !(item.key in PLATFORM_MENU_ON_PHONE) && !(item.key in PLATFORM_MENU_EXCEPTIONS));
    expect(missing.map((item) => `${item.label} (${item.key}) nu are nici ecran pe telefon, nici excepție în src/lib/mobile-platform-menu.ts`)).toEqual([]);
    for (const item of menu) if (item.key in PLATFORM_MENU_ON_PHONE) expect([item.key, PLATFORM_MENU_ON_PHONE[item.key]?.label]).toEqual([item.key, item.label]);
  });
  it("fiecare pagină SuperAdmin de pe site, și cea fără intrare în meniu, este în listă", () => {
    const missing = pagePaths.filter((path) => !(path in PLATFORM_MENU_ON_PHONE) && !(path in PLATFORM_MENU_EXCEPTIONS));
    expect(missing.map((path) => `${path} nu are nici ecran pe telefon, nici excepție în src/lib/mobile-platform-menu.ts`)).toEqual([]);
    // „Date piață” este singura unealtă numai pentru SuperAdmin din afara meniului lui.
    expect(String(marketDataNavItem.to) in PLATFORM_MENU_EXCEPTIONS).toBe(true);
  });
  it("ecranul numit există cu adevărat: pe Acasă a administratorului și ca fișier al aplicației", () => {
    for (const [key, entry] of Object.entries(PLATFORM_MENU_ON_PHONE)) {
      if ("home" in entry) { expect(existsSync("expo/app/(tabs)/index.tsx")).toBe(true); continue; }
      expect([key, phoneScreens.some((s) => s.screen === entry.screen)]).toEqual([key, true]);
      expect([key, routeFile(entry.screen)]).toEqual([key, true]);
    }
    for (const [key, extra] of Object.entries(PLATFORM_PHONE_EXTRAS)) {
      expect([key, phoneScreens.find((s) => s.key === key)?.screen]).toEqual([key, extra.screen]);
      expect([key, extra.from in PLATFORM_MENU_ON_PHONE, routeFile(extra.screen)]).toEqual([key, true, true]);
    }
  });
  it("o excepție are un motiv adevărat, nu este și pe telefon, și nu rămâne după ce unealta dispare de pe site", () => {
    const known = new Set([...menu.map((item) => item.key), ...pagePaths, String(marketDataNavItem.to)]);
    for (const [key, reason] of Object.entries(PLATFORM_MENU_EXCEPTIONS)) {
      expect([key, reason.trim().length >= 40, key in PLATFORM_MENU_ON_PHONE, known.has(key)]).toEqual([key, true, false, true]);
    }
    expect(Object.keys(PLATFORM_MENU_ON_PHONE).filter((key) => !known.has(key))).toEqual([]);
  });
  it("o unealtă nouă pe site, fără ecran și fără excepție, face testul să pice", () => {
    const withNew = [...menu, { key: "/superadmin/unealta-noua", label: "Unealtă nouă" }];
    expect(withNew.filter((item) => !(item.key in PLATFORM_MENU_ON_PHONE) && !(item.key in PLATFORM_MENU_EXCEPTIONS)).map((item) => item.key)).toEqual(["/superadmin/unealta-noua"]);
  });
  it("pe Acasă a administratorului nu există o unealtă care să nu fie în listă", () => {
    const listed = new Set([...Object.values(PLATFORM_MENU_ON_PHONE).flatMap((e) => ("screen" in e ? [e.screen] : [])), ...Object.values(PLATFORM_PHONE_EXTRAS).map((e) => e.screen), "/notification-settings"]);
    expect(phoneScreens.filter((s) => !listed.has(s.screen)).map((s) => s.key)).toEqual([]);
  });
});

describe("SA4 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const NEW = ["getMobilePlatformSystemTool", "actMobilePlatformSystemTool"];
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };
  // Versiunea publicată (`6e1a6d19`) și cea salvată după SA3 (`e5bdaf4c`).
  const published = read("6e1a6d19"), before = read("e5bdaf4c");

  it("nimic din ce folosesc versiunile instalate nu lipsește și nu s-a schimbat", () => {
    expect(contractBreaks(published, now)).toEqual([]);
    expect(contractBreaks(before, now)).toEqual([]);
    expect(now.apiVersion).toEqual(published.apiVersion);
  });
  it("operațiile noi sunt exact cele ale SA4, toate cu autentificare, iar cele vechi au rămas neatinse", () => {
    const old = new Map(before.operations.map((op) => [op.name, JSON.stringify([op.method, op.path, op.input, op.output, op.public])]));
    expect(now.operations.filter((op) => !old.has(op.name)).map((op) => op.name).sort()).toEqual([...NEW].sort());
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect([op.name, op.public, op.path]).toEqual([op.name, false, "/api/public/mobile/platform/system-tools"]);
    expect(now.operations.filter((op) => old.has(op.name) && old.get(op.name) !== JSON.stringify([op.method, op.path, op.input, op.output, op.public])).map((op) => op.name)).toEqual([]);
  });
});
