/**
 * PI2 — cererea de activare „cu confirmarea portalului” și panoul agenției. Regulile stau în nuclee cu dependențe
 * primite, ca testele să le ruleze fără bază de date reală; funcțiile de la final le leagă de date.
 * Nu se trimite niciun e-mail către portal: portalul confirmă contul direct echipei Habitoo.
 */
import {
  CONFIRMATION_CONSENT_REQUIRED,
  CONFIRMATION_CUI_REQUIRED,
  CONFIRMATION_NOTHING_TO_CANCEL,
  confirmationConsentText,
  confirmationMoment,
  confirmationState,
  type PortalConfirmationPanelData,
  type PortalConfirmationStats,
} from "@/lib/portals/portal-confirmation";
import { missingBucharestSector } from "@/lib/bucharest-sector";
import { orgPrintedCui } from "@/lib/company-vat";
import { portalStateBucket, type PortalSelectionState } from "@/lib/portals/portal-state";

export const CONFIRMATION_ALREADY_ACTIVE = "Portalul este deja activat pentru agenția ta.";
export const CONFIRMATION_UNKNOWN_PORTAL = "Portal necunoscut.";

export type ConfirmationRequestInput = { organizationId: string; userId: string; portalId: string; portalName: string; consent: boolean };

export type ConfirmationDeps = {
  now: () => string;
  org: (organizationId: string) => Promise<{ name: string | null; cui: string | null } | null>;
  activated: (organizationId: string, portalId: string) => Promise<boolean>;
  pendingRequestId: (organizationId: string, portalId: string) => Promise<string | null>;
  /** `duplicate` = o altă cerere în așteptare a apărut între timp (indexul unic din baza de date). */
  insertRequest: (row: { organizationId: string; portalId: string; requestedBy: string; consentText: string; acceptedAt: string }) => Promise<{ id: string } | { duplicate: true }>;
  cancelPending: (organizationId: string, portalId: string, actorId: string, at: string) => Promise<string | null>;
  /** Notificarea existentă din clopoțelul SuperAdmin și e-mailul către căsuța platformei. */
  announce: (input: { requestId: string; organizationId: string; organizationName: string | null; portalId: string; portalName: string; actorId: string }) => Promise<void>;
  audit: (entry: { organizationId: string; actorId: string; action: string; requestId: string; values: Record<string, unknown> }) => Promise<void>;
};

/** Cererea agenției: fără bifă sau fără CUI se refuză înainte de orice scriere; o cerere în așteptare nu se dublează. */
export async function requestPortalConfirmationCore(deps: ConfirmationDeps, input: ConfirmationRequestInput) {
  if (!input.consent) throw new Error(CONFIRMATION_CONSENT_REQUIRED);
  const org = await deps.org(input.organizationId);
  if (!org?.cui?.trim()) throw new Error(CONFIRMATION_CUI_REQUIRED);
  if (await deps.activated(input.organizationId, input.portalId)) throw new Error(CONFIRMATION_ALREADY_ACTIVE);
  if (await deps.pendingRequestId(input.organizationId, input.portalId)) return { ok: true as const, alreadyPending: true as const, providerNotify: null };

  const acceptedAt = deps.now();
  const consentText = confirmationConsentText(input.portalName);
  const inserted = await deps.insertRequest({ organizationId: input.organizationId, portalId: input.portalId, requestedBy: input.userId, consentText, acceptedAt });
  if ("duplicate" in inserted) return { ok: true as const, alreadyPending: true as const, providerNotify: null };

  await deps.audit({
    organizationId: input.organizationId, actorId: input.userId, action: "portal.activation_requested", requestId: inserted.id,
    values: { portal: input.portalId, status: "pending", consent_text: consentText, consent_accepted_at: acceptedAt, consent_accepted_by: input.userId },
  });
  await deps.announce({ requestId: inserted.id, organizationId: input.organizationId, organizationName: org.name, portalId: input.portalId, portalName: input.portalName, actorId: input.userId });
  return { ok: true as const, alreadyPending: false as const, providerNotify: null };
}

/** „Anulează cererea”: numai cererea în așteptare a agenției; nimic altceva nu se schimbă. */
export async function cancelPortalConfirmationCore(deps: ConfirmationDeps, input: { organizationId: string; userId: string; portalId: string }) {
  const id = await deps.cancelPending(input.organizationId, input.portalId, input.userId, deps.now());
  if (!id) throw new Error(CONFIRMATION_NOTHING_TO_CANCEL);
  await deps.audit({ organizationId: input.organizationId, actorId: input.userId, action: "portal.activation_request_cancelled", requestId: id, values: { portal: input.portalId, status: "cancelled" } });
  return { ok: true as const };
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function liveConfirmationDeps(): Promise<ConfirmationDeps> {
  const db = await admin();
  return {
    now: () => new Date().toISOString(),
    org: async (organizationId) => {
      const { data, error } = await db.from("organizations").select("name, cui").eq("id", organizationId).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    activated: async (organizationId, portalId) => {
      const { data, error } = await db.from("portal_connections").select("activated").eq("organization_id", organizationId).eq("portal", portalId).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.activated === true;
    },
    pendingRequestId: async (organizationId, portalId) => {
      const { data, error } = await db.from("portal_activation_requests").select("id").eq("organization_id", organizationId).eq("portal", portalId).eq("status", "pending").limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.id ?? null;
    },
    insertRequest: async (row) => {
      const { data, error } = await db.from("portal_activation_requests").insert({
        organization_id: row.organizationId, portal: row.portalId, status: "pending", requested_by: row.requestedBy,
        consent_text: row.consentText, consent_accepted_at: row.acceptedAt, consent_accepted_by: row.requestedBy,
      } as never).select("id").maybeSingle();
      if (error?.code === "23505") return { duplicate: true as const };
      if (error?.message.includes("PORTAL_CONFIRMATION_CUI_REQUIRED")) throw new Error(CONFIRMATION_CUI_REQUIRED);
      if (error?.message.includes("PORTAL_CONFIRMATION_UNAVAILABLE")) throw new Error(CONFIRMATION_UNKNOWN_PORTAL);
      if (error || !data) throw new Error(error?.message ?? "Cererea nu a putut fi salvată.");
      return { id: data.id };
    },
    cancelPending: async (organizationId, portalId, actorId, at) => {
      const { data, error } = await db.from("portal_activation_requests")
        .update({ status: "cancelled", resolved_by: actorId, resolved_at: at } as never)
        .eq("organization_id", organizationId).eq("portal", portalId).eq("status", "pending").select("id");
      if (error) throw new Error(error.message);
      return data?.[0]?.id ?? null;
    },
    announce: async ({ requestId, organizationName, portalName, actorId }) => {
      const [{ data: supers }, { data: profile }] = await Promise.all([
        db.from("user_roles").select("user_id").eq("role", "superadmin"),
        db.from("profiles").select("full_name").eq("id", actorId).maybeSingle(),
      ]);
      const ids = [...new Set((supers ?? []).map((row) => row.user_id))];
      if (ids.length > 0) {
        await db.from("notifications").insert(ids.map((userId) => ({
          organization_id: null, user_id: userId, type: "portal_activation_request", title: `Cerere activare ${portalName}`,
          body: `${organizationName ?? "O agenție"} a cerut activarea portalului ${portalName} (${profile?.full_name ?? "administrator agenție"}).`,
          link: "/superadmin/portals", created_by: actorId,
        })) as never);
      }
      // E-mailul merge numai în căsuța platformei; nu aruncă și nu schimbă rezultatul cererii.
      const { notifyPortalActivationRequest } = await import("@/lib/portal-activation-email.server");
      await notifyPortalActivationRequest({ requestId, portalName, providerNotify: null });
    },
    audit: async (entry) => {
      await db.from("audit_logs").insert({
        organization_id: entry.organizationId, actor_id: entry.actorId, action: entry.action, entity: "portal_activation_requests",
        entity_id: entry.requestId, new_values: entry.values, created_by: entry.actorId,
      } as never);
    },
  };
}

export async function requestPortalConfirmation(input: ConfirmationRequestInput) {
  return requestPortalConfirmationCore(await liveConfirmationDeps(), input);
}

/** Portalul cu confirmare din lista cererii; un portal ascuns agențiilor nu este în listă, deci este „necunoscut”. */
async function confirmationPortal(portalId: string) {
  const { getPortalDefinition } = await import("@/lib/portals/registry");
  const definition = getPortalDefinition(portalId);
  if (!definition || definition.status !== "available" || definition.activation !== "portal_confirmation" || !definition.confirmation) throw new Error(CONFIRMATION_UNKNOWN_PORTAL);
  return { id: definition.id as string, name: definition.display_name, config: definition.confirmation };
}

export async function loadPortalConfirmationPanel(organizationId: string, portalId: string): Promise<PortalConfirmationPanelData> {
  const portal = await confirmationPortal(portalId);
  const db = await admin();
  const [org, connection, requests] = await Promise.all([
    db.from("organizations").select("cui, company_vat_payer").eq("id", organizationId).maybeSingle(),
    db.from("portal_connections").select("activated").eq("organization_id", organizationId).eq("portal", portal.id).maybeSingle(),
    db.from("portal_activation_requests").select("status, requested_at, rejection_reason").eq("organization_id", organizationId).eq("portal", portal.id)
      .neq("status", "cancelled").order("requested_at", { ascending: false }).limit(1),
  ]);
  const failed = org.error ?? connection.error ?? requests.error;
  if (failed) throw new Error(failed.message);
  const latest = requests.data?.[0] ?? null;
  const state = confirmationState(connection.data?.activated === true, latest);
  return {
    portalId: portal.id,
    name: portal.name,
    state,
    accountUrl: portal.config.accountUrl,
    rules: portal.config.rules,
    consentText: confirmationConsentText(portal.name),
    cui: orgPrintedCui(org.data),
    requestedAt: state === "pending" && latest ? confirmationMoment(latest.requested_at) : null,
    rejectionReason: state === "rejected" ? (latest?.rejection_reason?.trim() || null) : null,
    listingLimit: portal.config.listingLimit,
    portalStep: portal.config.panelStep,
  };
}

/** Câte anunțuri sunt publicate pe portal, după starea publicării (grupa „Publicate” a site-ului). */
export function countPublishedOnPortal(states: Iterable<readonly { portalId: string; state: PortalSelectionState }[]>, portalId: string): number {
  let published = 0;
  for (const cells of states) if (cells.some((cell) => cell.portalId === portalId && portalStateBucket(cell.state) === "published")) published += 1;
  return published;
}

type SectorRow = { id: string; reference: string | null; title: string | null; county: string | null; city: string | null; locality_siruta_code: number | string | null };
export const MISSING_SECTOR_LIST_LIMIT = 50;
/** Anunțurile din București fără sector (regula din PI1), cu primele 50 pentru listă. */
export function missingSectorSummary(rows: readonly SectorRow[]): PortalConfirmationStats["missingSector"] {
  const missing = rows.filter(missingBucharestSector);
  return {
    count: missing.length,
    items: missing.slice(0, MISSING_SECTOR_LIST_LIMIT).map((row) => ({ id: row.id, label: [row.reference, row.title?.trim() || "Anunț fără titlu"].filter(Boolean).join(" · ") })),
  };
}

/** Statusurile din care un anunț poate fi publicat. */
const PUBLISHABLE_STATUSES = ["active", "reserved", "negotiation"] as const;

export async function loadPortalConfirmationStats(organizationId: string, portalId: string): Promise<PortalConfirmationStats> {
  const portal = await confirmationPortal(portalId);
  const db = await admin();
  const { computeOrgPortalStates } = await import("@/lib/portals.functions");
  const states = await computeOrgPortalStates(organizationId, { portalIds: new Set([portal.id]) });
  const rows: SectorRow[] = [];
  if (portal.config.sectorRequired) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("properties").select("id, reference, title, county, city, locality_siruta_code")
        .eq("organization_id", organizationId).is("deleted_at", null).in("status", PUBLISHABLE_STATUSES).ilike("county", "%bucure%")
        .order("reference", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as SectorRow[]));
      if ((data ?? []).length < 1000) break;
    }
  }
  return { published: countPublishedOnPortal(states.values(), portal.id), limit: portal.config.listingLimit, missingSector: missingSectorSummary(rows) };
}

export async function cancelPortalConfirmation(input: { organizationId: string; userId: string; portalId: string }) {
  const portal = await confirmationPortal(input.portalId);
  return cancelPortalConfirmationCore(await liveConfirmationDeps(), { ...input, portalId: portal.id });
}
