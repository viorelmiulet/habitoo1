/**
 * NW4 — rezultatele newsletterului: livrare, apăsarea butonului, dezabonări.
 * Reguli pure, fără rețea: ce eveniment Mailgun contează, cum răspunde adresa butonului și cum se afișează cifrele.
 * Nu măsurăm deschiderile și nu păstrăm adresa IP sau browserul celui care apasă.
 */
import { PUBLIC_SITE_URL } from "@/lib/host";
import { CLICK_CODE_RE } from "./content";

/** Urmărirea Mailgun este oprită explicit: fără pixel de deschidere, fără rescrierea linkurilor. */
export const ANNOUNCEMENT_TRACKING = { opens: false, clicks: false } as const;

export type AnnouncementEventKind = "delivered" | "failed" | "complained";
/** Numai rezultatele definitive ajung la destinatarul newsletterului; restul (acceptat, eșec trecător, deschis) nu. */
export function announcementEventKind(type: string): AnnouncementEventKind | null {
  if (type === "delivered") return "delivered";
  if (type === "permanent_fail" || type === "failed") return "failed";
  if (type === "complained") return "complained";
  return null;
}

/* ---- Adresa butonului ---- */

export const CLICK_HOME_URL = `${PUBLIC_SITE_URL}/`;
/** Programe care deschid linkurile singure, ca să le verifice sau să le previzualizeze: nu sunt apăsări. */
const BOT_RE = /bot\b|bots\b|crawl|spider|slurp|preview|scan|proofpoint|barracuda|mimecast|safelinks|urldefense|symantec|trendmicro|sophos|forcepoint|fireeye|cloudmark|imageproxy|headless|phantom|curl\/|wget\/|python|java\/|go-http|okhttp|libwww|httpclient|node-fetch|axios|facebookexternalhit|whatsapp|telegram|slack|discord|skype|outlook-?protection|bingpreview|yahoo|applebot|lighthouse|monitor|check/i;
export function isAutomatedClick(request: { method: string; headers: Headers }): boolean {
  if (request.method.toUpperCase() !== "GET") return true;
  const ua = (request.headers.get("user-agent") ?? "").trim();
  if (!ua || BOT_RE.test(ua)) return true;
  const purpose = `${request.headers.get("purpose") ?? ""} ${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("x-purpose") ?? ""} ${request.headers.get("x-moz") ?? ""}`;
  return /prefetch|preview|prerender/i.test(purpose);
}

export type ClickDeps = {
  /** Întoarce linkul salvat în newsletter pentru acest cod (sau null) și numără apăsarea doar când `count` este adevărat. */
  resolve: (code: string, index: number | null, count: boolean) => Promise<string | null>;
};

function redirectTo(url: string, body: boolean): Response {
  return new Response(body ? "" : null, {
    status: 302,
    headers: { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" },
  });
}

/**
 * Citește din cerere numai codul și numărul secțiunii. Destinația vine mereu din baza de date;
 * orice alt parametru (de exemplu o adresă) este ignorat. Codul necunoscut duce la pagina de start.
 */
export async function handleAnnouncementClick(request: Request, deps: ClickDeps): Promise<Response> {
  const head = request.method.toUpperCase() === "HEAD";
  const params = new URL(request.url).searchParams;
  const code = params.get("c") ?? "";
  if (!CLICK_CODE_RE.test(code)) return redirectTo(CLICK_HOME_URL, !head);
  const rawIndex = params.get("b") ?? "";
  const index = /^\d{1,3}$/.test(rawIndex) ? Number(rawIndex) : null;
  let url: string | null = null;
  try {
    url = await deps.resolve(code, index, !isAutomatedClick(request));
  } catch {
    url = null;
  }
  return redirectTo(isSafeDestination(url) ? url : CLICK_HOME_URL, !head);
}

/** A doua verificare, pe lângă cea din baza de date: numai https, fără date de autentificare în adresă. */
export function isSafeDestination(url: string | null): url is string {
  if (!url || /\s/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && Boolean(u.hostname);
  } catch {
    return false;
  }
}

/* ---- Afișare ---- */

export const NO_DATA = "–";
/** Datele care nu există se văd ca „–”, nu ca 0. */
export const orDash = (n: number | null | undefined): string => (typeof n === "number" && Number.isFinite(n) ? String(n) : NO_DATA);
export const deliveredOf = (delivered: number | null | undefined, accepted: number | null | undefined): string =>
  typeof delivered === "number" && typeof accepted === "number" ? `${delivered} din ${accepted}` : NO_DATA;
export const agenciesCount = (n: number | null | undefined): string =>
  typeof n !== "number" ? NO_DATA : n === 1 ? "1 agenție" : n === 0 || (n % 100 > 0 && n % 100 < 20) ? `${n} agenții` : `${n} de agenții`;

export type AgencyResult = {
  organization_id: string; agency: string; recipients: number; accepted: number; pending: number; skipped: number;
  failed: number; delivered: number | null; clicked: number | null; clicked_at: string | null; unsubscribed: number | null; complained: number;
};
export const RESULT_FILTERS = ["all", "delivered", "clicked", "failed", "unsubscribed"] as const;
export type ResultFilter = (typeof RESULT_FILTERS)[number];
export const RESULT_FILTER_LABELS: Record<ResultFilter, string> = {
  all: "Toate", delivered: "Livrate", clicked: "Au apăsat", failed: "Eșuate", unsubscribed: "Dezabonați",
};
export function matchesResultFilter(r: AgencyResult, f: ResultFilter): boolean {
  if (f === "delivered") return (r.delivered ?? 0) > 0;
  if (f === "clicked") return (r.clicked ?? 0) > 0;
  if (f === "failed") return r.failed > 0;
  if (f === "unsubscribed") return (r.unsubscribed ?? 0) > 0;
  return true;
}
/** Starea unei agenții, într-un cuvânt, pentru lista de pe telefon și coloana „Stare”. */
export function agencyResultState(r: AgencyResult): { label: string; tone: "ok" | "bad" | "muted" } {
  if (r.failed > 0 && r.failed >= r.recipients - r.skipped) return { label: "Eșuat", tone: "bad" };
  if (r.failed > 0) return { label: "Parțial eșuat", tone: "bad" };
  if ((r.delivered ?? 0) > 0) return { label: "Livrat", tone: "ok" };
  if (r.pending > 0) return { label: "În așteptare", tone: "muted" };
  if (r.accepted > 0) return { label: r.delivered === null ? "Trimis" : "Trimis, neconfirmat", tone: "muted" };
  return { label: "Sărit", tone: "muted" };
}
