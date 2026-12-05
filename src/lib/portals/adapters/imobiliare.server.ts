/**
 * Adaptor Imobiliare.ro — API v3 de publicare (production only).
 *
 * Contract implementat:
 *   POST /api/v1/auth/oauth/token                        autorizare + refresh
 *   GET  /api/v3/agents                                  test conexiune + agenți
 *   POST /api/v3/agents                                  creare agent
 *   POST /api/v3/listings                                creare anunț (draft)
 *   POST /api/v3/listings/{ref}/medias                   galerie completă base64
 *   POST /api/v3/listings/{ref}/promotions {online}      publicare efectivă
 *   PUT  /api/v3/listings/{ref}                          actualizare completă
 *   POST /api/v3/listings/{ref}/promotions {draft}       retragere temporară
 *   DELETE /api/v3/listings/{ref}                        ștergere definitivă
 *
 * Publicarea este UN SINGUR act din perspectiva utilizatorului: draft →
 * imagini → promovare online. Dacă promovarea nu reușește, operațiunea NU e
 * raportată ca succes: anunțul rămâne draft la portal, cu eroarea reală, iar
 * reîncercarea reia doar pașii lipsă.
 */
import type {
  ConnectionStatusOutcome,
  ListingOutcome,
  ListingDiagnostics,
  ListingRef,
  PortalAdapter,
  PortalContext,
  PortalResult,
} from "../adapter";
import { notSupported } from "../adapter";
import { toPortalError } from "../errors";
import {
  IMOBILIARE_PATHS,
  IMOBILIARE_STATUS_DRAFT,
  IMOBILIARE_STATUS_ONLINE,
  imobiliarePublicUrlFromBody,
  imobiliareStateFromBody,
  listingPath,
  mediasPath,
  promotionsPath,
} from "../imobiliare/config";
import {
  getImobiliareSession,
  imobiliareAuthedRequest,
  type ImobiliareSession,
} from "../imobiliare/auth.server";
import { withImobiliareWriteLock } from "../imobiliare/client.server";
import { withDurableImobiliareLock } from "../imobiliare/lock.server";
import { logImobiliareStep, type ImobiliareStep } from "../imobiliare/steps.server";
import {
  readCategoryCatalog,
  refreshCategoryCatalog,
  categoryCatalogIsFresh,
  type CategoryCatalog,
} from "../imobiliare/categories.server";
import { imobiliareLocationStats } from "../imobiliare/locations.server";
import { encodeImobiliareImages } from "../imobiliare/media.server";
import { WATERMARK_PENDING_MESSAGE } from "@/lib/watermark-prepare";
import { sendImobiliareGallery } from "../imobiliare/media-transfer.server";
import { photoWarning, joinWarnings } from "../media-warning";
import { buildImobiliarePayload, type ImobiliareListingPlan } from "../imobiliare/payload.server";
import { parseAgents } from "../imobiliare/agents.server";
import {
  describeImobiliareAccount,
  subscriptionInactive,
  type ImobiliareAccountState,
} from "../imobiliare/account";
import { fetchImobiliareAccount } from "../imobiliare/account.server";
import {
  parseImobiliareReferences,
  referenceForTransaction,
  serializeImobiliareReferences,
} from "../imobiliare/references";
import { buildImobiliareOffer, parsePortalOffers, type PortalOffer } from "../imobiliare/offer-links";
import { imobiliareFloorReasons } from "../imobiliare/mapper";
import { publishImobiliareOnline, withdrawImobiliareDestinations } from "../imobiliare/online-promotions.server";
import { invalidateImobiliareSlotCaches } from "../imobiliare/slot-cache.server";

type PortalFailShape = Extract<PortalResult<never>, { ok: false }>;
type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function failFrom(
  response: { status: number; body?: unknown; classification: { code: string; message: string } | null },
  operation: string,
): PortalFailShape {
  const code = (response.classification?.code ?? "PORTAL_ERROR") as PortalFailShape["code"];
  return {
    ok: false,
    code,
    message: response.classification?.message ?? `Imobiliare.ro a răspuns HTTP ${response.status}.`,
    detail: `${operation} http_${response.status}`,
    httpStatus: response.status,
    portalResponse: response.body ?? null,
  };
}

type Ready =
  | { ok: true; session: ImobiliareSession; catalog: CategoryCatalog }
  | { ok: false; result: PortalFailShape };

/**
 * `refreshCatalog: false` — diagnoza NU reîmprospătează niciodată catalogul de
 * categorii: era un request suplimentar la portal la fiecare încărcare de
 * pagină, fără nicio legătură cu starea anunțului.
 */
async function prepare(
  ctx: PortalContext,
  options?: { refreshCatalog?: boolean },
): Promise<Ready> {
  const db = await admin();
  const session = await getImobiliareSession({
    admin: db,
    organizationId: ctx.organizationId,
    username: ctx.externalAccountId,
    credential: ctx.portalCredential,
  });
  if (!session.ok) {
    return {
      ok: false,
      result: {
        ok: false,
        // Codul vine din sesiune: un refuz de credențiale este AUTH_ERROR,
        // o integrarea neconfigurată rămâne CONFIG_ERROR.
        code: session.code,
        message: session.message,
        detail: session.detail,
      },
    };
  }
  let catalog = readCategoryCatalog(ctx.settings as Record<string, unknown>);
  if (options?.refreshCatalog !== false && !categoryCatalogIsFresh(catalog)) {
    const refreshed = await refreshCategoryCatalog(db, session.session, ctx.organizationId);
    catalog = refreshed.catalog;
  }
  return {
    ok: true,
    session: session.session,
    catalog,
  };
}

/* ------------------------------ test connection --------------------------- */

async function status(
  ctx: PortalContext,
  live: boolean,
): Promise<PortalResult<ConnectionStatusOutcome>> {
  if (!(ctx.portalCredential ?? "").trim()) {
    return {
      ok: true,
      data: {
        configured: false,
        live: false,
        detail: "Utilizatorul și parola contului Imobiliare.ro nu sunt salvate.",
      },
    };
  }
  if (!live) {
    return {
      ok: true,
      data: {
        configured: true,
        live: false,
        detail: "Credențiale salvate; testează conexiunea pentru confirmare.",
      },
    };
  }

  const ready = await prepare(ctx);
  if (!ready.ok) return ready.result;

  try {
    const db = await admin();
    const response = await imobiliareAuthedRequest(ready.session, {
      method: "GET",
      path: IMOBILIARE_PATHS.agents,
      connectionKey: ctx.organizationId,
    });
    if (!response.ok) return failFrom(response, "test_connection");

    const agents = parseAgents(response.body).length;
    const categories = await refreshCategoryCatalog(db, ready.session, ctx.organizationId);
    const locations = await imobiliareLocationStats(db);

    const account = await fetchImobiliareAccount(ready.session, ctx.organizationId);
    const notes = [
      `Autorizare validă (${agents} agenți în contul portalului).`,
      describeImobiliareAccount(account),
      categories.message,
      locations.zones > 0
        ? `Nomenclator de locații încărcat (${locations.zones} zone).`
        : "Nomenclatorul de locații Imobiliare.ro nu este încărcat: publicarea rămâne blocată până la import.",
    ];
    return {
      ok: true,
      data: { configured: true, live: true, detail: notes.join(" ") },
    };
  } catch (error) {
    const normalized = toPortalError(error);
    return {
      ok: false,
      code: normalized.code,
      message: normalized.message,
      detail: normalized.detail,
    };
  }
}

/* --------------------------------- scriere -------------------------------- */

type WriteMode = "create" | "update";

/** Anunțul există deja la portal cu aceeași referință (creare reluată). */
function isDuplicateReference(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const errors = (body as Record<string, unknown>)["errors"];
  if (!errors || typeof errors !== "object") return false;
  const entry = (errors as Record<string, unknown>)["custom_reference"];
  const text = Array.isArray(entry) ? entry.join(" ") : String(entry ?? "");
  return /unique/i.test(text);
}

/** Linkul public al anunțului, din câmpul `path` returnat de GET listing. */
async function fetchImobiliarePublicUrl(
  session: ImobiliareSession,
  ctx: PortalContext,
  customReference: string,
): Promise<string | null> {
  const response = await imobiliareAuthedRequest(session, {
    method: "GET",
    path: listingPath(customReference),
    connectionKey: ctx.organizationId,
  });
  if (!response.ok) return null;
  return imobiliarePublicUrlFromBody(response.body);
}

/** Întârzierile dintre reîncercările de citire a linkului public, în ms. */
export const IMOBILIARE_PUBLIC_URL_RETRY_DELAYS = [2_000, 5_000] as const;

/**
 * Imediat după promovarea online, portalul întoarce uneori anunțul fără `path`
 * (sau încă în `draft`). Reîncercăm scurt înainte de a renunța; lipsa linkului
 * NU transformă publicarea în eșec.
 */
export async function fetchImobiliarePublicUrlWithRetries(
  session: ImobiliareSession,
  ctx: PortalContext,
  customReference: string,
  delaysMs: readonly number[] = IMOBILIARE_PUBLIC_URL_RETRY_DELAYS,
): Promise<string | null> {
  const first = await fetchImobiliarePublicUrl(session, ctx, customReference);
  if (first) return first;
  for (const delay of delaysMs) {
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    const url = await fetchImobiliarePublicUrl(session, ctx, customReference);
    if (url) return url;
  }
  return null;
}

export async function publishPlan(input: {
  ctx: PortalContext;
  session: ImobiliareSession;
  plan: ImobiliareListingPlan;
  images: { dataUrl: string; bytes: number }[];
  mode: WriteMode;
  ref: ListingRef;
  activateOnline?: boolean;
}): Promise<
  | {
      ok: true;
      steps: string[];
      publicUrl: string | null;
      offer: PortalOffer | null;
      httpStatus: number | null;
      portalResponse: unknown;
      promotionErrors: { promotionId: string; message: string }[];
      mediaWarning: string | null;
    }
  | { ok: false; fail: PortalFailShape }
> {
  const { ctx, session, plan, images } = input;
  let mode = input.mode;
  const steps: string[] = [];
  let mediaResponse: unknown = null;
  let mediaWarning: string | null = null;
  const step = async (name: ImobiliareStep) => logImobiliareStep(await admin(), { organizationId: ctx.organizationId, propertyId: input.ref.propertyId, actorId: input.ref.actorId ?? null, step: name, reference: plan.customReference });

  await step(mode === "create" ? "create" : "update");
  let created = await imobiliareAuthedRequest(session, {
    method: mode === "create" ? "POST" : "PUT",
    path: mode === "create" ? listingPath() : listingPath(plan.customReference),
    connectionKey: ctx.organizationId,
    body: plan.listing,
  });
  // Referința există deja (o creare anterioară a reușit parțial): continuăm cu update.
  if (!created.ok && mode === "create" && isDuplicateReference(created.body)) {
    mode = "update";
    created = await imobiliareAuthedRequest(session, {
      method: "PUT",
      path: listingPath(plan.customReference),
      connectionKey: ctx.organizationId,
      body: plan.listing,
    });
  }
  if (!created.ok) return { ok: false, fail: failFrom(created, mode === "create" ? "create" : "update") };
  steps.push(mode === "create" ? "anunț creat (draft)" : "anunț actualizat");

  if (images.length > 0) {
    await step("gallery");
    const media = await sendImobiliareGallery(session, ctx, plan.customReference, images);
    if (!media.ok) return { ok: false, fail: media.fail };
    mediaResponse = media.body;
    mediaWarning = media.warning;
    steps.push(`${media.sent}/${images.length} poze trimise`);
  }

  // Published updates keep their existing status; only explicit promotion differences follow.
  if (input.activateOnline === false && !input.ref.imobiliareModeChanged && input.ref.imobiliareMode !== "imoradar_only") {
    const publicUrl = await fetchImobiliarePublicUrlWithRetries(session, ctx, plan.customReference);
    return { ok: true, steps, publicUrl,
      offer: buildImobiliareOffer(plan.customReference, plan.transaction, created.body),
      httpStatus: created.status, portalResponse: mediaResponse ? { listing: created.body, medias: mediaResponse } : created.body ?? null, promotionErrors: [], mediaWarning };
  }

  // Fără acest pas anunțul rămâne invizibil, deși API-ul nu semnalează eroare.
  await step("promotion_online");
  const promoted = await publishImobiliareOnline({ admin: await admin(), session,
    organizationId: ctx.organizationId, propertyId: input.ref.propertyId,
    reference: plan.customReference, actorId: input.ref.actorId ?? null,
    changes: input.ref.imobiliarePromotions ?? {},
    mode: input.ref.imobiliareMode,
  });
  if (!promoted.ok) {
    const fail = failFrom(promoted, "promotions_online");
    return { ok: false, fail };
  }
  steps.push(input.ref.imobiliareMode === "imoradar_only" ? "trimis pe imoradar24" : "promovat online");
  const publicUrl = input.ref.imobiliareMode === "imoradar_only" ? null : await fetchImobiliarePublicUrlWithRetries(session, ctx, plan.customReference);
  return {
    ok: true,
    steps,
    publicUrl,
    offer: input.ref.imobiliareMode === "imoradar_only" ? null : buildImobiliareOffer(plan.customReference, plan.transaction, created.body, promoted.body),
    httpStatus: promoted.status,
    portalResponse: mediaResponse ? { publication: promoted.body, medias: mediaResponse } : promoted.body ?? null,
    promotionErrors: "promotionErrors" in promoted ? promoted.promotionErrors : [],
    mediaWarning,
  };
}

async function write(
  ctx: PortalContext,
  ref: ListingRef,
  mode: WriteMode,
): Promise<PortalResult<ListingOutcome>> {
  try {
    const db = await admin();
    // Vérificare locală înainte de orice apel la portal, inclusiv refresh/agent.
    const { data: property } = await db.from("properties")
      .select("property_type, floor, floor_label")
      .eq("id", ref.propertyId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();
    if (!property) {
      return { ok: false, code: "VALIDATION_ERROR", message: "Proprietatea nu a fost găsită.", detail: "eligibility" };
    }
    const floorReasons = imobiliareFloorReasons({
      propertyType: property.property_type,
      floor: property.floor,
      floorLabel: property.floor_label,
    });
    if (floorReasons.length) {
      return { ok: false, code: "VALIDATION_ERROR", message: floorReasons.join(" "), detail: "eligibility" };
    }
    const step = (name: ImobiliareStep, photo?: number) => logImobiliareStep(db, { organizationId: ctx.organizationId, propertyId: ref.propertyId, actorId: ref.actorId ?? null, step: name, photo });
    await step("session");
    const ready = await prepare(ctx);
    if (!ready.ok) return ready.result;
    await step("photos");
    const media = await encodeImobiliareImages({
      admin: db,
      organizationId: ctx.organizationId,
      propertyId: ref.propertyId,
      onStep: (name, photo) => step(name, photo),
    });
    if (media.watermarkPending) {
      return { ok: false, code: "PORTAL_ERROR", message: WATERMARK_PENDING_MESSAGE, detail: "watermark_pending" };
    }
    // Nicio poză pregătită: nu înlocuim galeria cu una goală (eroare, ca până acum).
    if (media.images.length === 0 && media.expected > 0) {
      if (media.transient) {
        // Descărcare din storage eșuată după reîncercări: temporar → coada reprogramează.
        return { ok: false, code: "PORTAL_ERROR", message: `Eroare temporară: 0/${media.expected} poze trimise — ${media.warnings.join(" ")}`, detail: "medias_prepare" };
      }
      return { ok: false, code: "VALIDATION_ERROR", message: `0/${media.expected} poze trimise — ${media.warnings.join(" ")}`, detail: "medias_prepare" };
    }

    await step("payload");
    const payload = await buildImobiliarePayload({
      admin: db,
      session: ready.session,
      organizationId: ctx.organizationId,
      propertyId: ref.propertyId,
      catalog: ready.catalog,
      imageCount: media.images.length,
    });
    if (!payload.ok) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: payload.reasons.join(" "),
        detail: "eligibility",
      };
    }

    const warnings = [...media.warnings, ...payload.warnings];

    if (!ctx.allowLiveRequests) {
      return {
        ok: true,
        data: {
          externalId: serializeImobiliareReferences(payload.plans.map((plan) => plan.customReference)),
          live: false,
          detail: `Validare locală reușită pentru ${payload.plans.length} anunț(uri); scrierile reale sunt oprite.`,
          message: warnings.join(" "),
        },
      };
    }

    const storedReferences = parseImobiliareReferences(ref.externalId);
    const { data: storedListing, error: storedListingError } = await db.from("portal_listings")
      .select("portal_offers")
      .eq("organization_id", ctx.organizationId)
      .eq("property_id", ref.propertyId)
      .eq("portal", "imobiliare_ro")
      .maybeSingle();
    if (storedListingError) throw storedListingError;
    const storedOffers = parsePortalOffers(storedListing?.portal_offers);
    const resolvedPlans = payload.plans.map((plan) => {
      const customReference = referenceForTransaction(
        storedReferences,
        plan.transaction,
        plan.customReference,
        payload.plans.length,
        storedOffers,
      );
      return {
        ...plan,
        customReference,
        listing: { ...plan.listing, custom_reference: customReference },
      };
    });
    const steps: string[] = [];
    const publicUrls: string[] = [];
    const offers: PortalOffer[] = [];
    const promotionErrors: { promotionId: string; message: string }[] = [];
    const mediaWarnings: (string | null)[] = [];
    let lastHttpStatus: number | null = null;
    let lastPortalResponse: unknown = null;
    const replacedReferences = payload.plans.length === 1 && storedReferences.length === 1
      && resolvedPlans[0]?.customReference !== storedReferences[0]
      && storedOffers.some((offer) => offer.reference === storedReferences[0]
        && (offer.transaction === "sale" || offer.transaction === "rent")
        && offer.transaction !== payload.plans[0]?.transaction)
      ? storedReferences : [];
    if (replacedReferences.length) {
      const startedAt = Date.now();
      const withdrawn = await withdraw(ctx, { ...ref, externalId: serializeImobiliareReferences(replacedReferences) });
      const { logOperation } = await import("@/lib/portals.functions");
      await logOperation({ organizationId: ctx.organizationId, portal: "imobiliare_ro", operation: "withdraw",
        propertyId: ref.propertyId, actorId: ref.actorId, externalId: serializeImobiliareReferences(replacedReferences),
        success: withdrawn.ok, errorCode: withdrawn.ok ? null : withdrawn.code,
        errorMessage: withdrawn.ok ? "tranzacție schimbată" : `tranzacție schimbată: ${withdrawn.message}`,
        httpStatus: withdrawn.ok ? withdrawn.data.httpStatus : withdrawn.httpStatus,
        portalResponse: withdrawn.ok ? withdrawn.data.portalResponse : withdrawn.portalResponse,
        durationMs: Date.now() - startedAt });
      if (!withdrawn.ok) return withdrawn;
      steps.push("Anunțul vechi trecut în draft: tranzacție schimbată");
    }
    for (const plan of resolvedPlans) {
      const planMode: WriteMode = replacedReferences.length ? "create" : storedReferences.includes(plan.customReference) ? "update" : mode;
      const result = await withDurableImobiliareLock({
        admin: db,
        organizationId: ctx.organizationId,
        reference: plan.customReference,
        run: () =>
          withImobiliareWriteLock(`${ctx.organizationId}:${plan.customReference}`, () =>
            publishPlan({
              ctx,
              session: ready.session,
              plan,
              images: media.images,
              mode: planMode,
              activateOnline: replacedReferences.length > 0 || mode === "create",
              ref: { ...ref, ...(mode === "update" && !replacedReferences.length && !ref.imobiliareModeChanged ? { imobiliarePromotions: undefined } : {}) },
            }),
          ),
      });
      if (!result.ok) return result.fail;
      steps.push(`${plan.customReference}: ${result.steps.join(" → ")}`);
      promotionErrors.push(...result.promotionErrors);
      mediaWarnings.push(result.mediaWarning ?? null);
      if (result.publicUrl) publicUrls.push(result.publicUrl);
      if (result.offer) offers.push(result.offer);
      lastHttpStatus = result.httpStatus;
      lastPortalResponse = result.portalResponse;
    }

    return {
      ok: true,
      data: {
        externalId: serializeImobiliareReferences(resolvedPlans.map((plan) => plan.customReference)),
        live: true,
        detail: steps.join("; "),
        // „online” la portal = „published” în starea locală (constrângere DB).
        portalStatus: ref.imobiliareMode === "imoradar_only" ? "withdrawn" : mode === "update" ? "updated" : "published",
        imobiliareMode: ref.imobiliareMode,
        processed: payload.plans.length,
        publicUrl: publicUrls[0] ?? null,
        offers,
        ...(replacedReferences.length ? { replacedReferences } : {}),
        httpStatus: lastHttpStatus,
        portalResponse: lastPortalResponse,
        promotionErrors,
        message: warnings.length ? warnings.join(" ") : undefined,
        // Poze lipsă la pregătire (sărite) sau neconfirmate de portal: avertisment, nu eroare.
        mediaWarning: joinWarnings([
          media.images.length < media.expected
            ? photoWarning(media.images.length, media.expected, media.warnings.filter((w) => !w.includes("identică")))
            : null,
          ...mediaWarnings,
        ]),
      },
    };
  } catch (error) {
    const normalized = toPortalError(error);
    return {
      ok: false,
      code: normalized.code,
      message: normalized.message,
      detail: normalized.detail,
    };
  } finally {
    // Any publication outcome (including slot refusals) may change capacity.
    await invalidateImobiliareSlotCaches(ctx.organizationId);
  }
}

/* -------------------------------- retragere ------------------------------- */

async function withdraw(
  ctx: PortalContext,
  ref: ListingRef,
): Promise<PortalResult<ListingOutcome>> {
  const ready = await prepare(ctx);
  if (!ready.ok) return ready.result;
  const externalIds = parseImobiliareReferences(ref.externalId);
  if (externalIds.length === 0) {
    return {
      ok: true,
      data: { externalId: null, live: false, detail: "Anunțul nu a fost publicat pe Imobiliare.ro." },
    };
  }
  if (!ctx.allowLiveRequests) {
    return {
      ok: true,
      data: { externalId: serializeImobiliareReferences(externalIds), live: false, detail: "Scrierile reale sunt oprite." },
    };
  }

  try {
    // Retragere = trecerea în draft: reversibilă, fără pierderea anunțului.
    let lastResponse: { body: unknown; status: number } | null = null;
    const imoradarWarnings: string[] = [];
    for (const externalId of externalIds) {
      const db = await admin();
      const response = await withDurableImobiliareLock({
        admin: db,
        organizationId: ctx.organizationId,
        reference: externalId,
        run: () =>
          withImobiliareWriteLock(`${ctx.organizationId}:${externalId}`, () =>
            withdrawImobiliareDestinations({ session: ready.session, organizationId: ctx.organizationId, reference: externalId }),
          ),
      });
      if (!response.ok) return failFrom(response, `withdraw:${externalId}`);
      if ("imoradarWarning" in response && typeof response.imoradarWarning === "string") imoradarWarnings.push(response.imoradarWarning);
      lastResponse = response;
    }
    return {
      ok: true,
      data: {
        externalId: serializeImobiliareReferences(externalIds),
        live: true,
        detail: ["Anunțul a fost trecut în draft la Imobiliare.ro și imoradar24 (retras din public).", ...new Set(imoradarWarnings)].join(" "),
        // Starea salvată local folosește vocabularul CRM, nu al portalului.
        portalStatus: "withdrawn",
        httpStatus: lastResponse?.status ?? null,
        portalResponse: lastResponse?.body ?? null,
      },
    };
  } catch (error) {
    const normalized = toPortalError(error);
    return { ok: false, code: normalized.code, message: normalized.message, detail: normalized.detail };
  } finally {
    await invalidateImobiliareSlotCaches(ctx.organizationId);
  }
}

/** Ștergere definitivă: doar când proprietatea este ștearsă din CRM. */
export async function deleteImobiliareListing(
  ctx: PortalContext,
  externalId: string,
): Promise<PortalResult<ListingOutcome>> {
  const ready = await prepare(ctx);
  if (!ready.ok) return ready.result;
  const db = await admin();
  const externalIds = parseImobiliareReferences(externalId);
  try {
  for (const reference of externalIds) {
    const response = await withDurableImobiliareLock({
      admin: db,
      organizationId: ctx.organizationId,
      reference,
      run: () =>
        withImobiliareWriteLock(`${ctx.organizationId}:${reference}`, () =>
          imobiliareAuthedRequest(ready.session, {
            method: "DELETE",
            path: listingPath(reference),
            connectionKey: ctx.organizationId,
          }),
        ),
    });
    if (!response.ok) return failFrom(response, `delete:${reference}`);
  }
  } finally {
    await invalidateImobiliareSlotCaches(ctx.organizationId);
  }
  return {
    ok: true,
    data: {
      externalId: serializeImobiliareReferences(externalIds),
      live: true,
      detail: `${externalIds.length} anunț(uri) au fost șterse definitiv de la Imobiliare.ro.`,
    },
  };
}

/**
 * Diagnoză pentru fila Publicare: citește anunțul de la portal și raportează
 * starea reală. `stateKnown` distinge „portalul spune că e ciornă” de „nu am
 * putut verifica”; apelantul păstrează linkul salvat în al doilea caz.
 * NU reîmprospătează catalogul de categorii.
 */
async function diagnose(
  ctx: PortalContext,
  ref: ListingRef,
): Promise<PortalResult<ListingDiagnostics>> {
  const references = parseImobiliareReferences(ref.externalId);
  const empty: ListingDiagnostics = {
    feedVisible: false,
    externalId: ref.externalId ?? null,
    offerUrl: null,
    agentId: null,
    agentName: null,
    images: { total: 0, resolvable: 0, broken: 0, primary: false },
    updatedAt: null,
    notes: [],
    stateKnown: false,
    portalState: null,
    urlConfirmed: false,
    offerUrlSuppressed: false,
    subscriptionActive: null,
  };
  if (references.length === 0 || !ctx.allowLiveRequests) return { ok: true, data: empty };

  const ready = await prepare(ctx, { refreshCatalog: false });
  if (!ready.ok) {
    return {
      ok: true,
      data: {
        ...empty,
        notes: ["Imobiliare.ro nu a putut fi interogat: autorizarea contului nu este validă acum."],
      },
    };
  }

  const reference = references[0]!;
  const response = await imobiliareAuthedRequest(ready.session, {
    method: "GET",
    path: listingPath(reference),
    connectionKey: ctx.organizationId,
  });
  if (!response.ok) {
    return {
      ok: true,
      data: {
        ...empty,
        notes: [`Imobiliare.ro nu a putut confirma starea anunțului (HTTP ${response.status}).`],
      },
    };
  }
  const state = imobiliareStateFromBody(response.body);
  const account = await fetchImobiliareAccount(ready.session, ctx.organizationId);
  const noSubscription = subscriptionInactive(account);
  // Abonament inactiv: anunțul e „online” în cont, dar pagina publică duce în
  // prima pagină a portalului. Nu arătăm linkul, dar nu îl ștergem nici din
  // bază: nu este o ciornă confirmată de portal.
  const offerUrl = noSubscription ? null : imobiliarePublicUrlFromBody(response.body);
  const notes: string[] = [];
  if (state && state !== IMOBILIARE_STATUS_ONLINE) {
    notes.push(`Anunțul este în starea „${state}” la Imobiliare.ro, deci nu are pagină publică.`);
  } else if (!offerUrl && !noSubscription) {
    notes.push("Imobiliare.ro nu a trimis încă adresa publică a anunțului.");
  }
  return {
    ok: true,
    data: {
      ...empty,
      feedVisible: state === IMOBILIARE_STATUS_ONLINE && !noSubscription,
      offerUrl,
      offerUrlSuppressed: noSubscription,
      subscriptionActive: account?.isSubscriptionActive ?? null,
      // Starea e cunoscută doar dacă portalul a trimis efectiv câmpul `state`.
      stateKnown: state !== null,
      portalState: state,
      urlConfirmed: offerUrl !== null,
      notes,
    },
  };
}

/**
 * Citire brută a stării unui anunț (folosită de backfill-ul de linkuri).
 * Fără reîmprospătarea catalogului și fără nicio scriere.
 */
export async function readImobiliareListingState(
  ctx: PortalContext,
  reference: string,
): Promise<
  | { ok: true; httpStatus: number; state: string | null; url: string | null }
  | { ok: false; httpStatus: number | null; message: string }
> {
  const ready = await prepare(ctx, { refreshCatalog: false });
  if (!ready.ok) return { ok: false, httpStatus: null, message: ready.result.message };
  const response = await imobiliareAuthedRequest(ready.session, {
    method: "GET",
    path: listingPath(reference),
    connectionKey: ctx.organizationId,
  });
  if (!response.ok) {
    return {
      ok: false,
      httpStatus: response.status,
      message:
        response.classification?.message ?? `Imobiliare.ro a răspuns HTTP ${response.status}.`,
    };
  }
  return {
    ok: true,
    httpStatus: response.status,
    state: imobiliareStateFromBody(response.body),
    url: imobiliarePublicUrlFromBody(response.body),
  };
}

/** Starea contului (abonament) pentru UI, memorată 10 minute per agenție. */
export async function readImobiliareAccountState(
  ctx: PortalContext,
): Promise<ImobiliareAccountState | null> {
  if (!(ctx.portalCredential ?? "").trim() || !ctx.allowLiveRequests) return null;
  const ready = await prepare(ctx, { refreshCatalog: false });
  if (!ready.ok) return null;
  return await fetchImobiliareAccount(ready.session, ctx.organizationId);
}

export const imobiliareAdapter: PortalAdapter = {
  id: "imobiliare_ro",
  testConnection: (ctx) => status(ctx, true),
  getStatus: (ctx) => status(ctx, false),
  publishListing: (ctx, ref) => write(ctx, ref, "create"),
  updateListing: (ctx, ref) => write(ctx, ref, "update"),
  withdrawListing: (ctx, ref) => withdraw(ctx, ref),
  diagnoseListing: (ctx, ref) => diagnose(ctx, ref),
  async sync(ctx, refs) {
    let processed = 0;
    let failed = 0;
    for (const ref of refs) {
      const result = await write(ctx, ref, "update");
      if (result.ok) processed += 1;
      else failed += 1;
    }
    return { ok: true, data: { processed, failed } };
  },
  async fetchAgents(ctx) {
    const ready = await prepare(ctx);
    if (!ready.ok) return ready.result;
    const response = await imobiliareAuthedRequest(ready.session, {
      method: "GET",
      path: IMOBILIARE_PATHS.agents,
      connectionKey: ctx.organizationId,
    });
    if (!response.ok) return failFrom(response, "fetch_agents");
    return { ok: true, data: parseAgents(response.body) };
  },
  async fetchListings() {
    return notSupported("fetch_listings");
  },
};
