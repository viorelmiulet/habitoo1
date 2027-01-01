/**
 * „Calculator rapid” de pe Acasă (AC2): reguli pure, fără rețea și fără React.
 * Tarifele vin din SuperAdmin (`home_calculator_settings`); dacă citirea eșuează sau rândul e greșit,
 * se folosesc valorile de mai jos (Ordinul ministrului justiției nr. 177/C/2024, anexa 2 pct. I).
 * Cardul arată numai estimări: nicio taxă pentru cumpărarea cu credit nu este calculată aici.
 */

/** O treaptă a grilei: pentru prețul de peste `from`, onorariul este `base` + `percent`% din ce depășește `from`. */
export type CalculatorBand = { from: number; base: number; percent: number };

export type CalculatorConfig = {
  bands: CalculatorBand[];
  /** Onorariul minim, fără TVA. */
  minFee: number;
  vatPercent: number;
  /** Arhivare permanentă, fără TVA. */
  archiveFee: number;
  registryPersonPercent: number;
  registryCompanyPercent: number;
  registryMin: number;
  taxOver3Percent: number;
  taxUpTo3Percent: number;
  sourceName: string;
  sourceUrl: string;
  /** Data ultimei verificări a tarifelor, AAAA-LL-ZZ. */
  verifiedOn: string;
};

export const DEFAULT_CALCULATOR_CONFIG: CalculatorConfig = {
  bands: [
    { from: 0, base: 0, percent: 2.2 },
    { from: 20_000, base: 440, percent: 1.9 },
    { from: 35_000, base: 725, percent: 1.6 },
    { from: 65_000, base: 1205, percent: 1.5 },
    { from: 100_000, base: 1705, percent: 1.1 },
    { from: 200_000, base: 2805, percent: 0.9 },
    { from: 600_000, base: 6405, percent: 0.6 },
  ],
  minFee: 230,
  vatPercent: 21,
  archiveFee: 45,
  registryPersonPercent: 0.15,
  registryCompanyPercent: 0.5,
  registryMin: 60,
  taxOver3Percent: 1,
  taxUpTo3Percent: 3,
  sourceName: "Ordinul ministrului justiției nr. 177/C/2024, Monitorul Oficial nr. 70/26.01.2024, anexa 2 pct. I",
  sourceUrl: "https://cnpb.ro/assets/2024/12/norme-onorarii-2024.pdf",
  verifiedOn: "2027-01-01",
};

export const CALCULATOR_MAX_BANDS = 20;
export const DASH = "—";

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Data AAAA-LL-ZZ există în calendar. */
export function validIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type CalculatorConfigCheck = { ok: true; config: CalculatorConfig } | { ok: false; errors: string[] };

/** Aceleași reguli ca verificarea din baza de date (`home_calculator_config_valid`), cu mesaje pentru om. */
export function validateCalculatorConfig(input: unknown): CalculatorConfigCheck {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ["Configurația lipsește."] };
  const rawBands = input["bands"];
  const bands: CalculatorBand[] = [];
  if (!Array.isArray(rawBands) || rawBands.length < 1) errors.push("Grila are nevoie de cel puțin un prag.");
  else if (rawBands.length > CALCULATOR_MAX_BANDS) errors.push(`Grila poate avea cel mult ${CALCULATOR_MAX_BANDS} de praguri.`);
  else {
    rawBands.forEach((raw, i) => {
      const row = `Pragul ${i + 1}`;
      if (!isRecord(raw) || !isNumber(raw["from"]) || !isNumber(raw["base"]) || !isNumber(raw["percent"])) {
        errors.push(`${row}: completează toate cele trei valori cu numere.`);
        return;
      }
      const band = { from: raw["from"], base: raw["base"], percent: raw["percent"] };
      const previous = bands[bands.length - 1];
      if (i === 0 && band.from !== 0) errors.push("Primul prag pornește de la 0 lei.");
      if (i > 0 && previous && band.from <= previous.from) errors.push(`${row}: pornește de la o sumă mai mare decât pragul dinainte.`);
      if (band.base < 0) errors.push(`${row}: suma de bază nu poate fi negativă.`);
      if (band.percent <= 0 || band.percent > 100) errors.push(`${row}: procentul este peste 0 și cel mult 100.`);
      bands.push(band);
    });
  }
  const amount = (key: "minFee" | "archiveFee" | "registryMin", label: string) => {
    const value = input[key];
    if (!isNumber(value) || value < 0 || value > 1_000_000) errors.push(`${label}: o sumă în lei, de la 0 în sus.`);
    return isNumber(value) ? value : 0;
  };
  const percent = (key: "vatPercent" | "registryPersonPercent" | "registryCompanyPercent" | "taxOver3Percent" | "taxUpTo3Percent", label: string) => {
    const value = input[key];
    if (!isNumber(value) || value < 0 || value > 100) errors.push(`${label}: un procent între 0 și 100.`);
    return isNumber(value) ? value : 0;
  };
  const config: CalculatorConfig = {
    bands,
    minFee: amount("minFee", "Onorariul minim"),
    vatPercent: percent("vatPercent", "TVA"),
    archiveFee: amount("archiveFee", "Arhivarea"),
    registryPersonPercent: percent("registryPersonPercent", "Intabulare, persoană fizică"),
    registryCompanyPercent: percent("registryCompanyPercent", "Intabulare, firmă"),
    registryMin: amount("registryMin", "Intabularea minimă"),
    taxOver3Percent: percent("taxOver3Percent", "Impozit, deținut peste 3 ani"),
    taxUpTo3Percent: percent("taxUpTo3Percent", "Impozit, deținut cel mult 3 ani"),
    sourceName: typeof input["sourceName"] === "string" ? input["sourceName"].trim() : "",
    sourceUrl: typeof input["sourceUrl"] === "string" ? input["sourceUrl"].trim() : "",
    verifiedOn: typeof input["verifiedOn"] === "string" ? input["verifiedOn"] : "",
  };
  if (config.sourceName.length < 1 || config.sourceName.length > 300) errors.push("Sursa: scrie denumirea actului, în cel mult 300 de caractere.");
  if (!/^https:\/\/\S+$/.test(config.sourceUrl) || config.sourceUrl.length > 500) errors.push("Adresa sursei începe cu https:// și nu are spații.");
  if (!validIsoDay(config.verifiedOn)) errors.push("Data ultimei verificări nu este o dată din calendar.");
  return errors.length ? { ok: false, errors } : { ok: true, config };
}

/** Configurația de folosit pe card: cea salvată, dacă e bună; altfel valorile de rezervă. */
export function resolveCalculatorConfig(stored: unknown): { config: CalculatorConfig; fallback: boolean } {
  const check = validateCalculatorConfig(stored);
  return check.ok ? { config: check.config, fallback: false } : { config: DEFAULT_CALCULATOR_CONFIG, fallback: true };
}

/**
 * Citește un număr scris de om: 85000, 85.000, 85 000, 85.000,50, 2,5 sau 2.5.
 * Cu virgulă, punctele sunt separatori de mii; fără virgulă, grupurile de câte trei cifre sunt mii.
 * Gol, text sau număr negativ: `null`.
 */
export function parseAmount(text: string | null | undefined): number | null {
  const raw = (text ?? "").replace(/[\s\u00a0\u202f]/g, "");
  if (!raw) return null;
  let normal: string;
  if (raw.includes(",")) {
    if (!/^\d{1,3}(\.\d{3})*,\d+$|^\d+,\d+$/.test(raw)) return null;
    normal = raw.replaceAll(".", "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) normal = raw.replaceAll(".", "");
  else if (/^\d+(\.\d+)?$/.test(raw)) normal = raw;
  else return null;
  const value = Number(normal);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Un preț folosibil: număr mai mare ca zero. */
export const parsePrice = (text: string | null | undefined): number | null => {
  const value = parseAmount(text);
  return value !== null && value > 0 ? value : null;
};

const usable = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Onorariul notarial fără TVA, pe prețul în lei. Un preț exact pe prag rămâne pe treapta de jos. */
export function notaryFee(priceRon: number | null, config: CalculatorConfig = DEFAULT_CALCULATOR_CONFIG): number | null {
  if (!usable(priceRon)) return null;
  let band = config.bands[0];
  for (const candidate of config.bands) if (priceRon > candidate.from) band = candidate;
  if (!band) return null;
  return Math.max(config.minFee, band.base + (band.percent / 100) * (priceRon - band.from));
}

export type BuyerKind = "person" | "company";
export type SellerKind = "over3" | "upTo3" | "company";
export const BUYER_OPTIONS: { value: BuyerKind; label: string }[] = [
  { value: "person", label: "Persoană fizică" },
  { value: "company", label: "Firmă" },
];
export const SELLER_OPTIONS: { value: SellerKind; label: string }[] = [
  { value: "over3", label: "De peste 3 ani" },
  { value: "upTo3", label: "De cel mult 3 ani" },
  { value: "company", label: "Este firmă" },
];
export const SELLER_COMPANY_NOTE = "nu se reține la notar";
export const NOTARY_NOTE = "Estimare minimă, fără credit.";

export type NotaryEstimate = {
  /** Onorariul cu TVA plus arhivarea. */
  notary: number;
  registry: number;
  buyerTotal: number;
  /** `null` când vânzătorul este firmă: impozitul nu se reține la notar. */
  sellerTax: number | null;
};

export function notaryEstimate(priceRon: number | null, buyer: BuyerKind, seller: SellerKind, config: CalculatorConfig = DEFAULT_CALCULATOR_CONFIG): NotaryEstimate | null {
  const fee = notaryFee(priceRon, config);
  if (fee === null || !usable(priceRon)) return null;
  const notary = fee * (1 + config.vatPercent / 100) + config.archiveFee;
  const registryPercent = buyer === "company" ? config.registryCompanyPercent : config.registryPersonPercent;
  const registry = Math.max(config.registryMin, (registryPercent / 100) * priceRon);
  const sellerTax = seller === "company" ? null : ((seller === "over3" ? config.taxOver3Percent : config.taxUpTo3Percent) / 100) * priceRon;
  return { notary, registry, buyerTotal: notary + registry, sellerTax };
}

/** Comisionul, în moneda prețului. */
export function commissionAmount(price: number | null, percent: number | null): number | null {
  if (!usable(price) || percent === null || !Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  return (price * percent) / 100;
}

export type LoanEstimate = { loan: number; monthly: number; totalInterest: number };

/** Rata lunară (anuitate). La dobândă 0, creditul împărțit la numărul de luni. */
export function loanEstimate(price: number | null, downPercent: number | null, yearlyPercent: number | null, years: number | null): LoanEstimate | null {
  if (!usable(price) || downPercent === null || yearlyPercent === null || !usable(years)) return null;
  if (downPercent < 0 || downPercent >= 100 || yearlyPercent < 0 || yearlyPercent > 100 || years > 60) return null;
  const months = Math.round(years * 12);
  if (months < 1) return null;
  const loan = price * (1 - downPercent / 100);
  const monthlyRate = yearlyPercent / 100 / 12;
  const monthly = monthlyRate === 0 ? loan / months : (loan * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
  if (!Number.isFinite(monthly)) return null;
  return { loan, monthly, totalInterest: Math.max(0, monthly * months - loan) };
}

/** Partea primei valori dintr-o bară cu două părți, între 0 și 1. */
export function barShare(first: number, second: number): number {
  const total = first + second;
  return total > 0 && Number.isFinite(total) ? Math.min(1, Math.max(0, first / total)) : 0;
}

const whole = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 });
const field = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 });
const rate4 = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Sumă rotunjită la întreg, cu punct la mii; necunoscut: „—”, niciodată NaN. */
export const formatWhole = (value: number | null | undefined): string => (typeof value === "number" && Number.isFinite(value) ? whole.format(Math.round(value)) : DASH);
export const formatLei = (value: number | null | undefined): string => (typeof value === "number" && Number.isFinite(value) ? `${formatWhole(value)} lei` : DASH);
export const formatEuro = (value: number | null | undefined): string => (typeof value === "number" && Number.isFinite(value) ? `${formatWhole(value)} €` : DASH);
/** Valoarea scrisă într-un câmp de preț: cel mult două zecimale. */
export const formatField = (value: number | null | undefined): string => (typeof value === "number" && Number.isFinite(value) ? field.format(value) : "");
export const formatRate = (value: number): string => rate4.format(value);
export const formatPercent = (value: number): string => `${field.format(value)}%`;

export const eurToRon = (eur: number | null, rate: number | null | undefined): number | null => (usable(eur) && usable(rate) ? eur * rate : null);
export const ronToEur = (ron: number | null, rate: number | null | undefined): number | null => (usable(ron) && usable(rate) ? ron / rate : null);

/** Diferența față de cursul anterior: scăderea e verde, creșterea roșie. */
export function rateChange(rate: number, previous: number | null): { text: string; tone: "up" | "down" | "same" } | null {
  if (previous === null || !Number.isFinite(previous)) return null;
  const diff = Number((rate - previous).toFixed(4));
  if (diff === 0) return { text: "neschimbat", tone: "same" };
  return { text: `${diff > 0 ? "+" : "−"}${formatRate(Math.abs(diff))}`, tone: diff > 0 ? "up" : "down" };
}

export function formatVerifiedOn(day: string): string {
  return validIsoDay(day) ? new Date(`${day}T12:00:00Z`).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : DASH;
}

/** Rândurile grilei, pentru fereastra „i”: „până la 20.000 lei: 2,2%, minimum 230 lei”. */
export function bandLines(config: CalculatorConfig): string[] {
  return config.bands.map((band, i) => {
    const next = config.bands[i + 1];
    const range = i === 0 ? `până la ${formatWhole(next?.from ?? 0)} lei` : next ? `${formatWhole(band.from + 1)}–${formatWhole(next.from)} lei` : `peste ${formatWhole(band.from)} lei`;
    if (i === 0) return `${next ? range : "orice preț"}: ${formatPercent(band.percent)}, minimum ${formatLei(config.minFee)}`;
    return `${range}: ${formatLei(band.base)} + ${formatPercent(band.percent)} din ce depășește ${formatLei(band.from)}`;
  });
}

// ── Alegerile agentului, ținute minte în browser, pe utilizator. Prețul nu se ține minte. ──

export type CalculatorTab = "notary" | "commission" | "loan";
export const CALCULATOR_TABS: { value: CalculatorTab; label: string }[] = [
  { value: "notary", label: "Notar" },
  { value: "commission", label: "Comision" },
  { value: "loan", label: "Rată" },
];
export type CalculatorPrefs = { tab: CalculatorTab; buyer: BuyerKind; seller: SellerKind; commission: string; down: string; interest: string; years: string };
export const DEFAULT_CALCULATOR_PREFS: CalculatorPrefs = { tab: "notary", buyer: "person", seller: "over3", commission: "2", down: "15", interest: "6", years: "30" };
export const calculatorPrefsKey = (userId: string) => `habitoo.home-calculator.v1:${userId}`;

/** Citește alegerile salvate; orice lipsește sau e stricat revine la valoarea implicită. Nu păstrează alte chei (nici prețul). */
export function parseCalculatorPrefs(raw: string | null | undefined): CalculatorPrefs {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!isRecord(data)) return DEFAULT_CALCULATOR_PREFS;
  const pick = <T extends string>(key: keyof CalculatorPrefs, allowed: readonly T[]): T => (allowed.includes(data[key] as T) ? (data[key] as T) : (DEFAULT_CALCULATOR_PREFS[key] as T));
  const text = (key: "commission" | "down" | "interest" | "years") => (typeof data[key] === "string" && data[key].length <= 12 ? data[key] : DEFAULT_CALCULATOR_PREFS[key]);
  return {
    tab: pick("tab", CALCULATOR_TABS.map((tab) => tab.value)),
    buyer: pick("buyer", BUYER_OPTIONS.map((option) => option.value)),
    seller: pick("seller", SELLER_OPTIONS.map((option) => option.value)),
    commission: text("commission"),
    down: text("down"),
    interest: text("interest"),
    years: text("years"),
  };
}

// ── Formularul din SuperAdmin: valorile se scriu ca text și se verifică la salvare. ──

export type CalculatorBandForm = { from: string; base: string; percent: string };
export type CalculatorConfigForm = {
  bands: CalculatorBandForm[];
  minFee: string; vatPercent: string; archiveFee: string;
  registryPersonPercent: string; registryCompanyPercent: string; registryMin: string;
  taxOver3Percent: string; taxUpTo3Percent: string;
  sourceName: string; sourceUrl: string; verifiedOn: string;
};

export function calculatorConfigToForm(config: CalculatorConfig): CalculatorConfigForm {
  const text = (value: number) => formatField(value).replaceAll(".", "");
  return {
    bands: config.bands.map((band) => ({ from: text(band.from), base: text(band.base), percent: text(band.percent) })),
    minFee: text(config.minFee), vatPercent: text(config.vatPercent), archiveFee: text(config.archiveFee),
    registryPersonPercent: text(config.registryPersonPercent), registryCompanyPercent: text(config.registryCompanyPercent), registryMin: text(config.registryMin),
    taxOver3Percent: text(config.taxOver3Percent), taxUpTo3Percent: text(config.taxUpTo3Percent),
    sourceName: config.sourceName, sourceUrl: config.sourceUrl, verifiedOn: config.verifiedOn,
  };
}

/** Verifică formularul; un câmp gol sau cu text nu trece. */
export function calculatorFormToConfig(form: CalculatorConfigForm): CalculatorConfigCheck {
  const number = (text: string) => parseAmount(text) ?? Number.NaN;
  return validateCalculatorConfig({
    bands: form.bands.map((band) => ({ from: number(band.from), base: number(band.base), percent: number(band.percent) })),
    minFee: number(form.minFee), vatPercent: number(form.vatPercent), archiveFee: number(form.archiveFee),
    registryPersonPercent: number(form.registryPersonPercent), registryCompanyPercent: number(form.registryCompanyPercent), registryMin: number(form.registryMin),
    taxOver3Percent: number(form.taxOver3Percent), taxUpTo3Percent: number(form.taxUpTo3Percent),
    sourceName: form.sourceName, sourceUrl: form.sourceUrl, verifiedOn: form.verifiedOn,
  });
}
