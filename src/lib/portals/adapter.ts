/**
 * Interfața generică a unui adaptor de portal.
 * Operațiile neimplementate NU sunt forțate: adaptorul le omite, iar apelantul
 * primește `NOT_SUPPORTED` prin `notSupported()`.
 */
import type { PortalDefinition, PortalDirection, PortalAuthenticationMode } from "./registry";
import type { PortalErrorCode } from "./errors";
import { PORTAL_ERROR_MESSAGE } from "./errors";

export type PortalOk<T> = { ok: true; data: T };
export type PortalFail = {
  ok: false;
  code: PortalErrorCode;
  message: string;
  detail?: string | null;
  /** Statusul HTTP real returnat de portal, când există. */
  httpStatus?: number | null;
  /** Corpul BRUT al răspunsului portalului, pentru jurnalizare completă. */
  portalResponse?: unknown;
  /**
   * Status HTTP doar pentru jurnal, la portalurile care nu expuneau `httpStatus`:
   * nu intră în deciziile de reîncercare (`httpStatus` intră).
   */
  journalHttpStatus?: number | null;
  /** Cât cere portalul să așteptăm (Retry-After la 429), în milisecunde. */
  retryAfterMs?: number | null;
};
export type PortalResult<T> = PortalOk<T> | PortalFail;

export function notSupported(operation: string): PortalFail {
  return {
    ok: false,
    code: "NOT_SUPPORTED",
    message: PORTAL_ERROR_MESSAGE.NOT_SUPPORTED,
    detail: `operation=${operation}`,
  };
}

/** Contextul unei operații: credențialul decriptat rămâne strict server-side. */
export type PortalContext = {
  organizationId: string;
  definition: PortalDefinition;
  direction: PortalDirection;
  authenticationMode: PortalAuthenticationMode;
  externalAccountId: string | null;
  /** Credențialul portalului, decriptat. Nu se loghează și nu se returnează. */
  portalCredential: string | null;
  settings: Record<string, unknown>;
  /**
   * Când este `false`, adaptorul validează totul local și raportează ce ar fi
   * trimis, fără niciun request extern (dry-run).
   */
  allowLiveRequests: boolean;
};

export type ListingRef = {
  /** Ofera-only durable manual intent; activation never resends the product. */
  oferaIntent?: "activate" | "resend";
  withdrawReason?: string;
  propertyId: string;
  externalId: string | null;
  /**
   * Promovarea cerută pentru anunț (doar portalurile cu `supports_promoted_flag`).
   * Lipsă = portalul nu are promovare prin flag.
   */
  promoted?: boolean;
  /** Explicit card choices, used only for Imobiliare.ro's initial online POST. */
  imobiliarePromotions?: import("./imobiliare/card-promotions").ImobiliarePromotionChanges;
  imobiliareMode?: import("./imobiliare/card-promotions").ImobiliarePublicationMode;
  imobiliareModeChanged?: boolean;
  actorId?: string | null;
};

export type ListingOutcome = {
  externalId: string | null;
  /** `true` dacă operația a ajuns efectiv la portal. */
  live: boolean;
  /** Descriere sanitizată a ce s-a trimis (fără secrete). */
  detail: string;
  /** Oferta este vizibilă în feedul pe care îl citește portalul. */
  feedVisible?: boolean;
  /** Câte anunțuri a confirmat portalul că a procesat (dacă răspunde cu asta). */
  processed?: number | null;
  /** Mesaj scurt pentru utilizator despre rezultatul real. */
  message?: string;
  /**
   * Starea reală raportată de portal, când operațiunea este asincronă
   * (`pending` = acceptat, dar încă nepublicat). Suprascrie starea deduse din
   * acțiune, ca să nu marcăm „publicat” un anunț aflat în validare.
   */
  portalStatus?: string | null;
  /**
   * Linkul public al anunțului pe portal, dacă portalul îl întoarce. Se
   * salvează în `portal_listings.public_url` și devine iconița de deschidere
   * din fila Publicare.
   */
  publicUrl?: string | null;
  /** Anunțurile reale la portal, per tranzacție (ID + link public). */
  offers?: import("./imobiliare/offer-links").PortalOffer[];
  /** Confirmed old Imobiliare references replaced after a transaction change. */
  replacedReferences?: string[];
  /** Statusul HTTP al ultimului răspuns al portalului, pentru jurnalizare. */
  httpStatus?: number | null;
  /** Corpul răspunsului portalului la succes (sanitizat la jurnalizare). */
  portalResponse?: unknown;
  promotionErrors?: { promotionId: string; message: string }[];
  /**
   * Portaluri cu `supports_promoted_flag`: `false` = portalul a salvat anunțul,
   * dar a refuzat promovarea (ex. limită Gold Imopedia); bifa se debifează.
   */
  promotedConfirmed?: boolean;
  imobiliareMode?: import("./imobiliare/card-promotions").ImobiliarePublicationMode;
  /**
   * Anunț acceptat, dar nu cu toate pozele: avertisment separat de eroare
   * (ex. „7 din 8 poze trimise – …”). Publicarea rămâne reușită.
   */
  mediaWarning?: string | null;
};

export type ConnectionStatusOutcome = {
  configured: boolean;
  /** Răspunsul brut (redactat) al portalului, jurnalizat la testul conexiunii. */
  portalResponse?: unknown;
  live: boolean;
  detail: string;
  /** Diagnoză reală a feedului pe care îl consumă portalul. */
  feed?: {
    ok: boolean;
    apiVersion: string | null;
    /** Oferte eligibile expuse portalului. */
    properties: number | null;
    /** Agenți expuși portalului. */
    agents: number | null;
    /** Chei active emise de Habitoo pentru portal. */
    activeKeys: number | null;
    url: string;
  };
};

/** Diagnoza feedului, imaginilor și agenților pentru o ofertă anume. */
export type ListingDiagnostics = {
  feedVisible: boolean;
  externalId: string | null;
  offerUrl: string | null;
  agentId: string | null;
  agentName: string | null;
  images: { total: number; resolvable: number; broken: number; primary: boolean };
  updatedAt: string | null;
  notes: string[];
  /**
   * `true` doar dacă portalul a răspuns și a spus efectiv în ce stare este
   * anunțul. `false` înseamnă „nu am putut verifica” (GET eșuat, sesiune
   * invalidă, scrieri live oprite, câmp absent) — NU „anunțul nu e public”.
   */
  stateKnown?: boolean;
  /** Starea brută raportată de portal (ex. `online`, `draft`), când o știm. */
  portalState?: string | null;
  /** `true` dacă linkul din `offerUrl` a fost confirmat acum de portal. */
  urlConfirmed?: boolean;
  /**
   * Anunțul e `online`, dar pagina publică nu funcționează din motive de cont
   * (ex. abonament inactiv). Linkul nu se afișează, dar nu se șterge din bază.
   */
  offerUrlSuppressed?: boolean;
  /** Abonamentul contului portalului este activ, când portalul o spune. */
  subscriptionActive?: boolean | null;
};

export interface PortalAdapter {
  readonly id: string;
  testConnection(ctx: PortalContext): Promise<PortalResult<ConnectionStatusOutcome>>;
  getStatus(ctx: PortalContext): Promise<PortalResult<ConnectionStatusOutcome>>;
  publishListing(ctx: PortalContext, ref: ListingRef): Promise<PortalResult<ListingOutcome>>;
  updateListing(ctx: PortalContext, ref: ListingRef): Promise<PortalResult<ListingOutcome>>;
  withdrawListing(ctx: PortalContext, ref: ListingRef): Promise<PortalResult<ListingOutcome>>;
  sync(
    ctx: PortalContext,
    refs: ListingRef[],
  ): Promise<PortalResult<{ processed: number; failed: number }>>;
  /** Opționale — implementate doar dacă portalul le documentează. */
  fetchListings?(ctx: PortalContext): Promise<PortalResult<unknown[]>>;
  fetchAgents?(ctx: PortalContext): Promise<PortalResult<unknown[]>>;
  /** Diagnoză feed + imagini + agent pentru o ofertă. */
  diagnoseListing?(ctx: PortalContext, ref: ListingRef): Promise<PortalResult<ListingDiagnostics>>;
  publishBulk?(
    ctx: PortalContext,
    refs: ListingRef[],
  ): Promise<PortalResult<{ processed: number }>>;
  webhookSend?(ctx: PortalContext, ref: ListingRef): Promise<PortalResult<ListingOutcome>>;
  webhookReceive?(
    ctx: PortalContext,
    payload: unknown,
  ): Promise<PortalResult<{ handled: boolean }>>;
}
