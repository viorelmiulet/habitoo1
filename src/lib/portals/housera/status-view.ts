/** Eticheta Housera din fila Publicare, după ofertele salvate (browser-safe). */
import { splitHouseraOffers, type HouseraEnv } from "./config";

export type HouseraView = "paused" | "sold" | "deleted" | null;

export function houseraWithdrawnView(listingStatus: string | null | undefined, offers: Array<{ status?: string }>, externalId: string | null | undefined): HouseraView {
  if (listingStatus !== "withdrawn") return null;
  if (!offers.length) return externalId ? "deleted" : null;
  if (offers.some((o) => o.status === "sold")) return "sold";
  if (offers.every((o) => o.status === "paused")) return "paused";
  return null;
}

export const HOUSERA_VIEW_LABEL: Record<Exclude<HouseraView, null>, string> = {
  paused: "Pe pauză",
  sold: "Vândut",
  deleted: "Șters",
};

/** Housera „pending” (moderare) apare în celulă ca state `syncing`. */
export const HOUSERA_PENDING_LABEL = "În moderare Housera";
export const HOUSERA_PENDING_SENTENCE = "Anunțul a ajuns la Housera și așteaptă moderarea.";
export const HOUSERA_DRAFT_LABEL = "Ciornă pe Housera";
export const HOUSERA_DRAFT_SENTENCE = "Housera trimite anunțul la moderare abia după prima poză. Adaugă cel puțin o poză publicabilă și salvează anunțul.";
export const HOUSERA_DRAFT_MESSAGE = "Anunțul a fost salvat la Housera ca ciornă. Intră în moderare după prima poză.";

export function houseraDraftWithoutPhotos(offers: Array<{ status?: string; photos_hash?: string; env?: string }>, env?: HouseraEnv): boolean {
  const active = env === undefined ? offers : splitHouseraOffers(offers, env).active;
  return active.length > 0 && active.every((offer) => offer.status === "draft" && !offer.photos_hash);
}

export type HouseraDraftReason = "photos" | "queue_room" | "text" | "refused";

/** După atâtea refuzuri la rând, Habitoo nu mai retrimite singur ciorna la moderare. */
export const HOUSERA_RESUBMIT_MAX_REFUSALS = 3;

/** Propoziția din fila Publicare, după motivul pentru care anunțul a rămas ciornă. */
export const HOUSERA_DRAFT_SENTENCES: Record<HouseraDraftReason, string> = {
  photos: HOUSERA_DRAFT_SENTENCE,
  queue_room: "Coada de moderare a contului Housera era plină când au ajuns pozele. Anunțul intră în moderare după ce se eliberează un loc.",
  text: "Housera așteaptă confirmarea titlului și a descrierii, fiindcă tipul anunțului s-a schimbat. Salvează din nou anunțul.",
  refused: "Housera nu a primit anunțul la moderare. Salvează din nou anunțul.",
};

/** Avertismentul afișat după refuzuri repetate la retrimitere, cu explicația Housera. */
export function houseraResubmitWarning(message: string): string {
  const lines = message.split("\n").map((l) => l.trim().replace(/[.;\s]+$/, "")).filter(Boolean);
  const body = (lines.length > 1 ? lines.slice(1) : lines).join("; ") || "motiv nespecificat";
  return `Housera nu a primit anunțul la moderare: ${body}. Salvează din nou anunțul.`;
}

const DRAFT_REASONS: readonly HouseraDraftReason[] = ["photos", "text", "queue_room"];

/**
 * Motivul ciornei, doar pe ofertele mediului activ: `waiting_for` citit de la Housera,
 * iar fără el `photos` când Habitoo nu a trimis nicio poză. O ciornă cu poze trimise
 * și fără motiv rămâne „În moderare Housera” (`null`). La motive diferite pe vânzare
 * și închiriere apare întâi cel care cere o acțiune: poze, text, apoi coada plină.
 */
export function houseraDraftReason(offers: Array<{ status?: string; photos_hash?: string; env?: string; waiting_for?: string; resubmit_refusals?: number }>, env?: HouseraEnv): HouseraDraftReason | null {
  const active = env === undefined ? offers : splitHouseraOffers(offers, env).active;
  if (!active.length || !active.every((o) => o.status === "draft")) return null;
  if (active.some((o) => o.waiting_for === "queue_room" && (o.resubmit_refusals ?? 0) >= HOUSERA_RESUBMIT_MAX_REFUSALS)) return "refused";
  const reasons = active.map((o) => DRAFT_REASONS.find((r) => r === o.waiting_for) ?? (o.photos_hash ? null : "photos"));
  if (reasons.includes(null)) return null;
  return DRAFT_REASONS.find((r) => reasons.includes(r)) ?? null;
}

export function houseraPendingView(portalId: string, state: string, draftWithoutPhotos = false): { label: string; pill: "pending" } | null {
  return portalId === "housera" && state === "syncing" ? { label: draftWithoutPhotos ? HOUSERA_DRAFT_LABEL : HOUSERA_PENDING_LABEL, pill: "pending" } : null;
}

/** HC2: pe cardul Housera al unui anunț legat de ansamblul lui. */
export const houseraUnitLinkedLabel = (developmentName: string) => `Legat de ansamblul ${developmentName} pe Housera`;
