import { isOperationalAgency, orgStatusBadge } from "@/lib/superadmin-status";
import { publicationSelected, selectionWasEnabled } from "@/lib/portals/selection-state";
import { isPartnerApiSandboxAgency } from "@/lib/partner-api/sandbox-identity";
import { subscriptionState } from "@/lib/subscription";
import { currentPartnerKeyError } from "@/lib/portals/partner-key-status";
import { shouldRewithdrawInactive } from "@/lib/portals/withdraw-retry";
import { publicationReason as awaitReason } from "@/lib/partner-api/feedback";
import { imobiliarePromotionChangesSchema, imobiliarePublicationModeSchema, imobiliarePortalDecidesSlots, type ImobiliarePublicationMode, type ImobiliarePromotionChanges } from "@/lib/portals/imobiliare/card-promotions";
import { HOMEDIRECT_KEY_MISSING_MESSAGE, homedirectKeyMissing } from "@/lib/portals/homedirect/config";
import { OFERA_MISSING_MESSAGE, oferaConfigured, oferaProviderId } from "@/lib/portals/ofera/config";
import { visibleOlxLinks } from "@/lib/portals/storia/vas";
import { isStoriaExpiredReason, storiaExpirySummary } from "@/lib/portals/storia/expiry";
import { zupConfigured, ZUP_MISSING_MESSAGE } from "@/lib/portals/zup/config";
import { portalCanPublish, publishUnavailableMessage } from "@/lib/portals/registry";
import { mergePortalOffers, parsePortalOffers } from "@/lib/portals/imobiliare/offer-links";
import { portalListingLink } from "@/lib/portals/listing-links";
import { parseHomezzOffers } from "@/lib/portals/homezz/publish";
/**
 * Server functions pentru modulul de portaluri imobiliare.
 *
 * Reguli respectate peste tot în acest fișier:
 *  - doar administratorul agenției poate gestiona portaluri;
 *  - agenția vine din sesiune, niciodată din input;
 *  - credențialele portalului nu sunt niciodată returnate către frontend;
 *  - cheile emise de Habitoo se afișează o singură dată, la generare;
 *  - fiecare operație este jurnalizată sanitizat în `portal_operation_logs`.
 */
import { resolveListingContact } from "@/lib/portals/listing-contact";
import { portalConnectionReady } from "@/lib/portals/clickimob/connection-ready";
import { promotedAfterAction, promotionOperation, promotionPlan } from "@/lib/portals/promotion-flag";
import { isUnconfirmedUpdateNote } from "@/lib/portals/transient-failure";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import {
  PORTALS,
  configurablePortals,
  isPortalCovered,
  portalDisplayName,
  derivePortalConnectionStatus,
  getPortalDefinition,
  portalPublicFeedUrl,
  validatePortalConfigValues,
  type PortalConnectionStatus,
  type PortalDefinition,
} from "@/lib/portals/registry";
import { PORTAL_ERROR_MESSAGE } from "@/lib/portals/errors";
import { safePortalFailureText } from "@/lib/portals/failure-detail";
import {
  displayListingPublicUrl,
  portalSaysOffline,
  resolveListingPublicUrl,
  shouldSaveBackfilledUrl,
} from "@/lib/portals/link";
import {
  imobiliareCardUrl,
  type ImobiliareAccountState,
} from "@/lib/portals/imobiliare/account";
import type { ImoveListing } from "@/lib/portals/imove/mapper";
import { assertPortalKeyAllowed } from "@/lib/portals/key-policy";
import {
  isLegacyLaCheieTestEnvironmentError,
  normalizeLaCheiePortalSettings,
} from "@/lib/portals/lacheie/config";

export type PortalHubItem = {
  portal: PortalDefinition;
  connection: {
    exists: boolean;
    status: PortalConnectionStatus;
    direction: string;
    authenticationMode: string;
    externalAccountId: string | null;
    hasPortalCredential: boolean;
    /** Doar existența secretului de webhook (VDI.ro), niciodată valoarea. */
    hasWebhookSecret: boolean;
    /** ZonaTa: modul cheii salvate (din prefix), niciodată cheia. */
    keyMode?: "live" | "test" | null;
    vrexaEnv?: "test" | "production";
    endpointUrl: string | null;
    allowLiveRequests: boolean;
    /** Superadmin a activat explicit portalul pentru această agenție. */
    activated: boolean;
    lastSyncAt: string | null;
    lastSyncStatus: string | null;
    lastSyncError: string | null;
  };
  keys: {
    id: string;
    label: string;
    keyPrefix: string;
    scopes: string[];
    status: string;
    lastUsedAt: string | null;
    requestCount: number;
    createdAt: string;
  }[];
  listings: { published: number; failed: number; pending: number };
  eligibleProperties: number;
  feedUrl: string;
  /** Variantă CSV a feedului (aceeași selecție, altă serializare). */
  feedUrlCsv: string | null;
  /** Portalul primește ofertele doar prin feed, fără operații de scriere. */
  feedOnly: boolean;
  /** Doar la portalurile pe index: ultima citire reușită a indexului (`null` = niciodată). */
  indexLastReadAt?: string | null;
  /** Există adaptor pentru „Testează conexiunea” / „Verifică feedul”. */
  supportsConnectionTest: boolean;
  /** Portalul are previzualizare de feed. */
  supportsFeedPreview: boolean;
  /** Habitoo poate emite chei pentru acest portal (`assertPortalKeyAllowed`). */
  keysAllowed: boolean;
  /** Portal distribuit doar prin index (Properstar, ClickImob): fără chei/date pe agenție. */
  indexOnly: boolean;
  /** Portalul are câmpuri manuale de conexiune. */
  hasConnectionFields: boolean;
  /** Doar ClickImob: starea agenției în indexul ClickImob; altfel null. */
  indexStatus: string | null;
  /** Diagnoză reală a feedului pe care îl citește portalul. */
  feed: {
    ok: boolean;
    apiVersion: string | null;
    properties: number | null;
    agents: number | null;
    /** Oferte selectate pentru portal (doar la portalurile de tip feed). */
    selected: number | null;
    /** Oferte selectate dar excluse din feed pentru date incomplete. */
    excluded: number | null;
  };
  /**
   * Portalurile cu OAuth (Storia): starea autorizării contului agenției.
   * `null` la portalurile care nu folosesc OAuth. Niciun token, doar metadate.
   */
  oauth: {
    appConfigured: boolean;
    connected: boolean;
    expiresAt: string | null;
    expired: boolean;
    canRefresh: boolean;
    /** Tokenul nu mai poate fi reînnoit: agenția trebuie să se reconecteze. */
    reconnectRequired: boolean;
    connectedAt: string | null;
    refreshedAt: string | null;
  } | null;
};

export type PortalLogItem = {
  id: string;
  portal: string;
  operation: string;
  success: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  propertyId: string | null;
  createdAt: string;
};

export type PropertyPortalJournalItem = PortalLogItem & {
  requestId: string | null;
};

export type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin" | "is_org_admin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
    from: (table: "profiles") => {
      select: (cols: string) => {
        eq: (
          col: string,
          value: string,
        ) => {
          maybeSingle: () => PromiseLike<{ data: { organization_id: string | null } | null }>;
        };
      };
    };
  };
  userId: string;
};

/**
 * Conexiunile de portaluri (credențiale, chei, test, disconnect) rămân EXCLUSIV
 * ale platformei (Superadmin). Agențiile nu le văd și nu le pot modifica.
 */
async function requireSuperadmin(context: AuthContext): Promise<void> {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: integrările de portaluri se gestionează doar de Superadmin.");
  }
}

/** Verifică rolul de Superadmin și validează agenția-țintă primită explicit. */
async function requireSuperadminOrg(context: AuthContext, organizationId: string): Promise<string> {
  await requireSuperadmin(context);
  const admin = await loadAdmin();
  const { data: org } = await admin
    .from("organizations")
    .select("id")
    .eq("id", organizationId)
    .maybeSingle();
  if (!org) throw new Error("Agenția nu a fost găsită.");
  return org.id;
}

/**
 * Publicarea ofertelor pe portaluri (bifarea per proprietate) este fluxul
 * zilnic al agenției. Superadminul poate lucra pe orice agenție (panou de
 * suport); administratorul de agenție și AGENTUL lucrează doar pe agenția din
 * SESIUNE, niciodată pe una primită din input. Agentul este limitat la
 * ofertele unde este agentul responsabil (`agentOnly`).
 */
/** HomeZZ: link HomeZZ și Lajumate per tranzacție, doar prin `portalListingLink`. */
function homezzOfferLinks(value: unknown, state: string) {
  const out: { transaction: string | null; url: string; label: string | null }[] = [];
  const active = parseHomezzOffers(value).filter((o) => !o.deleted);
  const tx = (t: string | null) => (active.length > 1 ? (t === "rent" ? " închiriere" : " vânzare") : "");
  for (const o of active) {
    for (const [url, site] of [[o.url, "HomeZZ"], [o.ljm_url, "Lajumate"]] as const) {
      const href = portalListingLink({ portalId: "homezz", portalName: site, state, publicUrl: url }).href;
      if (href) out.push({ transaction: o.transaction, url: href, label: `${site}${tx(o.transaction)}` });
    }
  }
  return out;
}

export async function resolvePublishingOrg(
  context: AuthContext,
  requestedOrganizationId?: string,
): Promise<{ organizationId: string; superadmin: boolean; agentOnly: boolean }> {
  const { data: isSuper } = await context.supabase.rpc("is_superadmin");
  if (isSuper === true) {
    const admin = await loadAdmin();
    if (!requestedOrganizationId) throw new Error("Alege agenția.");
    const { data: org } = await admin
      .from("organizations")
      .select("id")
      .eq("id", requestedOrganizationId)
      .maybeSingle();
    if (!org) throw new Error("Agenția nu a fost găsită.");
    return { organizationId: org.id, superadmin: true, agentOnly: false };
  }

  const { data: isOrgAdmin } = await context.supabase.rpc("is_org_admin");
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  if (!profile?.organization_id) throw new Error("Contul nu este asociat unei agenții.");
  return {
    organizationId: profile.organization_id,
    superadmin: false,
    agentOnly: isOrgAdmin !== true,
  };
}

export const PORTAL_AGENT_NOT_RESPONSIBLE =
  "Acces refuzat: poți publica pe portaluri doar ofertele unde ești agentul responsabil.";

/**
 * Un agent poate opera pe portaluri numai ofertele lui. Administratorul
 * agenției și Superadminul trec neatinși.
 */
export async function assertPortalPropertyAccess(input: {
  organizationId: string;
  propertyId: string;
  agentOnly: boolean;
  userId: string;
}): Promise<void> {
  if (!input.agentOnly) return;
  const admin = await loadAdmin();
  const { data: property } = await admin
    .from("properties")
    .select("id, assigned_to")
    .eq("id", input.propertyId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (!property) throw new Error("Proprietatea nu a fost găsită.");
  if ((property as { assigned_to: string | null }).assigned_to !== input.userId) {
    throw new Error(PORTAL_AGENT_NOT_RESPONSIBLE);
  }
}

/** Portalurile activate explicit de Superadmin pentru agenție. */
export async function activatedPortalIds(organizationId: string): Promise<Set<string>> {
  const admin = await loadAdmin();
  const { data, error } = await admin
    .from("portal_connections")
    .select("portal, activated")
    .eq("organization_id", organizationId);
  // PB1: o citire eșuată nu înseamnă „niciun portal activat”.
  if (error) throw new Error("Portalurile activate ale agenției nu au putut fi citite.");
  return new Set((data ?? []).filter((row) => row.activated === true).map((row) => row.portal));
}

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Prefixul portalului apare o singură dată, oricâte straturi l-au adăugat. */
export function withPortalPrefixOnce(names: string[], message: string): string {
  const unique = [...new Set(names.filter(Boolean))];
  let rest = message.trim();
  let found: string | null = null;
  for (let guard = 0; guard < 5; guard += 1) {
    const hit = unique.find((n) => rest.startsWith(`${n}:`));
    if (!hit) break;
    found ??= hit;
    rest = rest.slice(hit.length + 1).trim();
  }
  const dashed = unique.find((n) => rest.startsWith(`${n} –`));
  if (dashed) return rest;
  return `${found ?? unique[0]}: ${rest}`;
}

export async function logOperation(input: {
  organizationId: string;
  portal: string;
  operation: string;
  success: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
  propertyId?: string | null;
  actorId?: string | null;
  /** Statusul HTTP real al portalului, când operațiunea a ajuns la el. */
  httpStatus?: number | null;
  /** Corpul brut al răspunsului portalului (sanitizat de secrete). */
  portalResponse?: unknown;
  /** Referința anunțului la portal, când există. */
  externalId?: string | null;
  /** Durata operației (ms), inclusiv așteptarea răspunsului portalului. */
  durationMs?: number | null;
}) {
  const admin = await loadAdmin();
  const { portalResponseLog } = await import("@/lib/portals/errors");
  const response = portalResponseLog({
    status: input.httpStatus ?? null,
    body: input.portalResponse ?? null,
  });
  await admin.from("portal_operation_logs").insert({
    organization_id: input.organizationId,
    ...(input.httpStatus === null || input.httpStatus === undefined
      ? {}
      : { http_status: input.httpStatus }),
    ...(response ? { portal_response: response as never } : {}),
    ...(input.externalId ? { external_id: input.externalId } : {}),
    ...(typeof input.durationMs === "number" && Number.isFinite(input.durationMs)
      ? { duration_ms: Math.max(0, Math.round(input.durationMs)) }
      : {}),
    portal: input.portal,
    operation: input.operation,
    success: input.success,
    error_code: input.errorCode ?? null,
    // Doar mesaje pregătite pentru utilizator; niciun secret, niciun payload brut.
    error_message: input.errorMessage ?? null,
    property_id: input.propertyId ?? null,
    actor_id: input.actorId ?? null,
  });
}

export type PortalListingDiagnosticsView = {
  feedVisible: boolean;
  externalId: string | null;
  offerUrl: string | null;
  agentName: string | null;
  images: { total: number; resolvable: number; broken: number; primary: boolean };
  notes: string[];
  /** Portalul a spus efectiv în ce stare este anunțul. */
  stateKnown: boolean;
  portalState: string | null;
  urlConfirmed: boolean;
  /** Anunțul e online, dar pagina publică nu funcționează (cont fără abonament). */
  offerUrlSuppressed: boolean;
  /** Abonamentul contului portalului, când portalul o spune. */
  subscriptionActive: boolean | null;
};

/**
 * Diagnoza costă un request către portal la fiecare încărcare de pagină. O
 * păstrăm scurt în memoria procesului: destul ca reîncărcările rapide să nu
 * mai lovească portalul, prea puțin ca să ascundă o schimbare reală.
 */
export const PORTAL_DIAGNOSTICS_TTL_MS = 60_000;
const diagnosticsCache = new Map<
  string,
  { at: number; value: PortalListingDiagnosticsView | null }
>();

export function clearPortalDiagnosticsCache() {
  diagnosticsCache.clear();
}

export async function cachedListingDiagnostics(input: {
  organizationId: string;
  portal: { id: string };
  propertyId: string;
  externalId: string | null;
  run: () => Promise<PortalListingDiagnosticsView | null>;
  now?: number;
}): Promise<PortalListingDiagnosticsView | null> {
  const now = input.now ?? Date.now();
  const key = [
    input.organizationId,
    input.portal.id,
    input.propertyId,
    input.externalId ?? "",
  ].join("|");
  const hit = diagnosticsCache.get(key);
  if (hit && now - hit.at < PORTAL_DIAGNOSTICS_TTL_MS) return hit.value;
  const value = await input.run();
  diagnosticsCache.set(key, { at: now, value });
  return value;
}

/**
 * Persistă ce a aflat diagnoza: linkul confirmat de portal se salvează, iar
 * cel salvat se șterge DOAR când portalul raportează explicit o stare
 * non-`online`.
 */
export async function syncListingPublicUrl(input: {
  organizationId: string;
  portalId: string;
  propertyId: string;
  stored: string | null;
  resolved: string | null;
  portalSaysOffline: boolean;
  admin?: { from: (table: "portal_listings") => never };
}): Promise<"saved" | "cleared" | "unchanged"> {
  const next = input.resolved;
  if (next === input.stored) return "unchanged";
  if (next === null && !input.portalSaysOffline) return "unchanged";
  const db = (input.admin ?? (await loadAdmin())) as Awaited<ReturnType<typeof loadAdmin>>;
  await db
    .from("portal_listings")
    .update({ public_url: next } as never)
    .eq("organization_id", input.organizationId)
    .eq("portal", input.portalId)
    .eq("property_id", input.propertyId);
  return next === null ? "cleared" : "saved";
}

/** URL-ul feedului pe care îl citește portalul (specific unde portalul cere altul). */
async function feedUrlForOrg(portalId?: string): Promise<string> {
  const { CRM_URL } = await import("@/lib/host");
  if (portalId === "imove") return `${CRM_URL}/api/public/portal/v1/imove/feed`;
  return `${CRM_URL}/api/public/portal/v1/properties`;
}

export function isIndexOnlyPortal(p: Pick<PortalDefinition, "authentication" | "capabilities">) {
  return (
    p.authentication.length > 0 &&
    p.authentication.every((a) => a === "none") &&
    p.capabilities.includes("feed_pull")
  );
}

/** Starea agenției în indexul ClickImob, calculată cu funcția indexului. */
async function clickimobIndexStatusFor(
  admin: Awaited<ReturnType<typeof loadAdmin>>,
  organizationId: string,
  activated: boolean,
  portal: "clickimob" | "imobiliareplus" = "clickimob",
): Promise<string> {
  const [{ listPortalIndexedAgencies }, { clickimobIndexStatusLabel }, ps, mapper] =
    await Promise.all([
      import("@/lib/portals/clickimob/index-feed.server"),
      import("@/lib/portals/clickimob/index-feed"),
      import("@/lib/portals/properstar/index-feed"),
      import("@/lib/portals/properstar/mapper"),
    ]);
  const officeId = mapper.properstarEntityId("hb", organizationId);
  const [agencies, org, selected] = await Promise.all([
    listPortalIndexedAgencies(new Date(), portal),
    admin.from("organizations").select("status, archived_at").eq("id", organizationId).maybeSingle(),
    admin
      .from("portal_publications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("portal_key", portal)
      .eq("enabled", true),
  ]);
  const entry = agencies.find((a) => a.id === officeId) ?? null;
  return clickimobIndexStatusLabel({
    entry: entry ? { status: entry.status, inactive_since: entry.inactive_since } : null,
    orgOpen: org.data ? ps.isOrganizationOpen(org.data as never) : false,
    activated,
    selected: selected.count ?? 0,
    graceDays: ps.PROPERSTAR_INDEX_GRACE_DAYS,
  }, portal === "imobiliareplus" ? "Imobiliare+" : "ClickImob");
}

/** Context complet pentru adaptor, cu credențialul decriptat. */
export async function buildContext(organizationId: string, definition: PortalDefinition) {
  const admin = await loadAdmin();
  const { decryptPortalCredential } = await import("@/lib/portals/crypto.server");
  const { data: row } = await admin
    .from("portal_connections")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("portal", definition.id)
    .maybeSingle();

  const storedSettings = (row?.settings ?? {}) as Record<string, unknown>;
  const settings =
    definition.id === "lacheie" ? normalizeLaCheiePortalSettings(storedSettings) : storedSettings;
  return {
    row,
    ctx: {
      organizationId,
      definition,
      direction: (row?.direction ?? definition.directions[0] ?? "habitoo_to_portal") as never,
      authenticationMode: (row?.authentication_mode ??
        definition.authentication[0] ??
        "none") as never,
      externalAccountId: row?.external_account_id ?? null,
      portalCredential: row ? decryptPortalCredential(row.portal_credentials_encrypted) : null,
      settings,
      allowLiveRequests: settings["allow_live"] === true,
    },
  };
}

/** Hub-ul de portaluri al unei agenții, după autorizare (Superadmin): pagina de pe site și aplicația de telefon (SA2). */
export async function portalHubForOrg(organizationId: string): Promise<PortalHubItem[]> {
    const admin = await loadAdmin();
    const genericFeedUrl = await feedUrlForOrg();
    const imoveFeedUrl = await feedUrlForOrg("imove");
    // iMove citește feedul printr-un sync generic de URL, fără headere: cheia
    // salvată pentru portal se adaugă direct în URL-ul afișat/copiat.
    const imoveFeedKey = await (async () => {
      const { data: row } = await admin
        .from("portal_connections")
        .select("portal_credentials_encrypted")
        .eq("organization_id", organizationId)
        .eq("portal", "imove")
        .maybeSingle();
      if (!row?.portal_credentials_encrypted) return null;
      try {
        const { decryptPortalCredential } = await import("@/lib/portals/crypto.server");
        return decryptPortalCredential(row.portal_credentials_encrypted);
      } catch {
        return null;
      }
    })();
    const withImoveKey = (url: string) =>
      imoveFeedKey ? `${url}?api_key=${encodeURIComponent(imoveFeedKey)}` : url;
    // Feedul iMove are schemă proprie, deci și numărătoare proprie de oferte.
    const { buildImoveFeed } = await import("@/lib/portals/imove/feed.server");
    const imoveFeed = await buildImoveFeed({
      organizationId,
      requestUrl: imoveFeedUrl,
      perPage: 500,
    });

    const { inspectFeedAgents, inspectFeedProperties } =
      await import("@/lib/portals/feed-inspect.server");
    const { loadIndexFeedPickups } = await import("@/lib/portals/feed-pickup.server");
    const feedPickups = await loadIndexFeedPickups(admin as never, PORTALS);
    const [connections, keys, listings, eligible, feedProperties, feedAgents] = await Promise.all([
      admin.from("portal_connections").select("*").eq("organization_id", organizationId),
      admin
        .from("portal_api_keys")
        .select(
          "id, portal, label, key_prefix, scopes, status, last_used_at, request_count, created_at",
        )
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false }),
      // PB1: numărătorile pe portal citesc toate rândurile agenției, nu primele 1.000.
      (await import("@/lib/portals/paginated-read.server")).readPortalRows(() => admin.from("portal_listings").select("portal, status").eq("organization_id", organizationId)),
      admin
        .from("properties")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("publish_status", "published")
        .is("deleted_at", null)
        .in("status", ["active", "reserved", "negotiation"]),
      inspectFeedProperties(organizationId),
      inspectFeedAgents(organizationId),
    ]);

    // Storia: starea autorizării OAuth a agenției (metadate, fără tokenuri).
    const { readStoriaOAuthMeta, storiaAppConfigured, loadStoriaTokens } =
      await import("@/lib/portals/storia/oauth.server");
    const storiaTokens = await loadStoriaTokens(organizationId);
    const storiaAppReady = storiaAppConfigured();
    const { olxAppConfigured } = await import("@/lib/portals/olx/oauth.server");
    const olxAppReady = olxAppConfigured();
    const { getPortalAdapter } = await import("@/lib/portals/adapters/index.server");
    const hasPortalAdapter = (id: string) => Boolean(getPortalAdapter(id));
    const clickimobIndexStatus = await clickimobIndexStatusFor(
      admin,
      organizationId,
      (connections.data ?? []).find((c) => c.portal === "clickimob")?.activated === true,
    );
    const imobiliareplusIndexStatus = await clickimobIndexStatusFor(
      admin,
      organizationId,
      (connections.data ?? []).find((c) => c.portal === "imobiliareplus")?.activated === true,
      "imobiliareplus",
    );
    const keysAllowed = (p: PortalDefinition) => {
      try {
        assertPortalKeyAllowed(p);
        return true;
      } catch {
        return false;
      }
    };

    return configurablePortals().map((portal) => {
      const serverMissingMessage = portal.id === "ofera" && !oferaConfigured(process.env)
        ? OFERA_MISSING_MESSAGE
        : portal.id === "zup" && !zupConfigured(process.env) ? ZUP_MISSING_MESSAGE
        : homedirectKeyMissing(portal.id) ? HOMEDIRECT_KEY_MISSING_MESSAGE
        : portal.id === "vumsi" && !process.env["VUMSI_API_KEY"]?.trim() ? "Cheia Vumsi lipsește de pe server" : null;
      const row = (connections.data ?? []).find((c) => c.portal === portal.id) ?? null;
      const storedSettings = (row?.settings ?? {}) as Record<string, unknown>;
      const settings =
        portal.id === "lacheie" ? normalizeLaCheiePortalSettings(storedSettings) : storedSettings;
      const storedLastError = currentPartnerKeyError(portal.id, row?.last_sync_error ?? null);
      const lastError =
        portal.id === "lacheie" && isLegacyLaCheieTestEnvironmentError(storedLastError)
          ? null
          : storedLastError;
      const portalKeys = (keys.data ?? []).filter((k) => k.portal === portal.id);
      const portalListings = (listings.data ?? []).filter((l) => l.portal === portal.id);
      const oauthMeta = portal.authentication.includes("oauth")
        ? readStoriaOAuthMeta(settings)
        : null;
      const oauthExpiresAt = oauthMeta?.expires_at ?? (portal.id === "zup" ? null : storiaTokens?.expires_at) ?? null;

      return {
        portal,
        connection: {
          exists: Boolean(row),
          status: derivePortalConnectionStatus({
            definition: portal,
            activated: row?.activated === true,
            externalAccountId: row?.external_account_id ?? null,
            hasPortalCredential: Boolean(row?.portal_credentials_encrypted),
            lastError,
            lastSyncStatus: lastError ? (row?.last_sync_status ?? null) : null,
            hasOAuthTokens: Boolean(row?.portal_credentials_encrypted),
            serverKeyMissing: Boolean(serverMissingMessage),
          }),

          direction: row?.direction ?? portal.directions[0] ?? "habitoo_to_portal",
          authenticationMode: row?.authentication_mode ?? portal.authentication[0] ?? "none",
          externalAccountId: row?.external_account_id ?? null,
          hasPortalCredential: Boolean(row?.portal_credentials_encrypted),
          hasWebhookSecret: typeof settings["webhook_secret_encrypted"] === "string",
          ...(portal.id === "vrexa" ? { vrexaEnv: row ? vrexaConnectionEnv(settings, process.env) : "production" as const } : {}),
          keyMode:
            settings["key_mode"] === "live" || settings["key_mode"] === "test"
              ? (settings["key_mode"] as "live" | "test")
              : null,
          endpointUrl:
            typeof settings["endpoint_url"] === "string"
              ? String(settings["endpoint_url"])
              : portal.id === "ofera" && oferaProviderId(settings["id_furnizor"]) !== null
                ? String(settings["id_furnizor"])
              : portal.id === "imopedia" && typeof settings["agency_id"] === "number"
                ? String(settings["agency_id"])
                : null,
          allowLiveRequests: settings["allow_live"] === true,
          activated: row?.activated === true,
          lastSyncAt: row?.last_sync_at ?? null,
          lastSyncStatus: row?.last_sync_status ?? null,
          lastSyncError: serverMissingMessage ?? lastError,
        },
        keys: portalKeys.map((k) => ({
          id: k.id,
          label: k.label,
          keyPrefix: k.key_prefix,
          scopes: k.scopes ?? [],
          status: k.status,
          lastUsedAt: k.last_used_at,
          requestCount: Number(k.request_count ?? 0),
          createdAt: k.created_at,
        })),
        listings: {
          published: portalListings.filter(
            (l) => l.status === "published" || l.status === "updated",
          ).length,
          failed: portalListings.filter((l) => l.status === "error").length,
          pending: portalListings.filter((l) => l.status === "pending").length,
        },
        eligibleProperties: eligible.count ?? 0,
        feedUrl: portal.id === "imove" ? withImoveKey(`${imoveFeedUrl}.json`) : genericFeedUrl,
        feedUrlCsv: portal.id === "imove" ? withImoveKey(`${imoveFeedUrl}.csv`) : null,
        // Portal care primește datele DOAR prin feed (fără operații de scriere).
        feedOnly:
          portal.capabilities.includes("feed_pull") &&
          !portal.capabilities.includes("publish_listing"),
        ...(isIndexFeedPortal(portal) && Object.prototype.hasOwnProperty.call(feedPickups, portal.id)
          ? { indexLastReadAt: feedPickups[portal.id] ?? null }
          : {}),
        // Aceleași condiții ca în testPortalConnection / previewPortalFeed.
        supportsConnectionTest:
          hasPortalAdapter(portal.id) && portal.capabilities.includes("test_connection"),
        supportsFeedPreview: portal.id === "imove",
        keysAllowed: keysAllowed(portal),
        hasConnectionFields: portal.configuration_schema.fields.length > 0,
        indexOnly: isIndexOnlyPortal(portal),
        indexStatus: portal.id === "clickimob" ? clickimobIndexStatus : portal.id === "imobiliareplus" ? imobiliareplusIndexStatus : null,
        feed:
          portal.id === "imove"
            ? {
                ok: true,
                apiVersion: "habitoo-imove-feed/1.0",
                properties: imoveFeed.listings.length,
                agents: null,
                selected: imoveFeed.selected,
                excluded: imoveFeed.excluded.length,
              }
            : {
                ok: feedProperties.status === 200 && feedAgents.status === 200,
                apiVersion: feedProperties.apiVersion,
                properties: feedProperties.total,
                agents: feedAgents.total,
                selected: null,
                excluded: null,
              },
        oauth: portal.authentication.includes("oauth") && portal.id !== "housera"
          ? {
              appConfigured: portal.id === "zup" ? zupConfigured(process.env) : portal.id === "olx_direct" ? olxAppReady : storiaAppReady,
              connected: Boolean(row?.portal_credentials_encrypted),
              expiresAt: oauthExpiresAt,
              expired: oauthExpiresAt ? new Date(oauthExpiresAt).getTime() <= Date.now() : false,
              canRefresh: oauthMeta?.has_refresh_token ?? (portal.id !== "zup" && Boolean(storiaTokens?.refresh_token)),
              reconnectRequired:
                ((row?.settings ?? {}) as Record<string, unknown>)["reconnect_required"] === true,
              connectedAt: oauthMeta?.connected_at ?? null,
              refreshedAt: oauthMeta?.refreshed_at ?? null,
            }
          : null,
      };
    });
}

export const getPortalHub = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<PortalHubItem[]> => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return portalHubForOrg(organizationId);
  });

const saveSchema = z.object({
  organizationId: z.string().uuid(),
  portalId: z.string().min(1).max(40),
  externalAccountId: z.string().trim().max(200).optional(),
  credential: z.string().trim().min(1).max(500).optional(),
  endpointUrl: z.string().trim().max(300).optional(),
  webhookSecret: z.string().trim().min(8).max(500).optional(),
  vrexaEnv: z.enum(["test", "production"]).optional(),
});

/**
 * Superadmin decide explicit dacă portalul este ACTIVAT pentru agenție.
 * Un singur comutator: activarea pornește și trimiterile reale către portal
 * (`settings.allow_live`), iar dezactivarea le oprește. Nu există stare în care
 * portalul este activat dar nu trimite.
 */
export async function applyPortalActivationForOrg(input: {
  organizationId: string;
  portalId: string;
  activated: boolean;
  actorId: string;
  /** Proveniența activării, pentru audit (ex. self_service). */
  source?: string;
}) {
  const { organizationId, activated, actorId } = input;
  const definition = getPortalDefinition(input.portalId);
  if (!definition) throw new Error("Portal necunoscut.");

  const admin = await loadAdmin();
  // IP4: agenția demonstrativă nu activează portaluri sau feeduri; dezactivarea rămâne posibilă.
  if (activated) {
    const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
    await assertReviewDemoAllows(organizationId, "activation", admin);
  }
  // PI2: un portal cu confirmare se activează numai cu o cerere aprobată a agenției; agenția nu îl pornește singură.
  const confirmationMode = definition.activation === "portal_confirmation";
  if (activated && confirmationMode) {
    const { CONFIRMATION_NEEDS_APPROVAL, CONFIRMATION_NO_REQUEST } = await import("@/lib/portals/portal-confirmation");
    if (input.source === "agency" || input.source === "self_service") throw new Error(CONFIRMATION_NEEDS_APPROVAL);
    const { data: approved, error: approvedError } = await admin
      .from("portal_activation_requests")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .eq("status", "approved")
      .limit(1)
      .maybeSingle();
    if (approvedError) throw new Error(approvedError.message);
    if (!approved) throw new Error(CONFIRMATION_NO_REQUEST);
  }
  const { data: existing } = await admin
    .from("portal_connections")
    .select("settings")
    .eq("organization_id", organizationId)
    .eq("portal", definition.id)
    .maybeSingle();
  const settings: Record<string, unknown> = {
    ...((existing?.settings ?? {}) as Record<string, unknown>),
    ...(!existing && definition.id === "vrexa" ? { vrexa_env: "production" } : {}),
    allow_live: activated,
  };
  // RG2: orice activare sau dezactivare încheie așteptarea „dezactivează după retrageri”.
  delete settings[(await import("@/lib/portals/deactivated-withdraw")).DEACTIVATE_AFTER_WITHDRAW_KEY];
  // Portalurile fără credențiale (ex. Properstar) sunt gata de folosit imediat
  // ce sunt activate; nu există un pas separat de configurare.
  const credentialless =
    definition.authentication.length > 0 && definition.authentication.every((a) => a === "none");
  const { partnerKeyConnectionStatus } = await import("@/lib/portals/partner-key-status");
  const partner = partnerKeyConnectionStatus(definition.id, activated);
  const { error } = await admin.from("portal_connections").upsert(
    {
      organization_id: organizationId,
      portal: definition.id,
      activated,
      settings: settings as never,
      ...(credentialless ? { status: activated ? "ready" : "not_configured" } : {}),
      ...(partner ? { status: partner.status, last_sync_error: partner.error } : {}),
      updated_by: actorId,
      created_by: actorId,
    } as never,
    { onConflict: "organization_id,portal" },
  );
  if (error) throw new Error(error.message);

  await admin.from("audit_logs").insert({
    organization_id: organizationId,
    actor_id: actorId,
    action: activated ? "portal.activated_for_org" : "portal.deactivated_for_org",
    entity: "portal_connections",
    new_values: { portal: definition.id, activated, allow_live: activated, source: input.source ?? "superadmin" },
    created_by: actorId,
  } as never);

  // Activarea directă rezolvă automat o cerere în așteptare a agenției,
  // ca să nu rămână orfană în lista Superadminului.
  if (activated) {
    const { data: pending } = await admin
      .from("portal_activation_requests")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .eq("status", "pending")
      .maybeSingle();
    if (pending) {
      await admin
        .from("portal_activation_requests")
        .update({
          status: "approved",
          resolved_by: actorId,
          resolved_at: new Date().toISOString(),
          ...(input.source === "self_service" ? { note: "activare automată" } : {}),
        } as never)
        .eq("id", pending.id);
      await admin.from("audit_logs").insert({
        organization_id: organizationId,
        actor_id: actorId,
        action: "portal.activation_request_approved",
        entity: "portal_activation_requests",
        entity_id: pending.id,
        old_values: { status: "pending" },
        new_values: { status: "approved", portal: definition.id, via: input.source ?? "portal_activation" },
        created_by: actorId,
      } as never);
    }
    // Imospot: orice aprobare (inclusiv din /superadmin/portals) trece prin același mecanism de trimitere.
    const { isKeyRequestPortal } = await import("@/lib/portals/imospot-key-request");
    if (isKeyRequestPortal(definition.id)) {
      const { retryPendingKeyRequests } = await import("@/lib/portals/imospot-key-request.server");
      await retryPendingKeyRequests(organizationId, actorId, definition.id);
    }
  }

  // PI2: la dezactivare cererea se închide și bifele se scot, ca o aprobare viitoare să nu trimită nimic singură.
  // Retragerea de la portal o fac evenimentele Partner API, pornite de schimbarea conexiunii.
  if (!activated && confirmationMode) {
    const closed = await admin
      .from("portal_activation_requests")
      .update({ status: "cancelled", resolved_by: actorId, resolved_at: new Date().toISOString() } as never)
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .in("status", ["approved", "pending"]);
    if (closed.error) throw new Error(closed.error.message);
    const unticked = await admin
      .from("portal_publications")
      .update({ enabled: false, updated_by: actorId } as never)
      .eq("organization_id", organizationId)
      .eq("portal_key", definition.id)
      .eq("enabled", true);
    if (unticked.error) throw new Error(unticked.error.message);
  }

  await logOperation({
    organizationId,
    portal: definition.id,
    operation: activated ? "activate_org" : "deactivate_org",
    success: true,
    actorId,
  });

  return { ok: true as const, activated };
}

export const setPortalActivation = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid(),
        portalId: z.string().min(1).max(40),
        activated: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return applyPortalActivationForOrg({
      organizationId,
      portalId: data.portalId,
      activated: data.activated,
      actorId: context.userId,
    });
  });

export const savePortalConnection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => saveSchema.parse(input))
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return savePortalConnectionCore({ organizationId, actorId: context.userId, data });
  });

/** Salvarea conexiunii, după autorizare (Superadmin sau adminul agenției din sesiune). */
export async function savePortalConnectionCore(input: {
  organizationId: string;
  actorId: string;
  data: Omit<z.infer<typeof saveSchema>, "organizationId">;
}) {
    const { organizationId, data } = input;
    const context = { userId: input.actorId };
    const definition = getPortalDefinition(data.portalId);
    if (!definition) throw new Error("Portal necunoscut.");
    if (definition.status !== "available")
      throw new Error("Integrarea cu acest portal nu este încă disponibilă.");
    // Formatele declarate de portal (ex. email) se verifică și server-side.
    const formatError = validatePortalConfigValues(definition.id, {
      ...(data.externalAccountId !== undefined
        ? { externalAccountId: data.externalAccountId }
        : {}),
      ...(data.credential !== undefined ? { credential: data.credential } : {}),
      ...(data.endpointUrl !== undefined ? { endpointUrl: data.endpointUrl } : {}),
    });
    if (formatError) throw new Error(formatError);

    const admin = await loadAdmin();
    const { encryptPortalCredential } = await import("@/lib/portals/crypto.server");
    const { row, ctx: savedContext } = await buildContext(organizationId, definition);
    let settings = { ...((row?.settings ?? {}) as Record<string, unknown>) };
    if (data.endpointUrl !== undefined && definition.id === "ofera") {
      const providerId = oferaProviderId(data.endpointUrl);
      if (providerId !== null) settings["id_furnizor"] = providerId;
      else delete settings["id_furnizor"];
    } else if (data.endpointUrl !== undefined && definition.id === "imopedia") {
      // Imopedia: câmpul „settings” este ID-ul numeric al agenției (AGENTIA).
      const { parseImopediaAgencyId } = await import("@/lib/portals/imopedia/config");
      const agencyId = parseImopediaAgencyId(data.endpointUrl);
      if (agencyId !== null) settings["agency_id"] = agencyId;
      else delete settings["agency_id"];
    } else if (data.endpointUrl !== undefined) {
      if (data.endpointUrl) settings["endpoint_url"] = data.endpointUrl;
      else delete settings["endpoint_url"];
    }
    if (data.webhookSecret) {
      if (!definition.configuration_schema.fields.some((f) => f.target === "webhook_secret"))
        throw new Error("Portalul nu folosește secret de webhook.");
      settings["webhook_secret_encrypted"] = encryptPortalCredential(data.webhookSecret);
    }
    if (definition.id === "vrexa") {
      const { vrexaSettingsForSave } = await import("@/lib/portals/vrexa/config");
      settings = vrexaSettingsForSave(settings, row ? data.vrexaEnv ?? vrexaConnectionEnv(settings, process.env) : "production", process.env);
    }
    // Trimiterile reale nu au comutator separat: urmează mereu activarea.
    settings["allow_live"] = row?.activated === true;

    const patch: Record<string, unknown> = {
      organization_id: organizationId,
      portal: definition.id,
      direction: row?.direction ?? definition.directions[0] ?? "habitoo_to_portal",
      authentication_mode: row?.authentication_mode ?? definition.authentication[0] ?? "none",
      settings,
      updated_by: context.userId,
    };
    if (data.externalAccountId !== undefined) {
      patch["external_account_id"] = data.externalAccountId || null;
    }
    if (data.credential) {
      if (definition.id === "ofera") throw new Error("Credențialele Ofera se configurează doar în secretele serverului.");
      // Preserve MVA ciphertext when the same key is re-entered; only a real key change rotates the lead token.
      if (definition.id !== "mvaimobiliare" || data.credential.trim() !== savedContext.portalCredential?.trim()) {
        patch["portal_credentials_encrypted"] = encryptPortalCredential(data.credential);
      }
      if (definition.id === "zonata") {
        // Doar modul (din prefixul public), nu cheia: afișat lângă cheie în SuperAdmin.
        const { zonataKeyMode } = await import("@/lib/portals/zonata/key");
        settings["key_mode"] = zonataKeyMode(data.credential);
      }
    }
    // Orice modificare de configurare invalidează un test reușit anterior.
    patch["status"] = "ready";
    patch["last_sync_error"] = null;

    if (row) {
      const { error } = await admin
        .from("portal_connections")
        .update(patch as never)
        .eq("id", row.id);
      if (error) throw new Error("Configurarea nu a putut fi salvată.");
    } else {
      const { error } = await admin
        .from("portal_connections")
        .insert({ ...patch, created_by: context.userId } as never);
      if (error) throw new Error("Configurarea nu a putut fi salvată.");
    }

    // VDI.ro: cronul de lead-uri (reluări + tragerea de rezervă) rulează cât există o cheie.
    if (definition.id === "vdi" && data.credential) {
      await admin.rpc("vdi_leads_arm").then(() => undefined, () => undefined);
    }

    await logOperation({
      organizationId,
      portal: definition.id,
      operation: "save_connection",
      success: true,
      actorId: context.userId,
    });
    return { ok: true as const };
}

/** Deconectarea unui portal pentru o agenție, după autorizare (Superadmin). */
export async function disconnectPortalCore(input: { organizationId: string; actorId: string; portalId: string }) {
    const { organizationId } = input;
    const data = { portalId: input.portalId };
    const context = { userId: input.actorId };
    const admin = await loadAdmin();

    await admin
      .from("portal_connections")
      .update({
        status: "disconnected",
        portal_credentials_encrypted: null,
        external_account_id: null,
        last_sync_error: null,
        updated_by: context.userId,
      })
      .eq("organization_id", organizationId)
      .eq("portal", data.portalId);

    await admin
      .from("portal_api_keys")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_by: context.userId,
      })
      .eq("organization_id", organizationId)
      .eq("portal", data.portalId)
      .eq("status", "active");

    await logOperation({
      organizationId,
      portal: data.portalId,
      operation: "disconnect",
      success: true,
      actorId: context.userId,
    });
    return { ok: true as const };
}

export const disconnectPortal = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid(), portalId: z.string().min(1).max(40) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return disconnectPortalCore({ organizationId, actorId: context.userId, portalId: data.portalId });
  });

export const testPortalConnection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid(), portalId: z.string().min(1).max(40) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return testPortalConnectionCore({ organizationId, actorId: context.userId, portalId: data.portalId });
  });

/** Testul de conexiune prin adaptor, după autorizare. */
export async function testPortalConnectionCore(input: { organizationId: string; actorId: string; portalId: string }) {
    const { organizationId } = input;
    const data = { portalId: input.portalId };
    const context = { userId: input.actorId };
    const definition = getPortalDefinition(data.portalId);
    if (!definition) throw new Error("Portal necunoscut.");

    const { portalRateLimited } = await import("@/lib/portals/rate-limit.server");
    if (portalRateLimited("test", `${organizationId}|${data.portalId}`)) {
      return { ok: false as const, code: "RATE_LIMIT", message: PORTAL_ERROR_MESSAGE.RATE_LIMIT };
    }

    if (definition.id === "olx_direct") {
      const { testOlxConnection } = await import("@/lib/portals/olx/oauth.server");
      const adminDb = await loadAdmin();
      const olxStartedAt = Date.now();
      try {
        const account = await testOlxConnection(organizationId);
        await adminDb.from("portal_connections").update({ status: "connected", last_sync_status: "ok", last_sync_error: null, last_sync_at: new Date().toISOString() }).eq("organization_id", organizationId).eq("portal", "olx_direct");
        await logOperation({ organizationId, portal: "olx_direct", operation: "test_connection", success: true, actorId: context.userId, durationMs: Date.now() - olxStartedAt });
        return { ok: true as const, live: true, detail: null, feed: null, olxAccount: account };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Testul conexiunii OLX a eșuat.";
        await logOperation({ organizationId, portal: "olx_direct", operation: "test_connection", success: false, errorCode: "AUTH_ERROR", errorMessage: message, actorId: context.userId, durationMs: Date.now() - olxStartedAt });
        return { ok: false as const, code: "AUTH_ERROR", message };
      }
    }

    const { getPortalAdapter } = await import("@/lib/portals/adapters/index.server");
    const adapter = getPortalAdapter(definition.id);
    if (!adapter) {
      return {
        ok: false as const,
        code: "NOT_SUPPORTED",
        message: PORTAL_ERROR_MESSAGE.NOT_SUPPORTED,
      };
    }

    const { row, ctx } = await buildContext(organizationId, definition);
    const testStartedAt = Date.now();
    const result = await adapter.testConnection(ctx);
    const testDurationMs = Date.now() - testStartedAt;
    const admin = await loadAdmin();
    if (row) {
      await admin
        .from("portal_connections")
        .update({
          status: result.ok ? (definition.id === "vumsi" || definition.id === "homedirect" ? "ready" : "connected") : "error",
          last_sync_status: result.ok ? "ok" : "error",
          last_sync_error: result.ok ? null : result.message,
          last_sync_at: new Date().toISOString(),
        })
        .eq("id", row.id);
    }

    await logOperation({
      organizationId,
      portal: definition.id,
      operation: "test_connection",
      success: result.ok,
      errorCode: result.ok ? null : definition.id === "vrexa" && result.detail ? result.detail : result.code,
      errorMessage: result.ok ? null : result.message,
      ...(result.ok ? {} : { httpStatus: result.httpStatus ?? null }),
      ...(result.ok
        ? result.data.portalResponse !== undefined
          ? { portalResponse: result.data.portalResponse }
          : {}
        : { portalResponse: result.portalResponse ?? null }),
      actorId: context.userId,
      durationMs: testDurationMs,
    });

    if (definition.id === "mvaimobiliare" && result.ok && result.data.live && ctx.portalCredential && row?.portal_credentials_encrypted) {
      const { startMvaInitialSync } = await import("@/lib/portals/mvaimobiliare/sync.server");
      await startMvaInitialSync(admin, { organizationId, actorId: context.userId, credential: ctx.portalCredential, encrypted: row.portal_credentials_encrypted });
    }

    return result.ok
      ? {
          ok: true as const,
          live: result.data.live,
          detail: result.data.detail,
          feed: result.data.feed ?? null,
        }
      : { ok: false as const, code: result.code, message: result.message };
}

export const issuePortalApiKey = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid(),
        portalId: z.string().min(1).max(40),
        label: z.string().trim().min(2).max(80),
        scopes: z
          .array(z.enum(["feed:read", "agents:read", "leads:write"]))
          .min(1)
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return issuePortalApiKeyCore({ organizationId, actorId: context.userId, portalId: data.portalId, label: data.label, ...(data.scopes ? { scopes: data.scopes } : {}) });
  });

/** Emiterea unei chei Habitoo, după autorizare. Cheia în clar se întoarce o singură dată. */
export async function issuePortalApiKeyCore(input: {
  organizationId: string;
  actorId: string;
  portalId: string;
  label: string;
  scopes?: ("feed:read" | "agents:read" | "leads:write")[];
}) {
    const { organizationId } = input;
    const data = { label: input.label, scopes: input.scopes };
    const context = { userId: input.actorId };
    const definition = getPortalDefinition(input.portalId);
    if (!definition) throw new Error("Portal necunoscut.");
    assertPortalKeyAllowed(definition);
    // Habitoo emite chei DOAR pentru portalurile care declară acest model.
    // Ex. iMove emite propria cheie API, pe care utilizatorul o salvează la noi.
    if (!definition.authentication.includes("habitoo_api_key")) {
      throw new Error(
        `${definition.display_name} folosește o cheie API emisă de portal. Salvează cheia primită de la ei în configurarea integrării.`,
      );
    }

    const { portalRateLimited } = await import("@/lib/portals/rate-limit.server");
    if (portalRateLimited("key", organizationId)) {
      throw new Error(PORTAL_ERROR_MESSAGE.RATE_LIMIT);
    }

    const { generatePortalKey } = await import("@/lib/portals/keys.server");
    const generated = generatePortalKey(definition.id);
    const admin = await loadAdmin();
    const { error } = await admin.from("portal_api_keys").insert({
      organization_id: organizationId,
      portal: definition.id,
      label: data.label,
      key_prefix: generated.prefix,
      key_hash: generated.hash,
      scopes: data.scopes ?? ["feed:read", "agents:read"],
      created_by: context.userId,
    });
    if (error) throw new Error("Cheia nu a putut fi creată.");

    await logOperation({
      organizationId,
      portal: definition.id,
      operation: "issue_api_key",
      success: true,
      actorId: context.userId,
    });

    // Singura dată când cheia în clar părăsește serverul. Pentru portalurile
    // de tip „pull” trimitem și linkul complet de feed, construit server-side
    // din definiția portalului; el nu mai poate fi reconstituit ulterior,
    // fiindcă în DB rămân doar hash-ul și prefixul.
    return {
      ok: true as const,
      key: generated.key,
      prefix: generated.prefix,
      feedUrl: portalPublicFeedUrl(definition.id, generated.key),
    };
}

export const revokePortalApiKey = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid(), keyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    return revokePortalApiKeyCore({ organizationId, actorId: context.userId, keyId: data.keyId });
  });

/** Revocarea unei chei, limitată la agenția dată. */
export async function revokePortalApiKeyCore(input: { organizationId: string; actorId: string; keyId: string }) {
    const { organizationId } = input;
    const data = { keyId: input.keyId };
    const context = { userId: input.actorId };
    const admin = await loadAdmin();
    const { data: row } = await admin
      .from("portal_api_keys")
      .select("id, portal")
      .eq("id", data.keyId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!row) throw new Error("Cheia nu a fost găsită.");

    await admin
      .from("portal_api_keys")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_by: context.userId,
      })
      .eq("id", row.id);

    await logOperation({
      organizationId,
      portal: row.portal,
      operation: "revoke_api_key",
      success: true,
      actorId: context.userId,
    });
    return { ok: true as const };
}

/** Operațiile pe o ofertă: publicare, actualizare, retragere. */
const listingSchema = z.object({
  organizationId: z.string().uuid(),
  portalId: z.string().min(1).max(40),
  propertyId: z.string().uuid(),
  action: z.enum(["publish", "update", "withdraw"]),
});

export type ListingActionResult =
  | {
      ok: true;
      live: boolean;
      detail: string | null;
      status: string;
      externalId: string | null;
      feedVisible: boolean | null;
      processed: number | null;
      promotionErrors?: { promotionId: string; message: string }[];
      message: string | null;
      /** Publicare reușită cu poze parțiale: avertisment, nu eroare. */
      mediaWarning?: string | null;
    }
  | {
      ok: false;
      code: string;
      message: string;
      /** Retry-After propagat mai departe (retrimiterea portofoliului îl folosește). */
      retryAfterMs?: number | null;
      /** Statusul HTTP real întors de portal, când există (404 = ofertă necunoscută). */
      httpStatus?: number | null;
    };

/**
 * Salvează motivul EXACT al unui eșec (eroarea portalului, limita de locuri,
 * conflictul de versiune, validarea locală) pe rândurile citite de matricea
 * din interfață. Fără aceasta, blocările dinaintea apelului către portal erau
 * vizibile doar în notificarea temporară, iar după reîmprospătare agentul
 * vedea doar o stare generică, fără motiv.
 */
export async function persistListingFailure(
  admin: Awaited<ReturnType<typeof loadAdmin>>,
  input: {
    organizationId: string;
    portalKey: string;
    propertyId: string;
    actorId: string | null;
    message: string;
    suppressFailureNotification?: boolean;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await admin
    .from("portal_publications")
    .update({
      status: "error",
      last_error: input.message,
      last_synced_at: now,
      updated_by: input.actorId,
    } as never)
    .eq("organization_id", input.organizationId)
    .eq("property_id", input.propertyId)
    .eq("portal_key", input.portalKey);
  await admin
    .from("portal_listings")
    .update({
      status: "error",
      last_error: input.message,
      last_sync_at: now,
      updated_by: input.actorId,
    } as never)
    .eq("organization_id", input.organizationId)
    .eq("portal", input.portalKey)
    .eq("property_id", input.propertyId);
  if (input.suppressFailureNotification) return;
  const { notifyPortalFailure } = await import("@/lib/portals/failure-notification.server");
  await notifyPortalFailure(admin, {
    organizationId: input.organizationId,
    portalKey: input.portalKey,
    portalName: getPortalDefinition(input.portalKey)?.display_name ?? input.portalKey,
    propertyId: input.propertyId,
    error: input.message,
  }).catch(() => undefined); // Notifications must not change the publication result.
}

/**
 * Nucleul unei operațiuni pe o ofertă. Refolosit de acțiunea individuală și de
 * publicarea per proprietate pe portalurile selectate. Nu conține verificări de
 * permisiuni: apelantul trebuie să valideze deja agenția și rolul.
 */
export async function executeListingAction(input: {
  oferaIntent?: "activate" | "resend";
  organizationId: string;
  /** `null` pentru acțiuni automate (fără actor uman), ex. republicarea la expirare. */
  actorId: string | null;
  portalId: string;
  propertyId: string;
  action: "publish" | "update" | "withdraw";
  /** Eticheta din jurnal; implicit acțiunea. Automatizările folosesc alt nume. */
  operationLabel?: string;
  /**
   * Automatizările (republicare la expirare, retrimiterea portofoliului La Cheie)
   * NU consumă locuri noi: oferta era deja selectată, deci locul e deja ocupat.
   */
  skipSlotCheck?: boolean;
  /**
   * Motivul salvat la o retragere reușită. Implicit „user” (cerută de un om).
   * Retragerile provocate de reducerea locurilor folosesc „slot_limit” și nu se
   * retrimit niciodată automat.
   */
  withdrawReason?: string;
  /**
   * Promovarea cerută (portaluri cu `supports_promoted_flag`). Lipsă = se
   * păstrează valoarea salvată, ca orice altă actualizare să nu o schimbe.
   */
  promoted?: boolean;
  imobiliarePromotions?: ImobiliarePromotionChanges;
  imobiliareMode?: ImobiliarePublicationMode;
  imobiliareModeChanged?: boolean;
  /** Initial MVA sync reports once at completion instead of one alert per listing. */
  suppressFailureNotification?: boolean;
  /** Saved publication identifier carried by an MVA withdrawal job only. */
  mvaWithdrawIdstr?: string;
}): Promise<ListingActionResult> {
  const { organizationId, actorId, portalId, propertyId, action } = input;
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  const definition = getPortalDefinition(portalId);
  if (!definition) throw new Error("Portal necunoscut.");
  if (definition.status !== "available") {
    return {
      ok: false as const,
      code: "NOT_SUPPORTED",
      message: PORTAL_ERROR_MESSAGE.NOT_SUPPORTED,
    };
  }

  const admin = await loadAdmin();
  // IP4: nicio cerere de publicare sau actualizare nu pleacă spre un portal din agenția demonstrativă (nici din automatizări);
  // refuzul nu se scrie ca eroare de portal și nu naște notificări. Retragerile rămân posibile.
  if (action !== "withdraw") {
    const { reviewDemoRefusal } = await import("@/lib/review-demo.server");
    const demoRefusal = await reviewDemoRefusal(organizationId, "publish", admin);
    if (demoRefusal) return { ok: false as const, code: "VALIDATION_ERROR", message: demoRefusal };
  }
  const { data: property } = await admin
    .from("properties")
    .select("id, publish_status, status, deleted_at")
    .eq("id", propertyId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!property) throw new Error("Proprietatea nu a fost găsită.");

  const { isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
  if (action !== "withdraw" && !isPropertyFeedEligible(property as never)) {
    const message = "Oferta nu este publicabilă: verifică statusul și publicarea pe site.";
    await persistListingFailure(admin, {
      organizationId,
      portalKey: definition.id,
      propertyId,
      actorId,
      suppressFailureNotification: input.suppressFailureNotification,
      message: `${definition.display_name}: ${message}`,
    });
    return {
      ok: false as const,
      code: "VALIDATION_ERROR",
      message,
    };
  }

  /**
   * Validare pre-publicare: câmpurile obligatorii declarate de portal sunt
   * verificate pe datele reale ÎNAINTE de orice apel către portal. Fără ele,
   * portalul ar răspunde oricum cu eroare de validare, iar agentul nu ar ști
   * ce lipsește.
   */
  if (action !== "withdraw" && !(definition.id === "ofera" && input.oferaIntent === "activate")) {
    const { portalRequirementReport } = await import("@/lib/portals/requirements.server");
    const { requirementBlockMessage } = await import("@/lib/portals/requirements");
    const report = await portalRequirementReport(admin, organizationId, propertyId, definition.id);
    if (report && !report.ok) {
      const message = requirementBlockMessage(definition.display_name, report);
      await logOperation({
        organizationId,
        portal: definition.id,
        operation: input.operationLabel ?? action,
        success: false,
        errorCode: "VALIDATION_ERROR",
        errorMessage: message,
        propertyId,
        actorId,
        durationMs: elapsed(),
      });
      await persistListingFailure(admin, {
        organizationId,
        portalKey: definition.id,
        propertyId,
        actorId,
        suppressFailureNotification: input.suppressFailureNotification,
        message,
      });
      return { ok: false as const, code: "VALIDATION_ERROR", message };
    }
  }

  /**
   * Locuri de publicare: doar trecerea „neselectat → selectat” consumă un loc.
   * Locul este al AGENTULUI RESPONSABIL, nu al celui care apasă butonul, deci
   * verificarea se aplică și pentru administratorul agenției sau superadmin.
   */
  if (action === "publish" && !input.skipSlotCheck && !imobiliarePortalDecidesSlots(portalId, input.imobiliareMode, input.imobiliarePromotions)) {
    const { ensurePortalSlotAvailable } = await import("@/lib/portals/slots.server");
    const guard = await ensurePortalSlotAvailable(admin, {
      organizationId,
      portalKey: definition.id,
      portalName: definition.display_name,
      propertyId,
      actorId,
    });
    if (!guard.ok) {
      await logOperation({
        organizationId,
        portal: definition.id,
        operation: input.operationLabel ?? action,
        success: false,
        errorCode: "SLOT_LIMIT",
        errorMessage: guard.message,
        propertyId,
        actorId,
        durationMs: elapsed(),
      });
      await persistListingFailure(admin, {
        organizationId,
        portalKey: definition.id,
        propertyId,
        actorId,
        suppressFailureNotification: input.suppressFailureNotification,
        message: guard.message,
      });
      return { ok: false as const, code: "VALIDATION_ERROR", message: guard.message };
    }
  }

  const { portalRateLimited } = await import("@/lib/portals/rate-limit.server");
  if (portalRateLimited(action, `${organizationId}|${portalId}`)) {
    // Limita noastră locală se resetează la un minut: retrimiterea amână atât.
    const message = `${definition.display_name}: ${PORTAL_ERROR_MESSAGE.RATE_LIMIT}`;
    await persistListingFailure(admin, {
      organizationId,
      portalKey: definition.id,
      propertyId,
      actorId,
      suppressFailureNotification: input.suppressFailureNotification,
      message,
    });
    return {
      ok: false as const,
      code: "RATE_LIMIT",
      message,
      retryAfterMs: 60_000,
    };
  }

  const { getPortalAdapter } = await import("@/lib/portals/adapters/index.server");
  const adapter = getPortalAdapter(definition.id);
  if (definition.publish_coming_soon === true) {
    return { ok: false as const, code: "NOT_SUPPORTED", message: "Publicarea pe acest portal este în curând disponibilă." };
  }
  /**
   * Portalurile care primesc datele DOAR prin feed (ex. Properstar) nu au
   * operații de scriere: retragerea reală înseamnă scoaterea ofertei din feed.
   * O marcăm aici, ca retragerea automată la reducerea locurilor să se încheie
   * definitiv, în loc să eșueze la infinit cu „operație nesuportată”.
   */
  const feedOnlyPortal =
    definition.capabilities.includes("feed_pull") &&
    !definition.capabilities.includes("publish_listing");
  if (!adapter && feedOnlyPortal && action === "withdraw") {
    const nowIso = new Date().toISOString();
    await admin
      .from("portal_publications")
      .update({
        enabled: false,
        status: "disabled",
        withdrawn_at: nowIso,
        withdraw_reason: input.withdrawReason ?? "user",
        last_synced_at: nowIso,
        last_error: null,
        updated_by: actorId,
      } as never)
      .eq("organization_id", organizationId)
      .eq("property_id", propertyId)
      .eq("portal_key", definition.id);
    await logOperation({
      organizationId,
      portal: definition.id,
      operation: input.operationLabel ?? action,
      success: true,
      propertyId,
      actorId,
      durationMs: elapsed(),
    });
    return { ok: true as const, code: null, message: null, data: { externalId: null } } as never;
  }
  if (!adapter) {
    return {
      ok: false as const,
      code: "NOT_SUPPORTED",
      message: PORTAL_ERROR_MESSAGE.NOT_SUPPORTED,
    };
  }

  const { data: listing } = await admin
    .from("portal_listings")
    .select("id, external_id, portal_offers, status, imobiliare_mode")
    .eq("organization_id", organizationId)
    .eq("portal", definition.id)
    .eq("property_id", propertyId)
    .maybeSingle();

  let mvaExternalId: string | null = null;
  if (definition.id === "mvaimobiliare" && action === "withdraw") {
    const { data: publication } = await admin.from("portal_publications")
      .select("external_ref").eq("organization_id", organizationId)
      .eq("property_id", propertyId).eq("portal_key", definition.id).maybeSingle();
    mvaExternalId = input.mvaWithdrawIdstr ?? listing?.external_id ?? publication?.external_ref ?? null;
  }

  /**
   * O excepție aruncată aici (token expirat, portal nereachable, validare care
   * aruncă în loc să returneze) NU trebuie să iasă din funcție: altfel oprea
   * întreaga buclă de publicare și celelalte portaluri nu mai erau procesate.
   * O normalizăm în același rezultat de eșec, ca să se scrie și starea în
   * `portal_listings` / `portal_publications`.
   */
  const promotionFlag = definition.supports_promoted_flag === true;
  let savedPromoted = false;
  if (promotionFlag) {
    const { data: pubRow } = await admin
      .from("portal_publications")
      .select("promoted")
      .eq("organization_id", organizationId)
      .eq("property_id", propertyId)
      .eq("portal_key", definition.id)
      .maybeSingle();
    savedPromoted = (pubRow as { promoted?: boolean } | null)?.promoted === true;
  }
  let requestedPromoted = action === "withdraw" ? false : (input.promoted ?? savedPromoted);
  // Limita de promovări a agentului responsabil: blochează doar promovarea, nu publicarea.
  let promotionLimitError: string | null = null;
  if (promotionFlag && requestedPromoted && !savedPromoted) {
    try {
      const limits = await import("@/lib/portals/promotions/limits.server");
      const { PROMOTED_FLAG_SERVICE } = await import("@/lib/portals/promotions/limits");
      promotionLimitError = await limits.ensurePromotionWithinLimit(await limits.promotionLimitDeps(), {
        organizationId, propertyId, portalKey: definition.id, portalName: definition.display_name,
        serviceKey: PROMOTED_FLAG_SERVICE, typeLabel: "Promovat",
      });
    } catch {
      promotionLimitError = `Limita de promovări pe ${definition.display_name} nu a putut fi verificată, deci anunțul nu a fost promovat.`;
    }
    if (promotionLimitError) requestedPromoted = false;
  }

  const { toPortalError } = await import("@/lib/portals/errors");
  let result: Awaited<ReturnType<typeof adapter.publishListing>>;
  const portalStartedAt = Date.now();
  // RG2: dezactivarea oprește publicările, nu și retragerea anunțurilor rămase pe portal.
  let deactivatedWithdraw = false;
  try {
    const { ctx, row: connectionRow } = await buildContext(organizationId, definition);
    const { deactivatedWithdrawMode, PORTAL_DEACTIVATED_NO_CONNECTION } = await import("@/lib/portals/deactivated-withdraw");
    const withdrawMode = deactivatedWithdrawMode({ action, connection: connectionRow });
    if (withdrawMode !== "normal") deactivatedWithdraw = true;
    if (withdrawMode === "no_connection") {
      // Fără niciun rând de conexiune nu are cu ce să fie întrebat portalul; motivul se scrie mai jos.
      const { PortalError } = await import("@/lib/portals/errors");
      throw new PortalError("CONFIG_ERROR", PORTAL_DEACTIVATED_NO_CONNECTION);
    }
    if (withdrawMode === "live") ctx.allowLiveRequests = true;
    const ref = {
      propertyId,
      externalId: mvaExternalId ?? listing?.external_id ?? null,
      ...(promotionFlag ? { promoted: requestedPromoted } : {}),
      ...(definition.id === "imobiliare_ro" ? {
        ...(action === "publish" || input.imobiliareModeChanged ? { imobiliarePromotions: input.imobiliarePromotions } : {}),
        imobiliareMode: input.imobiliareMode ?? (listing?.imobiliare_mode === "imoradar_only" ? "imoradar_only" : undefined),
        imobiliareModeChanged: input.imobiliareModeChanged,
        actorId,
      } : {}),
      ...(definition.id === "imo24" ? { actorId } : {}),
      // Publicarea și reactualizarea activează singure agentul HomeZZ, fără alocare manuală.
      ...(definition.id === "homezz" ? { actorId } : {}),
      ...(definition.id === "ofera" ? { oferaIntent: input.oferaIntent, withdrawReason: input.withdrawReason } : {}),
      ...(definition.id === "housera" ? { withdrawReason: input.withdrawReason } : {}),
    };
    result =
      action === "publish"
        ? await adapter.publishListing(ctx, ref)
        : action === "update"
          ? await adapter.updateListing(ctx, ref)
          : await adapter.withdrawListing(ctx, ref);
  } catch (error) {
    const portalError = toPortalError(error);
    result = {
      ok: false as const,
      code: portalError.code,
      message: `${definition.display_name}: ${portalError.message}`,
      detail: portalError.detail,
    };
  }
  // RG2: pe un portal dezactivat, o retragere refuzată din cauza conexiunii spune motivul adevărat.
  if (deactivatedWithdraw && !result.ok) {
    const { isConnectionFailureCode, PORTAL_DEACTIVATED_NO_CONNECTION } = await import("@/lib/portals/deactivated-withdraw");
    if (isConnectionFailureCode(result.code)) result = { ...result, message: `${definition.display_name}: ${PORTAL_DEACTIVATED_NO_CONNECTION}` };
  }
  // Copiile cu watermark nu sunt gata: nu e un refuz al portalului. Starea
  // anunțului rămâne neschimbată, fără notificare; coada reia singură trimiterea.
  if (!result.ok && action !== "withdraw") {
    const pending = await import("@/lib/watermark-prepare");
    if (pending.isWatermarkPending(result)) {
      await logOperation({
        organizationId, portal: definition.id, operation: input.operationLabel ?? action, success: false,
        errorCode: pending.WATERMARK_PENDING_CODE, errorMessage: pending.WATERMARK_PENDING_MESSAGE,
        propertyId, actorId, durationMs: Date.now() - portalStartedAt,
      }).catch(() => undefined);
      return {
        ok: false as const, code: pending.WATERMARK_PENDING_CODE, message: pending.WATERMARK_PENDING_MESSAGE,
        retryAfterMs: pending.WATERMARK_PENDING_RETRY_MS, httpStatus: null,
      };
    }
  }
  if (definition.id === "mvaimobiliare" && !result.ok && result.code === "AUTH_ERROR") {
    const { markMvaAuthError } = await import("@/lib/portals/mvaimobiliare/sync.server");
    await markMvaAuthError(admin, organizationId, result);
  }
  const portalDurationMs = Date.now() - portalStartedAt;

  const now = new Date().toISOString();
  // Portalurile asincrone (Storia) raportează starea reală a anunțului: un
  // anunț acceptat, dar aflat în validare, nu trebuie marcat „publicat”.
  const fallbackStatus =
    action === "withdraw" ? "withdrawn" : action === "update" ? "updated" : "published";
  /**
   * `portal_listings.status` are un vocabular fix în baza de date: o valoare
   * proprie portalului (ex. „online”) ar respinge salvarea și starea reală a
   * anunțului s-ar pierde în silence.
   */
  const ALLOWED_STATUS = ["pending", "published", "updated", "withdrawn", "error", "needs_packet"];
  const reported = result.ok ? (result.data.portalStatus ?? null) : null;
  /**
   * Anunț deja publicat, actualizare neconfirmată (timeout / rețea): rămâne
   * „Publicat” cu nota, nu „Eroare”; agentul poate apăsa Retrimite.
   */
  const { unconfirmedUpdateState } = await import("@/lib/portals/transient-failure");
  const unconfirmed = unconfirmedUpdateState({
    ok: result.ok,
    action,
    code: result.ok ? null : result.code,
    message: result.ok ? null : result.message,
    previousStatus: (listing as { status?: string | null } | null)?.status ?? null,
    externalId: listing?.external_id ?? null,
  });
  const status = unconfirmed
    ? unconfirmed.keepStatus
    : !result.ok
      ? "error"
      : reported && ALLOWED_STATUS.includes(reported)
        ? reported
        : fallbackStatus;
  /**
   * Explicația arătată agentului. O operațiune poate reuși tehnic, dar
   * portalul să raporteze o stare problematică (ex. anunț respins la
   * moderare): fără mesajul portalului, interfața ar arăta un badge „Eroare”
   * fără nicio explicație.
   */
  const errorMessage = unconfirmed
    ? unconfirmed.note
    : !result.ok
    ? result.message
    : status === "error" || status === "needs_packet"
      ? (result.data.message ?? "Portalul a raportat o problemă la acest anunț.")
      : null;
  /**
   * Avertisment separat de eroare (ex. poze parțiale): doar pe o publicare/actualizare
   * reușită, care nu a ajuns în stare de eroare. Nu declanșează notificarea de eșec.
   */
  const mediaWarning =
    result.ok && action !== "withdraw" && !errorMessage && status !== "error"
      ? (result.data.mediaWarning ?? null)
      : null;
  /**
   * Motivul retragerii: o retragere cerută de un om rămâne „user” și nu se
   * retrimite automat niciodată; o publicare/actualizare reușită îl șterge.
   * Automatizările pot cere alt motiv (ex. reducerea locurilor de publicare).
   */
  const withdrawReasonPatch = !result.ok
    ? {}
    : action === "withdraw"
      ? { withdraw_reason: input.withdrawReason ?? "user" }
      : { withdraw_reason: null };

  // Record the full transport diagnostics before state-only triggers see the
  // error: HTTP 5xx must never be mistaken for an actionable moderation refusal.
  if (!result.ok) {
    const { notifyPortalFailure } = await import("@/lib/portals/failure-notification.server");
    await notifyPortalFailure(admin, {
      organizationId, propertyId, portalKey: definition.id,
      portalName: portalDisplayName(definition.id), operation: action,
      error: result.message, code: result.code,
      ...(result.httpStatus != null ? { httpStatus: result.httpStatus } : {}),
    }).catch(() => console.warn("[portal-alert] diagnostic recording failed"));
  }

  const patch: Record<string, unknown> = {
    organization_id: organizationId,
    portal: definition.id,
    property_id: propertyId,
    status,
    last_sync_at: now,
    last_error: errorMessage,
    last_warning: mediaWarning,
    ...(result.ok && definition.id === "imobiliare_ro" ? { imobiliare_mode: action === "withdraw" ? null : result.data.imobiliareMode ?? listing?.imobiliare_mode ?? null } : {}),
    ...(result.ok && result.data.externalId ? { external_id: result.data.externalId } : {}),
    // Linkul public al anunțului, când portalul îl întoarce (generic, nu doar Storia).
    ...(result.ok && result.data.replacedReferences?.length ? { public_url: result.data.publicUrl ?? null } : result.ok && result.data.publicUrl ? { public_url: result.data.publicUrl } : {}),
    ...(result.ok && result.data.offers && (result.data.offers.length > 0 || result.data.replacedReferences?.length)
      ? { portal_offers: mergePortalOffers(listing?.portal_offers ?? [], result.data.offers, result.data.replacedReferences) }
      : {}),

    ...(result.ok && action === "publish" ? { published_at: now } : {}),
    ...withdrawReasonPatch,
    updated_by: actorId,
  };
  if (listing)
    await admin
      .from("portal_listings")
      .update(patch as never)
      .eq("id", listing.id);
  else await admin.from("portal_listings").insert({ ...patch, created_by: actorId } as never);

  // Starea selecției per proprietate reflectă rezultatul ultimei operațiuni,
  // fără să dubleze informația din `portal_listings`.
  // Starea selecției per proprietate reflectă rezultatul ultimei operațiuni,
  // fără să dubleze informația din `portal_listings`. La o retragere reușită
  // intenția trebuie să dispară, altfel checkbox-ul rămâne bifat pentru o
  // ofertă retrasă și republicarea nu mai are ce tranziție să declanșeze.
  await admin
    .from("portal_publications")
    .update({
      ...(result.ok && action === "withdraw"
        ? { enabled: false, withdrawn_at: now }
        : action === "publish" || action === "update"
          ? { withdrawn_at: null }
          : {}),

      status: status === "error" ? "error" : action === "withdraw" ? "disabled" : "synced",
      last_synced_at: now,
      last_error: errorMessage,
      last_warning: mediaWarning,
      external_ref:
        result.ok && result.data.externalId
          ? result.data.externalId
          : definition.id === "mvaimobiliare" && action === "withdraw"
            ? mvaExternalId
          : unconfirmed
            ? (listing?.external_id ?? null)
            : null,
      ...withdrawReasonPatch,
      ...(promotionFlag
        ? {
            promoted: promotedAfterAction({
              action,
              ok: result.ok,
              saved: savedPromoted,
              requested: result.ok && result.data.promotedConfirmed === false ? false : requestedPromoted,
            }),
          }
        : {}),
      updated_by: actorId,
    } as never)
    .eq("organization_id", organizationId)
    .eq("property_id", propertyId)
    .eq("portal_key", definition.id);

  await logOperation({
    organizationId,
    portal: definition.id,
    operation: input.operationLabel ?? action,
    success: result.ok,
    // OLX/Vrexa: păstrăm diagnosticul tehnic sanitizat, nu doar codul generic.
    errorCode: result.ok
      ? null
      : (definition.id === "olx_direct" || definition.id === "vrexa") && result.detail
        ? result.detail
        : result.code,
    // imo24: și la succes păstrăm mesajul (rezultat, avertismente), afișat ca informație în card.
    errorMessage: result.ok ? (definition.id === "imo24" || definition.id === "zonata" ? (result.data.message ?? null) : null) : result.message,
    // Și la succes: statusul HTTP și corpul răspunsului (sanitizate), ca
    // jurnalul să dovedească ce a confirmat portalul, nu doar ce a refuzat.
    httpStatus: result.ok ? (result.data.httpStatus ?? null) : (result.httpStatus ?? result.journalHttpStatus ?? null),
    portalResponse: result.ok
      ? (result.data.portalResponse ?? null)
      : (result.portalResponse ?? null),
    ...(result.ok && result.data.externalId ? { externalId: result.data.externalId } : {}),
    propertyId,
    actorId,
    durationMs: portalDurationMs,
  });

  // Jurnal: „Promovare activată/dezactivată” când promovarea confirmată se schimbă.
  if (status === "error" && !input.suppressFailureNotification) {
    const { notifyPortalFailure } = await import("@/lib/portals/failure-notification.server");
    await notifyPortalFailure(admin, {
      organizationId, propertyId, portalKey: definition.id,
      portalName: definition.display_name,
      error: errorMessage ?? "Eroare portal",
    }).catch(() => undefined);
  }
  const promoOp =
    promotionFlag && action !== "withdraw" ? promotionOperation(savedPromoted, requestedPromoted) : null;
  if (promoOp && result.ok && input.operationLabel !== promoOp) {
    await logOperation({
      organizationId,
      portal: definition.id,
      operation: promoOp,
      success: true,
      propertyId,
      actorId,
      durationMs: portalDurationMs,
    });
  }

  let promotionErrors: { promotionId: string; message: string }[] = result.ok ? result.data.promotionErrors ?? [] : [];
  if (definition.id === "imobiliare_ro" && action === "update" && !input.imobiliareModeChanged && result.ok && (status === "published" || status === "updated") && input.imobiliarePromotions) {
    const { applyImobiliareCardPromotions } = await import("@/lib/portals/imobiliare/card-promotions.server");
    try {
      promotionErrors = await applyImobiliareCardPromotions({ organizationId, propertyId, actorId, changes: input.imobiliarePromotions });
    } catch (error) {
      promotionErrors = Object.keys(input.imobiliarePromotions).map((promotionId) => ({ promotionId, message: error instanceof Error ? error.message : "Promovarea nu a fost confirmată de portal." }));
      for (const promotionError of promotionErrors) await logOperation({ organizationId, propertyId, actorId, portal: definition.id, operation: `promotion:${promotionError.promotionId}:error`, success: false, errorCode: "PORTAL_ERROR", errorMessage: promotionError.message, durationMs: elapsed() }).catch(() => undefined);
    }
  }

  if (promotionLimitError) promotionErrors = [...promotionErrors, { promotionId: "promoted", message: promotionLimitError }];

  // imoradar24: doar după o PUBLICARE reușită pe Imobiliare.ro, doar acest serviciu.
  if (definition.id === "imobiliare_ro" && action === "publish" && !input.imobiliareMode && result.ok && status !== "error" && input.imobiliarePromotions?.promote_imoradar === undefined) {
    const { autoImoradarAfterListingAction } = await import(
      "@/lib/portals/imobiliare/imoradar-auto.server"
    );
    await autoImoradarAfterListingAction(admin, {
      organizationId, propertyId, actorId, action, ok: true,
    });
  }

  return result.ok
    ? {
        ok: true as const,
        live: result.data.live,
        detail: result.data.detail,
        status,
        externalId: result.data.externalId,
        feedVisible: result.data.feedVisible ?? null,
        processed: result.data.processed ?? null,
        promotionErrors,
        message: result.data.message ?? null,
        mediaWarning,
      }
    : {
        ok: false as const,
        code: result.code,
        message: result.message,
        retryAfterMs: result.retryAfterMs ?? null,
        httpStatus: result.httpStatus ?? null,
      };
}

/**
 * Retragerea reală a unei oferte de pe un portal, folosită de TOATE căile de
 * deselectare (lista de proprietăți, formularul proprietății, arhivarea).
 *
 * Regula: dacă portalul suportă trimiteri (push) ȘI există o listare cu
 * `external_id`, se apelează efectiv portalul, indiferent de statusul local
 * („pending", „error" etc. nu mai sunt motive să sărim apelul). O retragere
 * sărită NU este raportată niciodată ca succes de retragere.
 */
export async function performPortalWithdraw(input: {
  organizationId: string;
  actorId: string | null;
  portalId: string;
  propertyId: string;
  /** Listarea deja citită, dacă apelantul o are (evită un query în plus). */
  externalId?: string | null;
  /** Motivul salvat pe listare; implicit „user” (debifare manuală). */
  withdrawReason?: string;
}): Promise<{
  ok: boolean;
  /** Portalul nu are retragere în API: trebuie retrasă manual din contul portalului. */
  manual?: boolean;
  /** Portalul a fost apelat efectiv. */
  attempted: boolean;
  /** Portalul nu cunoștea oferta (404): nu era nimic de retras. */
  alreadyWithdrawn: boolean;
  queued?: boolean;
  message: string;
  code?: string | null;
  httpStatus?: number | null;
}> {
  const definition = getPortalDefinition(input.portalId);
  if (!definition) throw new Error("Portal necunoscut.");
  const name = definition.display_name;
  const pushSupported = definition.capabilities.includes("publish_listing");

  // MVA API deselection is durable, including historical feed listings without
  // portal_listings.external_id. The SQL trigger and this call share one job.
  if (definition.id === "mvaimobiliare") {
    const { ctx } = await buildContext(input.organizationId, definition);
    if (ctx.portalCredential?.trim()) {
      const admin = await loadAdmin();
      // A status queue may arrive after the publication worker has confirmed
      // DELETE. Historical feed withdrawals had no external_id: never use
      // those empty records as proof that an API withdrawal succeeded.
      const [listing, publication] = await Promise.all([
        admin.from("portal_listings").select("status,external_id")
          .eq("organization_id", input.organizationId).eq("property_id", input.propertyId)
          .eq("portal", definition.id).maybeSingle(),
        admin.from("portal_publications").select("enabled")
          .eq("organization_id", input.organizationId).eq("property_id", input.propertyId)
          .eq("portal_key", definition.id).maybeSingle(),
      ]);
      if (listing.data?.status === "withdrawn" && listing.data.external_id && publication.data?.enabled === false) {
        return { ok: true, attempted: false, alreadyWithdrawn: true, message: `${name}: oferta a fost deja retrasă.` };
      }
      // Account deletion already runs in its durable worker and must await
      // DELETE before removing the property (and its FK-linked publish jobs).
      if (input.withdrawReason === "account_deleted") {
        const result = await executeListingAction({ organizationId: input.organizationId,
          actorId: input.actorId, propertyId: input.propertyId, portalId: definition.id,
          action: "withdraw", withdrawReason: input.withdrawReason });
        return result.ok
          ? { ok: true, attempted: true, alreadyWithdrawn: false, message: `${name}: oferta a fost retrasă.` }
          : { ok: false, attempted: true, alreadyWithdrawn: false, message: result.message,
              code: result.code, httpStatus: result.httpStatus };
      }
      const { data: jobId, error } = await admin.rpc("request_mva_withdrawal", {
        _org: input.organizationId, _property: input.propertyId,
        ...(input.actorId ? { _actor: input.actorId } : {}),
      });
      return { ok: !error && Boolean(jobId), attempted: false, alreadyWithdrawn: false,
        queued: !error && Boolean(jobId),
        message: error || !jobId ? `${name}: retragerea nu a putut fi pusă în coadă.` : `${name}: retragerea a fost pusă în coadă.` };
    }
  }

  if (!pushSupported) {
    return {
      ok: true,
      attempted: false,
      alreadyWithdrawn: false,
      message: `${name}: oferta nu mai apare în feed și portalul o arhivează.`,
    };
  }

  // Portal cu publicare, dar fără retragere în API: nu apelăm.
  if (
    !definition.capabilities.includes("withdraw_listing") &&
    !definition.capabilities.includes("feed_pull")
  ) {
    return {
      ok: false,
      manual: true,
      attempted: false,
      alreadyWithdrawn: false,
      message: `${name}: trebuie retras manual din contul portalului.`,
    };
  }

  let externalId = input.externalId ?? null;
  if (input.externalId === undefined) {
    const admin = await loadAdmin();
    const { data: listing } = await admin
      .from("portal_listings")
      .select("external_id")
      .eq("organization_id", input.organizationId)
      .eq("portal", definition.id)
      .eq("property_id", input.propertyId)
      .maybeSingle();
    externalId = listing?.external_id ?? null;
  }

  if (!externalId) {
    return {
      ok: true,
      attempted: false,
      alreadyWithdrawn: true,
      message: `${name}: oferta nu a fost niciodată trimisă, deci nu era nimic de retras.`,
    };
  }

  const res = await executeListingAction({
    organizationId: input.organizationId,
    actorId: input.actorId,
    portalId: definition.id,
    propertyId: input.propertyId,
    action: "withdraw",
    ...(input.withdrawReason ? { withdrawReason: input.withdrawReason, operationLabel: "auto_withdraw" } : {}),
  });

  if (res.ok) {
    return {
      ok: true,
      attempted: true,
      alreadyWithdrawn: false,
      message: `${name}: oferta a fost retrasă.`,
    };
  }

  // 404 = portalul nu cunoaște oferta: o considerăm deja retrasă.
  if (res.httpStatus === 404 || res.code === "NOT_FOUND") {
    return {
      ok: true,
      attempted: true,
      alreadyWithdrawn: true,
      message: `${name}: oferta nu mai există la portal, deci era deja retrasă.`,
    };
  }

  return {
    ok: false,
    attempted: true,
    alreadyWithdrawn: false,
    message: res.message.startsWith(name) ? res.message : `${name}: ${res.message}`,
    code: res.code ?? null,
    httpStatus: res.httpStatus ?? null,
  };
}

export const runPortalListingAction = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => listingSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    // RG2: retragerea se face și pe un portal dezactivat; publicarea și actualizarea rămân refuzate.
    if (data.action !== "withdraw" && !superadmin && !(await activatedPortalIds(organizationId)).has(data.portalId)) {
      throw new Error("Acest portal nu este activat pentru agenția ta.");
    }
    return await executeListingAction({
      organizationId,
      actorId: context.userId,
      portalId: data.portalId,
      propertyId: data.propertyId,
      action: data.action,
    });
  });

export const getPropertyPortalStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const visiblePortals = superadmin ? null : await activatedPortalIds(organizationId);
    const admin = await loadAdmin();
    const [{ data: listings }, { data: connections }] = await Promise.all([
      admin
        .from("portal_listings")
        .select("portal, status, external_id, public_url, published_at, last_sync_at, last_error")
        .eq("organization_id", organizationId)

        .eq("property_id", data.propertyId),
      admin
        .from("portal_connections")
        .select("portal, status")
        .eq("organization_id", organizationId),
    ]);

    const { getPortalAdapter } = await import("@/lib/portals/adapters/index.server");
    const available = PORTALS.filter(
      (p) =>
        p.status === "available" &&
        !isPortalCovered(p.id) &&
        // Portalurile doar cu test de conexiune (ex. Imopedia, etapa 1) nu apar în Publicare.
        (p.capabilities.includes("publish_listing") || p.capabilities.includes("feed_pull") || p.publish_coming_soon === true) &&
        (visiblePortals === null || visiblePortals.has(p.id)),
    );

    return await Promise.all(
      available.map(async (portal) => {
        const listing = (listings ?? []).find((l) => l.portal === portal.id) ?? null;
        const connection = (connections ?? []).find((c) => c.portal === portal.id) ?? null;
        const adapter = getPortalAdapter(portal.id);

        // Statusul REAL: pe lângă ce am salvat noi, ce vede efectiv portalul.
        let diagnostics: PortalListingDiagnosticsView | null = null;
        if (adapter?.diagnoseListing) {
          diagnostics = await cachedListingDiagnostics({
            organizationId,
            portal,
            propertyId: data.propertyId,
            externalId: listing?.external_id ?? null,
            run: async () => {
              const { ctx } = await buildContext(organizationId, portal);
              const result = await adapter.diagnoseListing!(ctx, {
                propertyId: data.propertyId,
                externalId: listing?.external_id ?? null,
              });
              if (!result.ok) return null;
              return {
                feedVisible: result.data.feedVisible,
                externalId: result.data.externalId,
                offerUrl: result.data.offerUrl,
                agentName: result.data.agentName,
                images: result.data.images,
                notes: result.data.notes,
                stateKnown: result.data.stateKnown ?? false,
                portalState: result.data.portalState ?? null,
                urlConfirmed: result.data.urlConfirmed ?? result.data.offerUrl !== null,
                offerUrlSuppressed: result.data.offerUrlSuppressed === true,
                subscriptionActive: result.data.subscriptionActive ?? null,
              };
            },
          });
        }

        /**
         * Linkul salvat NU se pierde din cauza unei verificări care n-a reușit.
         * Îl considerăm dispărut doar când portalul spune explicit că anunțul
         * este în altă stare decât `online`.
         */
        const offline = portalSaysOffline(diagnostics);
        const storedUrl = resolveListingPublicUrl(diagnostics, listing?.public_url ?? null);
        // Ce se AFIȘEAZĂ poate fi mai puțin decât ce se PĂSTREAZĂ: un cont fără
        // abonament ascunde linkul, dar nu îl șterge din bază.
        const publicUrl = displayListingPublicUrl(diagnostics, listing?.public_url ?? null);
        if (listing) {
          await syncListingPublicUrl({
            organizationId,
            portalId: portal.id,
            propertyId: data.propertyId,
            stored: listing.public_url ?? null,
            resolved: storedUrl,
            portalSaysOffline: offline,
          });
        }

        return {
          portalId: portal.id,
          portalName: portalDisplayName(portal.id),
          connected: connection?.status === "connected" || connection?.status === "ready",
          status: listing?.status ?? "not_published",
          externalId: listing?.external_id ?? diagnostics?.externalId ?? null,
          publicUrl,

          publishedAt: listing?.published_at ?? null,
          lastSyncAt: listing?.last_sync_at ?? null,
          lastError: listing?.last_error ?? null,
          diagnostics,
        };
      }),
    );
  });

/**
 * Validare pre-publicare pentru toate portalurile vizibile agenției: lista
 * câmpurilor obligatorii, ce lipsește acum și ce câmpuri suplimentare se
 * trimit dacă există date. Aceleași reguli blochează publicarea.
 */
export const getPropertyPortalRequirements = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const visiblePortals = superadmin ? null : await activatedPortalIds(organizationId);
    const admin = await loadAdmin();
    const { loadRequirementSubject } = await import("@/lib/portals/requirements.server");
    const { validatePortalRequirements } = await import("@/lib/portals/requirements");
    const subject = await loadRequirementSubject(admin, organizationId, data.propertyId);
    if (!subject) throw new Error("Proprietatea nu a fost găsită.");

    return PORTALS.filter(
      (p) =>
        p.status === "available" &&
        !isPortalCovered(p.id) &&
        (visiblePortals === null || visiblePortals.has(p.id)),
    ).map((portal) => ({
      portalName: portalDisplayName(portal.id),
      ...validatePortalRequirements(portal.id, subject),
    }));
  });

/** Ultimele operații de portal pentru o proprietate accesibilă utilizatorului curent. */
export const getPropertyPortalJournal = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PropertyPortalJournalItem[]> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const admin = await loadAdmin();
    const { data: rows } = await admin
      .from("portal_operation_logs")
      .select(
        "id, portal, operation, success, error_code, error_message, property_id, created_at, portal_response",
      )
      .eq("organization_id", organizationId)
      .eq("property_id", data.propertyId)
      .order("created_at", { ascending: false })
      .limit(8);

    return (rows ?? []).map((row) => {
      const response =
        row.portal_response &&
        typeof row.portal_response === "object" &&
        !Array.isArray(row.portal_response)
          ? (row.portal_response as Record<string, unknown>)
          : null;
      const rawRequestId = response?.request_id ?? response?.requestId;
      return {
        id: row.id,
        portal: row.portal,
        operation: row.operation,
        success: row.success,
        errorCode: row.error_code,
        errorMessage: row.error_message,
        propertyId: row.property_id,
        createdAt: row.created_at,
        requestId: typeof rawRequestId === "string" ? rawRequestId : null,
      };
    });
  });

export const getPortalLogs = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<PortalLogItem[]> => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const admin = await loadAdmin();
    const { data: rows } = await admin
      .from("portal_operation_logs")
      .select("id, portal, operation, success, error_code, error_message, property_id, created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(50);

    return (rows ?? []).map((row) => ({
      id: row.id,
      portal: row.portal,
      operation: row.operation,
      success: row.success,
      errorCode: row.error_code,
      errorMessage: row.error_message,
      propertyId: row.property_id,
      createdAt: row.created_at,
    }));
  });

/* ------------------------------------------------------------------------- */
/* Selecția de portaluri per proprietate (lista de proprietăți)              */
/* ------------------------------------------------------------------------- */

import {
  applyPortalFeedback,
  deriveState,
  matchesPortalFilter,
  PORTAL_ID_PATTERN,
  type PortalSelectionState,
} from "@/lib/portals/portal-state";

import { houseraDraftReason, houseraWithdrawnView, type HouseraDraftReason, type HouseraView } from "@/lib/portals/housera/status-view";
import { houseraEnv } from "@/lib/portals/housera/config";
import { feedNotPicked, isIndexFeedPortal, type FeedNotPicked } from "@/lib/portals/feed-pickup";
import { vrexaInactiveView } from "@/lib/portals/vrexa/status-view";
import { vrexaConnectionEnv } from "@/lib/portals/vrexa/config";

export type PropertyPortalCell = {
  storiaValidTo?: string | null;
  storiaPartiallyExpired?: boolean;
  storiaExpiredDeselected?: boolean;
  apiPublication?: import("@/lib/partner-api/feedback").PublicationFeedback;
  houseraView?: HouseraView;
  /** Toate ofertele Housera din mediul activ sunt ciorne: motivul pentru care nu au intrat în moderare. */
  houseraDraftReason?: HouseraDraftReason | null;
  /** HC2: numele ansamblului de care anunțul este legat pe Housera, în mediul activ. */
  houseraComplexName?: string;
  /** Portal pe feed care nu a mai citit indexul de peste 48 de ore: doar afișare, starea salvată nu se schimbă. */
  feedNotPicked?: FeedNotPicked;
  vrexaInactive?: boolean;
  imobiliareMode?: ImobiliarePublicationMode;
  imobiliareConfirmedMode?: ImobiliarePublicationMode;
  portalId: string;
  portalName: string;
  logo: string;
  availability: "available" | "coming_soon" | "disabled";
  /** Utilizatorul a cerut publicarea pe acest portal (portal_publications.enabled). */
  selected: boolean;
  /** Conexiunea agenției există și poate publica. */
  configured: boolean;
  /** Starea reală a ofertei pe portal (portal_listings.status). */
  listingStatus: string;
  state: PortalSelectionState;
  /** Portalul acceptă trimiteri directe (publicare/retragere) din Habitoo. */
  pushSupported: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  lastErrorAt?: string | null;
  errorOperation?: string | null;
  /** Avertisment de publicare reușită (ex. poze parțiale). */
  mediaWarning: string | null;
  externalId: string | null;
  /** Linkul public al anunțului pe portal, dacă portalul îl întoarce. */
  publicUrl: string | null;
  /**
   * Anunțul este trimis la portal, dar pagina publică nu funcționează din
   * motive de cont (ex. Imobiliare.ro fără abonament activ). Se afișează
   * avertismentul, nu linkul.
   */
  publicWarning: string | null;
  offerLinks: { transaction: string | null; url: string; label: string | null }[];
  /** Storia: linkurile anunțului exportat automat pe OLX.ro. */
  olxLinks: { transaction: string | null; url: string }[];
  /** Portalul are promovare prin flag (bifa „Promovat”). */
  promotionFlag: boolean;
  /** Promovarea confirmată salvată în Habitoo (NU dacă nu e publicat). */
  promoted: boolean;
  /**
   * Câmpurile obligatorii lipsă pentru acest portal (etichete în română),
   * din aceleași reguli care blochează publicarea server-side. Gol = selectabil.
   */
  missingRequirements: string[];
  /**
   * Anunțul rămâne publicat, dar ultima actualizare a expirat (timeout/rețea)
   * fără confirmare de la portal: se arată nota și butonul Retrimite.
   */
  unconfirmedUpdate: boolean;
};

export type PropertyPortalMatrix = {
  canManage: boolean;
  properties: Record<string, PropertyPortalCell[]>;
  /** Motivul pentru care oferta nu poate fi publicată (contactul agentului), sau null. */
  contactBlocks?: Record<string, string | null>;
};

export type PortalFilterOption = { portalId: string; name: string; pushSupported: boolean };

/**
 * Portalurile pentru filtrul „Publicare pe portaluri”: DOAR cele activate
 * pentru agenție (și pentru superadmin), fără portalurile acoperite.
 */
export const getPortalFilterOptions = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<PortalFilterOption[]> => {
    const { organizationId } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const visible = await activatedPortalIds(organizationId);
    return PORTALS.filter((p) => !isPortalCovered(p.id) && visible.has(p.id)).map((p) => ({
      portalId: p.id,
      name: portalDisplayName(p.id),
      pushSupported: p.capabilities.includes("publish_listing"),
    }));
  });

async function fetchAllRows<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error("Nu am putut citi starea portalurilor.");
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Stările pe portalurile activate pentru toate ofertele neșterse ale agenției.
 * Aceleași intrări și același `deriveState` ca în `getPropertiesPortalMatrix`.
 */
export async function computeOrgPortalStates(
  organizationId: string,
  scope?: { propertyIds?: string[]; portalIds?: ReadonlySet<string> },
): Promise<Map<string, { portalId: string; state: PortalSelectionState; selected: boolean }[]>> {
  if (scope?.propertyIds?.length === 0 || scope?.portalIds?.size === 0) return new Map();
  const admin = await loadAdmin();
  const visible = scope?.portalIds ?? await activatedPortalIds(organizationId);
  const portals = PORTALS.filter((p) => !isPortalCovered(p.id) && visible.has(p.id));
  const propertyIds = scope?.propertyIds;
  const [propertyRows, publications, listings, { data: connections }, { data: activeKeys }, feedbackRows] =
    await Promise.all([
      fetchAllRows((a, b) => {
        let query = admin
          .from("properties")
          .select("id, publish_status, status, deleted_at")
          .eq("organization_id", organizationId);
        if (propertyIds) query = query.in("id", propertyIds);
        return query.is("deleted_at", null).order("id").range(a, b);
      }),
      fetchAllRows((a, b) => {
        let query = admin
          .from("portal_publications")
          .select("property_id, portal_key, enabled, status")
          .eq("organization_id", organizationId);
        if (propertyIds) query = query.in("property_id", propertyIds);
        return query.order("id").range(a, b);
      }),
      fetchAllRows((a, b) => {
        let query = admin
          .from("portal_listings")
          .select("property_id, portal, status")
          .eq("organization_id", organizationId);
        if (propertyIds) query = query.in("property_id", propertyIds);
        return query.order("id").range(a, b);
      }),
      admin.from("portal_connections").select("portal, status, activated").eq("organization_id", organizationId),
      admin.from("portal_api_keys").select("portal").eq("organization_id", organizationId).eq("status", "active"),
      fetchAllRows((a, b) => {
        let query = admin
          .from("partner_api_publications")
          .select("property_id, portal, status")
          .eq("organization_id", organizationId);
        if (propertyIds) query = query.in("property_id", propertyIds);
        return query.order("property_id").order("portal").range(a, b);
      }),
    ]);
  const keyedPortals = new Set((activeKeys ?? []).map((k) => k.portal));
  const feedbackBy = new Map(feedbackRows.map((f) => [`${f.property_id}|${f.portal}`, f.status]));
  const { isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
  const pubBy = new Map(publications.map((p) => [`${p.property_id}|${p.portal_key}`, p]));
  const listBy = new Map(listings.map((l) => [`${l.property_id}|${l.portal}`, l]));
  const result = new Map<string, { portalId: string; state: PortalSelectionState; selected: boolean }[]>();
  for (const row of propertyRows) {
    const feedEligible = isPropertyFeedEligible(row as never) === true;
    result.set(
      row.id,
      portals.map((portal) => {
        const pub = pubBy.get(`${row.id}|${portal.id}`);
        const listing = listBy.get(`${row.id}|${portal.id}`);
        const connection = (connections ?? []).find((c) => c.portal === portal.id);
        const pushSupported = portal.capabilities.includes("publish_listing");
        const connectionReady = portalConnectionReady(portal.id, connection);
        const configured =
          portal.status === "available" &&
          (pushSupported ? connectionReady : keyedPortals.has(portal.id) || connectionReady);
        return {
          portalId: portal.id,
          selected: publicationSelected(pub),
          state: applyPortalFeedback(
            deriveState({
              availability: portal.status,
              configured,
              selected: publicationSelected(pub),
              listingStatus: listing?.status ?? "not_published",
              publicationStatus: pub?.status ?? null,
              pushSupported,
              feedEligible,
            }),
            feedbackBy.get(`${row.id}|${portal.id}`),
          ),
        };
      }),
    );
  }
  return result;
}

/** Filtrul „Publicare pe portaluri”: doar citire, întoarce id-urile potrivite. */
export const getPropertyIdsByPortalState = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        portal: z.string().regex(new RegExp(`^(${PORTAL_ID_PATTERN}|any)$`)),
        state: z.enum(["published", "unpublished", "error"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<string[]> => {
    const { organizationId } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const states = await computeOrgPortalStates(organizationId);
    const ids: string[] = [];
    for (const [id, cells] of states)
      if (matchesPortalFilter(cells, { portal: data.portal, state: data.state })) ids.push(id);
    return ids;
  });

/**
 * Starea contului Imobiliare.ro pentru agenție (abonament). Memorată 10 minute
 * în adaptor; orice eroare înseamnă „nu știm”, niciodată „inactiv”.
 */
export async function imobiliareAccountForOrg(
  organizationId: string,
): Promise<ImobiliareAccountState | null> {
  const portal = PORTALS.find((p) => p.id === "imobiliare_ro");
  if (!portal) return null;
  try {
    const { ctx } = await buildContext(organizationId, portal);
    const { readImobiliareAccountState } = await import("@/lib/portals/adapters/imobiliare.server");
    return await readImobiliareAccountState(ctx);
  } catch {
    return null;
  }
}

/** Starea abonamentului Imobiliare.ro, pentru panoul de portaluri. */
export const getImobiliareAccountStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const account = await imobiliareAccountForOrg(organizationId);
    return {
      isSubscriptionActive: account?.isSubscriptionActive ?? null,
      subscriptionStatus: account?.subscriptionStatus ?? null,
      subscriptionType: account?.subscriptionType ?? null,
      listingOnlineCount: account?.listingOnlineCount ?? null,
    };
  });

/**
 * Starea portalurilor pentru câteva proprietăți ale unei agenții, fără verificări
 * de permisiuni (apelantul le-a făcut deja). Folosită de site și de aplicația de telefon.
 */
export async function loadPropertiesPortalMatrix(input: {
  organizationId: string;
  superadmin: boolean;
  /** Clientul apelantului: stările portalurilor API se citesc prin RLS-ul lui. */
  supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>;
  propertyIds: string[];
}): Promise<PropertyPortalMatrix> {
  const { organizationId, superadmin } = input;
    const canManage = true;
    // Agenția vede DOAR portalurile activate pentru ea de Superadmin.
    const visiblePortals = superadmin ? null : await activatedPortalIds(organizationId);
    if (input.propertyIds.length === 0) return { canManage, properties: {}, contactBlocks: {} };

    const admin = await loadAdmin();
    // PB1: citiri complete (pagini de 1.000, ordine stabilă). 50 de anunțuri × 25 de portaluri trec de 1.000 de rânduri,
    // iar un rând pierdut sau o citire eșuată ar apărea ca „nebifat”: orice eroare oprește matricea.
    const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
    const [
      { data: publications },
      { data: listings },
      { data: connections },
      { data: propertyRows },
      { data: activeKeys },
    ] = await Promise.all([
      readPortalRows(() => admin
        .from("portal_publications")
        .select(
          "property_id, portal_key, enabled, status, last_synced_at, last_error, last_warning, external_ref, promoted, imobiliare_mode, alert_message, alert_last_at, alert_operation",
        )
        .eq("organization_id", organizationId)
        .in("property_id", input.propertyIds)),
      readPortalRows(() => admin
        .from("portal_listings")
        .select("property_id, portal, status, last_sync_at, last_error, last_warning, external_id, public_url, portal_offers, imobiliare_mode, valid_to, storia_advert_states, withdraw_reason")
        .eq("organization_id", organizationId)
        .in("property_id", input.propertyIds)),
      readPortalRows(() => admin
        .from("portal_connections")
        .select("portal, status, activated")
        .eq("organization_id", organizationId)),
      readPortalRows(() => admin
        .from("properties")
        .select("id, publish_status, status, deleted_at, assigned_to")
        .eq("organization_id", organizationId)
        .in("id", input.propertyIds)),
      readPortalRows(() => admin
        .from("portal_api_keys")
        .select("portal")
        .eq("organization_id", organizationId)
        .eq("status", "active")),
    ]);
    // Portalurile de tip feed nu au conexiune cu credențiale: sunt „configurate”
    // când există o cheie Habitoo activă cu care pot citi feedul.
    const keyedPortals = new Set((activeKeys ?? []).map((k) => k.portal));
    const feedbackRows = (await readPortalRows(
      () => input.supabase.from("partner_api_publications").select("portal,property_id,status,url,reasons,occurred_at").in("property_id", input.propertyIds),
      Infinity, ["property_id", "portal", "environment"],
    ).catch(() => { throw new Error("Stările portalurilor API nu au putut fi citite."); })).data;


    const { isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
    const eligibleById = new Map(
      (propertyRows ?? []).map((row) => [row.id, isPropertyFeedEligible(row as never)]),
    );

    /**
     * Cerințele pre-publicare per ofertă, încărcate în lot: aceleași reguli
     * pure care blochează publicarea server-side, arătate în grilă ÎNAINTE
     * de selectarea portalului.
     */
    const { loadRequirementSubjects } = await import("@/lib/portals/requirements.server");
    const { validatePortalRequirements } = await import("@/lib/portals/requirements");
    const requirementSubjects = await loadRequirementSubjects(
      admin,
      organizationId,
      input.propertyIds,
    );

    // HC2: ansamblul de care e legat fiecare anunț pe Housera (codul trimis ultima oară, din oferta mediului activ).
    const { houseraLinkedComplex } = await import("@/lib/portals/housera/unit-link");
    const houseraComplexCodeOf = (offers: unknown) => Object.values(houseraLinkedComplex(parsePortalOffers(offers), houseraEnv(process.env)))[0] ?? null;
    const houseraComplexNames = await (await import("@/lib/portals/housera/listing.server")).loadHouseraComplexNames(admin as never, organizationId,
      (listings ?? []).filter((l) => l.portal === "housera").flatMap((l) => { const code = houseraComplexCodeOf(l.portal_offers); return code ? [code] : []; }));
    const houseraComplexNameOf = (offers: unknown): { houseraComplexName?: string } => {
      const code = houseraComplexCodeOf(offers); const name = code ? houseraComplexNames.get(code) : undefined;
      return name ? { houseraComplexName: name } : {};
    };

    const { loadIndexFeedPickups } = await import("@/lib/portals/feed-pickup.server");
    const pickupNow = new Date();
    const feedPickups = await loadIndexFeedPickups(admin as never, PORTALS, pickupNow);

    const properties: Record<string, PropertyPortalCell[]> = {};
    for (const propertyId of input.propertyIds) {
      const feedEligible = eligibleById.get(propertyId) === true;
      properties[propertyId] = PORTALS.filter(
        (portal) =>
          !isPortalCovered(portal.id) && (visiblePortals === null || visiblePortals.has(portal.id)),
      ).map((portal) => {
        const pub = (publications ?? []).find(
          (p) => p.property_id === propertyId && p.portal_key === portal.id,
        );
        const listing = (listings ?? []).find(
          (l) => l.property_id === propertyId && l.portal === portal.id,
        );
        const connection = (connections ?? []).find((c) => c.portal === portal.id);
        const feedback = feedbackRows.find(r => r.portal === portal.id && r.property_id === propertyId);
        const pushSupported = portal.capabilities.includes("publish_listing");
        const connectionReady = portalConnectionReady(portal.id, connection);
        const configured =
          portal.status === "available" &&
          (pushSupported ? connectionReady : keyedPortals.has(portal.id) || connectionReady);

        const listingStatus = listing?.status ?? "not_published";
        const state = deriveState({
          availability: portal.status,
          configured,
          selected: publicationSelected(pub),
          listingStatus,
          publicationStatus: pub?.status ?? null,
          pushSupported,
          feedEligible,
        });
        const notPicked = feedNotPicked({
          pickups: feedPickups,
          portalId: portal.id,
          selected: publicationSelected(pub),
          state: applyPortalFeedback(state, feedback?.status),
          hasPortalFeedback: Boolean(feedback),
          now: pickupNow,
        });
        return {
          ...(notPicked ? { feedNotPicked: notPicked } : {}),
          ...(feedback ? { apiPublication: { portal: feedback.portal, status: feedback.status as import("@/lib/partner-api/feedback").PublicationStatus, url: feedback.url, reasons: feedback.reasons as { code?: string; message: string }[], occurred_at: feedback.occurred_at } } : {}),
          portalId: portal.id,
          ...(portal.id === "imobiliare_ro" ? {
            imobiliareMode: pub?.imobiliare_mode === "imoradar_only" ? "imoradar_only" as const : "combined" as const,
            imobiliareConfirmedMode: listing?.imobiliare_mode === "imoradar_only" ? "imoradar_only" as const : "combined" as const,
          } : {}),
          ...(portal.id === "vrexa" ? { vrexaInactive: vrexaInactiveView(Array.isArray(listing?.portal_offers) ? (listing?.portal_offers as Array<{ status?: string; env?: string }>) : [], vrexaConnectionEnv(null, process.env)) } : {}),
          ...(portal.id === "housera" ? {
            houseraView: houseraWithdrawnView(listingStatus, parsePortalOffers(listing?.portal_offers), listing?.external_id),
            houseraDraftReason: houseraDraftReason(parsePortalOffers(listing?.portal_offers), houseraEnv(process.env)),
            ...houseraComplexNameOf(listing?.portal_offers),
          } : {}),
          ...(portal.id === "storia" ? {
            storiaValidTo: listing?.valid_to ?? null,
            storiaPartiallyExpired: pub?.enabled === true && storiaExpirySummary(listing?.external_id ?? null, listing?.storia_advert_states).partial,
            storiaExpiredDeselected: pub?.enabled !== true && isStoriaExpiredReason(listing?.withdraw_reason),
          } : {}),
          portalName: portalDisplayName(portal.id),
          logo: portal.logo,
          availability: portal.status,
          selected: publicationSelected(pub),
          configured,
          listingStatus,
          state: applyPortalFeedback(state, feedback?.status),
          pushSupported,
          lastSyncAt: listing?.last_sync_at ?? pub?.last_synced_at ?? null,
          lastErrorAt: feedback?.status === "rejected" ? feedback.occurred_at : pub?.alert_last_at ?? listing?.last_sync_at ?? pub?.last_synced_at ?? null,
          errorOperation: pub?.alert_operation ?? null,
          lastError:
            feedback ? feedback.status === "rejected" ? (awaitReason(feedback.reasons)) : null : !pushSupported && state === "error"
              ? "Oferta este selectată, dar nu intră în feed: verifică statusul și publicarea pe site."
              : (() => { const message = pub?.alert_message ?? listing?.last_error ?? pub?.last_error; return message ? safePortalFailureText(message) : null; })(),
          // Avertisment (ex. poze parțiale) doar pe un anunț bifat și publicat, niciodată peste o eroare.
          mediaWarning:
            pub?.enabled === true && (state === "published" || state === "syncing" || state === "in_feed") && !(listing?.last_error ?? pub?.last_error)
              ? (listing?.last_warning ?? pub?.last_warning ?? null)
              : null,
          externalId: listing?.external_id ?? pub?.external_ref ?? null,
          // Imobiliare.ro: linkul se afișează doar din ID-ul real salvat.
          publicUrl:
            portal.id === "imobiliare_ro" && listing?.imobiliare_mode === "imoradar_only" ? null : portal.id === "imobiliare_ro"
              ? imobiliareCardUrl(listing, parsePortalOffers(listing?.portal_offers)[0]?.url ?? null)
              : (feedback ? feedback.status === "published" ? feedback.url : null : listing?.public_url ?? null),
          // Storia: linkurile exportului automat pe OLX, doar cât anunțul e publicat.
          olxLinks: portal.id === "storia" ? visibleOlxLinks(listing?.portal_offers, listingStatus) : [],
          offerLinks: portal.id === "homezz"
            ? homezzOfferLinks(listing?.portal_offers, state)
            : parsePortalOffers(listing?.imobiliare_mode === "imoradar_only" ? [] : listing?.portal_offers).filter((o) => o.label !== "OLX").map((o) => ({
            transaction: o.transaction,
            url: o.url,
            label: o.label ?? null,
          })),
          promotionFlag: portal.supports_promoted_flag === true,
          promoted: portal.supports_promoted_flag === true && pub?.enabled === true && pub?.promoted === true,
          // `is_subscription_active` nu e de încredere: niciun avertisment de abonament pe card.
          publicWarning: null,
          unconfirmedUpdate:
            state === "published" && isUnconfirmedUpdateNote(listing?.last_error ?? null),
          missingRequirements: (() => {
            const subject = requirementSubjects.get(propertyId);
            if (!subject) return [];
            return validatePortalRequirements(portal.id, subject).missing.map((m) => m.label);
          })(),
        };
      });
    }
    const contactAgentIds = [
      ...new Set((propertyRows ?? []).map((row) => row.assigned_to).filter(Boolean)),
    ] as string[];
    const { data: contactAgents } = contactAgentIds.length
      ? await readPortalRows(() => admin.from("profiles").select("id, full_name, email, phone").in("id", contactAgentIds))
      : { data: [] };
    const agentById = new Map((contactAgents ?? []).map((a) => [a.id, a]));
    const contactBlocks: Record<string, string | null> = {};
    for (const row of propertyRows ?? []) {
      const result = resolveListingContact({
        assignedTo: row.assigned_to,
        agent: row.assigned_to ? (agentById.get(row.assigned_to) ?? null) : null,
      });
      contactBlocks[row.id] = result.ok ? null : result.message;
    }
    return { canManage, properties, contactBlocks };
}

export const getPropertiesPortalMatrix = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        propertyIds: z.array(z.string().uuid()).max(100),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PropertyPortalMatrix> => {
    const ctxAuth = context as unknown as AuthContext;
    const { organizationId, superadmin } = await resolvePublishingOrg(ctxAuth, data.organizationId);
    return loadPropertiesPortalMatrix({ organizationId, superadmin, supabase: context.supabase, propertyIds: data.propertyIds });
  });

/** Activează/dezactivează publicarea unei proprietăți pe un portal. */
export const setPropertyPortalSelection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        propertyId: z.string().uuid(),
        portalId: z.string().min(1).max(40),
        enabled: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const definition = getPortalDefinition(data.portalId);
    if (!definition) throw new Error("Portal necunoscut.");
    if (!superadmin && !(await activatedPortalIds(organizationId)).has(definition.id)) {
      throw new Error("Acest portal nu este activat pentru agenția ta.");
    }
    if (definition.status !== "available") {
      return {
        ok: false as const,
        code: "NOT_SUPPORTED",
        message: `Integrarea ${definition.display_name} nu este încă disponibilă.`,
      };
    }

    const admin = await loadAdmin();
    const { data: property } = await admin
      .from("properties")
      .select("id")
      .eq("id", data.propertyId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!property) throw new Error("Proprietatea nu a fost găsită.");

    const { data: listing } = await admin
      .from("portal_listings")
      .select("status, external_id")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .eq("property_id", data.propertyId)
      .maybeSingle();

    // Selectarea consumă un loc de publicare al agentului responsabil.
    if (data.enabled) {
      const { ensurePortalSlotAvailable } = await import("@/lib/portals/slots.server");
      const guard = await ensurePortalSlotAvailable(admin, {
        organizationId,
        portalKey: definition.id,
        portalName: definition.display_name,
        propertyId: data.propertyId,
        actorId: context.userId,
      });
      if (!guard.ok) {
        return { ok: false as const, code: "SLOT_LIMIT", message: guard.message };
      }
    }

    const { error } = await admin.from("portal_publications").upsert(
      {
        organization_id: organizationId,
        property_id: data.propertyId,
        portal_key: definition.id,
        enabled: data.enabled,
        status: data.enabled ? "pending" : "disabled",
        // Momentul retragerii: portalurile de tip feed (ex. Properstar) trebuie
        // să anunțe oferta retrasă câteva zile înainte să dispară din feed.
        withdrawn_at: data.enabled ? null : new Date().toISOString(),
        updated_by: context.userId,
        created_by: context.userId,
      } as never,
      { onConflict: "organization_id,property_id,portal_key" },
    );

    if (error) throw new Error(error.message);

    // Feedul Properstar se citește dintr-un cache per agenție: îl golim imediat,
    // altfel portalul ar mai vedea câteva minute selecția veche.
    if (definition.id === "properstar") {
      const { clearProperstarCache } = await import("@/lib/portals/properstar/cache");
      clearProperstarCache(organizationId);
    }

    await admin.from("audit_logs").insert({
      organization_id: organizationId,
      actor_id: context.userId,
      action: data.enabled ? "portal.selection_enabled" : "portal.selection_disabled",
      entity: "portal_publications",
      entity_id: data.propertyId,
      new_values: { portal_key: definition.id, enabled: data.enabled },
      created_by: context.userId,
    } as never);

    await logOperation({
      organizationId,
      portal: definition.id,
      operation: data.enabled ? "select" : "deselect",
      success: true,
      propertyId: data.propertyId,
      actorId: context.userId,
    });

    /**
     * Deselectarea RETRAGE efectiv oferta de pe portal. Înainte, serverul doar
     * schimba bifa și întorcea `needsWithdraw`, iar anunțul rămânea live.
     */
    if (!data.enabled) {
      const withdrawal = await performPortalWithdraw({
        organizationId,
        actorId: context.userId,
        portalId: definition.id,
        propertyId: data.propertyId,
        externalId: listing?.external_id ?? null,
      });
      return {
        ok: withdrawal.ok,
        enabled: false as const,
        withdrawn: withdrawal.ok && !withdrawal.queued,
        attempted: withdrawal.attempted,
        alreadyWithdrawn: withdrawal.alreadyWithdrawn,
        message: withdrawal.message,
      };
    }

    return {
      ok: true as const,
      enabled: true as const,
      withdrawn: false,
      attempted: false,
      alreadyWithdrawn: false,
      message: null,
    };
  });

/**
 * Publică sau actualizează o proprietate DOAR pe portalurile selectate pentru ea.
 * `mode: "update"` atinge exclusiv portalurile unde oferta este deja publicată.
 */
export const publishPropertyToSelectedPortals = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        propertyId: z.string().uuid(),
        mode: z.enum(["publish", "update"]).default("publish"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const allowedPortals = superadmin ? null : await activatedPortalIds(organizationId);
    const admin = await loadAdmin();

    const [{ data: publications }, { data: listings }] = await Promise.all([
      admin
        .from("portal_publications")
        .select("portal_key")
        .eq("organization_id", organizationId)
        .eq("property_id", data.propertyId)
        .eq("enabled", true),
      admin
        .from("portal_listings")
        .select("portal, status")
        .eq("organization_id", organizationId)
        .eq("property_id", data.propertyId),
    ]);

    const selected = (publications ?? [])
      .map((p) => p.portal_key)
      .filter((key) => {
        if (allowedPortals !== null && !allowedPortals.has(key)) return false;
        const definition = getPortalDefinition(key);
        // Portalurile de tip feed (ex. iMove) nu primesc trimiteri: selecția
        // este suficientă, oferta apare la următoarea citire a feedului.
        return (
          definition?.status === "available" && definition.capabilities.includes("publish_listing")
        );
      });

    if (selected.length === 0) {
      const feedOnly = (publications ?? []).some((p) => {
        const definition = getPortalDefinition(p.portal_key);
        return (
          definition?.status === "available" &&
          !definition.capabilities.includes("publish_listing") &&
          definition.capabilities.includes("feed_pull")
        );
      });
      return {
        ok: false as const,
        code: feedOnly ? "FEED_ONLY" : "NO_SELECTION",
        message: feedOnly
          ? "Portalurile selectate preiau ofertele automat din feed. Nu este nevoie de nicio trimitere."
          : "Nu ai selectat niciun portal disponibil pentru această proprietate.",
        results: [] as {
          portalId: string;
          portalName: string;
          ok: boolean;
          message: string | null;
        }[],
      };
    }

    const results: { portalId: string; portalName: string; ok: boolean; message: string | null }[] =
      [];
    for (const portalId of selected) {
      const published = (listings ?? []).some(
        (l) => l.portal === portalId && (l.status === "published" || l.status === "updated"),
      );
      if (data.mode === "update" && !published) continue;
      const action = published ? "update" : "publish";
      const result = await executeListingAction({
        organizationId,
        actorId: context.userId,
        portalId,
        propertyId: data.propertyId,
        action,
      });
      results.push({
        portalId,
        portalName: portalDisplayName(portalId),
        ok: result.ok,
        message: result.ok ? (result.message ?? result.detail) : result.message,
      });
    }

    if (results.length === 0) {
      return {
        ok: false as const,
        code: "NOTHING_TO_UPDATE",
        message: "Oferta nu este publicată pe niciun portal selectat.",
        results,
      };
    }

    return { ok: results.every((r) => r.ok), code: null, message: null, results };
  });

/* ------------------------------------------------------------------------- */
/* Portaluri de tip feed: previzualizarea exactă a ce vede portalul          */
/* ------------------------------------------------------------------------- */

export type PortalFeedPreview = {
  ok: boolean;
  portalId: string;
  portalName: string;
  feedUrl: string;
  /** Câte oferte sunt selectate pentru portal. */
  selected: number;
  /** Câte oferte intră efectiv în feed. */
  valid: number;
  /** Primele oferte, exact în forma trimisă portalului. */
  sample: ImoveListing[];
  /** Oferte selectate dar excluse, cu motivul exact. */
  excluded: {
    propertyId: string;
    reference: string | null;
    title: string | null;
    reasons: string[];
  }[];
  warnings: { externalId: string; messages: string[] }[];
  /** Portalul are o cheie activă cu care poate citi feedul. */
  hasActiveKey: boolean;
};

/**
 * Previzualizare read-only a feedului unui portal de tip feed (dry-run):
 * nu trimite nimic, nu modifică nimic, doar arată ce ar citi portalul acum.
 */
export const previewPortalFeed = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid(),
        portalId: z.string().min(1).max(40),
        limit: z.number().int().min(1).max(10).default(3),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PortalFeedPreview> => {
    const organizationId = await requireSuperadminOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const definition = getPortalDefinition(data.portalId);
    if (!definition) throw new Error("Portal necunoscut.");
    if (definition.id !== "imove") {
      throw new Error(
        "Previzualizarea de feed este disponibilă doar pentru portalurile de tip feed.",
      );
    }

    const feedUrl = await feedUrlForOrg(definition.id);
    const { buildImoveFeed } = await import("@/lib/portals/imove/feed.server");
    const build = await buildImoveFeed({ organizationId, requestUrl: feedUrl, perPage: 500 });

    const admin = await loadAdmin();
    // Pentru iMove cheia este emisă de portal și salvată criptat de utilizator.
    const { data: connRow } = await admin
      .from("portal_connections")
      .select("portal_credentials_encrypted")
      .eq("organization_id", organizationId)
      .eq("portal", definition.id)
      .maybeSingle();
    const hasCredential = Boolean(connRow?.portal_credentials_encrypted);

    await logOperation({
      organizationId,
      portal: definition.id,
      operation: "feed_preview",
      success: true,
      actorId: context.userId,
    });

    return {
      ok: true,
      portalId: definition.id,
      portalName: portalDisplayName(definition.id),
      feedUrl,
      selected: build.selected,
      valid: build.listings.length,
      sample: build.listings.slice(0, data.limit),
      excluded: build.excluded,
      warnings: build.warnings,
      hasActiveKey: hasCredential,
    };
  });

/* ------------------------------------------------------------------------- */
/* Sursa de adevăr: checkbox-urile din pagina de editare a proprietății      */
/* ------------------------------------------------------------------------- */

export type PortalSelectionOutcome = {
  portalId: string;
  portalName: string;
  /** Ce s-a executat efectiv pentru portal. */
  action: "none" | "selected" | "published" | "updated" | "withdrawn" | "blocked";
  ok: boolean;
  message: string | null;
  /** Cod/status tehnic folosit de workerul bulk pentru politica de retry. */
  code?: string | null;
  httpStatus?: number | null;
  retryAfterMs?: number | null;
};

const applySelectionSchema = z.object({
  organizationId: z.string().uuid().optional(),
  propertyId: z.string().uuid(),
  selections: z
    .array(
      z.object({
        portalId: z.string().min(1).max(40),
        enabled: z.boolean(),
        /** Doar portalurile cu promovare prin flag (ex. Romimo); lipsă = neschimbat. */
        promoted: z.boolean().optional(),
        /** Bifă de promovare apăsată pe card: limita atinsă oprește cererea înainte de coadă. */
        promotionToggle: z.boolean().optional(),
        oferaIntent: z.enum(["activate", "resend"]).optional(),
        imobiliarePromotions: imobiliarePromotionChangesSchema.optional(),
        imobiliareMode: imobiliarePublicationModeSchema.optional(),
      }),
    )
    .max(40),
  /** Sincronizează portalurile rămase bifate (după salvarea datelor proprietății). */
  syncExisting: z.boolean().default(false),
});

/**
 * Aplică intenția utilizatorului (checkbox-uri) asupra portalurilor unei proprietăți.
 *
 * Diferența față de starea salvată decide acțiunea reală:
 *  - false → true  = publicare (portal push) / intrare în feed (portal feed);
 *  - true  → true  = actualizare doar dacă s-a cerut sincronizarea;
 *  - true  → false = retragere (portal push) / ieșire din feed (portal feed);
 *  - false → false = nimic.
 *
 * Eșecul unui portal nu anulează operațiunile reușite pe celelalte.
 */
export const applyPropertyPortalSelection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => applySelectionSchema.parse(input))
  .handler(
    async ({ data, context }): Promise<{ ok: boolean; results: PortalSelectionOutcome[] }> => {
      const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
        context as unknown as AuthContext,
        data.organizationId,
      );
      await assertPortalPropertyAccess({
        organizationId,
        propertyId: data.propertyId,
        agentOnly,
        userId: context.userId,
      });
      return await applyPortalSelectionForOrg({
        organizationId,
        superadmin,
        actorId: context.userId,
        data,
      });
    },
  );

/**
 * Nucleul publicării pe portalurile selectate, fără verificări de permisiuni
 * (apelantul le-a făcut deja). Separat de server function ca să fie testabil.
 */
export async function applyPortalSelectionForOrg(input: {
  organizationId: string;
  superadmin: boolean;
  actorId: string;
  data: z.infer<typeof applySelectionSchema>;
  /** Motivul retragerii (automatizări: status_sold, status_rented, archived). */
  withdrawReason?: string;
  /** Worker bulk: mică pauză între portaluri pentru a evita rafalele de cereri. */
  pauseBetweenPortalsMs?: number;
  /** Publication worker: the deselection was already saved when the job was queued. */
  deselectedAtEnqueue?: boolean;
}): Promise<{ ok: boolean; results: PortalSelectionOutcome[] }> {
  {
    const { organizationId, superadmin, actorId, data } = input;
    const allowedPortals = superadmin ? null : await activatedPortalIds(organizationId);
    const admin = await loadAdmin();
    // IP4: agenția demonstrativă nu bifează niciun portal; debifările (retragerile) trec.
    if (data.selections.some((selection) => selection.enabled)) {
      const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
      await assertReviewDemoAllows(organizationId, "publish", admin);
    }

    const { data: property } = await admin
      .from("properties")
      .select("id, assigned_to, development_id")
      .eq("id", data.propertyId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!property) throw new Error("Proprietatea nu a fost găsită.");
    // Contactul anunțului = agentul responsabil; fără telefon, publicarea se blochează.
    const { data: contactAgent } = property.assigned_to
      ? await admin
          .from("profiles")
          .select("full_name, email, phone")
          .eq("id", property.assigned_to)
          .maybeSingle()
      : { data: null };
    const listingContact = resolveListingContact({
      assignedTo: property.assigned_to,
      agent: contactAgent ?? null,
    });

    const [
      { data: publications },
      { data: listings },
      { data: connections },
      { data: activeKeys },
    ] = await Promise.all([
      admin
        .from("portal_publications")
        .select("portal_key, enabled, promoted, imobiliare_mode")
        .eq("organization_id", organizationId)
        .eq("property_id", data.propertyId),
      admin
        .from("portal_listings")
        .select("portal, status, external_id, imobiliare_mode")

        .eq("organization_id", organizationId)
        .eq("property_id", data.propertyId),
      admin
        .from("portal_connections")
        .select("portal, status, activated, settings")
        .eq("organization_id", organizationId),
      admin
        .from("portal_api_keys")
        .select("portal")
        .eq("organization_id", organizationId)
        .eq("status", "active"),
    ]);
    const keyedPortals = new Set((activeKeys ?? []).map((k) => k.portal));
    const { pendingDeactivation, portalDeactivatingMessage, PORTAL_WITHDRAW_UNKNOWN } = await import("@/lib/portals/deactivated-withdraw");

    const results: PortalSelectionOutcome[] = [];
    // Câmpurile obligatorii blochează doar publicările noi; cele active rămân.
    let completenessMessage: string | null | undefined;
    const missingRequired = async () => {
      if (completenessMessage === undefined) {
        const { loadPropertyCompleteness } = await import("@/lib/property-completeness.server");
        completenessMessage = (await loadPropertyCompleteness(admin as never, data.propertyId)).message;
      }
      return completenessMessage;
    };

    for (const [wantedIndex, wanted] of data.selections.entries()) {
      if (wantedIndex > 0 && input.pauseBetweenPortalsMs) {
        await new Promise((resolve) => setTimeout(resolve, input.pauseBetweenPortalsMs));
      }
      const definition = getPortalDefinition(wanted.portalId);
      if (!definition) {
        // RG2: o retragere cerută nu se sare în tăcere, nici când portalul nu mai există în Habitoo.
        if (!wanted.enabled && (publications ?? []).some((p) => p.portal_key === wanted.portalId && p.enabled)) {
          results.push({ portalId: wanted.portalId, portalName: wanted.portalId, action: "blocked", ok: false, message: PORTAL_WITHDRAW_UNKNOWN });
        }
        continue;
      }
      /**
       * Fiecare portal se procesează INDEPENDENT. Fără acest try/catch, o
       * excepție dintr-un adaptor (validare Storia, token expirat, portal
       * nereachable) ieșea din buclă și oprea publicarea pe toate celelalte
       * portaluri, iar utilizatorul vedea un singur mesaj generic de eroare.
       */
      try {
        if (
          wanted.enabled &&
          !(publications ?? []).some((p) => p.portal_key === definition.id && p.enabled) &&
          !(listings ?? []).some((l) => l.portal === definition.id && l.status === "published")
        ) {
          const blockedBy = await missingRequired();
          if (blockedBy) {
            results.push({ portalId: definition.id, portalName: portalDisplayName(definition.id), action: "blocked", ok: false, message: blockedBy, code: "missing_required" });
            continue;
          }
        }
        // Fără publicare push și fără feed: nu există nicio cale reală de publicare.
        if (wanted.enabled && !portalCanPublish(definition.id)) {
          results.push({
            portalId: definition.id,
            portalName: portalDisplayName(definition.id),
            action: "blocked",
            ok: false,
            message: publishUnavailableMessage(definition.id),
          });
          continue;
        }
        // RG2: un portal care așteaptă dezactivarea de după retrageri nu mai primește publicări.
        if (wanted.enabled && pendingDeactivation((connections ?? []).find((c) => c.portal === definition.id)?.settings)) {
          results.push({ portalId: definition.id, portalName: portalDisplayName(definition.id), action: "blocked", ok: false, message: portalDeactivatingMessage(definition.display_name) });
          continue;
        }
        // Portalurile neactivate pentru agenție sunt respinse la publicare, nu ignorate silențios.
        // RG2: retragerea trece mai departe și pe un portal dezactivat, ca anunțul să nu rămână bifat și vizibil pe portal.
        if (wanted.enabled && allowedPortals !== null && !allowedPortals.has(definition.id) && !(definition.id==='storia'&&property.development_id)) {
          {
            const message = `${definition.display_name} nu este activat pentru agenția ta.`;
            await persistListingFailure(admin, {
              organizationId,
              portalKey: definition.id,
              propertyId: data.propertyId,
              actorId,
              message,
            });
            results.push({
              portalId: definition.id,
              portalName: portalDisplayName(definition.id),
              action: "blocked",
              ok: false,
              message,
            });
          }
          continue;
        }
        const name = definition.display_name;
        const previous = selectionWasEnabled({
          savedEnabled: (publications ?? []).find((p) => p.portal_key === definition.id)?.enabled,
          wantedEnabled: wanted.enabled,
          ...(input.deselectedAtEnqueue ? { deselectedAtEnqueue: true } : {}),
        });
        const savedPublication = (publications ?? []).find((p) => p.portal_key === definition.id);
        const savedListing = (listings ?? []).find((l) => l.portal === definition.id);
        const imobiliareMode: ImobiliarePublicationMode | undefined = definition.id === "imobiliare_ro"
          ? wanted.imobiliareMode ?? (savedPublication?.imobiliare_mode === "imoradar_only" ? "imoradar_only" : "combined") : undefined;
        const imobiliareModeChanged = definition.id === "imobiliare_ro" && wanted.imobiliareMode !== undefined
          && wanted.imobiliareMode !== (savedListing?.imobiliare_mode ?? "combined");

        if (definition.status !== "available") {
          if (wanted.enabled) {
            results.push({
              portalId: definition.id,
              portalName: name,
              action: "blocked",
              ok: false,
              message: `Integrarea ${name} nu este încă disponibilă.`,
            });
          } else if (previous) {
            // RG2: nici această retragere nu se sare în tăcere.
            results.push({ portalId: definition.id, portalName: name, action: "blocked", ok: false, message: `${name}: ${PORTAL_WITHDRAW_UNKNOWN}` });
          }
          continue;
        }

        if (wanted.enabled && !listingContact.ok && !(definition.id === "ofera" && wanted.oferaIntent === "activate")) {
          results.push({
            portalId: definition.id,
            portalName: name,
            action: "blocked",
            ok: false,
            message: listingContact.message,
          });
          continue;
        }

        const pushSupported = definition.capabilities.includes("publish_listing");
        const connectionReady = portalConnectionReady(
          definition.id,
          (connections ?? []).find((c) => c.portal === definition.id),
        );
        // Portalurile de tip feed sunt „configurate” fie prin cheia Habitoo activă,
        // fie prin cheia API a portalului salvată pe conexiune (ex. iMove).
        const configured = pushSupported
          ? connectionReady
          : keyedPortals.has(definition.id) || connectionReady;

        const published = (listings ?? []).some(
          (l) => l.portal === definition.id && (l.status === "published" || l.status === "updated"),
        );

        // A. false → false: nimic (IM8: Imobiliare.ro retras local, dar cu external_id → reapelăm retragerea).
        if (!wanted.enabled && !previous && !shouldRewithdrawInactive({
          portalId: definition.id,
          listingStatus: savedListing?.status ?? null,
          externalId: (savedListing as { external_id?: string | null } | undefined)?.external_id ?? null,
          publicationEnabled: savedPublication?.enabled ?? null,
          publicationMode: savedPublication?.imobiliare_mode ?? null,
        })) continue;

        // Locuri de publicare: doar trecerea neselectat → selectat consumă un loc.
        if (wanted.enabled && !previous && !imobiliarePortalDecidesSlots(definition.id, imobiliareMode, wanted.imobiliarePromotions)) {
          const { ensurePortalSlotAvailable } = await import("@/lib/portals/slots.server");
          const guard = await ensurePortalSlotAvailable(admin, {
            organizationId,
            portalKey: definition.id,
            portalName: name,
            propertyId: data.propertyId,
            actorId,
          });
          if (!guard.ok) {
            await persistListingFailure(admin, {
              organizationId,
              portalKey: definition.id,
              propertyId: data.propertyId,
              actorId,
              message: guard.message,
            });
            results.push({
              portalId: definition.id,
              portalName: name,
              action: "blocked",
              ok: false,
              message: guard.message,
            });
            continue;
          }
        }

        // Development copies: Storia only as a developer-account unit, never an agency advert/job.
        if (definition.id === "storia" && property.development_id) {
          const { applyDevelopmentCopyStoria } = await import("@/lib/portals/storia/development.server");
          results.push(await applyDevelopmentCopyStoria(admin as never, { organizationId, propertyId: data.propertyId, enabled: wanted.enabled, actorId, withdrawReason: input.withdrawReason ?? null }));
          continue;
        }

        // Intenția se salvează întotdeauna când se schimbă.
        if (wanted.enabled !== previous || (definition.id === "imobiliare_ro" && wanted.imobiliareMode !== undefined)) {
          const { error } = await admin.from("portal_publications").upsert(
            {
              organization_id: organizationId,
              property_id: data.propertyId,
              portal_key: definition.id,
              enabled: wanted.enabled,
              ...(definition.id === "imobiliare_ro" ? { imobiliare_mode: wanted.enabled ? imobiliareMode : null } : {}),
              status: wanted.enabled ? "pending" : "disabled",
              withdrawn_at: wanted.enabled ? null : new Date().toISOString(),
              // Retragerea șterge promovarea salvată.
              ...(wanted.enabled ? {} : { promoted: false }),
              ...(wanted.enabled
                ? { withdraw_reason: null }
                : input.withdrawReason
                  ? { withdraw_reason: input.withdrawReason }
                  : {}),
              updated_by: actorId,
              created_by: actorId,
            } as never,

            { onConflict: "organization_id,property_id,portal_key" },
          );
          if (error) throw new Error(error.message);

          // Feedul Properstar se citește dintr-un cache per agenție: îl golim imediat,
          // altfel portalul ar mai vedea câteva minute selecția veche.
          if (definition.id === "properstar") {
            const { clearProperstarCache } = await import("@/lib/portals/properstar/cache");
            clearProperstarCache(organizationId);
          }

          await admin.from("audit_logs").insert({
            organization_id: organizationId,
            actor_id: actorId,
            action: wanted.enabled ? "portal.selection_enabled" : "portal.selection_disabled",
            entity: "portal_publications",
            entity_id: data.propertyId,
            old_values: { portal: definition.id, selected: previous },
            new_values: { portal: definition.id, selected: wanted.enabled },
            created_by: actorId,
          } as never);
          await logOperation({
            organizationId,
            portal: definition.id,
            operation: wanted.enabled ? "select" : "deselect",
            success: true,
            propertyId: data.propertyId,
            actorId,
          });
        }

        /**
         * D. true → false: retragere reală. Se apelează portalul de fiecare dată
         * când portalul suportă push ȘI există o listare cu `external_id`,
         * indiferent de statusul local („pending", „error" nu mai sar apelul).
         */
        if (!wanted.enabled) {
          const listingRow = (listings ?? []).find((l) => l.portal === definition.id);
          const withdrawal = await performPortalWithdraw({
            organizationId,
            actorId,
            portalId: definition.id,
            propertyId: data.propertyId,
            externalId:
              (listingRow as { external_id?: string | null } | undefined)?.external_id ?? null,
            ...(input.withdrawReason ? { withdrawReason: input.withdrawReason } : {}),
          });
          if (withdrawal.ok && !withdrawal.queued) {
            const { clearDeselectedPortalError } = await import("@/lib/portals/deselect-cleanup");
            await clearDeselectedPortalError(admin as never, {
              organizationId,
              propertyId: data.propertyId,
              portalId: definition.id,
            });
          }
          results.push({
            portalId: definition.id,
            portalName: name,
            action: withdrawal.ok ? withdrawal.queued ? "selected" : "withdrawn" : "blocked",
            ok: withdrawal.ok,
            message: withdrawal.message,
          });
          continue;
        }

        // Portal neconfigurat: intenția rămâne salvată, statusul rămâne nepublicat.
        if (!configured) {
          const message = superadmin
            ? `${name} nu este configurat. Configurează portalul din Superadmin → Portaluri.`
            : `${name} nu este încă pregătit de administratorul platformei.`;
          await persistListingFailure(admin, {
            organizationId,
            portalKey: definition.id,
            propertyId: data.propertyId,
            actorId,
            message,
          });
          results.push({
            portalId: definition.id,
            portalName: name,
            action: "blocked",
            ok: false,
            message,
          });
          continue;
        }

        // Portalurile de tip feed nu primesc trimiteri: selecția este suficientă.
        if (!pushSupported && definition.capabilities.includes("feed_pull")) {
          results.push({
            portalId: definition.id,
            portalName: name,
            action: previous ? "none" : "selected",
            ok: true,
            message: previous ? null : `${name}: oferta intră în feed.`,
          });
          continue;
        }

        // B. true → true: actualizare doar când s-a cerut sincronizarea, ÎNSĂ
        // doar dacă oferta este efectiv publicată pe portal. Dacă listarea este
        // retrasă sau nu a plecat niciodată cu succes, bifa rămasă activă trebuie
        // să declanșeze o publicare, nu „nicio schimbare".
        const promotionFlag = definition.supports_promoted_flag === true;
        const plan = promotionPlan({
          flag: promotionFlag,
          enabled: wanted.enabled,
          published,
          previous,
          savedPromoted:
            (publications ?? []).find((p) => p.portal_key === definition.id)?.promoted === true,
          wantedPromoted: wanted.promoted,
        });
        const promoOp = plan.operation;

        const hasImobiliareChanges = definition.id === "imobiliare_ro" && Object.keys(wanted.imobiliarePromotions ?? {}).length > 0;
        if (previous && published && !data.syncExisting && !promoOp && !hasImobiliareChanges && !imobiliareModeChanged) {
          results.push({
            portalId: definition.id,
            portalName: name,
            action: "none",
            ok: true,
            message: null,
          });
          continue;
        }

        const action = published || (definition.id === "imobiliare_ro" && savedListing?.external_id && savedListing.imobiliare_mode === "imoradar_only") ? "update" : "publish";
        // O schimbare doar la „Promovat” pe un anunț publicat = actualizare etichetată în jurnal.
        const promotionOnly = plan.promotionOnlyUpdate;
        const res = await executeListingAction({
          organizationId,
          actorId,
          portalId: definition.id,
          propertyId: data.propertyId,
          action,
          ...(definition.id === "ofera" ? { oferaIntent: wanted.oferaIntent } : {}),
          ...(promotionFlag ? { promoted: plan.promoted } : {}),
          ...(definition.id === "imobiliare_ro" && wanted.imobiliarePromotions ? { imobiliarePromotions: wanted.imobiliarePromotions } : {}),
          ...(definition.id === "imobiliare_ro" ? { imobiliareMode, imobiliareModeChanged } : {}),
          ...(promotionOnly && promoOp ? { operationLabel: promoOp } : {}),
        });
        results.push({
          portalId: definition.id,
          portalName: name,
          action: res.ok ? (action === "update" ? "updated" : "published") : "blocked",
          ok: res.ok,
          message: res.ok
            ? `${name}: ${action === "update" ? "actualizat" : "publicat"}.${res.promotionErrors?.length ? " " + res.promotionErrors.map((error) => error.message).join("; ") : ""}${res.mediaWarning ? ` Avertisment: ${res.mediaWarning}` : ""}`
            : withPortalPrefixOnce([name, definition.display_name], res.message),
          ...(!res.ok ? { code: res.code, httpStatus: res.httpStatus ?? null, retryAfterMs: res.retryAfterMs ?? null } : {}),
        });
      } catch (error) {
        // Izolare per portal: un portal cu probleme nu oprește procesarea celorlalte.
        const { toPortalError } = await import("@/lib/portals/errors");
        const portalError = toPortalError(error);
        const reason = error instanceof Error ? error.message : portalError.message;
        results.push({
          portalId: definition.id,
          portalName: portalDisplayName(definition.id),
          action: "blocked",
          ok: false,
          message: withPortalPrefixOnce([definition.display_name], reason),
          code: portalError.code,
        });
        await logOperation({
          organizationId,
          portal: definition.id,
          operation: "apply_selection",
          success: false,
          errorCode: portalError.code,
          errorMessage: reason,
          propertyId: data.propertyId,
          actorId,
        }).catch(() => undefined);
      }
    }

    return { ok: results.every((r) => r.ok), results };
  }
}

/** Lista agențiilor pentru panourile de portaluri, după autorizare (Superadmin). */
export async function listPortalOrganizationsCore(data?: { operationalOnly?: boolean | undefined; includeOrganizationId?: string | undefined }): Promise<{ id: string; name: string; statusLabel?: string }[]> {
    const admin = await loadAdmin();
    const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
    const rows = await readCompleteRows((from, to) => admin.from("organizations")
      .select("id, name, status, is_trial, archived_at, subscription_expires_at").order("name").order("id").range(from, to));
    const now = Date.now();
    return rows.filter((o) => !isPartnerApiSandboxAgency(o.id))
      .filter((o) => !data?.operationalOnly || isOperationalAgency(o, now) || o.id === data.includeOrganizationId)
      .map((o) => ({ id: o.id, name: o.name,
        ...(data?.operationalOnly && !isOperationalAgency(o, now) ? {
          statusLabel: o.archived_at || (o.status !== "active" && o.status !== "trial")
            ? orgStatusBadge(o).label : subscriptionState(o, now).kind === "expired" ? "Expirată" : orgStatusBadge(o).label,
        } : {}),
      }));
}

/** Agențiile disponibile în panoul Superadmin → Portaluri. */
export const listPortalOrganizations = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({
    operationalOnly: z.boolean().default(false),
    includeOrganizationId: z.string().uuid().optional(),
  }).optional().parse(input))
  .handler(async ({ data, context }): Promise<{ id: string; name: string; statusLabel?: string }[]> => {
    await requireSuperadmin(context as unknown as AuthContext);
    return listPortalOrganizationsCore(data);
  });

/** Ofertele unei agenții, pentru selecția de portaluri din Superadmin. */
export const listOrgPropertiesForPortals = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid(),
        search: z.string().trim().max(120).optional(),
        limit: z.number().int().min(1).max(50).default(25),
      })
      .parse(input),
  )
  .handler(
    async ({ data, context }): Promise<{ id: string; title: string; city: string | null }[]> => {
      const organizationId = await requireSuperadminOrg(
        context as unknown as AuthContext,
        data.organizationId,
      );
      const admin = await loadAdmin();
      let query = admin
        .from("properties")
        .select("id, title, city")
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(data.limit);
      const search = data.search?.replace(/[%,()]/g, " ").trim();
      if (search) query = query.ilike("title", `%${search}%`);
      const { data: rows } = await query;
      return (rows ?? []).map((r) => ({ id: r.id, title: r.title, city: r.city ?? null }));
    },
  );

/* ------------------------------------------------------------------------- */
/* Backfill linkuri publice Storia                                           */
/* ------------------------------------------------------------------------- */

/**
 * Citește `/meta` pentru anunțurile Storia existente și salvează linkul public
 * (`state.url`) plus slugul extras din el (`ADSLUG:<slug>`), care este puntea
 * sigură dintre notificările de mesaje și oferta din CRM.
 *
 * Necesar o singură dată pentru anunțurile publicate înainte de introducerea
 * coloanei `public_url`; ulterior linkul se salvează automat la publicare și
 * din notificările de ciclu de viață. Superadmin-only.
 */
export const backfillStoriaPublicUrls = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();
    const { parseAdvertRefs, readAdvertMeta, storiaAdSlugFromUrl, withStoriaAdSlug } =
      await import("@/lib/portals/storia/adverts.server");

    let query = admin
      .from("portal_listings")
      .select("id, organization_id, property_id, external_id, public_url")
      .eq("portal", "storia");
    if (data.organizationId) query = query.eq("organization_id", data.organizationId);
    const { data: rows } = await query;

    const results: {
      propertyId: string;
      url: string | null;
      adSlug: string | null;
      externalId: string | null;
    }[] = [];

    for (const row of rows ?? []) {
      const refs = parseAdvertRefs(row.external_id);
      let url: string | null = null;
      for (const uuid of [refs.sale, refs.rent].filter(Boolean) as string[]) {
        const meta = await readAdvertMeta(row.organization_id, uuid).catch(() => null);
        if (meta?.url) {
          url = meta.url;
          break;
        }
      }
      const adSlug = storiaAdSlugFromUrl(url);
      const externalId = adSlug ? withStoriaAdSlug(row.external_id, adSlug) : row.external_id;
      if (url) {
        await admin
          .from("portal_listings")
          .update({ public_url: url, external_id: externalId } as never)
          .eq("id", row.id);
      }
      results.push({ propertyId: row.property_id, url, adSlug, externalId });
    }

    return { checked: (rows ?? []).length, results };
  });

/* ------------------------------------------------------------------------- */
/* Backfill linkuri publice Imobiliare.ro                                    */
/* ------------------------------------------------------------------------- */

export type ImobiliareBackfillRow = {
  propertyId: string;
  externalId: string | null;
  reference: string | null;
  state: string | null;
  url: string | null;
  /** Ce s-a întâmplat cu rândul: salvat, neschimbat sau motivul refuzului. */
  outcome: "saved" | "unchanged" | "draft" | "no_reference" | "error";
  message: string | null;
};

/**
 * Citește la portal fiecare anunț Imobiliare.ro cu referință salvată și scrie
 * `public_url` DOAR când portalul raportează `state = "online"`. Un anunț în
 * ciornă nu produce nicio scriere: nu ștergem și nu inventăm linkuri.
 *
 * `data.id` (id-ul numeric al anunțului la portal) NU are coloană în
 * `portal_listings`; nu adăugăm una, doar îl raportăm ca lipsă.
 * Superadmin-only.
 */
export const backfillImobiliarePublicUrls = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const admin = await loadAdmin();
    const { parseImobiliareReferences } = await import("@/lib/portals/imobiliare/references");
    const { readImobiliareListingState } = await import("@/lib/portals/adapters/imobiliare.server");
    const definition = getPortalDefinition("imobiliare_ro");
    if (!definition) throw new Error("Portal necunoscut.");

    let query = admin
      .from("portal_listings")
      .select("id, organization_id, property_id, external_id, public_url")
      .eq("portal", "imobiliare_ro")
      .not("external_id", "is", null);
    if (data.organizationId) query = query.eq("organization_id", data.organizationId);
    const { data: rows } = await query;

    const contexts = new Map<string, Awaited<ReturnType<typeof buildContext>>["ctx"]>();
    const results: ImobiliareBackfillRow[] = [];

    for (const row of rows ?? []) {
      const reference = parseImobiliareReferences(row.external_id)[0] ?? null;
      if (!reference) {
        results.push({
          propertyId: row.property_id,
          externalId: row.external_id,
          reference: null,
          state: null,
          url: null,
          outcome: "no_reference",
          message: "Rândul nu are o referință utilizabilă la portal.",
        });
        continue;
      }
      let ctx = contexts.get(row.organization_id);
      if (!ctx) {
        ctx = (await buildContext(row.organization_id, definition)).ctx;
        contexts.set(row.organization_id, ctx);
      }
      const state = await readImobiliareListingState(ctx, reference);
      if (!state.ok) {
        results.push({
          propertyId: row.property_id,
          externalId: row.external_id,
          reference,
          state: null,
          url: null,
          outcome: "error",
          message: state.message,
        });
        continue;
      }
      if (state.state !== "online" || !state.url) {
        // Ciornă sau lipsă adresă: nu scriem nimic, nici ștergere.
        results.push({
          propertyId: row.property_id,
          externalId: row.external_id,
          reference,
          state: state.state,
          url: state.url,
          outcome: "draft",
          message: `Portalul raportează starea „${state.state ?? "necunoscută"}”: nu s-a scris nimic.`,
        });
        continue;
      }
      if (!shouldSaveBackfilledUrl(state.state, state.url, row.public_url ?? null)) {
        results.push({
          propertyId: row.property_id,
          externalId: row.external_id,
          reference,
          state: state.state,
          url: state.url,
          outcome: "unchanged",
          message: null,
        });
        continue;
      }
      await admin
        .from("portal_listings")
        .update({ public_url: state.url } as never)
        .eq("id", row.id);
      results.push({
        propertyId: row.property_id,
        externalId: row.external_id,
        reference,
        state: state.state,
        url: state.url,
        outcome: "saved",
        message: null,
      });
    }

    return {
      checked: (rows ?? []).length,
      saved: results.filter((r) => r.outcome === "saved").length,
      /** Nu există coloană pentru id-ul numeric al anunțului la portal. */
      numericPortalIdColumn: null as null,
      results,
    };
  });

/**
 * AUTO-PRELUNGIRE STORIA — suprascriere per proprietate.
 *
 * `properties.storia_auto_renew`:
 *   null  = moștenește setarea agenției (`organizations.storia_auto_republish`);
 *   true  = auto-prelungire activată explicit pentru acest anunț;
 *   false = auto-prelungire dezactivată explicit pentru acest anunț.
 *
 * Setarea globală de agenție rămâne implicitul pentru proprietățile fără
 * suprascriere; cele două coexistă.
 */
export type StoriaAutoRenewRow = {
  /** null = moștenește; altfel suprascrierea explicită. */
  override: boolean | null;
  /** Setarea agenției, folosită când nu există suprascriere. */
  agencyDefault: boolean;
  /** Valoarea efectivă rezultată. */
  effective: boolean;
};

export const getPropertyStoriaAutoRenew = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<StoriaAutoRenewRow> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const { readPropertyStoriaAutoRenew } = await import("@/lib/portals/storia/auto-renew-property.server");
    return readPropertyStoriaAutoRenew({ organizationId, propertyId: data.propertyId });
  });

export const setPropertyStoriaAutoRenew = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        organizationId: z.string().uuid().optional(),
        propertyId: z.string().uuid(),
        /** null = revine la setarea agenției. */
        override: z.boolean().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; queued: boolean }> => {
    const { organizationId, agentOnly, superadmin } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const { writePropertyStoriaAutoRenew } = await import("@/lib/portals/storia/auto-renew-property.server");
    return writePropertyStoriaAutoRenew({ organizationId, propertyId: data.propertyId, override: data.override, actorId: context.userId, superadmin });
  });

/* ------------------- coada durabilă de publicare (portal_publish_jobs) ------------------- */

export type PortalEnqueueResult = {
  portalId: string;
  portalName: string;
  queued: boolean;
  message: string | null;
};

/**
 * Înscrie câte un job per portal și răspunde imediat; nu rulează nimic pe portal.
 * Validările rapide (permisiuni, activare, contact, sloturi) rămân aici.
 */
export const enqueuePortalPublishJobs = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => applySelectionSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ results: PortalEnqueueResult[] }> => {
    const { organizationId, superadmin, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({
      organizationId,
      propertyId: data.propertyId,
      agentOnly,
      userId: context.userId,
    });
    const { enqueuePublishJobsForOrg } = await import("@/lib/portals/publish-enqueue.server");
    return enqueuePublishJobsForOrg({
      organizationId,
      superadmin,
      actorId: context.userId,
      data,
      loadAdmin,
      activatedPortalIds,
    });
  });

export type PropertyPublishJobView = {
  portalId: string;
  status: "queued" | "running" | "done" | "error";
  ok: boolean | null;
  action: string | null;
  message: string | null;
  finishedAt: string | null;
  id: string;
};

/** Joburile recente ale proprietății (active + ultimele finalizate). */
export const getPropertyPublishJobs = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<PropertyPublishJobView[]> => {
    const { organizationId } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    const admin = await loadAdmin();
    const { data: rows } = await admin
      .from("portal_publish_jobs")
      .select("id, portal_key, status, result_ok, result_action, result_message, finished_at")
      .eq("organization_id", organizationId)
      .eq("property_id", data.propertyId)
      .order("created_at", { ascending: false })
      .limit(40);
    return (rows ?? []).map((r) => ({
      id: r.id,
      portalId: r.portal_key,
      status: r.status as PropertyPublishJobView["status"],
      ok: r.result_ok,
      action: r.result_action,
      message: r.result_message,
      finishedAt: r.finished_at,
    }));
  });

/** „Verifică din nou” pentru OLX.ro (cont prepaid): doar citiri de stare + activare din pachet existent. */
export const recheckOlxDirectListing = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(
      context as unknown as AuthContext,
      data.organizationId,
    );
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { pollOlxPendingListings } = await import("@/lib/portals/adapters/olx-direct.server");
    return pollOlxPendingListings({ organizationId, propertyId: data.propertyId });
  });

/** HomeZZ: completează linkul Lajumate (ad-info cel mult o dată pe minut per anunț, după 10 minute de la publicare). */
export const refreshHomezzLajumateLinks = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { refreshHomezzLajumate } = await import("@/lib/portals/homezz/listing.server");
    return refreshHomezzLajumate(organizationId, data.propertyId).catch(() => ({ checked: 0, saved: 0 }));
  });

const homezzPromoInput = z.object({
  organizationId: z.string().uuid().optional(), propertyId: z.string().uuid(),
  internalId: z.string().regex(/^\d+$/).max(30), promotionId: z.number().int().positive(), confirmed: z.literal(true),
});

/** HomeZZ: promovarea activă și cele disponibile ale agentului anunțului (cel mult o citire pe minut per anunț). */
export const getHomezzPromotions = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { loadHomezzPromotions, homezzPromoDeps } = await import("@/lib/portals/homezz/promotions.server");
    // Erorile nu se ascund: cardul afișează mesajul exact.
    try {
      const offers = await loadHomezzPromotions(await homezzPromoDeps(), organizationId, data.propertyId);
      return { offers: offers ?? [], error: null as string | null };
    } catch (e) {
      return { offers: [], error: `Promovările HomeZZ nu au putut fi citite: ${e instanceof Error ? e.message : "eroare necunoscută"}` };
    }
  });

/** HomeZZ: aplică o promovare din pachetul agenției (confirmare obligatorie, fără reîncercare automată). */
export const promoteHomezzListing = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => homezzPromoInput.parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { promoteHomezzAd, homezzPromoDeps } = await import("@/lib/portals/homezz/promotions.server");
    return promoteHomezzAd(await homezzPromoDeps(), { organizationId, propertyId: data.propertyId, internalId: data.internalId, promotionId: data.promotionId, confirmed: data.confirmed });
  });

/** HomeZZ: oprește promovarea activă (`replace-ad-promotion` cu `new_internal_id=0`). */
export const stopHomezzListingPromotion = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => homezzPromoInput.parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { stopHomezzPromotion, homezzPromoDeps } = await import("@/lib/portals/homezz/promotions.server");
    return stopHomezzPromotion(await homezzPromoDeps(), { organizationId, propertyId: data.propertyId, internalId: data.internalId, promotionId: data.promotionId, confirmed: data.confirmed });
  });

/** HomeZZ: linia de statistici a anunțului publicat (get-stats cel mult o dată la 10 minute per anunț); `null` la eroare. */
export const getHomezzListingStats = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { loadHomezzStatsLine, homezzStatsDeps } = await import("@/lib/portals/homezz/stats.server");
    const line = await homezzStatsDeps().then((d) => loadHomezzStatsLine(d, organizationId, data.propertyId)).catch(() => null);
    return { line };
  });

/** Vrexa: citește starea de moderare la deschiderea tabului (cel mult o dată pe minut per anunț). */
export const refreshVrexaListingStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { refreshVrexaOnOpen, vrexaStatusDeps } = await import("@/lib/portals/vrexa/status.server");
    return vrexaStatusDeps().then((d) => refreshVrexaOnOpen(d, organizationId, data.propertyId)).catch(() => ({ refreshed: false }));
  });

/** Verificarea IP-ului de ieșire al releului, după autorizare (Superadmin). */
export async function checkPortalRelayIpCore() {
    const { checkRelayIp } = await import("./portals/relay.server");
    const result = await checkRelayIp();
    if (result.ok || result.reason !== "not_configured") {
      const { recordRelayResponse } = await import("./portals/relay-health.server");
      await recordRelayResponse(result.ok || result.reason !== "unreachable");
    }
    return result;
}

/** SuperAdmin: verifică IP-ul de ieșire al releului portalurilor (doar citire). */
export const checkPortalRelayIp = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    return checkPortalRelayIpCore();
  });

export const getPortalRelayHealth = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { data, error } = await context.supabase.from("portal_relay_health").select("responding,last_checked_at,paused_until").eq("id", true).maybeSingle();
    if (error) throw new Error("Starea releului nu a putut fi citită.");
    return data;
  });

const storiaBulkSchema = z.object({
  organizationId: z.string().uuid().optional(),
  propertyIds: z.array(z.string().uuid()).min(1).max(1000),
});

/** Preview for the bulk dialog: nothing is written. */
export const previewStoriaAutoRenewBulk = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => storiaBulkSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    const admin = await loadAdmin();
    const { loadStoriaAutoRenewBulkPlan } = await import("@/lib/portals/storia/auto-renew.server");
    const plan = await loadStoriaAutoRenewBulkPlan(admin, { organizationId, propertyIds: data.propertyIds, agentOnly, userId: context.userId });
    return { sendNow: plan.sendNow.length, saveOnly: plan.saveOnly.length, forbidden: plan.forbidden.length };
  });

/** Bulk `storia_auto_renew` (null = agency default) + one queue start for active adverts. */
export const setStoriaAutoRenewBulk = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => storiaBulkSchema.extend({ override: z.boolean().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { organizationId, agentOnly, superadmin } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    const admin = await loadAdmin();
    const { loadStoriaAutoRenewBulkPlan, enqueueStoriaAutoRenewBulk } = await import("@/lib/portals/storia/auto-renew.server");
    const plan = await loadStoriaAutoRenewBulkPlan(admin, { organizationId, propertyIds: data.propertyIds, agentOnly, userId: context.userId });
    if (plan.forbidden.length) throw new Error(PORTAL_AGENT_NOT_RESPONSIBLE);
    const ids = [...plan.sendNow, ...plan.saveOnly];
    const { error } = await admin.from("properties").update({ storia_auto_renew: data.override } as never)
      .eq("organization_id", organizationId).in("id", ids);
    if (error) throw new Error(error.message);
    await enqueueStoriaAutoRenewBulk(admin, { organizationId, propertyIds: plan.sendNow, actorId: context.userId, superadmin });
    return { sent: plan.sendNow.length, saved: plan.saveOnly.length };
  });
