/**
 * Colaborare Habitoo (MLS intern între agențiile din platformă) — logica de server, una singură pentru
 * pagina web (`collaboration.functions.ts`) și pentru aplicația de telefon (`mobile-collaboration.server.ts`).
 *
 * Reguli de vizibilitate — aplicate server-side, cu proiecție explicită de
 * coloane, pentru că RLS nu poate restrânge coloanele unei linii:
 *  - o agenție vede DOAR proprietățile ALTOR agenții marcate
 *    `collaboration = true`, active și nearhivate, și numai dacă AMBELE
 *    agenții participă la colaborare (`organizations.collaboration_enabled`);
 *  - nu se expun niciodată date confidențiale ale agenției sursă: proprietar,
 *    telefon intern, note interne, agent asignat, sursă, comision intern;
 *  - propunerile și mesajele sunt protejate suplimentar de RLS: le văd doar
 *    cele două agenții implicate.
 */
import { displayLocality } from "@/lib/locality-name";
import { buildSearchPlaces, type SearchPlaceOption } from "./search-places";
import { COLLABORATION_COPY_EXCLUSION, isDevelopmentCopy, PARTNER_OFFERS_PAGE_SIZE, PARTNER_OFFER_SORTS } from "@/lib/partner-offers";
import {
  COLLAB_BLOCKED,
  COLLAB_BLOCK_ADMIN_ONLY,
  COLLAB_BLOCK_FAILED,
  COLLAB_CONTACT_FOREIGN,
  COLLAB_LEAD_FOREIGN,
  COLLAB_NO_AGENCY,
  COLLAB_OFFER_UNAVAILABLE,
  COLLAB_PROPOSAL_MISSING,
  COLLAB_STATUS_LABELS,
  OFFERABLE_STATUSES,
  COLLABORATION_VISIBLE_FIELD,
  type CollaborationRepresentative,
  collaborationModeration,
  collaborationNotificationLink,
  collaborationReportTicket,
  collaborationPartnerVisible,
  requireCollaborationRing,
  requireParticipation,
  type CollaborationActor as Actor,
  type CollaborationFilters,
  type CollaborationOffer,
  type CollaborationProposal,
  type CollaborationProposalDetail,
  type CollaborationProposalStatus,
  type CollaborationReportReason,
  type CreateCollaborationProposalInput,
} from "./collaboration";
import { reviewDemoTicketSubject } from "./review-demo";

/** Bucketul de media al proprietăților (constantă locală: fără import de client browser). */
const MEDIA_BUCKET = "property-media";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadActor(context: { userId: string }): Promise<Actor> {
  const admin = await loadAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  const organizationId = profile?.organization_id ?? null;
  if (!organizationId) {
    throw new Error(COLLAB_NO_AGENCY);
  }
  const { data: org } = await admin
    .from("organizations")
    .select("collaboration_enabled,collab_default_commission_percent,review_demo")
    .eq("id", organizationId)
    .maybeSingle();
  return {
    userId: context.userId,
    organizationId,
    reviewDemo: org?.review_demo === true,
    // IP5: o agenție demonstrativă participă mereu, dar numai în cercul agențiilor demonstrative; setarea ei rămâne oprită
    // în baza de date, ca nicio altă citire (statistici, analize, liste) să nu o ia drept participantă.
    collaborationEnabled: org?.review_demo === true ? true : org?.collaboration_enabled !== false,
    collaborationDefaultCommissionPercent: org?.collab_default_commission_percent ?? null,
  };
}

/**
 * CD1: reprezentanta unui anunț din agenția apelantului, sau `null` când anunțul nu este duplicatul altuia.
 * `enabled` = anunțul este deja în Colaborare (se citește grupul lui); altfel se întreabă ce reprezentantă ar avea
 * dacă ar intra acum. Regula este numai în baza de date; aici doar se citește.
 */
export async function collaborationRepresentativeOf(organizationId: string, propertyId: string, enabled: boolean): Promise<CollaborationRepresentative | null> {
  const admin = await loadAdmin();
  let representativeId: string | null = null;
  if (enabled) {
    const { data, error } = await admin.from("collaboration_offer_index").select("representative_id,hidden").eq("property_id", propertyId).maybeSingle();
    if (error) throw error;
    representativeId = data?.hidden === true ? data.representative_id : null;
  } else {
    const { data, error } = await admin.rpc("collaboration_duplicate_of", { _property: propertyId });
    if (error) throw error;
    representativeId = typeof data === "string" ? data : null;
  }
  if (!representativeId || representativeId === propertyId) return null;
  const { data: row, error } = await admin.from("properties").select("id,reference").eq("id", representativeId).eq("organization_id", organizationId).maybeSingle();
  if (error) throw error;
  return row ? { id: row.id, reference: row.reference ?? null } : null;
}

/** CD1: câte oferte ale agenției nu apar în Colaborare fiindcă sunt reprezentate de alta. */
export async function collaborationHiddenCount(organizationId: string): Promise<number> {
  const admin = await loadAdmin();
  const { count, error } = await admin.from("collaboration_offer_index").select("property_id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("hidden", true);
  if (error) throw error;
  return count ?? 0;
}

/**
 * IP3: blocările active ale unei agenții, în ambele sensuri. `mine` = agențiile blocate de ea, `theirs` = cele care au
 * blocat-o. O citire eșuată oprește cererea: fără ea, o ofertă ascunsă ar putea apărea.
 */
export async function collaborationBlocks(organizationId: string): Promise<{ mine: Set<string>; theirs: Set<string>; any: Set<string> }> {
  const admin = await loadAdmin();
  const { data, error } = await admin
    .from("collaboration_blocks")
    .select("blocker_organization_id,blocked_organization_id")
    .is("removed_at", null)
    .or(`blocker_organization_id.eq.${organizationId},blocked_organization_id.eq.${organizationId}`);
  if (error) throw error;
  const mine = new Set<string>();
  const theirs = new Set<string>();
  for (const row of data ?? []) {
    if (row.blocker_organization_id === organizationId) mine.add(row.blocked_organization_id);
    else theirs.add(row.blocker_organization_id);
  }
  return { mine, theirs, any: new Set([...mine, ...theirs]) };
}

/** Agențiile care participă la colaborare, fără agenția curentă și fără cele cu o blocare activă, în oricare sens. */
async function participatingOrgIds(
  actor: Actor,
): Promise<Map<string, { name: string; city: string | null; logoPath?: string | null }>> {
  const admin = await loadAdmin();
  const { data, error } = await admin
    .from("organizations")
    .select("id,name,city,status,archived_at,collaboration_enabled,logo_path,review_demo")
    .neq("id", actor.organizationId);
  if (error) throw error;
  const blocked = (await collaborationBlocks(actor.organizationId)).any;
  const map = new Map<string, { name: string; city: string | null; logoPath?: string | null }>();
  for (const org of data ?? []) {
    if (blocked.has(org.id)) continue;
    // IP4, IP5: ofertele unei agenții demonstrative apar numai altei agenții demonstrative, iar ale unei agenții
    // obișnuite numai agențiilor obișnuite, orice ar spune setările.
    if (!collaborationPartnerVisible(actor, org)) continue;
    if (org.archived_at) continue;
    if (org.status !== "active" && org.status !== "trial") continue;
    map.set(org.id, { name: org.name, city: displayLocality(org.city), logoPath: org.logo_path });
  }
  return map;
}

/** Coloanele publicabile ale unei oferte de colaborare. Nimic confidențial. */
const OFFER_COLUMNS =
  "id,organization_id,reference,title,description,property_type,transaction_kind,status,price,currency,for_sale,for_rent,sale_price,rent_price,rooms,bathrooms,surface,usable_surface,land_surface,floor,build_year,city,county,district,features,utilities,collab_commission_percent,collab_terms,updated_at";

type OfferRow = {
  id: string;
  organization_id: string;
  reference: string | null;
  title: string;
  description: string | null;
  property_type: string;
  transaction_kind: string;
  status: string;
  price: number | null;
  currency: string;
  for_sale: boolean;
  for_rent: boolean;
  sale_price: number | null;
  rent_price: number | null;
  rooms: number | null;
  bathrooms: number | null;
  surface: number | null;
  usable_surface: number | null;
  land_surface: number | null;
  floor: number | null;
  build_year: number | null;
  city: string | null;
  county: string | null;
  district: string | null;
  features: string[] | null;
  utilities: string[] | null;
  collab_commission_percent: number | null;
  collab_terms: string | null;
  updated_at: string;
};

/** URL-uri semnate pentru fotografiile publicabile ale unor proprietăți. */
async function signedImages(
  propertyIds: string[],
  perProperty = Infinity,
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (propertyIds.length === 0) return result;
  const admin = await loadAdmin();
  const { data } = await admin
    .from("property_images")
    .select("property_id,storage_path,position,is_primary")
    .in("property_id", propertyIds)
    .eq("is_confidential", false)
    .eq("include_in_publish", true)
    .order("position", { ascending: true });

  const grouped = new Map<string, string[]>();
  for (const row of data ?? []) {
    if (!row.storage_path) continue;
    const list = grouped.get(row.property_id) ?? [];
    if (row.is_primary) list.unshift(row.storage_path);
    else list.push(row.storage_path);
    grouped.set(row.property_id, list);
  }

  const paths: string[] = [];
  grouped.forEach((list) => paths.push(...list.slice(0, perProperty)));
  if (paths.length === 0) return result;

  const { data: signed } = await admin.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 60 * 60);
  const byPath = new Map<string, string>();
  for (const item of signed ?? []) {
    if (item.path && item.signedUrl) byPath.set(item.path, item.signedUrl);
  }
  grouped.forEach((list, propertyId) => {
    const urls = list
      .slice(0, perProperty)
      .map((p) => byPath.get(p))
      .filter((u): u is string => Boolean(u));
    if (urls.length > 0) result.set(propertyId, urls);
  });
  return result;
}

function mapOffer(
  row: OfferRow,
  agency: { name: string; city: string | null },
  images: string[],
  myProposalCount: number,
): CollaborationOffer {
  return {
    id: row.id,
    agencyId: row.organization_id,
    reference: row.reference,
    title: row.title,
    description: row.description,
    propertyType: row.property_type,
    transactionKind: row.transaction_kind,
    status: row.status,
    price: row.price,
    currency: row.currency,
    forSale: Boolean(row.for_sale),
    forRent: Boolean(row.for_rent),
    salePrice: row.sale_price,
    rentPrice: row.rent_price,
    rooms: row.rooms,
    bathrooms: row.bathrooms,
    surface: row.surface,
    usableSurface: row.usable_surface,
    landSurface: row.land_surface,
    floor: row.floor,
    buildYear: row.build_year,
    city: row.city,
    county: row.county,
    district: row.district,
    features: row.features ?? [],
    utilities: row.utilities ?? [],
    collabCommissionPercent: row.collab_commission_percent,
    collabTerms: row.collab_terms,
    agencyName: agency.name,
    agencyCity: agency.city,
    updatedAt: row.updated_at,
    coverUrl: images[0] ?? null,
    images,
    myProposalCount,
  };
}

export async function listCollaborationOffersCore(userId: string, data: CollaborationFilters): Promise<{ offers: CollaborationOffer[]; total: number }> {
    const actor = await loadActor({ userId });
    requireParticipation(actor);
    const agencies = await participatingOrgIds(actor);
    if (agencies.size === 0 || (data.agencyId && !agencies.has(data.agencyId))) return { offers: [], total: 0 };

    const admin = await loadAdmin();
    let query = (data.places?.length ? admin.rpc("search_properties_places", { _choices: data.places }, { count: "exact" }) : admin.from("properties"))
      .select(OFFER_COLUMNS, { count: "exact" })
      .in("organization_id", [...agencies.keys()])
      .eq("collaboration", true)
      // CD1: o singură ofertă din fiecare grup de duplicate.
      .eq(COLLABORATION_VISIBLE_FIELD, true)
      .or(COLLABORATION_COPY_EXCLUSION)
      .is("deleted_at", null)
      .in("status", [...OFFERABLE_STATUSES])
      .order(PARTNER_OFFER_SORTS[data.sort ?? "newest"].column, { ascending: PARTNER_OFFER_SORTS[data.sort ?? "newest"].ascending, nullsFirst: false })
      .order("id", { ascending: true })
      .range(data.offset ?? 0, (data.offset ?? 0) + (data.limit ?? PARTNER_OFFERS_PAGE_SIZE) - 1);

    if (data.agencyId) query = query.eq("organization_id", data.agencyId);
    if (!data.places?.length && data.city && data.city !== "all") query = query.eq("city", data.city);
    if (data.propertyType && data.propertyType !== "all") {
      query = query.eq("property_type", data.propertyType);
    }
    if (data.transaction === "sale") query = query.eq("for_sale", true);
    if (data.transaction === "rent") query = query.eq("for_rent", true);
    if (typeof data.priceMin === "number") query = query.gte("price", data.priceMin);
    if (typeof data.priceMax === "number") query = query.lte("price", data.priceMax);
    if (typeof data.roomsMin === "number") query = query.gte("rooms", data.roomsMin);
    if (typeof data.surfaceMin === "number") query = query.gte("surface", data.surfaceMin);
    if (data.q) {
      const term = data.q.replace(/[%,()]/g, " ").trim();
      if (term) {
        query = query.or(
          `title.ilike.%${term}%,city.ilike.%${term}%,district.ilike.%${term}%,reference.ilike.%${term}%`,
        );
      }
    }

    const { data: rows, error, count } = await query;
    if (error) throw error;
    const offers = (rows ?? []) as unknown as OfferRow[];
    const ids = offers.map((r) => r.id);

    const [images, mine] = await Promise.all([
      signedImages(ids, 1),
      ids.length > 0
        ? admin
            .from("collaboration_proposals")
            .select("property_id")
            .eq("requester_organization_id", actor.organizationId)
            .in("property_id", ids)
        : Promise.resolve({ data: [] as { property_id: string }[] }),
    ]);

    const counts = new Map<string, number>();
    for (const row of (mine.data ?? []) as { property_id: string }[]) {
      counts.set(row.property_id, (counts.get(row.property_id) ?? 0) + 1);
    }

    const logoPaths = [...new Set(offers.map((r) => agencies.get(r.organization_id)?.logoPath).filter((p): p is string => Boolean(p)))];
    const { data: signedLogos } = logoPaths.length ? await admin.storage.from("agency-logos").createSignedUrls(logoPaths, 3600) : { data: [] };
    const logos = new Map((signedLogos ?? []).map((l) => [l.path, l.signedUrl]));
    return { total: count ?? 0, offers: offers.map((row) => ({
      ...mapOffer(
        row,
        agencies.get(row.organization_id) ?? { name: "Agenție Habitoo", city: null },
        images.get(row.id) ?? [],
        counts.get(row.id) ?? 0,
      ),
      agencyLogoUrl: logos.get(agencies.get(row.organization_id)?.logoPath ?? "") ?? null,
    })) };
}

export async function getCollaborationOfferCore(userId: string, data: { id: string }): Promise<CollaborationOffer | null> {
    const actor = await loadActor({ userId });
    requireParticipation(actor);
    const agencies = await participatingOrgIds(actor);
    const admin = await loadAdmin();

    const { data: rows, error } = await admin
      .from("properties")
      .select(OFFER_COLUMNS)
      .eq("id", data.id)
      .eq("collaboration", true)
      .or(COLLABORATION_COPY_EXCLUSION)
      .is("deleted_at", null)
      .in("status", [...OFFERABLE_STATUSES])
      .limit(1);
    if (error) throw error;
    const row = (rows ?? [])[0] as unknown as OfferRow | undefined;
    if (!row) return null;
    const agency = agencies.get(row.organization_id);
    if (!agency) return null;

    const images = await signedImages([row.id]);
    return mapOffer(row, agency, images.get(row.id) ?? [], 0);
}

/** Orașele și tipurile disponibile în ofertele de colaborare, pentru filtre. */
export async function getCollaborationFacetsCore(userId: string): Promise<{ places: SearchPlaceOption[]; cities: string[]; types: string[]; participating: boolean; agencies: { id: string; name: string }[]; reviewDemo?: boolean }> {
      const actor = await loadActor({ userId });
      if (!actor.collaborationEnabled) return { places: [], cities: [], types: [], participating: false, agencies: [], ...(actor.reviewDemo ? { reviewDemo: true } : {}) };
      const agencies = await participatingOrgIds(actor);
      if (agencies.size === 0) return { places: [], cities: [], types: [], participating: true, agencies: [] };
      const admin = await loadAdmin();
      const data: { city: string | null; county: string | null; district: string | null; property_type: string; organization_id: string }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: batch, error } = await admin.from("properties").select("city,county,district,property_type,organization_id").in("organization_id", [...agencies.keys()]).eq("collaboration", true).eq(COLLABORATION_VISIBLE_FIELD, true).or(COLLABORATION_COPY_EXCLUSION).is("deleted_at", null).in("status", [...OFFERABLE_STATUSES]).order("id").range(offset, offset + 999);
        if (error) throw error;
        data.push(...(batch ?? []));
        if ((batch?.length ?? 0) < 1000) break;
      }
      const cities = new Set<string>();
      const types = new Set<string>();
      for (const row of data ?? []) {
        if (row.city) cities.add(row.city);
        if (row.property_type) types.add(row.property_type);
      }
      return {
        places: buildSearchPlaces(data),
        cities: [...cities].sort((a, b) => a.localeCompare(b, "ro")),
        types: [...types].sort(),
        participating: true,
        agencies: [...new Set((data ?? []).map((r) => r.organization_id))].map((id) => ({ id, name: agencies.get(id)?.name ?? "Agenție Habitoo" })).sort((a, b) => a.name.localeCompare(b.name, "ro")),
      };
}

type ProposalRow = {
  id: string;
  property_id: string;
  owner_organization_id: string;
  requester_organization_id: string;
  requester_user_id: string;
  client_label: string;
  message: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

async function mapProposals(actor: Actor, rows: ProposalRow[]): Promise<CollaborationProposal[]> {
  if (rows.length === 0) return [];
  const admin = await loadAdmin();
  const propertyIds = [...new Set(rows.map((r) => r.property_id))];
  const orgIds = [
    ...new Set(rows.flatMap((r) => [r.owner_organization_id, r.requester_organization_id])),
  ];
  const userIds = [...new Set(rows.map((r) => r.requester_user_id))];

  const [properties, orgs, profiles, images, messages] = await Promise.all([
    admin
      .from("properties")
      .select("id,title,city,price,currency,collab_commission_percent")
      .in("id", propertyIds),
    admin.from("organizations").select("id,name").in("id", orgIds),
    admin.from("profiles").select("id,full_name").in("id", userIds),
    signedImages(propertyIds, 1),
    admin
      .from("collaboration_messages")
      .select("proposal_id")
      .in(
        "proposal_id",
        rows.map((r) => r.id),
      ),
  ]);

  const propertyById = new Map((properties.data ?? []).map((p) => [p.id, p]));
  const orgById = new Map((orgs.data ?? []).map((o) => [o.id, o.name]));
  const nameById = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name]));
  const msgCount = new Map<string, number>();
  for (const m of (messages.data ?? []) as { proposal_id: string }[]) {
    msgCount.set(m.proposal_id, (msgCount.get(m.proposal_id) ?? 0) + 1);
  }

  return rows.map((row) => {
    const property = propertyById.get(row.property_id);
    return {
      id: row.id,
      propertyId: row.property_id,
      propertyTitle: property?.title ?? "Proprietate indisponibilă",
      propertyCity: property?.city ?? null,
      propertyPrice: property?.price ?? null,
      propertyCurrency: property?.currency ?? "EUR",
      collabCommissionPercent: property?.collab_commission_percent ?? null,
      status: row.status as CollaborationProposalStatus,
      clientLabel: row.client_label,
      message: row.message,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ownerAgencyName: orgById.get(row.owner_organization_id) ?? "Agenție Habitoo",
      requesterAgencyName: orgById.get(row.requester_organization_id) ?? "Agenție Habitoo",
      requesterAgentName: nameById.get(row.requester_user_id) ?? null,
      direction: row.owner_organization_id === actor.organizationId ? "incoming" : "outgoing",
      messageCount: msgCount.get(row.id) ?? 0,
      coverUrl: images.get(row.property_id)?.[0] ?? null,
    };
  });
}

export async function listCollaborationProposalsCore(userId: string): Promise<{ outgoing: CollaborationProposal[]; incoming: CollaborationProposal[] }> {
      const actor = await loadActor({ userId });
      const admin = await loadAdmin();
      const { data, error } = await admin
        .from("collaboration_proposals")
        .select("*")
        .or(
          `owner_organization_id.eq.${actor.organizationId},requester_organization_id.eq.${actor.organizationId}`,
        )
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const mapped = await mapProposals(actor, (data ?? []) as ProposalRow[]);
      return {
        outgoing: mapped.filter((p) => p.direction === "outgoing"),
        incoming: mapped.filter((p) => p.direction === "incoming"),
      };
}

async function auditAndNotify(params: {
  organizationId: string;
  actorId: string;
  action: string;
  entityId: string;
  values?: Record<string, unknown>;
  notifyOrganizationId?: string;
  notifyUserIds?: string[];
  notification?: { type: string; title: string; body: string; link: string };
}) {
  const admin = await loadAdmin();
  try {
    await admin.from("audit_logs").insert({
      organization_id: params.organizationId,
      actor_id: params.actorId,
      action: params.action,
      entity: "collaboration_proposal",
      entity_id: params.entityId,
      new_values: (params.values ?? null) as never,
    } as never);
  } catch {
    /* audit best-effort */
  }
  if (params.notification && (params.notifyUserIds ?? []).length > 0) {
    try {
      await admin.from("notifications").insert(
        (params.notifyUserIds ?? []).map((userId) => ({
          organization_id: params.notifyOrganizationId ?? null,
          user_id: userId,
          type: params.notification!.type,
          title: params.notification!.title,
          body: params.notification!.body,
          link: params.notification!.link,
        })) as never,
      );
    } catch {
      /* notificările nu blochează fluxul */
    }
  }
}

/** Cine trebuie anunțat în agenția care deține mandatul: agentul asignat + adminii. */
async function ownerRecipients(
  organizationId: string,
  assignedTo: string | null,
): Promise<string[]> {
  const admin = await loadAdmin();
  const { data: roles } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("role", "agency_admin");
  const ids = new Set<string>((roles ?? []).map((r) => r.user_id));
  if (assignedTo) ids.add(assignedTo);
  return [...ids];
}

export async function createCollaborationProposalCore(userId: string, data: CreateCollaborationProposalInput): Promise<{ id: string }> {
    const actor = await loadActor({ userId });
    requireParticipation(actor);
    const agencies = await participatingOrgIds(actor);
    const admin = await loadAdmin();

    const { data: property, error } = await admin
      .from("properties")
      .select("id,organization_id,title,collaboration,status,deleted_at,assigned_to,development_id,cloned_from_property_id")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (error) throw error;
    if (property && property.organization_id !== actor.organizationId && (await collaborationBlocks(actor.organizationId)).any.has(property.organization_id)) {
      throw new Error(COLLAB_BLOCKED);
    }
    if (
      !property ||
      property.collaboration !== true ||
      isDevelopmentCopy(property) ||
      property.deleted_at ||
      !OFFERABLE_STATUSES.includes(property.status as (typeof OFFERABLE_STATUSES)[number]) ||
      !agencies.has(property.organization_id)
    ) {
      throw new Error(COLLAB_OFFER_UNAVAILABLE);
    }

    // Clientul propus trebuie să fie al agenției solicitante.
    if (data.contactId) {
      const { data: contact } = await admin
        .from("contacts")
        .select("id,organization_id")
        .eq("id", data.contactId)
        .maybeSingle();
      if (!contact || contact.organization_id !== actor.organizationId) {
        throw new Error(COLLAB_CONTACT_FOREIGN);
      }
    }
    if (data.leadId) {
      const { data: lead } = await admin
        .from("leads")
        .select("id,organization_id")
        .is("deleted_at", null)
        .eq("id", data.leadId)
        .maybeSingle();
      if (!lead || lead.organization_id !== actor.organizationId) {
        throw new Error(COLLAB_LEAD_FOREIGN);
      }
    }

    const { data: inserted, error: insertError } = await admin
      .from("collaboration_proposals")
      .insert({
        property_id: property.id,
        owner_organization_id: property.organization_id,
        requester_organization_id: actor.organizationId,
        requester_user_id: actor.userId,
        contact_id: data.contactId ?? null,
        lead_id: data.leadId ?? null,
        client_label: data.clientLabel,
        message: data.message?.trim() || null,
      } as never)
      .select("id")
      .single();
    if (insertError) throw insertError;

    const [{ data: requesterOrg }, recipients] = await Promise.all([
      admin.from("organizations").select("name").eq("id", actor.organizationId).maybeSingle(),
      ownerRecipients(property.organization_id, property.assigned_to ?? null),
    ]);

    await auditAndNotify({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "collaboration_proposal_created",
      entityId: inserted.id,
      values: { propertyId: property.id, ownerOrganizationId: property.organization_id },
      notifyOrganizationId: property.organization_id,
      notifyUserIds: recipients,
      notification: {
        type: "collaboration_proposal",
        title: "Propunere de colaborare primită",
        body: `${requesterOrg?.name ?? "O agenție Habitoo"} propune un client pentru „${property.title}”.`,
        link: collaborationNotificationLink(inserted.id),
      },
    });

    return { id: inserted.id };
}

async function loadProposal(
  actor: Actor,
  id: string,
): Promise<ProposalRow & { contact_id: string | null; lead_id: string | null }> {
  const admin = await loadAdmin();
  const { data, error } = await admin
    .from("collaboration_proposals")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (
    !data ||
    (data.owner_organization_id !== actor.organizationId &&
      data.requester_organization_id !== actor.organizationId)
  ) {
    throw new Error(COLLAB_PROPOSAL_MISSING);
  }
  return data as ProposalRow & { contact_id: string | null; lead_id: string | null };
}

const otherOrganization = (row: { owner_organization_id: string; requester_organization_id: string }, actor: Actor) =>
  row.owner_organization_id === actor.organizationId ? row.requester_organization_id : row.owner_organization_id;

/** IP5: marcajul celeilalte agenții. O citire eșuată oprește acțiunea. */
async function isDemoOrganization(organizationId: string): Promise<boolean> {
  const { isReviewDemoOrg } = await import("@/lib/review-demo.server");
  return isReviewDemoOrg(organizationId, await loadAdmin());
}

export async function getCollaborationProposalCore(userId: string, data: { id: string }): Promise<CollaborationProposalDetail> {
    const actor = await loadActor({ userId });
    const row = await loadProposal(actor, data.id);
    const admin = await loadAdmin();

    const [base] = await mapProposals(actor, [row]);
    const { data: messages } = await admin
      .from("collaboration_messages")
      .select("id,body,created_at,sender_id,sender_organization_id")
      .eq("proposal_id", row.id)
      .order("created_at", { ascending: true });

    const senderIds = [...new Set((messages ?? []).map((m) => m.sender_id))];
    const orgIds = [...new Set((messages ?? []).map((m) => m.sender_organization_id))];
    const [profiles, orgs] = await Promise.all([
      senderIds.length
        ? admin.from("profiles").select("id,full_name").in("id", senderIds)
        : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
      orgIds.length
        ? admin.from("organizations").select("id,name").in("id", orgIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);
    const nameById = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name]));
    const orgById = new Map((orgs.data ?? []).map((o) => [o.id, o.name]));
    const other = otherOrganization(row, actor);
    const [blocks, adminRole] = await Promise.all([
      collaborationBlocks(actor.organizationId),
      admin.from("user_roles").select("user_id").eq("user_id", actor.userId).eq("organization_id", actor.organizationId).eq("role", "agency_admin").limit(1),
    ]);

    return {
      ...base!,
      clientContactId: row.contact_id,
      clientLeadId: row.lead_id,
      canChangeStatus: true,
      moderation: collaborationModeration({
        mine: blocks.mine.has(other),
        theirs: blocks.theirs.has(other),
        isAdmin: (adminRole.data ?? []).length > 0,
        agencyName: (row.owner_organization_id === actor.organizationId ? base!.requesterAgencyName : base!.ownerAgencyName),
      }),
      messages: (messages ?? []).map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.created_at,
        senderName: nameById.get(m.sender_id) ?? null,
        agencyName: orgById.get(m.sender_organization_id) ?? "Agenție Habitoo",
        mine: m.sender_id === actor.userId,
      })),
    };
}

export async function postCollaborationMessageCore(userId: string, data: { id: string; body: string }): Promise<{ ok: true }> {
    const actor = await loadActor({ userId });
    const row = await loadProposal(actor, data.id);
    requireCollaborationRing(actor, await isDemoOrganization(otherOrganization(row, actor)));
    if ((await collaborationBlocks(actor.organizationId)).any.has(otherOrganization(row, actor))) throw new Error(COLLAB_BLOCKED);
    const admin = await loadAdmin();

    const { error } = await admin.from("collaboration_messages").insert({
      proposal_id: row.id,
      sender_id: actor.userId,
      sender_organization_id: actor.organizationId,
      body: data.body,
    } as never);
    if (error) throw error;
    await admin
      .from("collaboration_proposals")
      .update({ updated_at: new Date().toISOString() } as never)
      .eq("id", row.id);

    const otherOrg =
      row.owner_organization_id === actor.organizationId
        ? row.requester_organization_id
        : row.owner_organization_id;
    const recipients =
      otherOrg === row.requester_organization_id
        ? [row.requester_user_id]
        : await ownerRecipients(otherOrg, null);

    await auditAndNotify({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "collaboration_message_sent",
      entityId: row.id,
      notifyOrganizationId: otherOrg,
      notifyUserIds: recipients,
      notification: {
        type: "collaboration_message",
        title: "Mesaj nou pe o colaborare",
        body: data.body.slice(0, 140),
        link: collaborationNotificationLink(row.id),
      },
    });
    return { ok: true };
}

export async function setCollaborationProposalStatusCore(userId: string, data: { id: string; status: CollaborationProposalStatus }): Promise<{ ok: true }> {
    const actor = await loadActor({ userId });
    const row = await loadProposal(actor, data.id);
    // IP5: starea unei propuneri vechi cu o agenție din afara cercului nu se mai schimbă (cealaltă agenție ar fi anunțată).
    requireCollaborationRing(actor, await isDemoOrganization(otherOrganization(row, actor)));
    const admin = await loadAdmin();

    const { error } = await admin
      .from("collaboration_proposals")
      .update({ status: data.status } as never)
      .eq("id", row.id);
    if (error) throw error;

    const otherOrg =
      row.owner_organization_id === actor.organizationId
        ? row.requester_organization_id
        : row.owner_organization_id;
    const recipients =
      otherOrg === row.requester_organization_id
        ? [row.requester_user_id]
        : await ownerRecipients(otherOrg, null);

    await auditAndNotify({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "collaboration_proposal_status_changed",
      entityId: row.id,
      values: { from: row.status, to: data.status },
      notifyOrganizationId: otherOrg,
      notifyUserIds: recipients,
      notification: {
        type: "collaboration_status",
        title: "Status colaborare actualizat",
        body: `Propunerea este acum: ${COLLAB_STATUS_LABELS[data.status]}.`,
        link: collaborationNotificationLink(row.id),
      },
    });
    return { ok: true };
}

/* ------------------------------ IP3: raportare și blocare ------------------------------ */

type UserClient = { rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };

/**
 * Blochează sau deblochează cealaltă agenție a propunerii. Regula (numai administratorul, numai propunerea agenției
 * lui) e verificată în baza de date, cu identitatea celui care cere; aici refuzurile ei devin propoziții.
 */
export async function setCollaborationBlockCore(context: { supabase: unknown; userId: string }, data: { id: string; blocked: boolean }): Promise<CollaborationProposalDetail> {
  const actor = await loadActor({ userId: context.userId });
  await loadProposal(actor, data.id);
  const { error } = await (context.supabase as UserClient).rpc("collaboration_block_set", { _proposal_id: data.id, _blocked: data.blocked });
  if (error) {
    if (error.code === "42501") throw new Error(COLLAB_BLOCK_ADMIN_ONLY);
    if (error.code === "P0002") throw new Error(COLLAB_PROPOSAL_MISSING);
    console.error("[collaboration-block]", error.code, error.message);
    throw new Error(COLLAB_BLOCK_FAILED);
  }
  return getCollaborationProposalCore(context.userId, { id: data.id });
}

/** Raportarea unei propuneri: un tichet către echipa Habitoo, cu motivul și legătura spre propunere. Nu schimbă propunerea. */
export async function reportCollaborationProposalCore(
  context: { supabase: unknown; userId: string },
  data: { id: string; reason: CollaborationReportReason; details?: string | undefined; requestId?: string | undefined },
): Promise<{ ticketId: string; repeated: boolean }> {
  const actor = await loadActor({ userId: context.userId });
  const row = await loadProposal(actor, data.id);
  const [base] = await mapProposals(actor, [row]);
  const mineIsOwner = row.owner_organization_id === actor.organizationId;
  const ticket = collaborationReportTicket({
    reason: data.reason,
    details: data.details,
    proposalId: row.id,
    propertyTitle: base!.propertyTitle,
    reportedAgency: mineIsOwner ? base!.requesterAgencyName : base!.ownerAgencyName,
    reporterAgency: mineIsOwner ? base!.ownerAgencyName : base!.requesterAgencyName,
  });
  const { createTicketCore } = await import("@/lib/support.server");
  // IP5: raportarea făcută dintr-un cont demonstrativ ajunge în SuperAdmin ca tichet marcat „[demo]” și nu trimite e-mail.
  const demo = actor.reviewDemo === true;
  const created = await createTicketCore(
    context as Parameters<typeof createTicketCore>[0],
    { subject: reviewDemoTicketSubject(demo, ticket.subject), body: ticket.body, category: "other", contextPath: ticket.contextPath },
    { ...(data.requestId ? { id: data.requestId } : {}), ...(demo ? { skipEmail: true } : {}) },
  );
  if (!created.repeated) {
    await auditAndNotify({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "collaboration_proposal_reported",
      entityId: row.id,
      values: { reason: data.reason, ticketId: created.ticketId, reportedOrganizationId: otherOrganization(row, actor) },
    });
  }
  return { ticketId: created.ticketId, repeated: created.repeated };
}
