/**
 * Tabloul reclamelor Google Ads (SuperAdmin): tipuri și calcule pure.
 * Valorile brute vin din raportul contului; aici doar se adună și se împart.
 */

export const ADS_RANGE_DAYS = [7, 14, 30, 90] as const;
export type AdsRangeDays = (typeof ADS_RANGE_DAYS)[number];
export const ADS_DEFAULT_RANGE: AdsRangeDays = 7;

export function parseAdsRange(value: unknown): AdsRangeDays {
  const n = Number(value);
  return ADS_RANGE_DAYS.find((d) => d === n) ?? ADS_DEFAULT_RANGE;
}

export type AdsTotals = {
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
  conversionsValue: number;
};

export type AdsRates = {
  /** Clicuri / afișări. */
  ctr: number | null;
  /** Cost / clicuri. */
  cpc: number | null;
  /** Conversii / clicuri. */
  conversionRate: number | null;
  /** Cost / conversii. */
  costPerConversion: number | null;
};

export type AdsDailyPoint = AdsTotals & { date: string };

export type AdsCampaignRow = AdsTotals &
  AdsRates & {
    id: string;
    name: string;
    status: string;
    primaryStatus: string;
    channel: string;
    bidding: string;
    dailyBudget: number | null;
    searchImpressionShare: number | null;
  };

export type AdsKeywordRow = AdsTotals &
  AdsRates & { text: string; matchType: string; campaign: string };

export type AdsConversionAction = {
  name: string;
  category: string;
  primary: boolean;
  status: string;
  conversions: number;
};

export type AdsDashboard = {
  account: { id: string; name: string; currency: string; timeZone: string };
  period: { start: string; end: string; days: AdsRangeDays };
  totals: AdsTotals & AdsRates;
  daily: AdsDailyPoint[];
  campaigns: AdsCampaignRow[];
  keywords: AdsKeywordRow[];
  conversionActions: AdsConversionAction[];
  fetchedAt: string;
};

export type AdsDashboardResult =
  | { ok: true; dashboard: AdsDashboard }
  | { ok: false; reason: "not_configured" | "provider_error"; message: string };

/** Google trimite banii în milionimi din moneda contului. */
export function microsToUnits(micros: unknown): number {
  const n = Number(micros ?? 0);
  return Number.isFinite(n) ? n / 1_000_000 : 0;
}

export function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

/** Ratele nu există fără numitor: zero afișări nu înseamnă CTR 0%. */
export function adsRates(t: AdsTotals): AdsRates {
  return {
    ctr: ratio(t.clicks, t.impressions),
    cpc: ratio(t.cost, t.clicks),
    conversionRate: ratio(t.conversions, t.clicks),
    costPerConversion: ratio(t.cost, t.conversions),
  };
}

export function sumAdsTotals(rows: readonly AdsTotals[]): AdsTotals {
  return rows.reduce<AdsTotals>(
    (acc, r) => ({
      impressions: acc.impressions + r.impressions,
      clicks: acc.clicks + r.clicks,
      cost: acc.cost + r.cost,
      conversions: acc.conversions + r.conversions,
      conversionsValue: acc.conversionsValue + r.conversionsValue,
    }),
    { impressions: 0, clicks: 0, cost: 0, conversions: 0, conversionsValue: 0 },
  );
}

/** Ziua curentă (YYYY-MM-DD) în fusul contului de reclame. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Ultimele `days` zile calendaristice, cu ziua curentă inclusă. */
export function adsPeriod(days: AdsRangeDays, today: string): { start: string; end: string; dates: string[] } {
  const end = new Date(`${today}T00:00:00Z`);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(end.getUTCDate() - i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return { start: dates[0] ?? today, end: today, dates };
}

/** Zilele fără nicio afișare lipsesc din raport; în grafic apar cu zero. */
export function fillAdsDaily(dates: readonly string[], rows: readonly AdsDailyPoint[]): AdsDailyPoint[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return dates.map(
    (date) => byDate.get(date) ?? { date, impressions: 0, clicks: 0, cost: 0, conversions: 0, conversionsValue: 0 },
  );
}
