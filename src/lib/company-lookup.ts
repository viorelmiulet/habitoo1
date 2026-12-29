// Căutarea firmei după CUI în registrul public ANAF (PlatitorTvaRest v9).
// Modul pur: normalizare, cifră de control, parser, reguli de completare. Apelul extern e injectat.
import { commaDiacriticsDeep } from "@/lib/contracts/printed";
import { cleanLocality, titleCasePlace } from "@/lib/locality-name";
import { composeSeat, sameSeat, type SeatValues } from "@/lib/company-seat";

export type CompanyStatus = "activa" | "inactiva" | "radiata";

export type CompanyInfo = {
  cui: string;
  legalName: string;
  tradeRegistryNumber: string | null;
  address: string | null;
  postalCode: string | null;
  county: string | null;
  city: string | null;
  phone: string | null;
  status: CompanyStatus;
  /** Data inactivării fiscale (yyyy-MM-dd), doar când firma e inactivă. */
  inactiveSince?: string | null;
  vatPayer: boolean;
};

export type LookupResult =
  | { ok: true; company: CompanyInfo; alreadyRegistered: boolean }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" | "rate_limited"; message: string };

export const LOOKUP_MESSAGES = {
  invalid: "CUI invalid. Verifică cifrele.",
  not_found: "Nu am găsit firma la ANAF. Verifică CUI-ul.",
  unavailable:
    "Registrul ANAF nu răspunde acum. Cererea se poate trimite doar după verificarea firmei. Încearcă din nou peste câteva minute.",
  rate_limited: "Prea multe căutări într-un minut. Încearcă din nou puțin mai târziu.",
} as const;

export const DUPLICATE_CUI_MESSAGE =
  "Există deja o agenție înregistrată cu acest CUI. Cere administratorului agenției o invitație în echipă.";

export const COMPANY_STATUS_LABEL: Record<CompanyStatus, string> = {
  activa: "Activă",
  inactiva: "Inactivă",
  radiata: "Radiată",
};

export const ANAF_URL = "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva";
export const ANAF_TIMEOUT_MS = 8000;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** „Reîncarcă datele din ANAF” întreabă registrul din nou, cel mult o dată la 5 minute pentru o agenție. */
export const RELOAD_MIN_INTERVAL_MS = 5 * 60 * 1000;
/** Verificarea automată: o dată la 30 de zile; după un eșec se reîncearcă în altă zi. */
export const RECHECK_EVERY_MS = 30 * 24 * 60 * 60 * 1000;
export const RECHECK_RETRY_MS = 20 * 60 * 60 * 1000;
export const RECHECK_BATCH = 20;
/** Pauza minimă între două întrebări către ANAF. */
export const ANAF_GAP_MS = 1500;
export const LOOKUP_RATE_LIMIT = { limit: 10, windowSeconds: 60 };

/** Elimină „RO", spații, puncte; `null` dacă nu rămân 2–10 cifre. */
export function normalizeCui(raw: string): string | null {
  const v = String(raw ?? "").toUpperCase().replace(/[\s.\-]/g, "").replace(/^RO/, "");
  return /^\d{2,10}$/.test(v) ? v : null;
}

/** Cifra de control CUI (cheia 753217532). */
export function isValidCuiChecksum(cui: string): boolean {
  if (!/^\d{2,10}$/.test(cui)) return false;
  const key = "753217532";
  const control = Number(cui[cui.length - 1]);
  const body = cui.slice(0, -1).padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(body[i]) * Number(key[i]);
  let c = (sum * 10) % 11;
  if (c === 10) c = 0;
  return c === control;
}

export function validateCui(raw: string): string | null {
  const n = normalizeCui(raw);
  return n && isValidCuiChecksum(n) ? n : null;
}

const str = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  return s ? s : null;
};

const titleCase = titleCasePlace;

export { cleanLocality };

export function cleanCounty(raw: string | null): string | null {
  if (!raw) return null;
  const v = raw.replace(/^(JUD\.?|JUDE[ŢȚT]UL)\s+/i, "").trim();
  if (/BUCURE/i.test(v)) return "București";
  return v ? titleCase(v) : null;
}

/** Extrage județul și localitatea din adresa completă („JUD. X, MUN. Y, STR. ..."). */
export function parseAddressText(address: string | null): { county: string | null; city: string | null } {
  if (!address) return { county: null, city: null };
  const parts = address.split(",").map((p) => p.trim());
  let county: string | null = null;
  let city: string | null = null;
  for (const p of parts) {
    if (!county && /^(JUD\.?|JUDE[ŢȚT]UL)\s/i.test(p)) county = cleanCounty(p);
    else if (!county && /^MUNICIPIUL BUCURE/i.test(p)) {
      county = "București";
      city = "București";
    } else if (!city && /^(MUN\.?|MUNICIPIUL|OR[ŞȘS]\.?|ORA[ŞȘS]|COM\.?|COMUNA|SAT)\s/i.test(p)) city = cleanLocality(p);
    else if (!city && /^SECTOR/i.test(p)) city = "București";
  }
  return { county, city };
}

/** Cod poștal din ANAF (ex. „14584") → 6 cifre („014584"); `null` dacă nu e valid. */
export function normalizePostalCode(raw: string | null): string | null {
  const v = String(raw ?? "").replace(/\D/g, "");
  if (!v || v.length > 6 || /^0+$/.test(v)) return null;
  return v.length >= 4 ? v.padStart(6, "0") : null;
}

/** Sediul social: sector (București), strada, numărul, detaliile. */
export function buildSeatAddress(seat: Record<string, unknown>): string | null {
  const loc = str(seat["sdenumire_Localitate"]) ?? "";
  const sector = /SECTOR(UL)?\s*(\d)/i.exec(loc);
  const street = str(seat["sdenumire_Strada"]);
  const nr = str(seat["snumar_Strada"]);
  const details = str(seat["sdetalii_Adresa"]);
  if (!street && !details) return null;
  return [sector ? `Sector ${sector[2]}` : null, street, nr ? `nr. ${nr}` : null, details]
    .filter(Boolean)
    .join(", ");
}

export function statusFrom(general: Record<string, unknown>, inactive: Record<string, unknown>): CompanyStatus {
  const reg = String(general["stare_inregistrare"] ?? "");
  if (/RADIER|RADIAT/i.test(reg) || str(inactive["dataRadiere"])) return "radiata";
  if (inactive["statusInactivi"] === true) return "inactiva";
  return "activa";
}

/**
 * Parser tolerant: acceptă `found[0].date_generale` (v9) și `found[0]` plat (versiuni vechi).
 * `null` dacă firma nu e în `found`.
 */
export function parseAnafResponse(body: unknown, cui: string): CompanyInfo | null {
  const found = (body as { found?: unknown[] } | null)?.found;
  if (!Array.isArray(found) || found.length === 0) return null;
  const item = found[0] as Record<string, unknown>;
  const nested = item["date_generale"] && typeof item["date_generale"] === "object";
  const g = (nested ? item["date_generale"] : item) as Record<string, unknown>;
  const inactive = ((nested ? item["stare_inactiv"] : item) ?? {}) as Record<string, unknown>;
  const vat = ((nested ? item["inregistrare_scop_Tva"] : item) ?? {}) as Record<string, unknown>;
  const seat = (item["adresa_sediu_social"] ?? {}) as Record<string, unknown>;
  const legalName = str(g["denumire"]);
  if (!legalName) return null;
  const address = str(g["adresa"]);
  const fromText = parseAddressText(address);
  // CR2: ş/ţ cu sedilă de la ANAF devin ș/ț înainte de a fi arătate sau salvate.
  return commaDiacriticsDeep({
    cui,
    legalName,
    tradeRegistryNumber: str(g["nrRegCom"]),
    address: buildSeatAddress(seat) ?? address,
    postalCode: normalizePostalCode(str(seat["scod_Postal"])) ?? normalizePostalCode(str(g["codPostal"])),
    county: cleanCounty(str(seat["sdenumire_Judet"])) ?? fromText.county,
    city: cleanLocality(str(seat["sdenumire_Localitate"])) ?? fromText.city,
    phone: str(g["telefon"]),
    status: statusFrom(g, inactive),
    inactiveSince: statusFrom(g, inactive) === "inactiva" ? str(inactive["dataInactivare"]) : null,
    vatPayer: vat["scpTVA"] === true,
  });
}

export type LookupDeps = {
  now: () => Date;
  rateAllow: () => Promise<boolean>;
  cacheGet: (cui: string) => Promise<{ found: boolean; result: CompanyInfo | null; fetchedAt: string } | null>;
  cachePut: (cui: string, found: boolean, result: CompanyInfo | null) => Promise<void>;
  /** Corpul JSON de la ANAF; aruncă la timeout sau eroare de rețea. */
  fetchAnaf: (cui: number, date: string) => Promise<unknown>;
  cuiTaken: (cui: string) => Promise<boolean>;
};

/**
 * Datele firmei (din răspunsul păstrat sau de la ANAF). Nu atinge rate limit-ul când CUI-ul e invalid.
 * `maxAgeMs` spune cât de vechi poate fi răspunsul păstrat: 24 de ore la înscriere (implicit), 5 minute la
 * „Reîncarcă”, 0 la verificarea automată (întreabă mereu ANAF). `fetchedAt` este momentul răspunsului ANAF.
 */
export async function fetchCompany(
  deps: Omit<LookupDeps, "rateAllow" | "cuiTaken">,
  cui: string,
  options: { maxAgeMs?: number } = {},
): Promise<{ ok: true; company: CompanyInfo; fetchedAt: string } | { ok: false; reason: "not_found" | "unavailable" }> {
  const maxAge = options.maxAgeMs ?? CACHE_TTL_MS;
  const cached = maxAge > 0 ? await deps.cacheGet(cui) : null;
  if (cached && deps.now().getTime() - new Date(cached.fetchedAt).getTime() < maxAge) {
    return cached.found && cached.result
      ? { ok: true, company: cached.result, fetchedAt: new Date(cached.fetchedAt).toISOString() }
      : { ok: false, reason: "not_found" };
  }
  let body: unknown;
  try {
    body = await deps.fetchAnaf(Number(cui), deps.now().toISOString().slice(0, 10));
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!body || typeof body !== "object" || !("found" in body || "notFound" in body)) {
    return { ok: false, reason: "unavailable" };
  }
  const company = parseAnafResponse(body, cui);
  await deps.cachePut(cui, Boolean(company), company);
  return company ? { ok: true, company, fetchedAt: deps.now().toISOString() } : { ok: false, reason: "not_found" };
}

export async function lookupCompany(deps: LookupDeps, raw: string): Promise<LookupResult> {
  const cui = validateCui(raw);
  if (!cui) return { ok: false, reason: "invalid", message: LOOKUP_MESSAGES.invalid };
  if (!(await deps.rateAllow())) return { ok: false, reason: "rate_limited", message: LOOKUP_MESSAGES.rate_limited };
  const r = await fetchCompany(deps, cui);
  if (!r.ok) return { ok: false, reason: r.reason, message: LOOKUP_MESSAGES[r.reason] };
  return { ok: true, company: r.company, alreadyRegistered: await deps.cuiTaken(cui) };
}

/**
 * TV3: sediul social complet al unui răspuns ANAF, cu localitatea și județul lui. Se compune din aceleași patru valori
 * păstrate în răspuns, deci un răspuns vechi și unul nou pentru aceeași adresă dau același sediu.
 */
export function companySeat(c: Pick<CompanyInfo, "address" | "city" | "county" | "postalCode"> | null | undefined): SeatValues | null {
  return c ? composeSeat({ address: c.address, city: c.city, county: c.county, postalCode: c.postalCode }) : null;
}

type OrgCompanyRow = {
  legal_name?: string | null;
  cui?: string | null;
  trade_registry_number?: string | null;
  registered_seat?: string | null;
  registered_city?: string | null;
  registered_county?: string | null;
  registered_address?: string | null;
  material_address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  county?: string | null;
};

const ORG_FIELD_FROM_COMPANY: Array<[keyof OrgCompanyRow, keyof CompanyInfo, string]> = [
  ["legal_name", "legalName", "Denumire legală"],
  ["trade_registry_number", "tradeRegistryNumber", "Nr. Registrul Comerțului"],
  ["registered_address", "address", "Sediul social"],
  ["material_address", "address", "Adresa biroului"],
  ["postal_code", "postalCode", "Cod poștal"],
  ["city", "city", "Oraș"],
  ["county", "county", "Județ"],
];

const empty = (v: unknown) => !String(v ?? "").trim();

/** Doar câmpurile goale ale organizației; ce a editat utilizatorul nu se suprascrie. */
export function buildOrgSyncPatch(org: OrgCompanyRow, c: CompanyInfo, now: Date): Record<string, string | boolean | null> {
  const patch: Record<string, string | boolean | null> = {};
  for (const [col, key] of ORG_FIELD_FROM_COMPANY) {
    const v = c[key];
    if (empty(org[col]) && typeof v === "string" && v.trim()) patch[col] = v.trim();
  }
  if (typeof patch.postal_code === "string") {
    const pc = normalizePostalCode(patch.postal_code);
    if (pc) patch.postal_code = pc;
    else delete patch.postal_code;
  }
  Object.assign(patch, seatPatch(org, c), companyStatePatch(c, now));
  return patch;
}

/** Câmpurile pe care „Reîncarcă” și verificarea lunară le compară cu ANAF. Orașul, județul și codul poștal sunt ale biroului. */
const COMPARED = new Set<keyof OrgCompanyRow>(["legal_name", "trade_registry_number"]);
export const SEAT_FIELD = "registered_seat";

/**
 * Sediul complet de scris fără întrebare: când agenția nu are încă unul (prima verificare după TV3) sau când cel
 * salvat spune același lucru în altă formă. O schimbare reală de sediu nu se scrie aici: o confirmă adminul.
 */
export function seatPatch(org: OrgCompanyRow, c: CompanyInfo): Record<string, string | null> {
  const next = companySeat(c);
  if (!next) return {};
  const current = (org.registered_seat ?? "").trim();
  if (current && !sameSeat(current, next.seat)) return {};
  if (current === next.seat && (org.registered_city ?? null) === next.city && (org.registered_county ?? null) === next.county) return {};
  return { registered_seat: next.seat, registered_city: next.city, registered_county: next.county };
}

/** Ce se scrie când adminul confirmă un sediu schimbat: sediul complet, localitatea și județul lui și strada trimisă portalurilor. */
export function seatApplyPatch(c: CompanyInfo): Record<string, string | null> {
  const next = companySeat(c);
  if (!next) return {};
  const street = (c.address ?? "").trim();
  return { registered_seat: next.seat, registered_city: next.city, registered_county: next.county, ...(street ? { registered_address: street } : {}) };
}

export type CompanyDiff = { field: string; label: string; current: string | null; next: string };

/** Diferențele pentru „Reîncarcă datele din ANAF" (aplicate doar după confirmare). */
export function diffOrgWithCompany(org: OrgCompanyRow, c: CompanyInfo): CompanyDiff[] {
  const out: CompanyDiff[] = [];
  for (const [col, key, label] of ORG_FIELD_FROM_COMPANY) {
    if (!COMPARED.has(col)) continue; // adresa, orașul, județul și codul poștal ale biroului sunt alese de agenție
    const next = c[key];
    if (typeof next !== "string" || !next.trim()) continue;
    const cur = (org[col] ?? null) as string | null;
    if ((cur ?? "").trim() !== next.trim()) out.push({ field: col, label, current: cur, next: next.trim() });
  }
  // TV3: sediul complet se compară cu sediul complet; o simplă diferență de formă nu este o schimbare.
  const seat = companySeat(c);
  const current = (org.registered_seat ?? "").trim();
  if (seat && current && !sameSeat(current, seat.seat)) out.push({ field: SEAT_FIELD, label: "Sediul social", current, next: seat.seat });
  return out;
}

const hash = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/** Amprenta unui răspuns ANAF: aplicarea folosește exact răspunsul arătat în previzualizare. */
export function companyFingerprint(c: CompanyInfo): string {
  return hash(
    JSON.stringify([c.cui, c.legalName, c.tradeRegistryNumber, c.address, c.postalCode, c.county, c.city, c.status, c.inactiveSince ?? null]),
  );
}

/** Amprenta diferențelor despre care adminul a fost anunțat; `null` când nu există diferențe. */
export function noticeFingerprint(diffs: CompanyDiff[]): string | null {
  return diffs.length ? hash(diffs.map((d) => `${d.field}=${d.next}`).join("|")) : null;
}

/** Verificarea automată: agenție cu CUI valid, neverificată în ultimele 30 de zile și neîncercată azi. */
export function recheckDue(
  org: { cui?: string | null; company_verified_at?: string | null; company_sync_attempted_at?: string | null },
  now: Date,
): boolean {
  if (!validateCui(org.cui ?? "")) return false;
  const since = (iso: string | null | undefined) => (iso ? now.getTime() - new Date(iso).getTime() : Number.POSITIVE_INFINITY);
  return since(org.company_verified_at) >= RECHECK_EVERY_MS && since(org.company_sync_attempted_at) >= RECHECK_RETRY_MS;
}

export const COMPANY_NOTICES = {
  changed: { title: "Datele firmei s-au schimbat la ANAF", body: "Verifică-le în Setări → Agenție." },
  inactiva: {
    title: "Firma agenției apare inactivă fiscal la ANAF",
    body: "Poți lucra în continuare, dar verifică situația firmei. Detalii în Setări → Agenție.",
  },
  vat: { body: "Detalii în Setări → Agenție." },
  radiata: {
    title: "Firma agenției apare radiată la ANAF",
    body: "Nu se mai pot crea contracte noi și ciornele nu se mai pot trimite la semnat. Detalii în Setări → Agenție.",
  },
} as const;
export const COMPANY_NOTICE_LINK = "/app/settings?tab=agency";

/** Sincronizarea se reîncearcă cel mult o dată pe zi cât firma e neverificată. */
export function shouldSyncOrg(
  org: { cui?: string | null; company_verified_at?: string | null; company_sync_attempted_at?: string | null },
  now: Date,
): boolean {
  if (!validateCui(org.cui ?? "")) return false;
  if (org.company_verified_at) return false;
  if (!org.company_sync_attempted_at) return true;
  return now.getTime() - new Date(org.company_sync_attempted_at).getTime() >= CACHE_TTL_MS;
}

/**
 * Starea fiscală și cea de plătitor de TVA: se actualizează la fiecare răspuns ANAF (nu sunt editabile de agenție).
 * Un răspuns păstrat fără informația de TVA nu schimbă valoarea salvată.
 */
export function companyStatePatch(c: CompanyInfo, now: Date) {
  return {
    company_status: c.status,
    company_inactive_since: c.status === "inactiva" ? (c.inactiveSince ?? null) : null,
    company_verified_at: now.toISOString(),
    ...(typeof c.vatPayer === "boolean" ? { company_vat_payer: c.vatPayer } : {}),
  };
}

/** „7 decembrie 2021" din „2021-12-07". */
export function formatRoDate(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return d.toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function inactiveWarning(since: string | null | undefined): string {
  const d = formatRoDate(since);
  return d
    ? `Conform ANAF, această firmă figurează ca inactivă fiscal din ${d}`
    : "Conform ANAF, această firmă figurează ca inactivă fiscal";
}
