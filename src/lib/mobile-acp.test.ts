// MB8 — operațiile ACP ale aplicației de telefon. Analize, proprietăți și agenți fictivi, bază de date simulată în
// memorie; motorul, raportul și verificarea AI sunt nucleele site-ului, aici simulate, ca să se vadă că telefonul le
// cheamă pe ele și nu calculează nimic. Fără rețea, AI, portaluri sau emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcpAnalysisView } from "@/lib/acp/analyses.functions";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  active: vi.fn(), tables: {} as Record<string, Record<string, unknown>[]>, feature: vi.fn(), lock: vi.fn(),
  create: vi.fn(), get: vi.fn(), rerun: vi.fn(), override: vi.fn(), versions: vi.fn(), newVersion: vi.fn(),
  reports: vi.fn(), generate: vi.fn(), url: vi.fn(), review: vi.fn(),
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/lib/acp/analyses.functions", () => ({
  createAcpAnalysisCore: mocks.create, getAcpAnalysisCore: mocks.get, rerunAcpAnalysisCore: mocks.rerun, setAcpComparableOverrideCore: mocks.override,
  listAcpVersionsCore: mocks.versions, recalculateAcpAsNewVersionCore: mocks.newVersion,
}));
vi.mock("@/lib/acp/reports.functions", () => ({ listAcpReportsCore: mocks.reports, generateAcpReportCore: mocks.generate, acpReportUrlCore: mocks.url }));
vi.mock("@/lib/acp/ai.functions", () => ({ reviewAcpComparablesCore: mocks.review }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: mocks.feature }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.lock } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), other: id(901) };
const U = { agent: id(1), stranger: id(2) };
const A = { flat: id(10), thin: id(11), old: id(12), foreign: id(13) };
const P = { flat: id(20), house: id(21), archived: id(22), foreign: id(23) };
const orgOf: Record<string, string> = { [U.agent]: ORG.mine, [U.stranger]: ORG.other };

/** Un mic PostgREST în memorie; rândurile altei agenții nu se văd, ca sub RLS. */
function client(userId: string) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const sorts: [string, boolean][] = [];
    let window: [number, number] | null = null;
    let one = false;
    const run = () => {
      const all = (mocks.tables[table] ?? []).filter((r) => (r["organization_id"] === undefined || r["organization_id"] === orgOf[userId]) && filters.every((f) => f(r)));
      for (const [column, asc] of [...sorts].reverse()) all.sort((a, b) => (a[column]! < b[column]! ? -1 : a[column]! > b[column]! ? 1 : 0) * (asc ? 1 : -1));
      const page = window ? all.slice(window[0], window[1] + 1) : all;
      return { data: one ? (page[0] ?? null) : page, error: null, count: all.length };
    };
    const has = (column: string, text: string) => (r: Row) => String(r[column] ?? "").toLowerCase().includes(text.replaceAll("%", "").toLowerCase());
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      order: (column: string, o?: { ascending?: boolean }) => { sorts.push([column, o?.ascending !== false]); return chain; },
      limit: (n: number) => { window = [0, n - 1]; return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      ilike: (c: string, v: string) => { filters.push(has(c, v)); return chain; },
      or: (text: string) => { const any = text.split(",").map((part) => { const [column = "", , ...rest] = part.split("."); return has(column, rest.join(".")); }); filters.push((r) => any.some((f) => f(r))); return chain; },
      maybeSingle: () => { one = true; return chain; },
    };
    return chain;
  };
  return { from, rpc: (name: string) => Promise.resolve({ data: name === "current_org" ? (orgOf[userId] ?? null) : null, error: null }) } as never;
}

const analysis = (key: string, n: number, extra: Row = {}): Row => ({
  id: key, organization_id: ORG.mine, title: `ACP · Apartament ${n}`, status: "completed", comparables_count: 8, estimated_value: 100000 + n,
  created_at: `2026-11-${String(n).padStart(2, "0")}T10:00:00.000Z`, median_price_per_sqm: 1850, property_id: P.flat, version: 1, analysis_data: {}, ...extra,
});
const property = (key: string, title: string, extra: Row = {}): Row => ({
  id: key, organization_id: ORG.mine, title, reference: `HB-${title.length}`, property_type: "apartment", transaction_kind: "sale", city: "Cluj-Napoca", county: "Cluj", district: "Mărăști",
  lat: null, lng: null, rooms: 2, usable_surface: 54, surface: 60, floor: 3, building_floors: 8, build_year: 2015, finish_state: "finisat", parking: null, parking_spaces: null, balcony: null, furnishing: null,
  price: 120000, currency: "EUR", archived_at: null, created_at: "2026-10-01T10:00:00.000Z", ...extra,
});

const comparable = (key: string, extra: Record<string, unknown> = {}) => ({
  id: `row-${key}`, key, sourceType: "portal", sourceName: "Piață", propertyId: null, marketListingId: null, title: `Comparabil ${key}`, locationLabel: "Mărăști, Cluj-Napoca", imagePath: null, imageUrl: null,
  url: "https://exemplu.test/anunt", subject: { rooms: 2, usableArea: 52, floor: 2, constructionYear: 2014, condition: "finisat", price: 118000, currency: "EUR" }, similarityScore: 91,
  components: { location: 100, area: 95 }, tier: "direct", adjustments: [{ factor: "area", label: "Suprafață utilă", basis: "2 mp în plus la proprietatea ta", percent: null, amount: 4200 }, { factor: "floor", label: "Etaj", basis: "un etaj diferență", percent: -1.5, amount: -1770 }],
  adjustmentAmount: 2430, adjustmentPercent: 2.06, skippedAdjustments: [], adjustedPrice: 120430, adjustedPricePerSqm: 2230, isOutlier: false, outlierReason: null, isSelected: true,
  selectionReason: "Scor 91: comparabil direct.", manualOverride: null, dataQuality: { score: 90 }, freshness: { score: 90 }, priceHistory: {}, relevanceScore: 90, ...extra,
});
const view = (extra: Partial<AcpAnalysisView> = {}): AcpAnalysisView => ({
  id: A.flat, title: "ACP · Apartament Mărăști", status: "completed", version: 2, errorMessage: null, createdAt: "2026-11-10T10:00:00.000Z", lastRunAt: "2026-11-10T10:00:05.000Z", propertyId: P.flat,
  target: { title: "Apartament Mărăști", reference: "HB-1", locationLabel: "Mărăști, Cluj-Napoca", capturedAt: "2026-11-10T10:00:00.000Z", subject: { rooms: 2, usableArea: 54, floor: 3, constructionYear: 2015, condition: "finisat", price: 125000, currency: "EUR" }, pricePerSqm: 2315 },
  sources: { own_properties: true }, sourceStats: [], engineVersion: 5, timeAdjustment: null, marketQueryContexts: [],
  statistics: { medianPricePerSqm: 2230, averagePricePerSqm: 2190 } as never,
  estimate: { estimatedValue: 120400, estimatedMin: 114000, estimatedMax: 126500, recommendedListingPrice: 124000 } as never,
  confidence: { score: 72, quantity: 60, quality: 80, dispersion: 75, notes: ["Puține comparabile directe."] } as never,
  explanation: ["Am găsit 12 candidați în sursele alese.", "Am folosit 2 comparabile."], quality: null, advanced: null, calibration: null, sanityCheck: null,
  comparables: [comparable("a"), comparable("b", { isSelected: false, tier: "excluded", similarityScore: 61, manualOverride: "exclude", adjustments: [], adjustmentAmount: null })] as never,
  aiConfigured: true, ai: null, aiReview: null, ...extra,
});

const load = () => import("./mobile-acp.server");
const refused = async (run: Promise<unknown>) => run.then(() => null, (e: { status?: number; message?: string }) => ({ status: e.status, message: e.message }));

beforeEach(() => {
  for (const mock of Object.values(mocks)) if (typeof mock === "function") mock.mockReset();
  mocks.active.mockResolvedValue(undefined);
  mocks.feature.mockResolvedValue(true);
  mocks.lock.mockResolvedValue({ data: true, error: null });
  mocks.tables["acp_analyses"] = [
    analysis(A.flat, 10), analysis(A.thin, 11, { title: "ACP · Casă Florești", comparables_count: 0, estimated_value: null, median_price_per_sqm: null, property_id: P.house }),
    analysis(A.old, 2, { status: "draft" }), analysis(A.foreign, 12, { organization_id: ORG.other, title: "ACP · Străin" }),
    ...Array.from({ length: 30 }, (_, i) => analysis(id(100 + i), 1, { title: `ACP · Serie ${i}`, created_at: `2026-09-01T10:${String(i).padStart(2, "0")}:00.000Z` })),
  ];
  mocks.tables["properties"] = [property(P.flat, "Apartament Mărăști"), property(P.house, "Casă Florești", { usable_surface: null, surface: null, price: null }), property(P.archived, "Arhivat", { archived_at: "2026-01-01T00:00:00.000Z" }), property(P.foreign, "Străină", { organization_id: ORG.other })];
  mocks.tables["ai_credit_costs"] = [];
});

describe("lista analizelor", () => {
  it("arată analizele agenției, cele mai noi primele, cu rândul de pe site, câte 30", async () => {
    const m = await load();
    const page = await m.mobileAcpList(client(U.agent), U.agent, {});
    expect(page.total).toBe(33);
    expect(page.analyses).toHaveLength(30);
    expect(page.nextOffset).toBe(30);
    expect(page.analyses[0]).toMatchObject({ id: A.thin, title: "ACP · Casă Florești", statusLabel: "Finalizată", tone: "success", value: null });
    expect(page.analyses[0]?.line).toBe("11.11.2026 · 0 comparabile");
    expect(page.analyses[1]?.line).toMatch(/^10\.11\.2026 · 8 comparabile · median 1\.850\s(?:€|EUR)\/mp$/);
    expect(page.analyses[1]?.value).toMatch(/^100\.010\s(?:€|EUR)$/);
    expect(page.analyses.some((a) => a.id === A.foreign)).toBe(false);
    const rest = await m.mobileAcpList(client(U.agent), U.agent, { offset: 30 });
    expect(rest.analyses).toHaveLength(3);
    expect(rest.nextOffset).toBeNull();
  });

  it("caută după titlu, filtrează după proprietate și numește starea", async () => {
    const m = await load();
    expect((await m.mobileAcpList(client(U.agent), U.agent, { q: "florești" })).analyses.map((a) => a.id)).toEqual([A.thin]);
    expect((await m.mobileAcpList(client(U.agent), U.agent, { propertyId: P.house })).total).toBe(1);
    const draft = (await m.mobileAcpList(client(U.agent), U.agent, { q: "Apartament 2" })).analyses[0];
    expect(draft).toMatchObject({ statusLabel: "Ciornă", tone: "neutral" });
    expect((await m.mobileAcpList(client(U.stranger), U.stranger, {})).analyses.map((a) => a.id)).toEqual([A.foreign]);
  });
});

describe("analiză nouă", () => {
  it("dă proprietățile nearhivate ale agentului, cu rândurile de pe site, și sursele bifate", async () => {
    const m = await load();
    const form = await m.mobileAcpForm(client(U.agent), U.agent, { propertyId: P.house });
    expect(form.properties.map((p) => p.id)).toEqual([P.house, P.flat]);
    expect(form.properties[1]?.label).toBe("HB-18 · Apartament Mărăști");
    expect(form.properties[1]?.rows.map((r) => r.label)).toEqual(["Camere", "Suprafață utilă", "Etaj", "Zonă", "An construcție", "Stare", "Preț", "Preț / mp"]);
    expect(form.properties[1]?.rows[1]?.value).toBe("54 mp");
    expect(form.properties[0]?.rows[1]?.value).toBe("—");
    expect(form.sources).toEqual([
      { key: "own_properties", name: "Proprietățile mele", description: "Portofoliul agenției tale, inclusiv istoricul de prețuri.", enabled: true },
      { key: "collaboration", name: "Colaborare", description: "Ofertele deschise colaborării de către agențiile partenere.", enabled: true },
      { key: "portal", name: "Portaluri", description: "Oferte de piață — particulari și agenții.", enabled: true },
    ]);
    expect((await m.mobileAcpForm(client(U.agent), U.agent, { q: "casă" })).properties.map((p) => p.id)).toEqual([P.house]);
  });

  it("creează prin nucleul site-ului, cu sursele validate ca pe site", async () => {
    const m = await load();
    mocks.create.mockResolvedValue({ analysisId: A.flat });
    const db = client(U.agent);
    expect(await m.mobileAcpCreate(db, U.agent, { propertyId: P.flat, title: "  ", sources: { own_properties: true, portal: false } })).toEqual({ id: A.flat, message: "Analiză finalizată" });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledWith({ context: { userId: U.agent, supabase: db }, data: { propertyId: P.flat, sources: { own_properties: true, portal: false } } });
    await m.mobileAcpCreate(db, U.agent, { propertyId: P.flat, title: "Evaluare client" });
    expect(mocks.create.mock.calls[1]?.[0].data).toEqual({ propertyId: P.flat, sources: { own_properties: true }, title: "Evaluare client" });
  });

  it("refuză o sursă necunoscută și spune propoziția regulii, nu textul tehnic", async () => {
    const m = await load();
    expect(await refused(m.mobileAcpCreate(client(U.agent), U.agent, { propertyId: P.flat, sources: { facebook: true } }))).toEqual({ status: 422, message: "Sursele alese nu sunt valide." });
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.create.mockRejectedValue(new Error("Proprietatea este arhivată. Reactivează-o în portofoliu pentru a porni o analiză comparativă nouă."));
    expect(await refused(m.mobileAcpCreate(client(U.agent), U.agent, { propertyId: P.archived }))).toMatchObject({ status: 409, message: expect.stringContaining("Proprietatea este arhivată.") });
    mocks.create.mockRejectedValue(new Error("Proprietatea analizată nu a fost găsită în agenția ta."));
    expect(await refused(m.mobileAcpCreate(client(U.stranger), U.stranger, { propertyId: P.flat }))).toEqual({ status: 404, message: "Proprietatea analizată nu a fost găsită în agenția ta." });
    mocks.create.mockRejectedValue(new Error('duplicate key value violates unique constraint "acp_analyses_pkey"'));
    expect(await refused(m.mobileAcpCreate(client(U.agent), U.agent, { propertyId: P.flat }))).toEqual({ status: 409, message: "Analiza nu a putut fi finalizată." });
  });
});

describe("rezultatul", () => {
  it("poartă valorile și textele serverului, fără niciun calcul pe telefon", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view());
    const detail = await m.mobileAcp(client(U.agent), U.agent, A.flat);
    expect(detail).toMatchObject({ eyebrow: "ACP · versiunea 2", statusLabel: "Finalizată", tone: "success", error: null, notice: null, warning: null, rerunLabel: "Recalculează" });
    expect(detail.description).toMatch(/^Ultima rulare: 10 nov\. 2026, 12:00\. Toate scorurile sunt deterministe și reproductibile\.$/);
    expect(detail.badges.map((b) => b.label)).toEqual(["1 comparabile folosite", "Metodologie v5 · cu ajustare în timp", "Încredere 72/100"]);
    const [value, recommended, sqm, confidence] = detail.result;
    expect(value).toMatchObject({ label: "Valoare estimată · Calcul ACP", strong: true });
    expect(value?.value).toMatch(/^120\.400\s(?:€|EUR)$/);
    expect(value?.hint).toMatch(/^interval 114\.000\s(?:€|EUR) – 126\.500\s(?:€|EUR)$/);
    expect(recommended?.value).toMatch(/^124\.000\s(?:€|EUR)$/);
    expect(sqm?.value).toMatch(/^2230\s(?:€|EUR)\/mp$|^2\.230\s(?:€|EUR)\/mp$/);
    expect(confidence).toMatchObject({ value: "72/100", hint: "cantitate 60 · calitate 80 · dispersie 75" });
    expect(detail.explanation).toEqual(["Am găsit 12 candidați în sursele alese.", "Am folosit 2 comparabile."]);
    expect(detail.notes).toEqual(["Puține comparabile directe."]);
    expect(detail.thresholds).toBe("Peste 85 puncte: comparabil direct. Între 70 și 85: secundar. Sub 70: exclus automat.");
    expect(detail.target.rows.map((r) => r.label)).toEqual(["Camere", "Suprafață utilă", "Etaj", "An construcție", "Stare", "Preț actual", "Preț / mp actual"]);
    expect(detail.chart.rows).toHaveLength(1);
    expect(detail.chart.rows[0]?.share).toBe(96);
  });

  it("spune explicația de pe site când datele nu ajung pentru o estimare", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view({ estimate: { estimatedValue: null, estimatedMin: null, estimatedMax: null, recommendedListingPrice: null } as never, statistics: null, confidence: null, comparables: [] }));
    const detail = await m.mobileAcp(client(U.agent), U.agent, A.thin);
    expect(detail.notice).toBe("Nu există suficiente comparabile pentru o estimare. Adaugă proprietăți similare sau configurează surse de piață, apoi recalculează.");
    expect(detail.result.map((r) => r.value)).toEqual(["—", "—", "—", "—"]);
    expect(detail.result[0]?.hint).toBe("interval indisponibil");
    expect(detail.comparablesEmpty).toContain("Nu s-a găsit niciun candidat");
    expect(detail.chartEmpty).toBe("Nu există comparabile folosite. Include manual comparabile sau adaugă surse noi.");
    expect(detail.review?.canRun).toBe(false);
  });

  it("arată eroarea rulării și avertismentul față de prețul de listare", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view({ errorMessage: "Analiza nu a putut fi finalizată.", sanityCheck: { listingPrice: 160000, estimatedValue: 120400, deviationPercent: -25, causes: ["Comparabile din altă zonă."] } }));
    const detail = await m.mobileAcp(client(U.agent), U.agent, A.flat);
    expect(detail.error).toBe("Analiza nu a putut fi finalizată.");
    expect(detail.warning?.title).toMatch(/^Estimarea diferă cu -25% față de prețul de listare \(160\.000\s(?:€|EUR)\)\. Verifică comparabilele\.$/);
    expect(detail.warning?.causes).toEqual(["Comparabile din altă zonă."]);
  });

  it("nu arată analiza altei agenții", async () => {
    const m = await load();
    mocks.get.mockRejectedValue(new Error("Analiza nu a fost găsită în agenția ta."));
    expect(await refused(m.mobileAcp(client(U.stranger), U.stranger, A.flat))).toEqual({ status: 404, message: "Analiza nu a fost găsită. Este posibil să fi fost ștearsă sau să aparțină altei agenții." });
  });
});

describe("comparabilele", () => {
  it("au rândurile, etichetele și butoanele de pe site", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view());
    const { comparables, comparablesNote } = await m.mobileAcp(client(U.agent), U.agent, A.flat);
    expect(comparablesNote).toBe("Ordonate după scorul de similaritate. Poți include sau exclude manual orice comparabil — analiza se recalculează.");
    const [used, excluded] = comparables;
    expect(used).toMatchObject({ key: "a", source: "Piață · Mărăști, Cluj-Napoca", facts: "2 camere · 52 mp · etaj 2 · 2014 · finisat", reason: "Scor 91: comparabil direct.", score: 91, selected: true, url: "https://exemplu.test/anunt" });
    expect(used?.badges).toEqual([{ label: "Comparabil direct", tone: "success" }]);
    expect(used?.actions).toEqual([{ override: "exclude", label: "Exclude" }]);
    expect(used?.price).toMatch(/^120\.430\s(?:€|EUR)$/);
    expect(used?.listed).toMatch(/^preț listat 118\.000\s(?:€|EUR)$/);
    expect(used?.perSqm).toMatch(/\/mp ajustat$/);
    expect(used?.scores[0]).toEqual({ label: "Locație (25%)", value: "100" });
    expect(used?.scores[2]).toEqual({ label: "Număr camere (15%)", value: "—" });
    expect(used?.adjustments.map((a) => [a.label, a.positive])).toEqual([["Suprafață utilă", true], ["Etaj", false]]);
    expect(used?.adjustments[0]?.amount).toMatch(/^\+4200\s(?:€|EUR)$|^\+4\.200\s(?:€|EUR)$/);
    expect(used?.adjustmentsTotal).toMatch(/^Total ajustări: \+2430\s(?:€|EUR) \(2\.06%\)$|^Total ajustări: \+2\.430\s(?:€|EUR) \(2\.06%\)$/);
    expect(excluded?.badges.map((b) => b.label)).toEqual(["Exclus din analiza principală", "Exclus manual"]);
    expect(excluded?.actions).toEqual([{ override: "include", label: "Include" }, { override: "auto", label: "Revino la automat" }]);
    expect(excluded?.adjustmentsEmpty).toBe("Nicio ajustare: caracteristicile sunt echivalente sau datele lipsesc.");
  });

  it("exclude prin nucleul site-ului, o singură dată, și spune refuzul versiunii blocate", async () => {
    const m = await load();
    mocks.override.mockResolvedValue({ ok: true });
    const db = client(U.agent);
    expect(await m.mobileAcpOverride(db, U.agent, { id: A.flat, key: "a", override: "exclude" })).toEqual({ ok: true, message: "Comparabil actualizat" });
    expect(mocks.override).toHaveBeenCalledTimes(1);
    expect(mocks.override).toHaveBeenCalledWith({ context: { userId: U.agent, supabase: db }, data: { analysisId: A.flat, comparableKey: "a", override: "exclude" } });
    const locked = "Această versiune are deja un livrabil (raport sau interpretare AI) și rămâne neschimbată. Folosește opțiunea de recalculare cu date actuale pentru o versiune nouă.";
    mocks.override.mockRejectedValue(new Error(locked));
    expect(await refused(m.mobileAcpOverride(db, U.agent, { id: A.flat, key: "a", override: "auto" }))).toEqual({ status: 409, message: locked });
  });

  it("reia analiza prin nucleul site-ului și refuză o rulare deja pornită", async () => {
    const m = await load();
    mocks.rerun.mockResolvedValue({ ok: true });
    expect(await m.mobileAcpRerun(client(U.agent), U.agent, A.flat)).toEqual({ ok: true, message: "Analiză recalculată" });
    mocks.rerun.mockRejectedValue(new Error("Analiza rulează deja. Așteaptă finalizarea ei."));
    expect(await refused(m.mobileAcpRerun(client(U.agent), U.agent, A.flat))).toEqual({ status: 409, message: "Analiza rulează deja. Așteaptă finalizarea ei." });
    expect(mocks.rerun).toHaveBeenCalledTimes(2);
  });
});

describe("verificarea AI", () => {
  it("spune costul de pe site înainte și lipsește când funcția e oprită", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view());
    expect((await m.mobileAcp(client(U.agent), U.agent, A.flat)).review).toEqual({ label: "Verificare AI", cost: 2, note: "Verificarea AI consumă 2 credite AI. Nimic nu se exclude automat — tu decizi.", canRun: true });
    mocks.tables["ai_credit_costs"] = [{ action: "text_standard", credits: 3 }, { action: "text_fast", credits: 1 }];
    expect((await m.mobileAcp(client(U.agent), U.agent, A.flat)).review?.cost).toBe(3);
    mocks.feature.mockResolvedValue(false);
    expect((await m.mobileAcp(client(U.agent), U.agent, A.flat)).review).toBeNull();
    mocks.get.mockResolvedValue(view({ lastRunAt: null }));
    mocks.feature.mockResolvedValue(true);
    expect((await m.mobileAcp(client(U.agent), U.agent, A.flat)).review).toBeNull();
  });

  it("arată verdictele salvate pe comparabile", async () => {
    const m = await load();
    mocks.get.mockResolvedValue(view({ aiReview: { reviewedAt: "2026-11-10T10:05:00.000Z", analysisVersion: 2, provider: "x", model: "y", promptVersion: "z", costUsd: 0, items: { a: { verdict: "suspect", reason: "Preț mult sub zonă." }, b: { verdict: "ok", reason: null } } } }));
    const detail = await m.mobileAcp(client(U.agent), U.agent, A.flat);
    expect(detail.comparablesNote).toMatch(/^Verificare AI din 10 nov\. 2026, 12:05: 1 suspecte\. Nimic nu se exclude automat/);
    expect(detail.comparables[0]).toMatchObject({ suspect: true, review: "Verificare AI: Preț mult sub zonă." });
    expect(detail.comparables[0]?.badges.map((b) => b.label)).toContain("Suspect (AI)");
    expect(detail.comparables[1]).toMatchObject({ suspect: false, review: null });
    mocks.feature.mockResolvedValue(false);
    expect((await m.mobileAcp(client(U.agent), U.agent, A.flat)).comparables[0]).toMatchObject({ suspect: false, review: null });
  });

  it("cheamă regula site-ului o singură dată; cererea repetată nu consumă a doua oară", async () => {
    const m = await load();
    mocks.review.mockImplementation(async () => {
      const row = mocks.tables["acp_analyses"]!.find((r) => r["id"] === A.flat)!;
      row["analysis_data"] = { aiReview: { reviewedAt: new Date().toISOString(), analysisVersion: 1, items: { a: { verdict: "suspect" }, b: { verdict: "ok" } } } };
      return { status: "ok", review: {}, suspectCount: 1 };
    });
    const first = await m.mobileAcpReview(client(U.agent), U.agent, A.flat);
    expect(first).toEqual({ ok: true, message: "Verificare AI: 1 comparabile suspecte. Decizi tu dacă le excluzi." });
    expect(await m.mobileAcpReview(client(U.agent), U.agent, A.flat)).toEqual(first);
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.lock).toHaveBeenCalledTimes(1);
    expect(mocks.lock).toHaveBeenCalledWith("rate_limit_hit", { _bucket: `acp_ai_review:once:${A.flat}`, _limit: 1, _window_seconds: 30 });
  });

  it("refuză a doua cerere sosită cât prima încă lucrează, fără apel la AI", async () => {
    const m = await load();
    mocks.lock.mockResolvedValue({ data: false, error: null });
    expect(await refused(m.mobileAcpReview(client(U.agent), U.agent, A.flat))).toEqual({ status: 409, message: "Verificarea AI este deja în curs. Așteaptă câteva secunde și reîncarcă analiza." });
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("o verificare veche sau a altei versiuni nu se refolosește", async () => {
    const { reusableAcpReview } = await import("./mobile-acp");
    const now = new Date("2026-11-10T10:10:00.000Z");
    expect(reusableAcpReview({ reviewedAt: "2026-11-10T10:09:00.000Z", analysisVersion: 2 }, 2, now)).toBe(true);
    expect(reusableAcpReview({ reviewedAt: "2026-11-10T10:07:59.000Z", analysisVersion: 2 }, 2, now)).toBe(false);
    expect(reusableAcpReview({ reviewedAt: "2026-11-10T10:09:00.000Z", analysisVersion: 1 }, 2, now)).toBe(false);
    expect(reusableAcpReview(null, 2, now)).toBe(false);
  });

  it("fără credite: mesajul exact al site-ului, fără verificare salvată", async () => {
    const m = await load();
    const exhausted = "Ai folosit creditele AI incluse luna aceasta (300/300). Se resetează pe 1 decembrie. Administratorul agenției poate solicita credite suplimentare.";
    mocks.review.mockResolvedValue({ status: "failed", message: exhausted });
    expect(await m.mobileAcpReview(client(U.agent), U.agent, A.flat)).toEqual({ ok: false, message: exhausted });
  });

  it("nu verifică analiza altei agenții", async () => {
    const m = await load();
    expect(await refused(m.mobileAcpReview(client(U.stranger), U.stranger, A.flat))).toMatchObject({ status: 404 });
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
});

const version = (key: string, n: number, extra: Record<string, unknown> = {}) => ({
  id: key, version: n, engineVersion: 5, status: "completed", errorMessage: null, createdAt: "2026-11-10T10:00:00.000Z", snapshotAt: `2026-11-1${n}T10:00:00.000Z`, createdByName: "Ana Pop",
  estimatedValue: 120000, estimatedMin: 114000, estimatedMax: 126000, recommendedListingPrice: 124000, medianPricePerSqm: 2230, averagePricePerSqm: 2190, confidenceScore: 72, comparablesCount: 8, comparablesUsed: 5, currency: "EUR", sources: [], ai: null, ...extra,
});

describe("versiunile", () => {
  it("au rândurile de pe site și spun când se vede un snapshot istoric", async () => {
    const m = await load();
    mocks.versions.mockResolvedValue({ rootAnalysisId: A.old, currentId: A.old, currentVersion: 1, latestVersionId: A.flat, versions: [version(A.flat, 2, { errorMessage: "x", confidenceScore: null }), version(A.old, 1)] });
    const out = await m.mobileAcpVersions(client(U.agent), U.agent, A.old);
    expect(out).toMatchObject({ currentId: A.old, latestId: A.flat, historic: "Vizualizezi un snapshot istoric. Există o versiune mai nouă a acestei analize.", empty: null, newVersionLabel: "Recalculează cu date actuale" });
    expect(out.versions[0]).toMatchObject({ id: A.flat, title: "Versiunea 2", current: false, line: "Date piață la data de 12 nov. 2026, 12:00 · Ana Pop" });
    expect(out.versions[0]?.badges.map((b) => b.label)).toEqual(["Metodologie v5 · cu ajustare în timp", "Eșuată"]);
    expect(out.versions[0]?.rows[3]).toEqual({ label: "Încredere", value: "—" });
    expect(out.versions[1]?.badges[0]).toEqual({ label: "Afișată", tone: "info" });
    expect(out.versions[1]?.rows[0]).toEqual({ label: "Comparabile", value: "5/8" });
  });

  it("versiunea nouă vine de la nucleul site-ului, și când rularea ei eșuează", async () => {
    const m = await load();
    mocks.newVersion.mockResolvedValue({ analysisId: A.thin, version: 3, rootAnalysisId: A.old, ok: true, errorMessage: null });
    expect(await m.mobileAcpNewVersion(client(U.agent), U.agent, A.flat)).toEqual({ id: A.thin, ok: true, message: "Versiunea 3 a fost creată" });
    mocks.newVersion.mockResolvedValue({ analysisId: A.thin, version: 4, rootAnalysisId: A.old, ok: false, errorMessage: null });
    expect(await m.mobileAcpNewVersion(client(U.agent), U.agent, A.flat)).toEqual({ id: A.thin, ok: false, message: "Versiunea 4 nu a putut fi finalizată: date insuficiente. Versiunea anterioară rămâne neschimbată." });
    mocks.newVersion.mockRejectedValue(new Error("Prea multe recalculări în ultima oră. Încearcă din nou mai târziu."));
    expect(await refused(m.mobileAcpNewVersion(client(U.agent), U.agent, A.flat))).toEqual({ status: 409, message: "Prea multe recalculări în ultima oră. Încearcă din nou mai târziu." });
  });
});

describe("raportul", () => {
  const report = (key: string, extra: Record<string, unknown> = {}) => ({ id: key, analysisId: A.flat, analysisVersion: 2, reportNumber: 1, status: "ready", errorMessage: null, generatedAt: "2026-11-12T08:00:00.000Z", createdAt: "2026-11-12T07:59:00.000Z", snapshotAt: "2026-11-12T10:00:00.000Z", fileSizeBytes: 1000, hasFile: true, title: "t", ...extra });

  it("listează versiunile de ales și rapoartele, cu stările de pe site", async () => {
    const m = await load();
    mocks.versions.mockResolvedValue({ versions: [version(A.flat, 2), version(A.old, 1)] });
    mocks.reports.mockResolvedValue({ reports: [report(id(50)), report(id(51), { status: "failed", hasFile: false, errorMessage: "Raportul nu a putut fi generat.", reportNumber: 2 }), report(id(52), { status: "generating", hasFile: false, reportNumber: 3 })] });
    const out = await m.mobileAcpReports(client(U.agent), U.agent, A.flat);
    expect(out.versions[0]).toEqual({ id: A.flat, label: "Versiunea 2 (curentă) · 12 nov. 2026, 12:00", line: "Date piață la data de 12 nov. 2026, 12:00 · 5 comparabile folosite" });
    expect(out.versions[1]?.label).toBe("Versiunea 1 · 11 nov. 2026, 12:00");
    expect(out.reports.map((r) => [r.title, r.stateLabel, r.tone, r.hasFile])).toEqual([
      ["Raport nr. 1 · versiunea 2", "Disponibil", "success", true], ["Raport nr. 2 · versiunea 2", "Eșuat", "warning", false], ["Raport nr. 3 · versiunea 2", "În generare", "neutral", false],
    ]);
    expect(out.reports[0]?.line).toBe("Generat 12 nov. 2026, 10:00 · date piață 12 nov. 2026, 12:00");
    expect(out.reports[1]?.error).toBe("Raportul nu a putut fi generat.");
  });

  it("generează cu generatorul site-ului și spune motivul când nu se poate", async () => {
    const m = await load();
    const db = client(U.agent);
    mocks.generate.mockResolvedValue({ report: {}, ok: true, errorMessage: null });
    expect(await m.mobileAcpReport(db, U.agent, { id: A.flat })).toEqual({ ok: true, message: "Raport generat" });
    expect(mocks.generate).toHaveBeenCalledWith({ context: { userId: U.agent, supabase: db }, data: { analysisId: A.flat, includeAppendix: false } });
    mocks.generate.mockResolvedValue({ report: null, ok: false, errorMessage: "Analiza nu are comparabile folosite, deci raportul nu poate fi generat." });
    expect(await m.mobileAcpReport(db, U.agent, { id: A.thin, includeAppendix: true })).toEqual({ ok: false, message: "Analiza nu are comparabile folosite, deci raportul nu poate fi generat." });
    expect(mocks.generate.mock.calls[1]?.[0].data.includeAppendix).toBe(true);
    mocks.generate.mockResolvedValue({ report: null, ok: false, errorMessage: null });
    expect((await m.mobileAcpReport(db, U.agent, { id: A.thin })).message).toBe("Raportul nu a putut fi generat.");
  });

  it("dă adresa temporară a serverului și refuză raportul fără fișier sau al altei agenții", async () => {
    const m = await load();
    mocks.url.mockResolvedValue({ url: "https://fisiere.test/raport.pdf?semnat" });
    expect(await m.mobileAcpReportUrl(client(U.agent), U.agent, id(50))).toEqual({ url: "https://fisiere.test/raport.pdf?semnat" });
    mocks.url.mockResolvedValue({ url: null });
    expect(await refused(m.mobileAcpReportUrl(client(U.agent), U.agent, id(50)))).toEqual({ status: 409, message: "Fișierul raportului nu este disponibil." });
    mocks.url.mockRejectedValue(new Error("Raportul nu a fost găsit."));
    expect(await refused(m.mobileAcpReportUrl(client(U.stranger), U.stranger, id(50)))).toEqual({ status: 404, message: "Raportul nu a fost găsit." });
  });
});

describe("agenție inactivă", () => {
  it("nicio operație nu trece și niciun nucleu nu e chemat", async () => {
    const m = await load();
    mocks.active.mockRejectedValue(new Error("ORG_ACCESS_BLOCKED:suspended: Contul agenției tale este suspendat. Contactează administratorul platformei."));
    const db = client(U.agent);
    const blocked = { status: 403, message: "Contul agenției tale este suspendat. Contactează administratorul platformei." };
    const runs = [
      () => m.mobileAcpList(db, U.agent, {}), () => m.mobileAcpForm(db, U.agent, {}), () => m.mobileAcpCreate(db, U.agent, { propertyId: P.flat }), () => m.mobileAcp(db, U.agent, A.flat),
      () => m.mobileAcpRerun(db, U.agent, A.flat), () => m.mobileAcpOverride(db, U.agent, { id: A.flat, key: "a", override: "exclude" }), () => m.mobileAcpReview(db, U.agent, A.flat),
      () => m.mobileAcpVersions(db, U.agent, A.flat), () => m.mobileAcpNewVersion(db, U.agent, A.flat), () => m.mobileAcpReports(db, U.agent, A.flat), () => m.mobileAcpReport(db, U.agent, { id: A.flat }), () => m.mobileAcpReportUrl(db, U.agent, id(50)),
    ];
    for (const [i, run] of runs.entries()) expect([i, await refused(run())]).toEqual([i, blocked]);
    for (const core of [mocks.create, mocks.get, mocks.rerun, mocks.override, mocks.versions, mocks.newVersion, mocks.reports, mocks.generate, mocks.url, mocks.review, mocks.lock]) expect(core).not.toHaveBeenCalled();
  });
});

describe("contractul cu aplicația", () => {
  it("fiecare răspuns trece schema lui", async () => {
    const m = await load();
    const s = await import("@/lib/api-schemas/mobile");
    mocks.get.mockResolvedValue(view());
    mocks.versions.mockResolvedValue({ currentId: A.flat, latestVersionId: A.flat, versions: [version(A.flat, 2)] });
    mocks.reports.mockResolvedValue({ reports: [] });
    const db = client(U.agent);
    s.AcpPage.parse(await m.mobileAcpList(db, U.agent, {}));
    s.AcpForm.parse(await m.mobileAcpForm(db, U.agent, {}));
    s.AcpDetail.parse(await m.mobileAcp(db, U.agent, A.flat));
    s.AcpVersions.parse(await m.mobileAcpVersions(db, U.agent, A.flat));
    s.AcpReports.parse(await m.mobileAcpReports(db, U.agent, A.flat));
    expect(s.AcpOverrideAsk.safeParse({ id: A.flat, key: "a", override: "sterge" }).success).toBe(false);
    expect(s.AcpCreateAsk.safeParse({ propertyId: "x" }).success).toBe(false);
  });
});
