// MB2 — ce îi cere aplicația de telefon paginii de desen a site-ului (`/telefon/atelier`) și ce primește înapoi.
// Pagina nu citește nimic din CRM: desenează posterul din setările și adresele primite, cu același cod ca fereastra
// de pe site, și pregătește imaginile pentru Instagram ca browserul. Modul pur: numai verificarea cererilor.
import type { IgRatio } from "@/lib/meta/instagram-core";
import { posterTemplate, POSTER_STAMPS, SOCIAL_POSTER_SIZES, type PosterStamp, type SocialPosterFormat } from "@/lib/social-poster";
import { posterDefaults, type PosterListing, type PosterSettings } from "@/lib/social-poster-settings";

export type StudioMedia = { photos: string[]; logoUrl: string | null; avatarUrl: string | null };
export type StudioAsk =
  | { id: string; type: "poster"; settings: PosterSettings; listing: PosterListing; media: StudioMedia; maxWidth: number; background: string | null }
  | { id: string; type: "poster-file"; instagram: boolean; ratio: IgRatio | null }
  | { id: string; type: "photo-jpeg"; url: string; ratio: IgRatio | null };

export type StudioReply =
  | { type: "ready" }
  | { id: string; ok: true; width?: number; height?: number; mime?: string; base64?: string }
  | { id: string; ok: false; error: string };

export const STUDIO_TEXT = {
  noPoster: "Creează întâi posterul.",
  failed: "Imaginea nu a putut fi pregătită. Încearcă din nou.",
  noPhoto: "Adaugă cel puțin o fotografie pentru a crea posterul.",
} as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Numai adrese https (fotografiile semnate ale CRM-ului); pe calculatorul local și http://localhost. */
export const studioUrl = (v: unknown): string | null =>
  typeof v === "string" && v.length <= 4000 && (/^https:\/\/[^\s]+$/.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^\s]*$/.test(v)) ? v : null;
const text = (v: unknown, fallback: string, max = 300) => (typeof v === "string" ? v.slice(0, max) : fallback);
const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const numberOr = (v: unknown, fallback: number | null) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const ratio = (v: unknown): IgRatio | null => (v === "1:1" || v === "4:5" ? v : null);

function listingOf(v: unknown): PosterListing | null {
  if (!isRecord(v)) return null;
  const nullable = (x: unknown) => (typeof x === "string" ? x.slice(0, 300) : null);
  return {
    title: text(v["title"], ""),
    location: text(v["location"], ""),
    rooms: numberOr(v["rooms"], null),
    surface: numberOr(v["surface"], null),
    floor: nullable(v["floor"]),
    forSale: flag(v["forSale"], true),
    forRent: flag(v["forRent"], false),
    salePrice: numberOr(v["salePrice"], null),
    rentPrice: numberOr(v["rentPrice"], null),
    saleCurrency: text(v["saleCurrency"], "EUR", 8),
    rentCurrency: text(v["rentCurrency"], "EUR", 8),
    phone: nullable(v["phone"]),
    agentName: nullable(v["agentName"]),
  };
}

/** Setările primite peste cele implicite ale anunțului: o cheie lipsă sau de alt tip rămâne cea implicită. */
export function studioSettings(v: unknown, listing: PosterListing): PosterSettings {
  const base = posterDefaults(listing);
  if (!isRecord(v)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(base)) {
    const given = v[key];
    if (typeof given === typeof value) out[key] = typeof given === "string" ? given.slice(0, 300) : given;
  }
  const settings = out as PosterSettings;
  return {
    ...settings,
    template: posterTemplate(settings.template),
    format: (settings.format in SOCIAL_POSTER_SIZES ? settings.format : base.format) as SocialPosterFormat,
    stamp: (settings.stamp in POSTER_STAMPS ? settings.stamp : base.stamp) as PosterStamp,
    transaction: settings.transaction === "rent" ? "rent" : "sale",
    titleScale: Math.min(140, Math.max(60, Number(settings.titleScale) || 100)),
    photoIndex: Math.max(0, Math.floor(Number(settings.photoIndex) || 0)),
  };
}

/** Cererea telefonului, ca text JSON sau ca obiect; orice altceva (alte mesaje ale paginii) este ignorat. */
export function parseStudioAsk(raw: unknown): StudioAsk | null {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(v) || typeof v["id"] !== "string" || v["id"].length > 64) return null;
  const id = v["id"];
  if (v["type"] === "poster") {
    const listing = listingOf(v["listing"]);
    const media = isRecord(v["media"]) ? v["media"] : null;
    if (!listing || !media || !Array.isArray(media["photos"])) return null;
    const photos = media["photos"].map(studioUrl).filter((u): u is string => u !== null).slice(0, 60);
    const background = typeof v["background"] === "string" && /^#[0-9a-f]{6}$/i.test(v["background"]) ? v["background"] : null;
    return {
      id,
      type: "poster",
      listing,
      settings: studioSettings(v["settings"], listing),
      media: { photos, logoUrl: studioUrl(media["logoUrl"]), avatarUrl: studioUrl(media["avatarUrl"]) },
      maxWidth: Math.min(1200, Math.max(240, numberOr(v["maxWidth"], 1080) ?? 1080)),
      background,
    };
  }
  if (v["type"] === "poster-file") return { id, type: "poster-file", instagram: v["instagram"] === true, ratio: ratio(v["ratio"]) };
  if (v["type"] === "photo-jpeg") {
    const url = studioUrl(v["url"]);
    return url ? { id, type: "photo-jpeg", url, ratio: ratio(v["ratio"]) } : null;
  }
  return null;
}
