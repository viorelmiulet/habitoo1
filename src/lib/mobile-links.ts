/**
 * Adresa de bază a linkurilor trimise către aplicația de telefon.
 * Publicat: mereu domeniul CRM (paginile de prezentare merg direct pe www, fără redirecționare).
 * Previzualizare și local: adresa previzualizării dată de platformă, altfel originea cererii.
 */
import { CRM_URL, PUBLIC_SITE_URL } from "./host";
import { MARKETING_PATHS } from "./host-policy";

const PREVIEW_ZONES = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];
const LIVE_PREVIEW_ZONES = [".lovableproject.com", ".lovableproject-dev.com"];
const PREVIEW_LABEL = /^(?:(?:id-preview|preview)(?:-[a-z0-9]+)?--.+|live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?|project--[0-9a-f-]{36}-dev)$/;

/** Previzualizare Lovable sau calculator local: acolo linkurile nu se mută pe domeniul CRM. */
export function isPreviewOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host.endsWith(".localhost") || host.endsWith(".local") || /^(127|10|192\.168)\./.test(host)) return true;
  if (LIVE_PREVIEW_ZONES.some((zone) => host.endsWith(zone))) return true;
  return PREVIEW_ZONES.some((zone) => host.endsWith(zone)) && PREVIEW_LABEL.test(host.split(".")[0] ?? "");
}

function originOf(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Regula, fără mediu: `siteUrl` este valoarea `LOVABLE_SITE_URL` a serverului. */
export function phoneLinkBaseFor(requestUrl: string, siteUrl: string | null | undefined): string {
  const request = new URL(requestUrl);
  const site = originOf(siteUrl);
  const published = !isPreviewOrLocalHost(request.hostname) || (site !== null && !isPreviewOrLocalHost(site.hostname));
  if (published) return CRM_URL;
  return site?.origin ?? request.origin;
}

/** Adresa de bază a site-ului pentru tot ce primește telefonul: pagini deschise în browser și imaginile site-ului. */
export function phoneLinkBase(request: Request): string {
  return phoneLinkBaseFor(request.url, process.env["LOVABLE_SITE_URL"]);
}

/** Adresa unei pagini a site-ului; publicat, paginile de prezentare stau pe www și se trimit direct acolo. */
export function phonePageUrl(base: string, path: string): string {
  const clean = base.replace(/\/+$/, "");
  const full = path.startsWith("/") ? path : `/${path}`;
  const route = (full.split(/[?#]/)[0] ?? "").replace(/(.)\/+$/, "$1");
  return `${clean === CRM_URL && MARKETING_PATHS.has(route) ? PUBLIC_SITE_URL : clean}${full}`;
}
