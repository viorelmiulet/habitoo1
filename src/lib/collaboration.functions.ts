/**
 * Colaborare Habitoo — funcțiile de server ale paginii web. Logica stă în `collaboration-core.server.ts`
 * (comună cu aplicația de telefon); aici sunt doar validarea cererii și accesul la agenția activă.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { collaborationCommissionSchema, resolveCollaborationCommission } from "@/lib/collaboration-commission";
import {
  OFFERABLE_STATUSES,
  collaborationBlockSchema,
  collaborationFiltersSchema,
  collaborationMessageSchema,
  collaborationReportSchema,
  collaborationStatusSchema,
  createCollaborationProposalSchema,
  requireParticipation,
  CollaborationDuplicateError,
  type CollaborationRepresentative,
  type CollaborationActor as Actor,
  type CollaborationOffer,
  type CollaborationProposal,
  type CollaborationProposalDetail,
} from "./collaboration";
import type { SearchPlaceOption } from "./search-places";

export { COLLAB_REPORT_DETAILS_MAX, COLLAB_REPORT_REASONS, COLLAB_REPORT_SENT, COLLAB_STATUS_LABELS } from "./collaboration";
export type {
  CollaborationFilters,
  CollaborationOffer,
  CollaborationProposal,
  CollaborationProposalDetail,
  CollaborationProposalStatus,
  CollaborationThreadMessage,
} from "./collaboration";

type AuthContext = {
  supabase: unknown;
  userId: string;
};

const core = () => import("./collaboration-core.server");

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function loadActor(context: AuthContext): Promise<Actor> {
  return (await core()).loadActor(context);
}

export const listCollaborationOffers = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => collaborationFiltersSchema.parse(data ?? {}))
  .handler(async ({ context, data }): Promise<{ offers: CollaborationOffer[]; total: number }> =>
    (await core()).listCollaborationOffersCore((context as AuthContext).userId, data));

export const getCollaborationOffer = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<CollaborationOffer | null> =>
    (await core()).getCollaborationOfferCore((context as AuthContext).userId, data));

/** Orașele și tipurile disponibile în ofertele de colaborare, pentru filtre. */
export const getCollaborationFacets = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(
    async ({ context }): Promise<{ places: SearchPlaceOption[]; cities: string[]; types: string[]; participating: boolean; agencies: { id: string; name: string }[] }> =>
      (await core()).getCollaborationFacetsCore((context as AuthContext).userId),
  );

export const listCollaborationProposals = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(
    async ({ context }): Promise<{ outgoing: CollaborationProposal[]; incoming: CollaborationProposal[] }> =>
      (await core()).listCollaborationProposalsCore((context as AuthContext).userId),
  );

export const createCollaborationProposal = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => createCollaborationProposalSchema.parse(data))
  .handler(async ({ context, data }): Promise<{ id: string }> =>
    (await core()).createCollaborationProposalCore((context as AuthContext).userId, data));

export const getCollaborationProposal = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<CollaborationProposalDetail> =>
    (await core()).getCollaborationProposalCore((context as AuthContext).userId, data));

export const postCollaborationMessage = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => collaborationMessageSchema.parse(data))
  .handler(async ({ context, data }): Promise<{ ok: true }> =>
    (await core()).postCollaborationMessageCore((context as AuthContext).userId, data));

export const setCollaborationProposalStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => collaborationStatusSchema.parse(data))
  .handler(async ({ context, data }): Promise<{ ok: true }> =>
    (await core()).setCollaborationProposalStatusCore((context as AuthContext).userId, data));

/** IP3: raportează propunerea echipei Habitoo, ca tichet. */
export const reportCollaborationProposal = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => collaborationReportSchema.parse(data))
  .handler(async ({ context, data }): Promise<{ ticketId: string; repeated: boolean }> =>
    (await core()).reportCollaborationProposalCore(context as AuthContext, data));

/** IP3: blochează sau deblochează cealaltă agenție a propunerii (numai administratorul agenției). */
export const setCollaborationBlock = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => collaborationBlockSchema.parse(data))
  .handler(async ({ context, data }): Promise<CollaborationProposalDetail> =>
    (await core()).setCollaborationBlockCore(context as AuthContext, data));

/* ========================================================================
 * COLABORAREA CA „PORTAL" ÎN FILA PUBLICARE A PROPRIETĂȚII
 * Sursa de adevăr rămâne pe `properties`: `collaboration`,
 * `collab_commission_percent`, `collab_terms`. Nicio coloană nouă.
 * ====================================================================== */

export type PropertyCollaborationRow = {
  /** Agenția participă la Colaborare Habitoo (comutatorul global din Setări). */
  participating: boolean;
  enabled: boolean;
  commissionPercent: number | null;
  defaultCommissionPercent: number | null;
  terms: string | null;
  /** Statusul proprietății permite expunerea către alte agenții. */
  offerable: boolean;
  /**
   * CD1: oferta din aceeași agenție care reprezintă grupul de duplicate. La un anunț aflat în Colaborare înseamnă că
   * acesta nu apare în listă; la unul neoferit, că pornirea ar fi refuzată. `null` = anunțul nu este duplicat.
   */
  representative: CollaborationRepresentative | null;
};

async function loadOwnProperty(actor: Actor, propertyId: string) {
  const admin = await loadAdmin();
  const { data: property, error } = await admin
    .from("properties")
    .select(
      "id,organization_id,assigned_to,status,deleted_at,collaboration,collab_commission_percent,collab_terms",
    )
    .eq("id", propertyId)
    .maybeSingle();
  if (error) throw error;
  if (!property || property.organization_id !== actor.organizationId || property.deleted_at) {
    throw new Error("Proprietatea nu este disponibilă.");
  }
  return property;
}

/** Rândul „Colaborare Habitoo” al unui anunț din agenția apelantului. Comun cu aplicația de telefon. */
export async function readPropertyCollaboration(context: AuthContext, propertyId: string): Promise<PropertyCollaborationRow> {
  const actor = await loadActor(context);
  const property = await loadOwnProperty(actor, propertyId);
  // O citire eșuată a grupării nu ascunde rândul Colaborare: lipsește doar textul despre reprezentantă.
  const representative = actor.collaborationEnabled
    ? await (await core()).collaborationRepresentativeOf(actor.organizationId, property.id, property.collaboration === true).catch(() => null)
    : null;
  return {
    representative,
    participating: actor.collaborationEnabled,
    enabled: property.collaboration === true,
    commissionPercent: property.collab_commission_percent ?? null,
    defaultCommissionPercent: actor.collaborationDefaultCommissionPercent,
    terms: property.collab_terms ?? null,
    offerable: OFFERABLE_STATUSES.includes(
      property.status as (typeof OFFERABLE_STATUSES)[number],
    ),
  };
}

/**
 * Scrie bifa de colaborare, cu aceleași verificări pentru site și pentru aplicația de telefon.
 * `keepDetails` (telefonul, care nu editează comisionul și condițiile): valorile salvate rămân neatinse,
 * iar activarea le folosește pe ele sau comisionul standard al agenției.
 */
export async function writePropertyCollaboration(
  context: AuthContext,
  data: { propertyId: string; enabled: boolean; commissionPercent?: number | null | undefined; terms?: string | null | undefined; keepDetails?: boolean },
): Promise<{ ok: true; enabled: boolean }> {
  const actor = await loadActor(context);
  requireParticipation(actor);
  const property = await loadOwnProperty(actor, data.propertyId);
  const keep = data.keepDetails === true;

  const commissionPercent = resolveCollaborationCommission(
    keep ? property.collab_commission_percent : data.commissionPercent,
    actor.collaborationDefaultCommissionPercent,
  );
  if (data.enabled && commissionPercent === null) {
    throw new Error("Completează comisionul oferit pentru colaborare.");
  }
  // CD1: pornirea de către agent este refuzată când grupul are deja o reprezentantă. O ofertă deja pornită își
  // poate salva în continuare comisionul și condițiile.
  if (data.enabled && property.collaboration !== true) {
    const representative = await (await core()).collaborationRepresentativeOf(actor.organizationId, property.id, false);
    if (representative) throw new CollaborationDuplicateError(representative);
  }

  const admin = await loadAdmin();
  const { error } = await admin
    .from("properties")
    .update({
      collaboration: data.enabled,
      // Dezactivarea agentului e o decizie explicită: activarea automată n-o mai suprascrie.
      collaboration_opted_out: !data.enabled,
      ...(keep
        ? data.enabled ? { collab_commission_percent: commissionPercent } : {}
        : {
            collab_commission_percent: data.enabled ? commissionPercent : null,
            collab_terms: data.enabled ? (data.terms ?? null) : null,
          }),
      updated_by: actor.userId,
    })
    .eq("id", data.propertyId)
    .eq("organization_id", actor.organizationId);
  if (error) throw error;
  return { ok: true, enabled: data.enabled };
}

export type SetPropertyCollaborationResult =
  | { ok: true; enabled: boolean }
  | { ok: false; message: string; representative: CollaborationRepresentative };

/** Salvarea de pe site: refuzul CD1 vine ca răspuns, cu oferta reprezentantă, ca fișa să poată arăta linkul către ea. */
export async function savePropertyCollaboration(context: AuthContext, data: Parameters<typeof writePropertyCollaboration>[1]): Promise<SetPropertyCollaborationResult> {
  try {
    return await writePropertyCollaboration(context, data);
  } catch (error) {
    if (error instanceof CollaborationDuplicateError) return { ok: false, message: error.message, representative: error.representative };
    throw error;
  }
}

export const getPropertyCollaboration = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<PropertyCollaborationRow> => readPropertyCollaboration(context as AuthContext, data.propertyId));

export const setPropertyCollaboration = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        enabled: z.boolean(),
        commissionPercent: collaborationCommissionSchema.optional(),
        terms: z.string().trim().max(2000).nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }): Promise<SetPropertyCollaborationResult> =>
    savePropertyCollaboration(context as AuthContext, { propertyId: data.propertyId, enabled: data.enabled, commissionPercent: data.commissionPercent, terms: data.terms }));

/** Comutatorul agenției „Activează colaborarea automat pe anunțuri” (doar admin). */
export const setCollaborationAutoEnabled = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ enabled: z.boolean() }).parse(data))
  .handler(async ({ context, data }): Promise<{ ok: true; activated: number; skipped: number }> => {
    const actor = await loadActor(context as AuthContext);
    requireParticipation(actor);
    const userClient = (context as AuthContext).supabase as {
      rpc: (fn: "is_org_admin") => PromiseLike<{ data: boolean | null; error: unknown }>;
    };
    const { data: isAdmin, error: roleError } = await userClient.rpc("is_org_admin");
    if (roleError || isAdmin !== true) {
      throw new Error("Doar administratorul agenției poate schimba această setare.");
    }
    const admin = await loadAdmin();
    const { error } = await admin
      .from("organizations")
      .update({ collaboration_auto_enabled: data.enabled })
      .eq("id", actor.organizationId);
    if (error) throw error;
    let activated = 0;
    let skipped = 0;
    if (data.enabled) {
      // CD1: pornirea în grup nu dă eroare; anunțurile deja reprezentate rămân în portofoliu și se numără ca sărite.
      const hiddenBefore = await (await core()).collaborationHiddenCount(actor.organizationId).catch(() => null);
      const { data: n, error: rpcError } = await admin.rpc("collaboration_auto_activate", {
        _org: actor.organizationId,
        _actor: actor.userId,
        _source: "toggle_enabled",
      });
      if (rpcError) throw rpcError;
      activated = n ?? 0;
      const hiddenAfter = hiddenBefore === null ? null : await (await core()).collaborationHiddenCount(actor.organizationId).catch(() => null);
      skipped = hiddenBefore === null || hiddenAfter === null ? 0 : Math.min(activated, Math.max(0, hiddenAfter - hiddenBefore));
    }
    return { ok: true, activated, skipped };
  });
