// MB2 — fila „Promovare” pentru aplicația de telefon: forma răspunsurilor și textele, fără acces la date.
// Regulile sunt cele ale site-ului (`social-post.ts`, `meta/post-core.ts`, `meta/instagram-core.ts`, `google-business/google-post.ts`);
// aici ele devin rânduri pe care telefonul doar le arată.
import { facebookListingState } from "@/lib/facebook-catalog-status";
import {
  GOOGLE_POST_ACTION,
  GOOGLE_POST_ADMIN_ONLY,
  GOOGLE_POST_CTA_HINTS,
  GOOGLE_POST_CTA_LABELS,
  GOOGLE_POST_DELETE,
  GOOGLE_POST_EDIT,
  GOOGLE_POST_LIVE_BADGE,
  GOOGLE_POST_MAX,
  GOOGLE_POST_NEW_TEXT,
  GOOGLE_POST_NO_PHOTOS,
  GOOGLE_POST_NOT_CONNECTED,
  GOOGLE_POST_NOT_PUBLIC,
  GOOGLE_POST_NOT_YET,
  GOOGLE_POST_NOTHING_CHANGES,
  GOOGLE_POST_NOTHING_LEAVES,
  GOOGLE_POST_OWN_ONLY,
  GOOGLE_POST_PROCESSING,
  GOOGLE_POST_PROCESSING_BADGE,
  GOOGLE_POST_PUBLISH,
  GOOGLE_POST_REJECTED,
  GOOGLE_POST_REJECTED_BADGE,
  GOOGLE_POST_SAVE,
  GOOGLE_POST_SENDING,
  GOOGLE_POST_TITLE,
  googlePostedLine,
  type GooglePostCta,
  type GooglePostStatus,
  type GooglePostingContext,
} from "@/lib/google-business/google-post";
import {
  IG_ALBUM_MAX,
  IG_ALBUM_MIN,
  IG_CAPTION_MAX,
  IG_HASHTAGS_MAX,
  IG_NO_ACCOUNT_MESSAGE,
  buildInstagramCaption,
} from "@/lib/meta/instagram-core";
import { META_POST_MAX_PHOTOS } from "@/lib/meta/post-core";
import type { MetaPostingContext } from "@/lib/meta/post.functions";
import type { PropertyPromotion } from "@/lib/property-promotion.functions";
import { SHARE_NOT_PUBLIC } from "@/lib/share";
import {
  SOCIAL_CHAR_LIMITS,
  SOCIAL_MAX_PHOTOS,
  SOCIAL_NETWORKS,
  SOCIAL_NETWORK_LABELS,
  buildSocialPostText,
  defaultPhotoSelection,
  socialHashtags,
  type SocialNetwork,
} from "@/lib/social-post";
import { posterDetails, posterLabelFor, posterPriceFor, type PosterListing } from "@/lib/social-poster-settings";
import { POSTER_STAMPS, SOCIAL_POSTER_FORMATS, SOCIAL_POSTER_SIZES, SOCIAL_POSTER_TEMPLATES } from "@/lib/social-poster";

export const MOBILE_PROMO_TEXT = {
  notFound: "Anunțul nu există sau nu ai acces la el.",
  confirmRequired: "Confirmă postarea înainte de trimitere.",
  aiFailed: "Textul nu a putut fi generat acum.",
  copied: "Textul e copiat — lipește-l în descriere",
  noPhotos: "Anunțul nu are fotografii publicabile.",
  intro: "Textul și pozele se pregătesc aici; le copiezi și le postezi tu. Nimic nu se salvează.",
  rewrite: "Generează alt text",
  ownOnly: "Poți posta doar pentru proprietățile tale.",
  connectFacebook: "Conectează pagina din Setări → Promovare",
  expiredFacebook: "Conexiunea a expirat. Reconectează pagina din Setări → Promovare",
  onSite: "Conectarea se face pe site, din Setări → Promovare.",
  linkNote: "Linkul ofertei se adaugă automat la final.",
  captionNote: "Linkurile nu sunt clicabile pe Instagram; la final apare „Detalii: telefonul agentului”.",
  posterFirst: "Creează întâi posterul.",
  fileMissing: "Fișierul nu a ajuns la server. Încearcă din nou.",
  fileForeign: "Fișierul nu aparține acestei postări.",
  fileTooLarge: "Fișierul depășește 8 MB.",
  posted: (where: string) => `Postat pe ${where}.`,
  posterNeedsPhoto: "Adaugă cel puțin o fotografie pentru a crea posterul.",
} as const;

export const MOBILE_PROMO_FILE_MAX_BYTES = 8 * 1024 * 1024;
export const MOBILE_PROMO_BUCKET = "social-temp";

const MOMENT = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
const moment = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? MOMENT.format(new Date(iso)) : "");

/** Textul gata de postat pentru fiecare rețea, cu limita ei; aceleași șabloane ca pe site. */
export function promoNetworks(post: PropertyPromotion["post"]) {
  const hashtags = socialHashtags(post);
  return SOCIAL_NETWORKS.map((id) => ({
    id,
    label: SOCIAL_NETWORK_LABELS[id],
    limit: SOCIAL_CHAR_LIMITS[id],
    text: buildSocialPostText(id, post),
    hashtags: id === "whatsapp" ? [] : hashtags,
    overLimit: `Textul depășește limita recomandată pentru ${SOCIAL_NETWORK_LABELS[id]}.`,
  }));
}

/** Rețeaua cerută de telefon → canalul și lungimea pe care le cere site-ul de la AI. */
export function rewriteRequest(propertyId: string, network: SocialNetwork) {
  return {
    propertyIds: [propertyId],
    channel: network === "instagram" ? ("instagram" as const) : ("facebook" as const),
    contentType: "social_post" as const,
    tone: "professional" as const,
    length: network === "instagram" ? ("short" as const) : ("standard" as const),
  };
}

type RewriteAnswer = {
  status: string;
  message?: string | undefined;
  run: { results: { content?: { body?: string | null; hashtags?: string[] | null } | null; validationStatus?: string | null }[] } | null;
};

/** Textul propus, ca pe site: corpul și hashtagurile (fără ele pe WhatsApp); orice altceva este un refuz cu propoziția lui. */
export function rewriteOutcome(answer: RewriteAnswer, network: SocialNetwork): { text: string } | { refusal: string } {
  const first = answer.run?.results?.[0];
  const body = first?.content?.body;
  if (answer.status !== "ok" || !body || first?.validationStatus === "invalid") return { refusal: answer.message ?? MOBILE_PROMO_TEXT.aiFailed };
  const tags = network === "whatsapp" ? [] : (first?.content?.hashtags ?? []);
  return { text: [body, tags.join(" ")].filter(Boolean).join("\n\n") };
}

type Rights = { canPost: boolean };

export function facebookView(ctx: MetaPostingContext, rights: Rights) {
  const connected = ctx.pages.length > 0;
  const last = ctx.lastPost;
  return {
    title: "Facebook",
    text: "Publică proprietatea pe pagina ta de Facebook.",
    action: "Postează",
    pages: ctx.pages.map((p) => ({ id: p.pageId, name: p.name })),
    defaultPageId: ctx.pages.find((p) => p.pageId === ctx.defaultPageId)?.pageId ?? ctx.pages[0]?.pageId ?? null,
    /** De ce nu se poate posta, deși pagina este conectată. */
    reason: !ctx.offerLink ? SHARE_NOT_PUBLIC : connected && !rights.canPost ? MOBILE_PROMO_TEXT.ownOnly : null,
    /** Mesajul site-ului când agenția nu are pagină conectată. */
    note: connected ? null : ctx.status === "expired" ? MOBILE_PROMO_TEXT.expiredFacebook : MOBILE_PROMO_TEXT.connectFacebook,
    lastPost: last ? { line: [`Postat pe ${last.pageName ?? "Facebook"}`, moment(last.publishedAt)].filter(Boolean).join(" · "), url: last.permalink } : null,
    kinds: [
      { id: "photos" as const, label: "Poze" },
      { id: "poster" as const, label: "Poster" },
      { id: "link" as const, label: "Doar link" },
    ],
    maxPhotos: META_POST_MAX_PHOTOS,
    linkNote: MOBILE_PROMO_TEXT.linkNote,
    sheet: { title: "Postează pe Facebook", warning: "Se publică imediat pe pagina aleasă.", confirm: "Publică acum" },
  };
}

export function instagramView(ctx: MetaPostingContext, rights: Rights, instagramText: string) {
  const connected = ctx.instagram.length > 0;
  const last = ctx.lastInstagramPost;
  return {
    title: "Instagram",
    text: "Postează posterul sau pozele în feed ori ca story.",
    action: "Postează",
    accounts: ctx.instagram.map((a) => ({ id: a.igUserId, name: `@${a.username ?? a.igUserId}` })),
    reason: connected && !rights.canPost ? MOBILE_PROMO_TEXT.ownOnly : null,
    note: connected ? null : IG_NO_ACCOUNT_MESSAGE,
    lastPost: last ? { line: [`Postat pe @${last.username ?? ""}`, moment(last.publishedAt)].filter(Boolean).join(" · "), url: last.permalink } : null,
    kinds: [
      { id: "ig_poster" as const, label: "Poster în feed", needs: "poster" as const },
      { id: "ig_album" as const, label: "Poze ca album", needs: "photos" as const },
      { id: "ig_photo" as const, label: "O poză", needs: "photo" as const },
      { id: "ig_story" as const, label: "Story", needs: "poster" as const },
    ],
    ratios: [
      { id: "4:5" as const, label: "Portret 4:5" },
      { id: "1:1" as const, label: "Pătrat 1:1" },
    ],
    albumMin: IG_ALBUM_MIN,
    albumMax: IG_ALBUM_MAX,
    albumHint: `Selectează ${IG_ALBUM_MIN}–${IG_ALBUM_MAX} poze în „Postare pe rețele sociale”.`,
    photoHint: "Selectează o poză în „Postare pe rețele sociale”.",
    caption: buildInstagramCaption(instagramText, ctx.agentPhone),
    captionMax: IG_CAPTION_MAX,
    hashtagsMax: IG_HASHTAGS_MAX,
    captionNote: MOBILE_PROMO_TEXT.captionNote,
    sheet: { title: "Postează pe Instagram", warning: "Se publică imediat pe contul ales.", confirm: "Publică acum" },
  };
}

const GOOGLE_BADGE: Record<GooglePostStatus, string> = {
  sending: GOOGLE_POST_SENDING,
  processing: GOOGLE_POST_PROCESSING_BADGE,
  live: GOOGLE_POST_LIVE_BADGE,
  rejected: GOOGLE_POST_REJECTED_BADGE,
};
const GOOGLE_NOTE: Partial<Record<GooglePostStatus, string>> = { processing: GOOGLE_POST_PROCESSING, rejected: GOOGLE_POST_REJECTED, sending: GOOGLE_POST_SENDING };

/** Cardul „Google”: null cât timp funcția este oprită pentru agenție, deci telefonul nu arată nimic. */
export function googleView(ctx: GooglePostingContext, defaults: { text: string; photoIds: string[] }, now: Date = new Date()) {
  if (!ctx.available) return null;
  const connected = ctx.connection === "connected";
  const post = ctx.post;
  const ctas = (Object.keys(GOOGLE_POST_CTA_LABELS) as GooglePostCta[])
    .filter((id) => id !== "call" || ctx.profile?.hasPhone === true)
    .map((id) => ({ id, label: GOOGLE_POST_CTA_LABELS[id], hint: GOOGLE_POST_CTA_HINTS[id] }));
  const reason = !connected
    ? `${GOOGLE_POST_NOT_CONNECTED} ${ctx.isAdmin ? MOBILE_PROMO_TEXT.onSite : `${GOOGLE_POST_ADMIN_ONLY}.`}`
    : !ctx.canPost
      ? GOOGLE_POST_OWN_ONLY
      : !ctx.offerLink
        ? GOOGLE_POST_NOT_PUBLIC
        : defaults.photoIds.length === 0
          ? GOOGLE_POST_NO_PHOTOS
          : null;
  return {
    title: GOOGLE_POST_TITLE,
    text: GOOGLE_POST_NEW_TEXT,
    profile: ctx.profile ? [ctx.profile.name, ctx.profile.address].filter(Boolean).join(" · ") : null,
    reason,
    state: post ? GOOGLE_BADGE[post.status] : GOOGLE_POST_NOT_YET,
    stateNote: post ? (GOOGLE_NOTE[post.status] ?? null) : null,
    postedLine: post ? googlePostedLine(post.postedAt, post.postedByName, now) : null,
    url: post?.status === "live" ? post.searchUrl : null,
    posted: Boolean(post),
    draft: {
      text: post?.text ?? defaults.text,
      cta: (post?.cta ?? "learn_more") as GooglePostCta,
      imageId: post?.imageId && defaults.photoIds.includes(post.imageId) ? post.imageId : (defaults.photoIds[0] ?? null),
    },
    max: GOOGLE_POST_MAX,
    ctas,
    actions: {
      publish: post ? GOOGLE_POST_EDIT : GOOGLE_POST_ACTION,
      confirm: post ? GOOGLE_POST_SAVE : GOOGLE_POST_PUBLISH,
      warning: post ? GOOGLE_POST_NOTHING_CHANGES : GOOGLE_POST_NOTHING_LEAVES,
      remove: post ? GOOGLE_POST_DELETE : null,
      removeQuestion: "Ștergi postarea de pe Google?",
    },
  };
}

/** Comutatoarele posterului, cu numele și explicațiile ferestrei de pe site; unul fără sursă (logo, poză, agent) rămâne oprit. */
export function posterOptionRows(listing: PosterListing, media: { logoUrl: string | null; avatarUrl: string | null }) {
  const details = posterDetails(listing).length > 0;
  return [
    { key: "labelOn" as const, label: "Etichetă", help: null, disabled: false },
    { key: "overtitleOn" as const, label: "Supratitlu", help: null, disabled: false },
    { key: "locationOn" as const, label: "Locație", help: null, disabled: false },
    { key: "priceOn" as const, label: "Preț", help: null, disabled: false },
    { key: "detailsOn" as const, label: "Detalii (camere / mp / etaj)", help: details ? null : "Anunțul nu are camere, suprafață sau etaj.", disabled: !details },
    { key: "agentOn" as const, label: "Bloc agent", help: listing.agentName ? "Numele, poza mică și telefonul agentului responsabil." : "Proprietatea nu are agent responsabil.", disabled: !listing.agentName },
    { key: "bigPhotoOn" as const, label: "Poza mea (mare)", help: media.avatarUrl ? "Poza de profil a agentului, lângă card." : "Adaugă o poză în Setări → Profil", disabled: !media.avatarUrl },
    { key: "stampOn" as const, label: "Ștampilă", help: null, disabled: false },
    { key: "logoOn" as const, label: "Logo agenție", help: media.logoUrl ? null : "Adaugă un logo în Setări → Branding", disabled: !media.logoUrl },
  ];
}

/** Anunțul de vânzare și de închiriat: cele două variante de etichetă și preț, ca pe site. */
export function posterTransactions(listing: PosterListing) {
  if (!(listing.forSale && listing.forRent)) return [];
  return (["sale", "rent"] as const).map((id) => ({ id, label: id === "sale" ? "Vânzare" : "Închiriere", labelText: posterLabelFor(id), priceText: posterPriceFor(listing, id) }));
}

export const posterChoices = () => ({
  templates: SOCIAL_POSTER_TEMPLATES.map((t) => ({ id: t.value, label: t.label })),
  formats: SOCIAL_POSTER_FORMATS.map((f) => ({ id: f.value, label: f.label, width: SOCIAL_POSTER_SIZES[f.value].width, height: SOCIAL_POSTER_SIZES[f.value].height })),
  stamps: (Object.keys(POSTER_STAMPS) as (keyof typeof POSTER_STAMPS)[]).map((id) => ({ id, label: POSTER_STAMPS[id] })),
});

/** Ce intră în jurnalul proprietății la o distribuire: numai aceste texte, niciodată unul scris de telefon. */
export const PROMO_SHARE_ACTIONS = {
  phone: "Distribuit din telefon",
  poster: "Poster deschis din Promovare",
  poster_shared: "Poster distribuit din telefon",
} as const;
export type PromoShareAction = keyof typeof PROMO_SHARE_ACTIONS;

export type PromoFileKind = "png" | "jpeg";
const EXT: Record<PromoFileKind, string> = { png: "png", jpeg: "jpg" };
export const promoFileType = (path: string) => (path.endsWith(".png") ? "image/png" : "image/jpeg");

/** Fișierul temporar al unei postări: în dosarul agenției, cu utilizatorul în nume, ca nimeni altcineva să nu-l poată folosi. */
export function promoFilePath(organizationId: string, userId: string, unique: string, kind: PromoFileKind): string {
  return `${organizationId}/tel-${userId}-${unique}.${EXT[kind]}`;
}

export function promoFileBelongs(path: string, organizationId: string, userId: string): boolean {
  return /^[0-9a-f-]{36}\/tel-[0-9a-f-]{36}-[0-9a-f-]{36}\.(png|jpg)$/i.test(path) && path.startsWith(`${organizationId}/tel-${userId}-`);
}

export function promotionView(input: {
  promotion: PropertyPromotion;
  meta: MetaPostingContext;
  photoUrls: Map<string, string>;
  canPost: boolean;
  aiRewrite: boolean;
}) {
  const { promotion, meta } = input;
  const photos = promotion.photos.flatMap((p) => {
    const url = input.photoUrls.get(p.id);
    return url ? [{ id: p.id, url }] : [];
  });
  const networks = promoNetworks(promotion.post);
  const rights = { canPost: input.canPost };
  return {
    agencyName: promotion.agencyName,
    offerLink: promotion.offerLink,
    /** „Oferta nu este publică”: linkul nu se distribuie și nu se postează. */
    notPublic: promotion.offerLink ? null : SHARE_NOT_PUBLIC,
    intro: MOBILE_PROMO_TEXT.intro,
    networks,
    photos,
    defaultPhotoIds: defaultPhotoSelection(photos.map((p) => p.id)),
    maxPhotos: SOCIAL_MAX_PHOTOS,
    noPhotos: MOBILE_PROMO_TEXT.noPhotos,
    copied: MOBILE_PROMO_TEXT.copied,
    rewrite: input.aiRewrite ? MOBILE_PROMO_TEXT.rewrite : null,
    facebook: facebookView(meta, rights),
    instagram: instagramView(meta, rights, networks.find((n) => n.id === "instagram")?.text ?? ""),
    catalog: `Catalog Facebook: ${facebookListingState(promotion.catalog.enabled, promotion.catalog.reason).label}`,
  };
}
