// Setările posterului și felul în care devin un desen: aceleași pentru fereastra de pe site și pentru aplicația de telefon.
// Modul pur (fără DOM): fereastra ține starea, pagina de desen a telefonului primește setările și sursa și desenează la fel.
import { formatFloorLabel } from "@/lib/property-floor";
import {
  cleanPosterTitle,
  DEFAULT_POSTER_COLORS,
  formatPosterPrice,
  formatViewing,
  normalizeHex,
  POSTER_STAMPS,
  posterPhotoSequence,
  type PosterLogoBackground,
  type PosterStamp,
  type SocialPosterFormat,
  type SocialPosterOptions,
  type SocialPosterTemplate,
  type SocialPosterTransaction,
} from "@/lib/social-poster";

export type PosterStyleSettings = {
  template: SocialPosterTemplate;
  format: SocialPosterFormat;
  labelOn: boolean;
  overtitleOn: boolean;
  locationOn: boolean;
  priceOn: boolean;
  titleScale: number;
  detailsOn: boolean;
  agentOn: boolean;
  bigPhotoOn: boolean;
  stampOn: boolean;
  stamp: PosterStamp;
  logoOn: boolean;
  accent: string;
  background: string;
  text: string;
  logoBackground: PosterLogoBackground;
};

export type PosterSettings = PosterStyleSettings & {
  transaction: SocialPosterTransaction;
  photoIndex: number;
  labelText: string;
  overtitleText: string;
  title: string;
  locationText: string;
  priceText: string;
  oldPriceOn: boolean;
  oldPriceText: string;
  viewingDateOn: boolean;
  viewingDate: string;
  viewingTimeOn: boolean;
  viewingTime: string;
};

export const POSTER_STYLE_KEYS: (keyof PosterStyleSettings)[] = [
  "template", "format", "labelOn", "overtitleOn", "locationOn", "priceOn", "titleScale", "detailsOn", "agentOn",
  "bigPhotoOn", "stampOn", "stamp", "logoOn", "accent", "background", "text", "logoBackground",
];

export const DEFAULT_POSTER_STYLE: PosterStyleSettings = {
  template: "classic",
  format: "square",
  labelOn: true,
  overtitleOn: true,
  locationOn: true,
  priceOn: true,
  titleScale: 100,
  detailsOn: true,
  agentOn: false,
  bigPhotoOn: false,
  stampOn: false,
  stamp: "new",
  logoOn: true,
  accent: DEFAULT_POSTER_COLORS.accent,
  background: DEFAULT_POSTER_COLORS.background,
  text: DEFAULT_POSTER_COLORS.text,
  logoBackground: "white",
};

/** Ce știe posterul despre anunț; fotografiile, sigla și avatarul vin separat, ca adrese. */
export type PosterListing = {
  title: string;
  location: string;
  rooms: number | null;
  surface: number | null;
  floor: string | null;
  forSale: boolean;
  forRent: boolean;
  salePrice: number | null;
  rentPrice: number | null;
  saleCurrency: string;
  rentCurrency: string;
  phone: string | null;
  agentName: string | null;
};

export const posterDefaultTransaction = (l: Pick<PosterListing, "forSale" | "forRent">): SocialPosterTransaction => (l.forRent && !l.forSale ? "rent" : "sale");
export const posterPriceFor = (l: PosterListing, t: SocialPosterTransaction) =>
  t === "sale" ? formatPosterPrice(l.salePrice, l.saleCurrency) : formatPosterPrice(l.rentPrice, l.rentCurrency);
export const posterLabelFor = (t: SocialPosterTransaction) => (t === "rent" ? "De închiriat" : "De vânzare");

export function posterDefaults(l: PosterListing): PosterSettings {
  const transaction = posterDefaultTransaction(l);
  return {
    ...DEFAULT_POSTER_STYLE,
    transaction,
    photoIndex: 0,
    labelText: posterLabelFor(transaction),
    overtitleText: "Ofertă exclusivă",
    title: cleanPosterTitle(l.title),
    locationText: l.location,
    priceText: posterPriceFor(l, transaction),
    oldPriceOn: false,
    oldPriceText: "",
    viewingDateOn: false,
    viewingDate: "",
    viewingTimeOn: false,
    viewingTime: "14:00",
  };
}

/** Schimbarea tranzacției duce eticheta și prețul după ea doar dacă agentul nu le-a rescris. */
export function posterWithTransaction(s: PosterSettings, l: PosterListing, t: SocialPosterTransaction): PosterSettings {
  return {
    ...s,
    transaction: t,
    labelText: s.labelText === posterLabelFor(s.transaction) ? posterLabelFor(t) : s.labelText,
    priceText: s.priceText === posterPriceFor(l, s.transaction) ? posterPriceFor(l, t) : s.priceText,
  };
}

export function posterDetails(l: Pick<PosterListing, "rooms" | "surface" | "floor">): string[] {
  return [
    l.rooms ? `${l.rooms} ${l.rooms === 1 ? "cameră" : "camere"}` : null,
    l.surface ? `${new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(l.surface)} mp` : null,
    formatFloorLabel(l.floor),
  ].filter((v): v is string => Boolean(v));
}

export function posterColors(s: Pick<PosterStyleSettings, "accent" | "background" | "text">) {
  return {
    accent: normalizeHex(s.accent) ?? DEFAULT_POSTER_COLORS.accent,
    background: normalizeHex(s.background) ?? DEFAULT_POSTER_COLORS.background,
    text: normalizeHex(s.text) ?? DEFAULT_POSTER_COLORS.text,
  };
}

export function posterRenderOptions(
  s: PosterSettings,
  l: PosterListing,
  media: { photos: string[]; logoUrl: string | null; avatarUrl: string | null },
): SocialPosterOptions {
  const photoIndex = Math.min(s.photoIndex, Math.max(0, media.photos.length - 1));
  return {
    template: s.template,
    photoUrls: posterPhotoSequence(media.photos, photoIndex),
    format: s.format,
    photoUrl: media.photos[photoIndex] as string,
    logoUrl: s.logoOn && media.logoUrl ? media.logoUrl : null,
    logoBackground: s.logoBackground,
    label: s.labelOn && s.labelText.trim() ? s.labelText.trim() : null,
    overtitle: s.overtitleOn && s.overtitleText.trim() ? s.overtitleText.trim() : null,
    title: s.title || l.title,
    titleScale: s.titleScale / 100,
    location: s.locationOn && s.locationText.trim() ? s.locationText.trim() : null,
    price: s.priceOn && s.priceText.trim() ? s.priceText.trim() : null,
    oldPrice: s.priceOn && s.oldPriceOn && s.oldPriceText.trim() ? s.oldPriceText.trim() : null,
    viewing: formatViewing(s.viewingDateOn ? s.viewingDate : null, s.viewingTimeOn ? s.viewingTime : null),
    details: s.detailsOn ? posterDetails(l) : [],
    agent: s.agentOn && l.agentName ? { name: l.agentName, phone: l.phone, photoUrl: media.avatarUrl } : null,
    bigAgentPhotoUrl: s.bigPhotoOn && media.avatarUrl ? media.avatarUrl : null,
    stamp: s.stampOn ? POSTER_STAMPS[s.stamp] : null,
    colors: posterColors(s),
  };
}
