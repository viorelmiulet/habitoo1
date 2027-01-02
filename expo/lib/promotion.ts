// MB2 — „Promovare” on the property record. Pure rules only: what the agent chose, what a button may do and what a
// request carries. Every text, limit, right and reason comes from the CRM (`getMobilePropertyPromotion`); the poster is
// drawn by the site's own page, so no model, crop or caption rule is written here.
import type {
  GetMobilePropertyGooglePostOutput,
  GetMobilePropertyPromotionOutput,
  PostMobilePropertyToFacebookInput,
  PostMobilePropertyToGoogleInput,
  PostMobilePropertyToInstagramInput,
} from "./api.gen";

export type Promotion = GetMobilePropertyPromotionOutput;
export type PromoNetwork = Promotion["networks"][number];
export type PromoPoster = Promotion["poster"];
export type PosterSettings = PromoPoster["settings"];
export type PromoGoogle = NonNullable<GetMobilePropertyGooglePostOutput["google"]>;
export type FacebookKind = PostMobilePropertyToFacebookInput["kind"];
export type InstagramKind = PostMobilePropertyToInstagramInput["kind"];
export type PromoTarget = "facebook" | "instagram" | "google";

/** Tick or untick a photograph; the order of ticking is the order of posting, and the CRM's maximum holds. */
export function togglePhoto(selected: string[], id: string, max: number): string[] {
  if (selected.includes(id)) return selected.filter((item) => item !== id);
  return selected.length >= max ? selected : [...selected, id];
}

export const counter = (text: string, limit: number) => `${text.length} / ${limit}`;
export const overLimit = (text: string, limit: number) => text.length > limit;

/** What the share sheet receives next to the photographs: the text, then the public link when the offer has one. */
export function shareMessage(text: string, link: string | null): string {
  return [text.trim(), link].filter(Boolean).join("\n\n");
}

/** What the record's row says under „Promovare”. */
export const PROMOTION_ROW = { label: "Promovare", detail: "Rețele sociale" } as const;

// ---- The agent's choices for one property, kept only while the app is open (as the site keeps them in the page).
export type PromoSession = { promo: Promotion | null; texts: Record<string, string>; selected: string[] | null; poster: PosterSettings | null };
const sessions = new Map<string, PromoSession>();
export function promoSession(propertyId: string): PromoSession {
  let session = sessions.get(propertyId);
  if (!session) {
    session = { promo: null, texts: {}, selected: null, poster: null };
    sessions.set(propertyId, session);
  }
  return session;
}
export const forgetPromoSessions = () => sessions.clear();

// ---- Poster
export const POSTER_STYLE_KEYS = ["template", "format", "labelOn", "overtitleOn", "locationOn", "priceOn", "detailsOn", "agentOn", "bigPhotoOn", "stampOn", "stamp", "logoOn"] as const;

/** The look the agent saved on this phone, laid over the CRM's settings for this property; a key of another type is ignored. */
export function withSavedStyle(settings: PosterSettings, saved: unknown): PosterSettings {
  if (!saved || typeof saved !== "object") return settings;
  const out: Record<string, unknown> = { ...settings };
  for (const key of POSTER_STYLE_KEYS) {
    const value = (saved as Record<string, unknown>)[key];
    if (typeof value === typeof settings[key]) out[key] = value;
  }
  return out as PosterSettings;
}

export function posterStyle(settings: PosterSettings): Record<string, unknown> {
  return Object.fromEntries(POSTER_STYLE_KEYS.map((key) => [key, settings[key]]));
}

/** A switch the CRM marks as unavailable (no logo, no profile photo, no agent) stays off whatever was saved. */
export function withAvailableOptions(settings: PosterSettings, poster: PromoPoster): PosterSettings {
  const out: Record<string, unknown> = { ...settings };
  for (const option of poster.options) if (option.disabled) out[option.key] = false;
  if (!poster.templates.some((t) => t.id === settings.template)) out["template"] = poster.settings.template;
  if (!poster.formats.some((f) => f.id === settings.format)) out["format"] = poster.settings.format;
  if (!poster.stamps.some((s) => s.id === settings.stamp)) out["stamp"] = poster.settings.stamp;
  return { ...(out as PosterSettings), photoIndex: Math.min(Math.max(0, settings.photoIndex), Math.max(0, poster.photos.length - 1)) };
}

/** Sale or rent on an offer that is both: the label and the price the CRM wrote for that side. */
export function withTransaction(settings: PosterSettings, choice: PromoPoster["transactions"][number]): PosterSettings {
  return { ...settings, transaction: choice.id, labelText: choice.labelText, priceText: choice.priceText };
}

export function posterAsk(poster: PromoPoster, settings: PosterSettings, maxWidth: number, background: string) {
  return { type: "poster" as const, settings, listing: poster.listing, media: { photos: poster.photos, logoUrl: poster.logoUrl, avatarUrl: poster.avatarUrl }, maxWidth, background };
}

export const posterHeight = (poster: PromoPoster, format: string, width: number) => {
  const size = poster.formats.find((f) => f.id === format);
  return size ? Math.round((width * size.height) / size.width) : width;
};

// ---- The conversation with the site's drawing page: one answer per request, matched by id.
export type StudioReply = { id?: string; type?: string; ok?: boolean; error?: string; mime?: string; base64?: string; width?: number; height?: number };
export const STUDIO_FAILED = "Imaginea nu a putut fi pregătită. Încearcă din nou.";
export const STUDIO_SLOW = "Pagina de desen nu a răspuns. Verifică internetul și încearcă din nou.";

export function createStudio(post: (text: string) => void, timeoutMs = 45_000) {
  let next = 0;
  let ready = false;
  const waiting = new Map<string, { resolve: (reply: StudioReply) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const queue: string[] = [];
  return {
    /** Every message of the page passes through here; anything that is not an answer to a request is ignored. */
    receive(raw: unknown) {
      let reply: StudioReply | null = null;
      try {
        reply = typeof raw === "string" ? (JSON.parse(raw) as StudioReply) : null;
      } catch {
        reply = null;
      }
      if (!reply || typeof reply !== "object") return;
      if (reply.type === "ready") {
        ready = true;
        for (const text of queue.splice(0)) post(text);
        return;
      }
      const slot = typeof reply.id === "string" ? waiting.get(reply.id) : undefined;
      if (!slot || typeof reply.id !== "string") return;
      clearTimeout(slot.timer);
      waiting.delete(reply.id);
      if (reply.ok === true) slot.resolve(reply);
      else slot.reject(new Error(typeof reply.error === "string" && reply.error ? reply.error : STUDIO_FAILED));
    },
    /** Requests made before the page says it is ready wait for it. */
    ask(message: Record<string, unknown>): Promise<StudioReply> {
      const id = `a${++next}`;
      const text = JSON.stringify({ ...message, id });
      return new Promise<StudioReply>((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(new Error(STUDIO_SLOW));
        }, timeoutMs);
        waiting.set(id, { resolve, reject, timer });
        if (ready) post(text);
        else queue.push(text);
      });
    },
    close() {
      for (const slot of waiting.values()) clearTimeout(slot.timer);
      waiting.clear();
      queue.length = 0;
    },
  };
}
export type Studio = ReturnType<typeof createStudio>;

// ---- Posting
type Have = { photos: number; poster: boolean };

/** Why „Publică acum” cannot be pressed for this kind of post; null when it can. */
export function facebookMissing(kind: string, have: Have, pageId: string | null): string | null {
  if (!pageId) return "Alege pagina.";
  if (kind === "photos" && have.photos === 0) return "Selectează poze în „Postare pe rețele sociale”.";
  if (kind === "poster" && !have.poster) return "Creează întâi posterul.";
  return null;
}

export function instagramMissing(kind: string, have: Have, ig: Promotion["instagram"], accountId: string | null): string | null {
  if (!accountId) return "Alege contul.";
  const needs = ig.kinds.find((k) => k.id === kind)?.needs;
  if (needs === "poster" && !have.poster) return "Creează întâi posterul.";
  if (needs === "photos" && (have.photos < ig.albumMin || have.photos > ig.albumMax)) return ig.albumHint;
  if (needs === "photo" && have.photos === 0) return ig.photoHint;
  return null;
}

/** The photographs an Instagram post of this kind carries, in the order the agent ticked them. */
export function instagramPhotoIds(kind: string, selected: string[], ig: Promotion["instagram"]): string[] {
  const needs = ig.kinds.find((k) => k.id === kind)?.needs;
  return needs === "photos" ? selected.slice(0, ig.albumMax) : needs === "photo" ? selected.slice(0, 1) : [];
}

/** A post leaves only with the agent's answer to the question; without it there is no request at all. */
export function facebookRequest(
  id: string,
  form: { pageId: string; kind: FacebookKind; message: string; photoIds: string[]; file: string | null },
  confirmed: boolean,
): PostMobilePropertyToFacebookInput | null {
  if (!confirmed) return null;
  return { id, pageId: form.pageId, kind: form.kind, message: form.message, photoIds: form.kind === "photos" ? form.photoIds : [], ...(form.kind === "poster" && form.file ? { file: form.file } : {}), confirmed: true };
}

export function instagramRequest(id: string, form: { accountId: string; kind: InstagramKind; text: string; files: string[] }, confirmed: boolean): PostMobilePropertyToInstagramInput | null {
  if (!confirmed || form.files.length === 0) return null;
  return { id, accountId: form.accountId, kind: form.kind, text: form.text, files: form.files, confirmed: true };
}

export function googleRequest(id: string, form: { text: string; cta: string; imageId: string | null; edit: boolean }, confirmed: boolean): PostMobilePropertyToGoogleInput | null {
  if (!confirmed || !form.imageId) return null;
  return { id, text: form.text, cta: form.cta === "call" ? "call" : "learn_more", imageId: form.imageId, edit: form.edit, confirmed: true };
}

/** A story on Instagram carries no description. */
export const instagramHasCaption = (kind: string) => kind !== "ig_story";
export const instagramHasRatio = (kind: string) => kind !== "ig_story";
