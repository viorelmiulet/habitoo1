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

export function houseraPendingView(portalId: string, state: string, draftWithoutPhotos = false): { label: string; pill: "pending" } | null {
  return portalId === "housera" && state === "syncing" ? { label: draftWithoutPhotos ? HOUSERA_DRAFT_LABEL : HOUSERA_PENDING_LABEL, pill: "pending" } : null;
}
