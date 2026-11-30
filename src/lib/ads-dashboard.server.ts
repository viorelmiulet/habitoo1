/**
 * Citirea raportului Google Ads pentru tabloul din SuperAdmin.
 * Doar citiri (googleAds:search), prin conexiunea proiectului; cheile rămân pe server.
 */
import {
  adsPeriod,
  adsRates,
  fillAdsDaily,
  microsToUnits,
  sumAdsTotals,
  todayInTimeZone,
  toNumber,
  type AdsCampaignRow,
  type AdsConversionAction,
  type AdsDailyPoint,
  type AdsDashboardResult,
  type AdsKeywordRow,
  type AdsRangeDays,
  type AdsTotals,
} from "./ads-dashboard";

const GATEWAY_BASE = "https://connector-gateway.lovable.dev/google_ads";
const API_VERSION = "v25";
const MAX_PAGES = 5;
const TIMEOUT_MS = 20_000;

export type AdsCredentials = {
  bearerToken: string | undefined;
  connectionApiKey: string | undefined;
  customerId: string | undefined;
  loginCustomerId?: string | undefined;
};

type Row = Record<string, Record<string, unknown> | undefined>;
type Fetch = typeof fetch;

class AdsReadError extends Error {}

async function search(query: string, creds: { bearerToken: string; connectionApiKey: string; customerId: string; loginCustomerId: string | undefined }, fetchImpl: Fetch): Promise<Row[]> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${creds.bearerToken}`,
    "X-Connection-Api-Key": creds.connectionApiKey,
  };
  if (creds.loginCustomerId) headers["login-customer-id"] = creds.loginCustomerId;
  const url = `${GATEWAY_BASE}/${API_VERSION}/customers/${encodeURIComponent(creds.customerId)}/googleAds:search`;
  const rows: Row[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const body = await response.text();
      // Detaliile furnizorului rămân în jurnalul serverului.
      console.error(`[ads-dashboard] Google Ads read failed [${response.status}]: ${body.slice(0, 2000)}`);
      throw new AdsReadError(`Google Ads a răspuns cu ${response.status}.`);
    }
    const json = (await response.json()) as { results?: Row[]; nextPageToken?: string };
    rows.push(...(json.results ?? []));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return rows;
}

const text = (value: unknown): string => (typeof value === "string" ? value : value == null ? "" : String(value));

function totalsOf(metrics: Record<string, unknown> | undefined): AdsTotals {
  return {
    impressions: toNumber(metrics?.["impressions"]),
    clicks: toNumber(metrics?.["clicks"]),
    cost: microsToUnits(metrics?.["costMicros"]),
    conversions: toNumber(metrics?.["conversions"]),
    conversionsValue: toNumber(metrics?.["conversionsValue"]),
  };
}

export async function readAdsDashboard(
  days: AdsRangeDays,
  credentials: AdsCredentials,
  fetchImpl: Fetch = fetch,
  now: Date = new Date(),
): Promise<AdsDashboardResult> {
  const { bearerToken, connectionApiKey, customerId } = credentials;
  if (!bearerToken || !connectionApiKey || !customerId) {
    return { ok: false, reason: "not_configured", message: "Contul Google Ads nu este conectat la acest proiect." };
  }
  const creds = { bearerToken, connectionApiKey, customerId: customerId.replace(/\D/g, ""), loginCustomerId: credentials.loginCustomerId };
  try {
    const [accountRow] = await search(
      "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1",
      creds,
      fetchImpl,
    );
    const customer = accountRow?.["customer"];
    const timeZone = text(customer?.["timeZone"]) || "UTC";
    const period = adsPeriod(days, todayInTimeZone(timeZone, now));
    const window = `segments.date BETWEEN '${period.start}' AND '${period.end}'`;

    const [dailyRows, campaignRows, keywordRows, actionRows, actionResultRows] = await Promise.all([
      search(`SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM customer WHERE ${window}`, creds, fetchImpl),
      search(`SELECT campaign.id, campaign.name, campaign.status, campaign.primary_status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value, metrics.search_impression_share FROM campaign WHERE ${window} AND campaign.status != 'REMOVED'`, creds, fetchImpl),
      search(`SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM keyword_view WHERE ${window} AND metrics.impressions > 0 ORDER BY metrics.impressions DESC LIMIT 15`, creds, fetchImpl),
      search("SELECT conversion_action.name, conversion_action.status, conversion_action.category, conversion_action.primary_for_goal FROM conversion_action WHERE conversion_action.status != 'REMOVED'", creds, fetchImpl),
      search(`SELECT segments.conversion_action_name, metrics.conversions FROM campaign WHERE ${window}`, creds, fetchImpl),
    ]);

    const daily: AdsDailyPoint[] = fillAdsDaily(
      period.dates,
      dailyRows.map((r) => ({ date: text(r["segments"]?.["date"]), ...totalsOf(r["metrics"]) })),
    );
    const totals = sumAdsTotals(daily);

    const campaigns: AdsCampaignRow[] = campaignRows
      .map((r) => {
        const t = totalsOf(r["metrics"]);
        const share = r["metrics"]?.["searchImpressionShare"];
        const budget = r["campaignBudget"]?.["amountMicros"];
        return {
          id: text(r["campaign"]?.["id"]),
          name: text(r["campaign"]?.["name"]),
          status: text(r["campaign"]?.["status"]),
          primaryStatus: text(r["campaign"]?.["primaryStatus"]),
          channel: text(r["campaign"]?.["advertisingChannelType"]),
          bidding: text(r["campaign"]?.["biddingStrategyType"]),
          dailyBudget: budget == null ? null : microsToUnits(budget),
          searchImpressionShare: typeof share === "number" ? share : null,
          ...t,
          ...adsRates(t),
        };
      })
      .sort((a, b) => b.cost - a.cost);

    const keywords: AdsKeywordRow[] = keywordRows.map((r) => {
      const t = totalsOf(r["metrics"]);
      const keyword = r["adGroupCriterion"]?.["keyword"] as Record<string, unknown> | undefined;
      return { text: text(keyword?.["text"]), matchType: text(keyword?.["matchType"]), campaign: text(r["campaign"]?.["name"]), ...t, ...adsRates(t) };
    });

    const perAction = new Map<string, number>();
    for (const r of actionResultRows) {
      const name = text(r["segments"]?.["conversionActionName"]);
      perAction.set(name, (perAction.get(name) ?? 0) + toNumber(r["metrics"]?.["conversions"]));
    }
    const conversionActions: AdsConversionAction[] = actionRows.map((r) => {
      const a = r["conversionAction"];
      const name = text(a?.["name"]);
      return { name, category: text(a?.["category"]), primary: a?.["primaryForGoal"] === true, status: text(a?.["status"]), conversions: perAction.get(name) ?? 0 };
    });

    return {
      ok: true,
      dashboard: {
        account: { id: text(customer?.["id"]) || creds.customerId, name: text(customer?.["descriptiveName"]), currency: text(customer?.["currencyCode"]), timeZone },
        period: { start: period.start, end: period.end, days },
        totals: { ...totals, ...adsRates(totals) },
        daily,
        campaigns,
        keywords,
        conversionActions,
        fetchedAt: now.toISOString(),
      },
    };
  } catch (error) {
    if (!(error instanceof AdsReadError)) console.error("[ads-dashboard] unexpected", error instanceof Error ? error.message : error);
    return { ok: false, reason: "provider_error", message: error instanceof AdsReadError ? `${error.message} Încearcă din nou peste câteva minute.` : "Datele Google Ads nu au putut fi citite. Încearcă din nou peste câteva minute." };
  }
}
