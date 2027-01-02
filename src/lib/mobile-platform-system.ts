// SA4 — uneltele de sistem ale administratorului de platformă în aplicația de telefon, partea pură: ce arată fiecare
// ecran și cu ce cuvinte. Textele sunt cele ale paginilor SuperAdmin de pe site („Funcții AI”, „Reclame”, „Muzică
// video”, „Nomenclator localități”, tarifele din „Noutăți” și cererile de ștergere din „Utilizatori”). Fără importuri
// de server.
//
// Regula furnizorului: formularul schimbă numai furnizorul pentru text. Actele de identitate și contractele rămân pe
// Gemini prin cod (`resolveContractAiProvider`), iar niciun câmp de aici nu ajunge la acea alegere.
import type { z } from "zod/v4";

import { SELF_DELETION_KIND_LABEL, SELF_DELETION_STATUS_LABEL, selfDeletionNextStep, type SelfDeletionRequestRow } from "@/lib/account-self-deletion";
import type { CollectorSourceView } from "@/lib/collector/collector.functions";
import type { MarketQuerySourceView } from "@/lib/acp/market-query/sources.functions";
import type { AdsDashboard, AdsDashboardResult } from "@/lib/ads-dashboard";
import { ADS_RANGE_DAYS, parseAdsRange } from "@/lib/ads-dashboard";
import { habiSpeedText, type HabiSpeed, type HabiSpeedFigure } from "@/lib/ai/assistant/habi-speed";
import { AI_CREDIT_ACTIONS, AI_CREDIT_ACTION_LABELS, AI_CREDIT_PLANS, AI_CREDIT_PLAN_LABELS, type AiCreditUsage } from "@/lib/ai/credits/credits";
import { AI_CREDIT_MAX, type AiCreditSettings, type AiCreditUsageRow } from "@/lib/ai/credits/settings";
import { AI_FEATURES, AI_FEATURE_KEYS, type AiFeatureKey, type AiFeatureMap } from "@/lib/ai/features/keys";
import type { AiModelSettingsView } from "@/lib/ai/model-settings";
import { AI_TEXT_PROVIDER_LABELS, museHealthText, museModelProblem } from "@/lib/ai/providers/models";
import type { SYSTEM_TOOLS, SystemToolAct, SystemToolView } from "@/lib/api-schemas/mobile-platform-system";
import type { PostalCodeReport } from "@/lib/geo/postal-code.functions";
import { CALCULATOR_MAX_BANDS, calculatorConfigToForm, type CalculatorConfig, type CalculatorConfigForm } from "@/lib/home-calculator";
import type { ImobiliareLocationStats } from "@/lib/imobiliare-locations.functions";
import { marketIndexSeriesLabel, periodLabel } from "@/lib/market/indices/eurostat";
import type { MarketPriceIndexOverview } from "@/lib/market/indices/indices.functions";
import type { NomenclatureStats, SirutaImportResult } from "@/lib/siruta.functions";
import { MUSIC_DEFAULT_LICENSE, MUSIC_LICENSES, MUSIC_OTHER_LICENSE, MUSIC_STYLES, formatDuration } from "@/lib/video-music";
import { MUSIC_AI_COST_PER_SECOND_USD, MUSIC_AI_DEFAULT_SECONDS, MUSIC_AI_MAX_SECONDS, MUSIC_AI_MIN_SECONDS } from "@/lib/video-music-ai";

export type SystemTool = (typeof SYSTEM_TOOLS)[number];
export type ToolView = z.infer<typeof SystemToolView>;
export type ToolAct = z.infer<typeof SystemToolAct>;
type Section = ToolView["sections"][number];
type Item = Section["items"][number];
type Row = ToolView["rows"][number];
type Form = NonNullable<ToolView["form"]>;
type Field = Form["sections"][number]["fields"][number];
type Ask = NonNullable<Item["ask"]>;
type Ref = NonNullable<Item["open"]>;
type Filter = ToolView["filters"][number];

export const SYSTEM_CONFIRM_FIRST = "Confirmă întâi acțiunea.";
export const SYSTEM_GONE = "Pagina cerută nu există.";
export const NOTHING = "—";

/* ------------------------------ Piese ------------------------------ */

const DAY_TIME = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
const DAY = new Intl.DateTimeFormat("ro-RO", { dateStyle: "long", timeZone: "Europe/Bucharest" });
export function when(value: string | null | undefined, day = false): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : (day ? DAY : DAY_TIME).format(date);
}
const item = (kind: string, id: string, label: string, over: Partial<Item> = {}): Item => ({ kind, id, label, detail: null, value: null, on: false, danger: false, mono: false, ask: null, refusal: null, target: null, open: null, form: null, ...over });
const line = (label: string, value: string | number | null | undefined): Item => item("line", `line:${label}`, label, { value: value !== null && value !== undefined && String(value).trim() ? String(value) : NOTHING });
const text = (id: string, words: string, danger = false): Item => item("text", id, words, { danger });
const action = (id: string, label: string, over: Partial<Item> = {}): Item => item("action", id, label, over);
const flip = (id: string, label: string, on: boolean, target: string, detail: string | null = null): Item => item("switch", id, label, { on, detail, target: `${target}:${on ? "off" : "on"}` });
const ask = (question: string, warning: string | null, confirm: string, busy: string): Ask => ({ question, warning, confirm, busy, typed: null });
const ref = (tool: SystemTool, id: string | null = null): Ref => ({ tool, id, agencyId: null });
const open = (id: string, label: string, to: Ref, detail: string | null = null): Item => item("open", id, label, { open: to, detail });
const openForm = (form: string, label: string, detail: string | null = null): Item => item("open", `form:${form}`, label, { form, detail });
const field = (key: string, label: string, value: string, kind: string, max: number, over: Partial<Field> = {}): Field => ({ key, label, value, hint: null, kind, max, choices: [], set: null, when: null, ...over });
const form = (id: string, title: string, fields: Field[] | { title: string; fields: Field[] }[], over: Partial<Form> = {}): Form => ({
  id, title, note: null, sections: fields.length > 0 && "fields" in (fields[0] as object) ? (fields as { title: string; fields: Field[] }[]) : [{ title: "", fields: fields as Field[] }], image: null, save: "Salvează", busy: "Se salvează…", ask: null, ready: false, ...over,
});
const view = (tool: SystemTool, title: string, over: Partial<ToolView> = {}): ToolView => ({
  tool, id: null, agencyId: null, title, subtitle: null, logo: null, badge: null, note: null, search: null, filters: [], add: null, sections: [], rows: [], next: null, empty: null, site: [], form: null, html: null, ...over,
});
const choice = (key: string, label: string, value: string, choices: { value: string; label: string }[]): Filter => ({ key, label, kind: "choice", value, choices });
const site = (base: string, path: string, label: string, note: string) => ({ label, note, url: `${base.replace(/\/+$/, "")}${path}` });
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("ro").trim();
export const matches = (name: string, search: string | undefined) => !search?.trim() || fold(name).includes(fold(search));
const int = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const conv = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 });
/** „on” sau „off” de la capătul țintei unui comutator; orice altceva nu este o țintă. */
export function switchTarget(target: string | undefined): { key: string; on: boolean } | null {
  const m = /^(.{1,80}):(on|off)$/.exec(target ?? "");
  return m ? { key: m[1] as string, on: m[2] === "on" } : null;
}
/** Un număr întreg scris într-un câmp; `null` când nu este unul între limite. */
export function wholeNumber(raw: string | undefined, min: number, max: number): number | null {
  const value = (raw ?? "").trim();
  if (!/^\d{1,9}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

/* ------------------------------ Funcții AI ------------------------------ */

export const AI_TEXT = {
  title: "Funcții AI",
  description: "Toate funcțiile AI sunt pornite implicit, în limita creditelor AI lunare. Le poți opri sau reporni individual, pentru fiecare agenție.",
  models: "Text: Google Gemini sau Muse (Meta), cu rezervă la erori trecătoare. Media: imagini și voce cu Gemini, video cu fal. Un câmp gol folosește modelul implicit.",
  /** Regula care nu se schimbă de nicăieri. */
  rule: "Actele de identitate și contractele rămân întotdeauna pe Gemini, indiferent de alegere. Cu Muse pornit, Gemini este rezerva la erori trecătoare. Schimbarea se aplică în cel mult un minut, fără publicare.",
  credits: "Credite AI lunare pe plan (și pentru agențiile în probă) și costul fiecărei acțiuni. Luna se resetează pe 1, ora României.",
  creditsNote: "Textul AI se taxează pe apel. Scanarea actelor de identitate din Contracte nu consumă credite.",
  modelsSaved: "Modelele AI au fost salvate.",
  creditsSaved: "Creditele AI au fost salvate.",
  bonusSaved: "Creditele bonus au fost salvate.",
  on: "Funcția a fost activată.",
  off: "Funcția a fost oprită.",
  allOn: "Toate funcțiile au fost pornite.",
  allOff: "Toate funcțiile au fost oprite.",
  inactive: "Agenție suspendată sau arhivată: AI blocat.",
  disabled: "AI oprit general pentru agenție (din pagina agenției).",
  agencyGone: "Agenția nu a fost găsită.",
  wholeNumber: "Scrie un număr întreg, de la 0 în sus.",
} as const;

/** Câmpurile de model, cu numele și explicațiile cardului „Modele AI” de pe site. */
export const AI_MODEL_FIELDS = [
  { slot: "fast", label: "Model rapid (Gemini)", hint: "Clasificare, extragere de date, răspunsuri scurte, scoruri." },
  { slot: "standard", label: "Model standard (Gemini)", hint: "Agenții CRM, Manager și Marketing, descrieri, ACP AI, imagini." },
  { slot: "fallback", label: "Model rezervă (Mistral)", hint: "Folosit doar când Gemini este temporar indisponibil." },
  { slot: "image", label: "Model imagini (Gemini)", hint: "Imagini de marketing în Studio AI. Testul verifică doar accesul la model." },
  { slot: "video", label: "Model video (fal)", hint: "Video din poză în Studio AI. Testul nu generează niciun clip." },
  { slot: "voice", label: "Model voce (Gemini TTS)", hint: "Narațiunea în română din videoclipuri." },
  { slot: "floor_plan", label: "Floor Planner (Gemini)", hint: "Planul 3D generat din schița cadastrală. Testul verifică doar accesul la model." },
] as const;
export type AiSlot = (typeof AI_MODEL_FIELDS)[number]["slot"];
export const isAiSlot = (value: string | undefined): value is AiSlot => AI_MODEL_FIELDS.some((f) => f.slot === value);
/** Tot ce poate schimba formularul furnizorului: furnizorul pentru text și modelul Muse. Nimic despre contracte sau acte. */
export const AI_PROVIDER_FORM_KEYS = ["textProvider", "museModel"] as const;

const configured = (on: boolean, feminine = false) => (on ? (feminine ? "configurată" : "configurat") : feminine ? "neconfigurată" : "neconfigurat");
const speedCount = (n: number) => (n === 0 ? "Nicio măsurătoare încă." : `${n} ${n === 1 ? "răspuns măsurat" : n % 100 === 0 || n % 100 >= 20 ? "de răspunsuri măsurate" : "răspunsuri măsurate"}.`);
const speedLines = (label: string, f: HabiSpeedFigure): Item[] => [line(`${label} — medie`, habiSpeedText(f.averageMs)), line(`${label} — cel mai lent`, habiSpeedText(f.slowestMs)), text(`speed:${label}`, speedCount(f.count))];

export type AiOverview = { models: AiModelSettingsView; credits: AiCreditSettings; speed: HabiSpeed | null; agencies: number };

/** De ce nu poate fi pornit Muse acum; `null` când se poate. Aceeași ordine ca pe site. */
export function museBlocked(models: AiModelSettingsView): string | null {
  const t = models.text;
  const name = t.museModel.trim() || t.museDefault;
  const problem = name ? museModelProblem(name) : null;
  if (!t.museConfigured) return "Cheia Meta Model API nu este configurată.";
  if (problem) return problem;
  return t.museTestedModel === name ? null : `Testează întâi modelul „${name}”.`;
}

export function aiView(data: AiOverview, now: number): ToolView {
  const m = data.models;
  const t = m.text;
  const museName = t.museModel.trim() || t.museDefault;
  const blocked = museBlocked(m);
  const health = museHealthText(t.museHealth, now, (iso) => when(iso) ?? iso);
  const providerItems: Item[] = [
    line("Furnizor", AI_TEXT_PROVIDER_LABELS[t.provider]),
    line("Model Muse (Meta Model API)", t.museModel.trim() ? t.museModel.trim() : `${t.museDefault} (implicit)`),
    line("Cheia Muse", configured(t.museConfigured, true)),
  ];
  if (health) providerItems.push(text("muse-health", health, true));
  if (t.provider !== "muse" && blocked) providerItems.push(text("muse-blocked", `Muse nu poate fi pornit încă: ${blocked}`));
  if (t.museTestedModel === museName && t.museTestedAt) providerItems.push(text("muse-tested", `Ultimul test reușit: ${when(t.museTestedAt) ?? t.museTestedAt}.`));
  providerItems.push(text("rule", AI_TEXT.rule), openForm("provider", "Schimbă furnizorul pentru text"), action("test", "Testează modelul Muse", { target: "muse", detail: museName }));

  const modelItems: Item[] = [];
  for (const f of AI_MODEL_FIELDS) {
    modelItems.push(line(f.label, m.saved[f.slot].trim() ? m.saved[f.slot].trim() : `${m.defaults[f.slot]} (implicit)`));
    const refused = f.slot === "image" || f.slot === "floor_plan" ? m.quotaRefusals?.[f.slot] : undefined;
    if (refused) modelItems.push(text(`quota:${f.slot}`, `Ultimul refuz de cotă: ${when(refused.at) ?? refused.at} · metrica ${refused.metric ?? "necunoscută"} · limita ${refused.limit ?? "necunoscută"}`, true));
  }
  modelItems.push(openForm("models", "Editează modelele"));
  for (const f of AI_MODEL_FIELDS) modelItems.push(action("test", `Testează: ${f.label}`, { target: f.slot, detail: f.hint }));

  return view("ai", AI_TEXT.title, {
    note: AI_TEXT.description,
    sections: [
      { title: "Furnizori", note: null, items: [line("Gemini", configured(m.geminiConfigured)), line("fal", configured(m.falConfigured)), line("Mistral (rezervă)", configured(m.mistralConfigured))] },
      { title: "Furnizor pentru text", note: null, items: providerItems },
      { title: "Modele AI", note: AI_TEXT.models, items: modelItems },
      {
        title: "Credite",
        note: AI_TEXT.credits,
        items: [
          ...AI_CREDIT_PLANS.map((p) => line(`Plan ${AI_CREDIT_PLAN_LABELS[p]} (credite/lună)`, int.format(data.credits.plans[p]))),
          openForm("credits", "Editează creditele pe plan"),
          ...AI_CREDIT_ACTIONS.map((a) => line(AI_CREDIT_ACTION_LABELS[a], int.format(data.credits.costs[a]))),
          text("credits-note", AI_TEXT.creditsNote),
          openForm("costs", "Editează costurile pe acțiune"),
        ],
      },
      {
        title: "Viteza lui Habi",
        note: `Ultimele ${data.speed?.days ?? 7} zile, toate agențiile. Prima literă se măsoară numai la răspunsurile scrise pe măsură ce vin.`,
        items: data.speed ? [...speedLines("Până la prima literă", data.speed.firstText), ...speedLines("Până la răspunsul întreg", data.speed.total)] : [text("speed-failed", "Timpii nu au putut fi citiți acum.")],
      },
      { title: "Agenții", note: null, items: [open("agencies", "Funcții și credite pe agenție", ref("ai-agencies"), `${data.agencies} ${data.agencies === 1 ? "agenție" : data.agencies % 100 === 0 || data.agencies % 100 >= 20 ? "de agenții" : "agenții"}`)] },
    ],
  });
}
export function aiProviderForm(m: AiModelSettingsView): Form {
  const t = m.text;
  return form("provider", "Furnizor pentru text", [
    field("textProvider", "Furnizor pentru text", t.provider, "choice", 10, { choices: (["gemini", "muse"] as const).map((id) => ({ value: id, label: AI_TEXT_PROVIDER_LABELS[id] })), hint: AI_TEXT.rule }),
    field("museModel", "Model Muse (Meta Model API)", t.museModel, "text", 100, { hint: `Numai modele din nivelul Standard: ${t.museModels.join(", ")}. Modelele „contributor” sunt refuzate. Gol: ${t.museDefault}.` }),
  ], { note: "Muse se poate porni numai cu cheie configurată, model acceptat și test reușit pentru acel model." });
}
export const aiModelsForm = (m: AiModelSettingsView): Form =>
  form("models", "Modele AI", AI_MODEL_FIELDS.map((f) => field(f.slot, f.label, m.saved[f.slot], "text", f.slot === "fast" || f.slot === "standard" || f.slot === "fallback" ? 100 : 150, { hint: `${f.hint} Gol: ${m.defaults[f.slot]}.` })), { note: AI_TEXT.models, save: "Salvează modelele" });
export const aiCreditsForm = (c: AiCreditSettings): Form =>
  form("credits", "Credite pe plan", AI_CREDIT_PLANS.map((p) => field(p, `Plan ${AI_CREDIT_PLAN_LABELS[p]} (credite/lună)`, String(c.plans[p]), "number", 7)), { note: AI_TEXT.credits, save: "Salvează creditele" });
export const aiCostsForm = (c: AiCreditSettings): Form =>
  form("costs", "Costuri pe acțiune", AI_CREDIT_ACTIONS.map((a) => field(a, AI_CREDIT_ACTION_LABELS[a], String(c.costs[a]), "number", 7)), { note: AI_TEXT.creditsNote, save: "Salvează creditele" });

/** Setările de credite cu valorile unui formular; `null` când un câmp nu este un număr întreg de la 0 în sus. */
export function creditsWithValues(current: AiCreditSettings, which: "credits" | "costs", values: Record<string, string>): AiCreditSettings | null {
  const next: AiCreditSettings = { plans: { ...current.plans }, costs: { ...current.costs } };
  if (which === "credits") {
    for (const p of AI_CREDIT_PLANS) {
      const n = wholeNumber(values[p], 0, AI_CREDIT_MAX);
      if (n === null) return null;
      next.plans[p] = n;
    }
  } else {
    for (const a of AI_CREDIT_ACTIONS) {
      const n = wholeNumber(values[a], 0, AI_CREDIT_MAX);
      if (n === null) return null;
      next.costs[a] = n;
    }
  }
  return next;
}

export type AiAgencyRow = { organizationId: string; organizationName: string; features: AiFeatureMap; aiEnabled: boolean; inactive: boolean };
const offCount = (features: AiFeatureMap) => AI_FEATURE_KEYS.filter((k) => features[k] !== true).length;
export function aiAgenciesView(rows: AiAgencyRow[], usage: AiCreditUsageRow[], search: string | undefined): ToolView {
  const used = new Map(usage.map((u) => [u.organizationId, u]));
  const shown = rows.filter((r) => matches(r.organizationName, search));
  return view("ai-agencies", "Funcții și credite pe agenție", {
    subtitle: AI_TEXT.title,
    search: { label: "Caută agenție", placeholder: "Numele agenției" },
    rows: shown.map((r): Row => {
      const u = used.get(r.organizationId);
      const off = offCount(r.features);
      return {
        id: r.organizationId,
        title: r.organizationName,
        logo: null,
        badge: r.inactive ? { label: "AI blocat", tone: "danger" } : !r.aiEnabled ? { label: "AI oprit", tone: "warning" } : off > 0 ? { label: off === 1 ? "1 oprită" : `${off} oprite`, tone: "neutral" } : { label: "Toate pornite", tone: "success" },
        lines: u ? [`Plan ${AI_CREDIT_PLAN_LABELS[u.plan as keyof typeof AI_CREDIT_PLAN_LABELS] ?? u.plan} · ${int.format(u.used)} din ${int.format(u.limit)} credite folosite (${u.limit > 0 ? Math.round((u.used / u.limit) * 100) : 0}%)`, ...(u.bonus > 0 ? [`Bonus: ${int.format(u.bonus)}`] : [])] : [],
        more: [],
        open: ref("ai-agency", r.organizationId),
      };
    }),
    empty: shown.length === 0 ? { title: "Nicio agenție", description: "Nu am găsit agenții." } : null,
  });
}
export function aiAgencyView(row: AiAgencyRow, credits: AiCreditUsage | null): ToolView {
  return view("ai-agency", row.organizationName, {
    id: row.organizationId,
    subtitle: AI_TEXT.title,
    note: row.inactive ? AI_TEXT.inactive : !row.aiEnabled ? AI_TEXT.disabled : null,
    sections: [
      {
        title: "Funcții AI",
        note: null,
        items: [
          ...AI_FEATURES.map((f) => flip("feature", f.label, row.features[f.key] === true, f.key, f.description)),
          action("all", "Pornește tot", { target: "all:on" }),
          action("all", "Oprește tot", { target: "all:off", ask: ask(`Oprești toate funcțiile AI pentru ${row.organizationName}?`, "Agenții ei nu mai pot folosi nicio funcție AI până le pornești din nou.", "Oprește tot", "Se oprește…") }),
        ],
      },
      {
        title: "Credite AI",
        note: null,
        items: credits
          ? [line("Luna aceasta", `${int.format(credits.used)}/${int.format(credits.limit)} credite folosite.`), line("Credite AI bonus (lunar, peste plan)", int.format(credits.bonus)), openForm("bonus", "Schimbă creditele bonus")]
          : [text("credits-failed", "Creditele nu au putut fi citite acum.")],
      },
    ],
  });
}
export const aiBonusForm = (name: string, bonus: number): Form => form("bonus", "Credite AI bonus", [field("bonus", "Credite AI bonus (lunar, peste plan)", String(bonus), "number", 7)], { note: name });
export const isAiFeature = (key: string): key is AiFeatureKey => (AI_FEATURE_KEYS as readonly string[]).includes(key);

/* ------------------------------ Reclame ------------------------------ */

export const ADS_TEXT = {
  title: "Reclame",
  description: "Drumul unui client prin reclamele Google Ads: de la prima afișare până la înscriere.",
  failed: "Datele reclamelor nu au putut fi încărcate.",
  conversionsNote: "Sunt conversiile raportate de Google Ads, nu conturi verificate în Habitoo. Se numără doar vizitatorii care au acceptat cookie-urile de marketing.",
  readOnly: "Pagina arată numai rezultatele: campaniile se fac și se schimbă în contul Google Ads.",
} as const;
const CAMPAIGN_STATE: Record<string, { label: string; tone: string }> = {
  ELIGIBLE: { label: "Activă", tone: "success" }, LEARNING: { label: "În învățare", tone: "warning" }, PENDING: { label: "În așteptare", tone: "warning" }, LIMITED: { label: "Limitată", tone: "warning" },
  MISCONFIGURED: { label: "Configurare incompletă", tone: "danger" }, NOT_ELIGIBLE: { label: "Nu rulează", tone: "danger" }, PAUSED: { label: "În pauză", tone: "neutral" }, ENDED: { label: "Încheiată", tone: "neutral" }, REMOVED: { label: "Ștearsă", tone: "neutral" },
};
const MATCH: Record<string, string> = { EXACT: "Exactă", PHRASE: "Expresie", BROAD: "Amplă" };
const CHANNEL: Record<string, string> = { SEARCH: "Căutare", PERFORMANCE_MAX: "Performance Max", DEMAND_GEN: "Demand Gen", DISPLAY: "Display", VIDEO: "Video" };
const pct = (v: number | null) => (v == null ? NOTHING : `${dec.format(v * 100)}%`);
const money = (v: number | null, currency: string) => (v == null ? NOTHING : `${dec.format(v)} ${currency}`);
const fullDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const adsFilter = (days: number): Filter => choice("days", "Perioadă", String(days), ADS_RANGE_DAYS.map((d) => ({ value: String(d), label: `${d} zile` })));
export const adsDays = (filters: Record<string, string> | undefined) => parseAdsRange(filters?.["days"]);

function adsDashboard(data: AdsDashboard, base: string): Partial<ToolView> {
  const { totals, account, period } = data;
  const cur = account.currency;
  return {
    note: `${account.name || "Cont Google Ads"} · ${fullDay(period.start)} – ${fullDay(period.end)} · sume în ${cur}, zile în fusul contului (${account.timeZone})`,
    sections: [
      {
        title: "De la afișare la conversie",
        note: "Câți oameni ajung la fiecare pas.",
        items: [
          line("Afișări", int.format(totals.impressions)),
          line("Clicuri", `${int.format(totals.clicks)}${totals.ctr == null ? "" : ` · ${pct(totals.ctr)} din afișări`}`),
          line("Conversii", `${conv.format(totals.conversions)}${totals.conversionRate == null ? "" : ` · ${pct(totals.conversionRate)} din clicuri`}`),
          line("Cost", money(totals.cost, cur)),
          line("Cost mediu pe clic", money(totals.cpc, cur)),
          totals.conversions > 0 ? line("Cost pe conversie", money(totals.costPerConversion, cur)) : text("no-conversions", "Nicio conversie înregistrată în perioadă"),
        ],
      },
      {
        title: "Ce numără Google drept conversie",
        note: "Acțiunile urmărite în cont și rezultatele lor în perioadă.",
        items: [
          ...(data.conversionActions.length === 0
            ? [text("no-actions", "Nicio acțiune de conversie nu este configurată în cont.")]
            : data.conversionActions.map((a) => item("line", `conversion:${a.name}`, a.name, { value: `${conv.format(a.conversions)} · ${a.primary ? "Principală — contează la optimizare" : "Secundară — doar observată"}${a.status !== "ENABLED" ? " · inactivă" : ""}` }))),
          text("conversions-note", ADS_TEXT.conversionsNote),
        ],
      },
      {
        title: "Cuvinte-cheie",
        note: "Primele 15 după afișări: la ce căutări apare reclama și care aduc clicuri.",
        items: data.keywords.length === 0
          ? [text("no-keywords", "Niciun cuvânt-cheie cu afișări în această perioadă.")]
          : data.keywords.map((k, i) => item("line", `keyword:${i}`, `${k.text} · ${MATCH[k.matchType] ?? k.matchType}`, { value: `${int.format(k.impressions)} afișări · ${int.format(k.clicks)} clicuri (${pct(k.ctr)}) · ${money(k.cost, cur)} · ${money(k.cpc, cur)}/clic · ${conv.format(k.conversions)} conversii` })),
      },
      {
        title: "Campanii",
        note: data.campaigns.length === 0 ? "Nicio campanie cu rezultate în această perioadă." : "Rezultatele fiecărei campanii în perioada aleasă.",
        items: [text("fetched", `Date citite din Google Ads la ${when(data.fetchedAt) ?? data.fetchedAt}. Ultimele ore pot fi incomplete, iar conversiile pot apărea cu întârziere.`), text("read-only", ADS_TEXT.readOnly)],
      },
    ],
    rows: data.campaigns.map((c): Row => {
      const state = CAMPAIGN_STATE[c.primaryStatus] ?? CAMPAIGN_STATE[c.status] ?? { label: c.primaryStatus || c.status || NOTHING, tone: "neutral" };
      return {
        id: c.id,
        title: c.name,
        logo: null,
        badge: state,
        lines: [`${CHANNEL[c.channel] ?? c.channel} · buget/zi ${money(c.dailyBudget, cur)}`, `${int.format(c.impressions)} afișări · ${int.format(c.clicks)} clicuri (${pct(c.ctr)})`, `${money(c.cost, cur)} · ${conv.format(c.conversions)} conversii · cotă afișări ${pct(c.searchImpressionShare)}`],
        more: [],
        open: null,
      };
    }),
    site: [site(base, `/superadmin/reclame?zile=${period.days}`, "Graficele pe zile", "Afișările, clicurile și costul pe zile se văd pe site.")],
  };
}
export function adsView(result: AdsDashboardResult | null, days: number, base: string): ToolView {
  const common = { note: ADS_TEXT.description, filters: [adsFilter(days)] };
  if (!result) return view("ads", ADS_TEXT.title, { ...common, empty: { title: "Nu s-au încărcat", description: ADS_TEXT.failed } });
  if (!result.ok) return view("ads", ADS_TEXT.title, { ...common, empty: { title: result.reason === "not_configured" ? "Reclamele nu sunt conectate" : "Nu s-au încărcat", description: result.message } });
  return view("ads", ADS_TEXT.title, { ...common, ...adsDashboard(result.dashboard, base) });
}

/* ------------------------------ Muzică video ------------------------------ */

export const MUSIC_TEXT = {
  title: "Muzică video",
  description: "Piese disponibile agenților în generatorul video. Agenții nu pot descărca piesele separat.",
  empty: { title: "Nicio piesă încă", description: "Adaugă prima piesă din bibliotecă." },
  gone: "Piesa nu a fost găsită.",
  deleted: "Piesa a fost ștearsă.",
  saved: "Piesa a fost salvată.",
  on: "Piesa este activă.",
  off: "Piesa este inactivă.",
  moved: "Ordinea a fost schimbată.",
  generated: "Piesa a fost generată și adăugată inactivă în listă. Ascult-o și activeaz-o când ești mulțumit.",
  openFailed: "Fișierul nu a putut fi deschis.",
} as const;
export type MusicRow = {
  id: string; title: string; style: string; artist: string | null; source_url: string; license: string; storage_path: string; duration_sec: number | null;
  certificate_path: string | null; active: boolean; position: number; original_filename: string | null; file_size_bytes: number | null;
};
const musicLine = (r: MusicRow) => `${r.style} · ${formatDuration(r.duration_sec)}${r.artist ? ` · ${r.artist}` : ""} · ${r.license}`;
export function musicView(rows: MusicRow[], search: string | undefined, base: string): ToolView {
  const shown = rows.filter((r) => matches(`${r.title} ${r.style} ${r.artist ?? ""}`, search));
  return view("music", MUSIC_TEXT.title, {
    note: MUSIC_TEXT.description,
    search: rows.length > 5 ? { label: "Caută o piesă", placeholder: "Titlu, stil sau artist" } : null,
    add: { label: "Generează cu AI", form: "generate" },
    rows: shown.map((r): Row => ({ id: r.id, title: r.title, logo: null, badge: r.active ? { label: "Activă", tone: "success" } : { label: "Inactivă", tone: "neutral" }, lines: [musicLine(r)], more: [], open: ref("music-item", r.id) })),
    empty: shown.length === 0 ? (rows.length === 0 ? MUSIC_TEXT.empty : { title: "Nicio piesă găsită", description: "Schimbă căutarea." }) : null,
    site: [site(base, "/superadmin/muzica", "Adaugă piese din fișiere", "Încărcarea fișierelor MP3 și a certificatelor se face pe site.")],
  });
}
/** Vecinul cu care o piesă își schimbă locul și pozițiile scrise, ca pe site; `null` la capătul listei. */
export function musicMove(rows: readonly Pick<MusicRow, "id" | "position">[], id: string, step: -1 | 1): { a: { id: string; position: number }; b: { id: string; position: number } } | null {
  const i = rows.findIndex((r) => r.id === id);
  const a = rows[i];
  const b = rows[i + step];
  if (i < 0 || !a || !b) return null;
  const same = a.position === b.position;
  return { a: { id: a.id, position: same ? i + step : b.position }, b: { id: b.id, position: same ? i : a.position } };
}
export function musicItemView(rows: MusicRow[], id: string): ToolView | null {
  const i = rows.findIndex((r) => r.id === id);
  const r = rows[i];
  if (!r) return null;
  return view("music-item", r.title, {
    id: r.id,
    subtitle: MUSIC_TEXT.title,
    badge: r.active ? { label: "Activă", tone: "success" } : { label: "Inactivă", tone: "neutral" },
    sections: [
      {
        title: "Piesa",
        note: null,
        items: [
          line("Stil", r.style), line("Durată", formatDuration(r.duration_sec)), line("Artist", r.artist), line("Licență", r.license), line("Link sursă", r.source_url), line("Fișier", r.original_filename),
          line("Loc în listă", `${i + 1} din ${rows.length}`),
          action("listen", "Ascultă", { detail: "Se deschide în playerul telefonului." }),
          ...(r.certificate_path ? [action("certificate", "Vezi certificatul")] : []),
        ],
      },
      {
        title: "Acțiuni",
        note: null,
        items: [
          flip("active", "Activă", r.active, "active", "Agenții văd numai piesele active."),
          openForm("edit", "Editează piesa"),
          action("move", "Mută mai sus", { target: "up", refusal: i === 0 ? "Este prima din listă." : null }),
          action("move", "Mută mai jos", { target: "down", refusal: i === rows.length - 1 ? "Este ultima din listă." : null }),
          action("delete", "Șterge piesa", { danger: true, ask: ask(`Ștergi piesa „${r.title}”?`, "Fișierul ei se șterge și el. Clipurile deja făcute își păstrează muzica.", "Șterge", "Se șterge…") }),
        ],
      },
    ],
  });
}
const styleChoices = MUSIC_STYLES.map((s) => ({ value: s, label: s }));
export function musicEditForm(r: MusicRow): Form {
  const known = (MUSIC_LICENSES as readonly string[]).includes(r.license) && r.license !== MUSIC_OTHER_LICENSE;
  return form("edit", "Editează piesa", [
    field("title", "Titlu", r.title, "text", 120),
    field("style", "Stil", r.style, "choice", 40, { choices: styleChoices }),
    field("artist", "Artist", r.artist ?? "", "text", 120),
    field("sourceUrl", "Link sursă (opțional)", r.source_url, "url", 500),
    field("licenseKind", "Licență", known ? r.license : MUSIC_OTHER_LICENSE, "choice", 60, { choices: MUSIC_LICENSES.map((l) => ({ value: l, label: l })) }),
    field("licenseOther", "Numele licenței", known ? "" : r.license, "text", 120, { when: { key: "licenseKind", value: MUSIC_OTHER_LICENSE } }),
  ]);
}
export const musicLicense = (values: Record<string, string>) => ((values["licenseKind"] ?? MUSIC_DEFAULT_LICENSE) === MUSIC_OTHER_LICENSE ? (values["licenseOther"] ?? "").trim() : (values["licenseKind"] ?? MUSIC_DEFAULT_LICENSE));
const usd = (seconds: number) => `${(seconds * MUSIC_AI_COST_PER_SECOND_USD).toFixed(3).replace(".", ",")} $`;
export const musicGenerateForm = (): Form =>
  form("generate", "Generează muzică cu AI", [
    field("title", "Titlu", "", "text", 120),
    field("style", "Stil", "", "choice", 40, { choices: styleChoices }),
    field("description", "Descriere (opțional)", "", "multiline", 300, { hint: "ex. pian calm pentru prezentarea unui apartament" }),
    field("durationSec", "Durata (secunde)", String(MUSIC_AI_DEFAULT_SECONDS), "number", 3, { hint: `Între ${MUSIC_AI_MIN_SECONDS} și ${MUSIC_AI_MAX_SECONDS} de secunde.` }),
  ], {
    note: `Muzica este întotdeauna instrumentală. Cost estimat pentru ${MUSIC_AI_DEFAULT_SECONDS} de secunde: ≈ ${usd(MUSIC_AI_DEFAULT_SECONDS)} (${MUSIC_AI_COST_PER_SECOND_USD.toFixed(4).replace(".", ",")} $ pe secundă). Piesa apare inactivă în listă și o activezi după ce o asculți.`,
    save: "Generează",
    busy: "Se generează… (poate dura un minut)",
    ask: ask("Generezi piesa cu AI?", "Generarea costă și poate dura un minut. Ține aplicația deschisă până se termină.", "Generează", "Se generează…"),
  });

/* ------------------------------ Nomenclator localități ------------------------------ */

export const NOMENCLATURE_TEXT = {
  title: "Nomenclator localități",
  description: "Județele, UAT-urile și localitățile oficiale (INS). Date de referință: agenții le pot doar citi.",
  importNote: "Importul este idempotent: rulările repetate actualizează denumirile fără să creeze duplicate. Anunțurile existente care au deja localitate ca text sunt completate automat cu codul oficial atunci când potrivirea este neambiguă; textul introdus de agenți nu este șters.",
  imobiliare: "Publicarea pe Imobiliare.ro cere o zonă exactă din lista lor. Aceste date se încarcă doar din fișierul primit de la portal; nu sunt deduse și nu sunt preluate automat.",
  index: "Serie trimestrială națională pentru România. Se sincronizează săptămânal automat; indicele nu este încă folosit în analizele ACP.",
  postal: "Completează codul poștal din adresa ofertei, în loturi de 25. Un cod introdus manual nu este niciodată înlocuit.",
  collector: "Sursele sunt oprite implicit. O sursă este parcursă doar după ce o activezi, cu pauza și limitele cerute de site-ul respectiv.",
  live: "Sursele activate sunt întrebate în momentul rulării unei analize ACP. Nimic nu se colectează în fundal și nimic nu se salvează în afara analizei.",
  sourceOn: "Sursa a fost activată.",
  sourceOff: "Sursa a fost oprită.",
  sourceSaved: "Setările sursei au fost salvate.",
  noPostal: "Nu mai există oferte fără cod poștal.",
  searchShort: "Scrie cel puțin două litere.",
} as const;
const INDEX_RUN: Record<string, string> = { running: "În curs", completed: "Finalizată", skipped: "Deja la zi", failed: "Eșuată" };
const COLLECTOR_RUN: Record<string, string> = { running: "În curs", done: "Finalizată", stopped: "Oprită", failed: "Eșuată" };
const POSTAL_SOURCE: Record<string, string> = { manual: "introdus manual", geocoded: "exact (nivel stradă)", approximate: "aproximativ (nivel localitate)" };
export type LocalityHit = { id: string; name: string; type: string; county: string | null; uat: string | null; postalCode: string | null; sirutaCode: number };
export type NomenclatureData = {
  stats: NomenclatureStats; imobiliare: ImobiliareLocationStats | null; index: MarketPriceIndexOverview | null; collector: CollectorSourceView[] | null; live: MarketQuerySourceView[] | null;
  hits: LocalityHit[] | null; postal: PostalCodeReport[] | null;
};
export const sirutaImported = (r: SirutaImportResult) =>
  `Nomenclator actualizat: ${r.counties} județe, ${r.uats} UAT-uri, ${r.localities} localități. ${r.propertiesMigrated} anunțuri completate din ${r.propertiesChecked} verificate.`;
export const indexSynced = (r: { status: string; counts: { received: number; created: number; updated: number; unchanged: number; invalid: number }; errors: string[] }) =>
  `Sincronizare ${INDEX_RUN[r.status] ?? r.status}: ${r.counts.received} valori primite, ${r.counts.created} noi, ${r.counts.updated} revizuite, ${r.counts.unchanged} neschimbate, ${r.counts.invalid} invalide.${r.errors.length ? ` ${r.errors.join(" · ")}` : ""}`;
export const collectorRan = (r: { status: string; pagesFetched: number; itemsFound: number; itemsNew: number; itemsUpdated: number; stopLabel: string | null; errors: string[] }) =>
  `Rulare ${COLLECTOR_RUN[r.status] ?? r.status}: ${r.pagesFetched} pagini, ${r.itemsFound} anunțuri găsite, ${r.itemsNew} noi, ${r.itemsUpdated} actualizate.${r.stopLabel ? ` ${r.stopLabel}` : ""}${r.errors.length ? ` ${r.errors.slice(0, 3).join(" · ")}` : ""}`;
export const postalDone = (processed: number) => (processed === 0 ? NOMENCLATURE_TEXT.noPostal : `Am verificat ${processed} oferte.`);

export function nomenclatureView(data: NomenclatureData, search: string | undefined, base: string): ToolView {
  const s = data.stats;
  const sections: Section[] = [];
  if (data.hits) {
    sections.push({
      title: "Rezultatele căutării",
      note: data.hits.length === 0 ? "Nicio localitate cu acest nume." : data.hits.length >= 30 ? "Primele 30 de localități găsite. Scrie mai mult ca să restrângi." : null,
      items: data.hits.map((h) => item("line", `hit:${h.id}`, `${h.name}${h.county ? `, ${h.county}` : ""}`, { value: [h.type, h.uat && fold(h.uat) !== fold(h.name) ? h.uat : null, `SIRUTA ${h.sirutaCode}`, h.postalCode ? `cod poștal ${h.postalCode}` : null].filter(Boolean).join(" · ") })),
    });
  } else if (search?.trim()) sections.push({ title: "Rezultatele căutării", note: NOMENCLATURE_TEXT.searchShort, items: [] });
  sections.push({
    title: "Versiune și import",
    note: NOMENCLATURE_TEXT.importNote,
    items: [
      line("Județe", `${int.format(s.counties)} · 42 (inclusiv București)`), line("UAT-uri", `${int.format(s.uats)} · municipii, orașe, comune`), line("Localități", `${int.format(s.localities)} · localități componente, sate, sectoare`),
      line("Versiune nomenclator", s.version ?? "Neimportat"), line("Data importului", when(s.importedAt)), line("Sursă oficială", s.sourceUrl ? "data.gov.ro (INS)" : null),
      action("import", "Importă / actualizează", { ask: ask("Imporți nomenclatorul oficial?", "Denumirile se actualizează din sursa oficială, iar anunțurile fără cod de localitate sunt completate unde potrivirea este neambiguă. Poate dura un minut.", "Importă", "Se importă…") }),
    ],
  });
  sections.push({
    title: "Locații Imobiliare.ro",
    note: NOMENCLATURE_TEXT.imobiliare,
    items: data.imobiliare ? [line("Înregistrări", int.format(data.imobiliare.total)), line("Zone publicabile", int.format(data.imobiliare.zones)), line("Ultima încărcare", when(data.imobiliare.syncedAt))] : [text("imobiliare-failed", "Starea nu a putut fi citită acum.")],
  });
  const lastRun = data.index?.runs[0] ?? null;
  sections.push({
    title: "Indice de preț al locuințelor (Eurostat)",
    note: NOMENCLATURE_TEXT.index,
    items: data.index
      ? [
          ...data.index.series.map((row) => item("line", `series:${row.series}`, marketIndexSeriesLabel(row.series), { value: `${row.first && row.last ? `${periodLabel(row.first)} → ${periodLabel(row.last)}` : NOTHING} · ${row.rows} valori` })),
          line("Ultima rulare", lastRun ? `${INDEX_RUN[lastRun.status] ?? lastRun.status} · ${when(lastRun.startedAt) ?? NOTHING} · ${lastRun.counts.received} primite · ${lastRun.counts.created} noi · ${lastRun.counts.updated} revizuite` : "nicio rulare încă"),
          ...(lastRun && lastRun.errors.length > 0 ? [text("index-errors", lastRun.errors.join(" · "), true)] : []),
          action("index-sync", "Sincronizează acum"),
        ]
      : [text("index-failed", "Starea indicelui nu a putut fi citită acum.")],
  });
  sections.push({
    title: "Coduri poștale lipsă",
    note: NOMENCLATURE_TEXT.postal,
    items: [
      ...(data.postal ?? []).map((p) => item("line", `postal:${p.propertyId}`, `${p.reference ?? NOTHING} ${p.title ?? ""}`.trim(), { value: `${p.postalCode ?? "necompletat"} · ${p.source ? (POSTAL_SOURCE[p.source] ?? p.source) : NOTHING} · ${p.reasonLabel}` })),
      action("postal", "Completează un lot", { ask: ask("Completezi un lot de coduri poștale?", "Cel mult 25 de oferte, câte una pe secundă. Ține aplicația deschisă până se termină.", "Completează", "Se completează…") }),
    ],
  });
  sections.push({
    title: "Colector de anunțuri",
    note: NOMENCLATURE_TEXT.collector,
    items: data.collector === null
      ? [text("collector-failed", "Sursele nu au putut fi citite acum.")]
      : data.collector.length === 0
        ? [text("collector-empty", "Nu există încă surse configurate. Motorul de colectare este gata, sursele se adaugă separat.")]
        : data.collector.flatMap((c) => [
            flip("collector", c.label, c.enabled, c.key, `${c.hasAdapter ? "" : "Fără adaptor de citire · "}Pauză ${Math.round(c.crawlDelayMs / 1000)}s · maxim ${c.maxPagesPerRun} pagini pe rulare · ${c.itemsActive} anunțuri urmărite`),
            text(`collector-run:${c.key}`, c.lastRun ? `Ultima rulare ${when(c.lastRun.startedAt) ?? NOTHING} · ${COLLECTOR_RUN[c.lastRun.status] ?? c.lastRun.status} · ${c.lastRun.pagesFetched} pagini · ${c.lastRun.itemsNew} noi · ${c.lastRun.itemsUpdated} actualizate${c.lastRun.stopLabel ? ` · ${c.lastRun.stopLabel}` : ""}` : "Nu a rulat încă."),
            action("collector-run", `Rulează acum: ${c.label}`, { target: c.key, refusal: c.enabled ? null : "Activează sursa înainte de a o rula.", ask: ask(`Rulezi acum sursa ${c.label}?`, "Pornește o singură parcurgere, cu pauza și limitele sursei.", "Rulează", "Se rulează…") }),
          ]),
  });
  sections.push({
    title: "Interogare live a portalurilor",
    note: NOMENCLATURE_TEXT.live,
    items: data.live === null
      ? [text("live-failed", "Sursele nu au putut fi citite acum.")]
      : data.live.length === 0
        ? [text("live-empty", "Nu există surse configurate.")]
        : data.live.flatMap((l) => [
            flip("live", l.label, l.enabled, l.key, `${l.hasAdapter ? "" : "Fără adaptor · "}Timp maxim ${l.timeoutMs} ms · rază ${String(l.radiusKm).replace(".", ",")} km · bandă de preț ${l.priceBandPercent}%`),
            text(`live-last:${l.key}`, `Răspunsuri ${l.answeredCount} · fără rezultate ${l.emptyCount} · expirate ${l.timeoutCount} · erori ${l.errorCount} · ultima interogare ${when(l.lastQueryAt) ?? NOTHING}${l.lastOutcomeLabel ? ` (${l.lastOutcomeLabel})` : ""}`),
            openForm(`live:${l.key}`, `Setările sursei ${l.label}`),
          ]),
  });
  return view("nomenclature", NOMENCLATURE_TEXT.title, {
    note: NOMENCLATURE_TEXT.description,
    search: { label: "Caută o localitate", placeholder: "Numele localității" },
    sections,
    site: [
      site(base, "/superadmin/nomenclator", "Fișierul de locații Imobiliare.ro", "Fișierul primit de la portal se încarcă de pe calculator."),
      site(base, "/superadmin/nomenclator", "Joburi Apify și testul unei surse", "Colectările plătite și testul unei surse live se pornesc de pe site."),
    ],
  });
}
export const liveSourceForm = (l: MarketQuerySourceView): Form =>
  form(`live:${l.key}`, l.label, [
    field("timeoutMs", "Timp maxim (ms)", String(l.timeoutMs), "number", 5, { hint: "Între 500 și 20000." }),
    field("radiusKm", "Rază (km)", String(l.radiusKm).replace(".", ","), "text", 6, { hint: "Mai mare decât 0, cel mult 200." }),
    field("priceBandPercent", "Bandă de preț (%)", String(l.priceBandPercent), "number", 3, { hint: "Între 5 și 200." }),
  ]);
/** Setările unei surse live dintr-un formular; `null` când o valoare nu este în limitele paginii de pe site. */
export function liveSourceValues(values: Record<string, string>): { timeoutMs: number; radiusKm: number; priceBandPercent: number } | null {
  const timeoutMs = wholeNumber(values["timeoutMs"], 500, 20000);
  const priceBandPercent = wholeNumber(values["priceBandPercent"], 5, 200);
  const radiusText = (values["radiusKm"] ?? "").trim().replace(",", ".");
  const radiusKm = /^\d{1,3}(\.\d{1,2})?$/.test(radiusText) ? Number(radiusText) : Number.NaN;
  if (timeoutMs === null || priceBandPercent === null || !(radiusKm > 0 && radiusKm <= 200)) return null;
  return { timeoutMs, radiusKm, priceBandPercent };
}
/** Textul de căutat în nomenclator: numai litere, cifre, spațiu și cratimă; `null` sub două litere. */
export function localitySearch(raw: string | undefined): string | null {
  const clean = (raw ?? "").replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return clean.length >= 2 ? clean : null;
}

/* ------------------------------ Tarifele din „Calculator rapid” ------------------------------ */

export const CALCULATOR_TEXT = {
  title: "Tarife calculator",
  heading: "Tarifele din „Calculator rapid”",
  description: "Apar pe Acasă, la toate agențiile. O configurație greșită nu se salvează; dacă tarifele nu pot fi citite, cardul folosește valorile din ordin.",
  fallback: "Tarifele salvate lipsesc sau sunt greșite. Mai jos sunt valorile din ordin; salvează ca să le pui în loc.",
  saved: "Tarifele au fost salvate.",
  refused: "Tarifele nu au fost salvate:",
  bandsHint: `Câte un prag pe rând: de la (lei); sumă de bază (lei); procent. Pentru prețul de peste „de la”: suma de bază plus procentul din ce depășește pragul. Primul prag pornește de la 0. Cel mult ${CALCULATOR_MAX_BANDS} praguri.`,
  resetAsk: "Pui valorile din ordin în locul tarifelor salvate?",
} as const;
const CALCULATOR_AMOUNTS = [
  { key: "minFee", label: "Onorariu minim, lei" }, { key: "vatPercent", label: "TVA, %" }, { key: "archiveFee", label: "Arhivare, lei (fără TVA)" },
  { key: "registryPersonPercent", label: "Intabulare persoană fizică, %" }, { key: "registryCompanyPercent", label: "Intabulare firmă, %" }, { key: "registryMin", label: "Intabulare minimă, lei" },
  { key: "taxOver3Percent", label: "Impozit, deținut peste 3 ani, %" }, { key: "taxUpTo3Percent", label: "Impozit, deținut cel mult 3 ani, %" },
] as const;
const bandsText = (f: CalculatorConfigForm) => f.bands.map((b) => `${b.from}; ${b.base}; ${b.percent}`).join("\n");
export function calculatorView(config: CalculatorConfig, fallback: boolean): ToolView {
  const f = calculatorConfigToForm(config);
  return view("calculator", CALCULATOR_TEXT.title, {
    note: CALCULATOR_TEXT.description,
    sections: [
      ...(fallback ? [{ title: "De verificat", note: null, items: [text("fallback", CALCULATOR_TEXT.fallback, true)] }] : []),
      { title: "Grila onorariilor, fără TVA, pe prețul în lei", note: null, items: f.bands.map((b, i) => line(`De la ${b.from} lei`, `${b.base} lei + ${b.percent}%`, ), ).map((row, i) => ({ ...row, id: `band:${i}` })) },
      { title: "Tarife", note: null, items: CALCULATOR_AMOUNTS.map((a) => line(a.label, f[a.key])) },
      { title: "Sursa", note: null, items: [line("Sursa", f.sourceName), line("Adresa sursei", f.sourceUrl), line("Ultima verificare", f.verifiedOn)] },
      {
        title: "Acțiuni",
        note: null,
        items: [openForm("rates", "Editează tarifele"), action("reset", "Pune valorile din ordin", { ask: ask(CALCULATOR_TEXT.resetAsk, "Tarifele de acum se înlocuiesc la toate agențiile.", "Pune valorile din ordin", "Se salvează…") })],
      },
    ],
  });
}
export const calculatorForm = (config: CalculatorConfig): Form => {
  const f = calculatorConfigToForm(config);
  return form("rates", CALCULATOR_TEXT.heading, [
    { title: "Grila onorariilor, fără TVA, pe prețul în lei", fields: [field("bands", "Praguri", bandsText(f), "multiline", 1500, { hint: CALCULATOR_TEXT.bandsHint })] },
    { title: "Tarife", fields: CALCULATOR_AMOUNTS.map((a) => field(a.key, a.label, f[a.key], "text", 20)) },
    { title: "Sursa", fields: [field("sourceName", "Sursa", f.sourceName, "text", 300), field("sourceUrl", "Adresa sursei", f.sourceUrl, "url", 500), field("verifiedOn", "Ultima verificare", f.verifiedOn, "text", 10, { hint: "An-lună-zi, de exemplu 2027-01-02." })] },
  ], { note: CALCULATOR_TEXT.description, save: "Salvează tarifele" });
};
/** Formularul paginii de pe site, făcut din valorile telefonului: pragurile vin câte unul pe rând. */
export function calculatorFormValues(values: Record<string, string>): CalculatorConfigForm {
  const bands = (values["bands"] ?? "").split("\n").map((row) => row.trim()).filter(Boolean).map((row) => {
    const [from = "", base = "", percent = ""] = row.split(";").map((part) => part.trim());
    return { from, base, percent };
  });
  const v = (key: string) => (values[key] ?? "").trim();
  return {
    bands,
    minFee: v("minFee"), vatPercent: v("vatPercent"), archiveFee: v("archiveFee"), registryPersonPercent: v("registryPersonPercent"), registryCompanyPercent: v("registryCompanyPercent"), registryMin: v("registryMin"),
    taxOver3Percent: v("taxOver3Percent"), taxUpTo3Percent: v("taxUpTo3Percent"), sourceName: v("sourceName"), sourceUrl: v("sourceUrl"), verifiedOn: v("verifiedOn"),
  };
}

/* ------------------------------ Cereri de ștergere a contului ------------------------------ */

export const DELETION_TEXT = {
  title: "Cereri ștergere",
  heading: "Cereri de ștergere a contului",
  description: "Făcute din aplicația de telefon, din Cont → „Șterge contul”. Accesul este deja închis.",
  empty: { title: "Nicio cerere", description: "Nu există cereri de ștergere a contului." },
  cancelled: "Cererea a fost anulată. Contul este din nou activ.",
  gone: "Cererea nu a fost găsită.",
} as const;
const DELETION_TONE: Record<SelfDeletionRequestRow["status"], string> = { pending: "warning", executing: "warning", done: "neutral", cancelled: "neutral", failed: "danger" };
/** Întrebarea dinaintea anulării, cu numele persoanei și, la singurul administrator, al agenției. */
export const deletionCancelAsk = (row: Pick<SelfDeletionRequestRow, "kind" | "name" | "agencyName">): Ask =>
  ask(
    `Anulezi cererea de ștergere a contului ${row.name ?? "fără nume"}?`,
    row.kind === "sole_admin"
      ? `Contul ${row.name ?? ""} redevine activ, iar agenția ${row.agencyName ?? ""} repornește în starea dinaintea cererii. Anulează numai la cererea omului.`
      : `Contul ${row.name ?? ""} redevine activ și poate intra din nou. Anulează numai la cererea omului.`,
    "Anulează cererea",
    "Se anulează…",
  );
export function deletionRequestsView(rows: SelfDeletionRequestRow[]): ToolView {
  return view("deletion-requests", DELETION_TEXT.title, {
    note: DELETION_TEXT.description,
    sections: rows.map((row): Section => {
      const next = selfDeletionNextStep(row);
      return {
        title: `${row.name ?? "Cont șters"}${row.agencyName ? ` · ${row.agencyName}` : ""}`,
        note: null,
        items: [
          line("Stare", SELF_DELETION_STATUS_LABEL[row.status]),
          line("Fel", SELF_DELETION_KIND_LABEL[row.kind]),
          line("Cerută pe", when(row.requestedAt, true)),
          line("Termen", when(row.deadlineAt, true)),
          ...(row.email ? [line("E-mail", row.email)] : []),
          ...(next ? [text(`next:${row.id}`, next, row.status === "failed")] : []),
          ...(row.status === "pending" || row.status === "failed" ? [action("cancel", "Anulează cererea", { target: row.id, ask: deletionCancelAsk(row) })] : []),
        ].map((it) => (it.kind === "line" ? { ...it, id: `${it.id}:${row.id}` } : it)),
      };
    }),
    empty: rows.length === 0 ? DELETION_TEXT.empty : null,
    badge: rows.some((r) => r.status === "pending" || r.status === "failed") ? { label: `${rows.filter((r) => r.status === "pending" || r.status === "failed").length} deschise`, tone: DELETION_TONE.pending } : null,
  });
}
