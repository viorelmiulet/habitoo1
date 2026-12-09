/**
 * Indexul ClickImob (JSON): logică pură, testabilă izolat.
 * Aceleași reguli ca indexul Properstar (activare, grație 7 zile), refolosite
 * direct din `properstar/index-feed.ts` fără a le modifica.
 *
 * Tokenul de feed: `hbci_<id>.<HMAC-SHA256("clickimob:" + id, CLICKIMOB_INDEX_KEY)>`.
 * Acceptarea lui în `/sites/v1` NU e activă încă.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { IndexPresence } from "@/lib/portals/properstar/index-feed";

export const CLICKIMOB_INDEX_VERSION = "habitoo-clickimob-index/1.0";
export const CLICKIMOB_TOKEN_PREFIX = "hbci_";

export const CLICKIMOB_INDEX_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-cache, must-revalidate",
};

export type IndexPortal = string;
export const INDEX_PORTALS = {
  clickimob: { prefix: CLICKIMOB_TOKEN_PREFIX, secret: "CLICKIMOB_INDEX_KEY", version: CLICKIMOB_INDEX_VERSION },
  imobli: { prefix: "hbim_", secret: "IMOBLI_INDEX_KEY", version: "habitoo-imobli-index/1.0" },
  imobiliaremilitari: { prefix: "hbmi_", secret: "IMOBILIAREMILITARI_INDEX_KEY", version: "habitoo-imobiliaremilitari-index/1.0" },
  locuit: { prefix: "hblo_", secret: "LOCUIT_INDEX_KEY", version: "habitoo-locuit-index/1.0" },
  imobiliareplus: { prefix: "hbip_", secret: "IMOBILIAREPLUS_INDEX_KEY", version: "habitoo-imobiliareplus-index/1.0" },
  // iMove citește feedul propriu (format iMove), nu /sites/v1; tokenul e acceptat doar acolo.
  imove: { prefix: "hbmv_", secret: "IMOVE_INDEX_KEY", version: "habitoo-imove-index/1.0", feedPath: "/api/public/portal/v1/imove/feed" },
  // BazarulDeCase.ro: feedul JSON /sites/v1 și, din același token, feedul XML Kyero v3.
  bazaruldecase: { prefix: "hbbc_", secret: "BAZARULDECASE_INDEX_KEY", version: "habitoo-bazaruldecase-index/1.0", xmlPath: "/api/public/portal/v1/bazaruldecase/feed.xml" },
} as const;

/** Calea feedului per agenție indicată în index; implicit feedul generic /sites/v1. */
export function indexFeedPath(portal: IndexPortal): string {
  const cfg = INDEX_PORTALS[portal as keyof typeof INDEX_PORTALS];
  return cfg && "feedPath" in cfg ? cfg.feedPath : "/api/public/sites/v1";
}

/** URL-ul absolut al feedului XML (Kyero) al agenției, cu tokenul în `?token=`; null dacă portalul nu are XML. */
export function indexXmlUrl(portal: IndexPortal, baseUrl: string, token: string): string | null {
  const cfg = INDEX_PORTALS[portal as keyof typeof INDEX_PORTALS];
  return cfg && "xmlPath" in cfg ? `${baseUrl.replace(/\/$/, "")}${cfg.xmlPath}?token=${encodeURIComponent(token)}` : null;
}

/** Portalurile al căror token de index deschide DOAR feedul lor dedicat. */
export const DEDICATED_FEED_INDEX_PORTALS = ["imove"] as const satisfies readonly IndexPortal[];

export function signClickimobAgency(id: string, key: string, portal: IndexPortal = "clickimob"): string {
  return createHmac("sha256", key).update(`${portal}:${id}`).digest("hex");
}

export function clickimobFeedToken(id: string, key: string, portal: IndexPortal = "clickimob", prefix?: string): string {
  const resolved = prefix ?? INDEX_PORTALS[portal as keyof typeof INDEX_PORTALS]?.prefix;
  if (!resolved) throw new Error("Unknown index prefix");
  return `${resolved}${id}.${signClickimobAgency(id, key, portal)}`;
}

/** Întoarce id-ul agenției dacă tokenul e valid, altfel null (timing-safe). */
export function verifyClickimobFeedToken(
  token: string | null | undefined,
  key: string | null | undefined,
  portal: IndexPortal = "clickimob",
  prefix?: string,
): string | null {
  const resolved = prefix ?? INDEX_PORTALS[portal as keyof typeof INDEX_PORTALS]?.prefix;
  if (!resolved || !key || !token || !token.startsWith(resolved)) return null;
  const body = token.slice(resolved.length);
  const dot = body.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = body.slice(0, dot);
  const sig = body.slice(dot + 1).trim().toLowerCase();
  const expected = Buffer.from(signClickimobAgency(id, key, portal));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return id;
}

/** Compară cheia indexului în timp constant. */
export function verifyClickimobIndexKey(candidate: string, key: string | null | undefined): boolean {
  if (!key || !candidate) return false;
  const a = createHmac("sha256", "clickimob-index").update(candidate).digest();
  const b = createHmac("sha256", "clickimob-index").update(key).digest();
  return timingSafeEqual(a, b);
}

export type ClickimobIndexAgency = {
  id: string;
  name: string | null;
  legal_name: string | null;
  cui: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  county: string | null;
  city: string | null;
  address: string | null;
  logo_url: string | null;
  status: Exclude<IndexPresence, "gone">;
  inactive_since: string | null;
  updated_at: string;
  feed: { base_url: string; token: string };
  /** Doar BazarulDeCase.ro: feedul XML Kyero v3 al agenției. */
  kyero_xml_url?: string;
  /** Doar portalurile cu formatul activat: feedul XML PropertyBook v1.4 al agenției. */
  propertybook_xml_url?: string;
};

export type ClickimobIndex = {
  version: string;
  generated_at: string;
  agencies: ClickimobIndexAgency[];
};

const clean = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim();
  return t ? t : null;
};

export type ClickimobOrgRow = {
  name: string | null;
  legal_name: string | null;
  cui: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  logo_url: string | null;
  material_address: string | null;
  material_email: string | null;
  material_phone: string | null;
  material_website: string | null;
  updated_at: string;
};

/** Datele de contact: `material_*` au prioritate, ca la Properstar. Fără valori inventate. */
export function clickimobAgencyContact(org: ClickimobOrgRow) {
  return {
    name: clean(org.name),
    legal_name: clean(org.legal_name),
    cui: clean(org.cui),
    email: clean(org.material_email) ?? clean(org.email),
    phone: clean(org.material_phone) ?? clean(org.phone),
    website: clean(org.material_website),
    county: null as string | null,
    city: clean(org.city),
    address: clean(org.material_address),
    logo_url: clean(org.logo_url),
  };
}

export { portalConnectionReady } from "./connection-ready";

export type ClickimobIndexStatusInput = {
  /** Intrarea agenției în index (calculată de `selectClickimobAgencies`), dacă există. */
  entry: { status: "active" | "grace"; inactive_since: string | null } | null;
  orgOpen: boolean;
  activated: boolean;
  selected: number;
  graceDays: number;
};

/** Eticheta stării agenției în indexul ClickImob, pentru cardul din Superadmin. */
export function clickimobIndexStatusLabel(input: ClickimobIndexStatusInput, portalName = "ClickImob"): string {
  if (input.entry?.status === "active") return "În index";
  if (input.entry?.status === "grace") {
    const since = input.entry.inactive_since ? new Date(input.entry.inactive_since) : null;
    if (since) {
      const until = new Date(since.getTime() + input.graceDays * 86_400_000);
      return `În perioada de retragere până la ${until.toLocaleDateString("ro-RO", { timeZone: "Europe/Bucharest" })}`;
    }
    return "În perioada de retragere";
  }
  if (!input.orgOpen) return "Agenție suspendată sau arhivată";
  if (!input.activated) return `Nu apare: ${portalName} nu este activat`;
  return `Nu apare: nicio ofertă bifată pentru ${portalName}`;
}
