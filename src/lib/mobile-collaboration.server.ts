// Operațiile „Colaborare” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă aceeași funcție
// ca pagina web (`collaboration-core.server.ts`, `collaboration-import.ts`); aici nu există o a doua regulă.
import { REVIEW_DEMO_COLLABORATION } from "@/lib/review-demo";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import {
  COLLAB_BLOCKED,
  COLLAB_BLOCK_ADMIN_ONLY,
  COLLAB_BLOCK_FAILED,
  COLLAB_CONTACT_FOREIGN,
  COLLAB_LEAD_FOREIGN,
  COLLAB_NO_AGENCY,
  COLLAB_NOT_PARTICIPATING,
  COLLAB_OFFER_UNAVAILABLE,
  COLLAB_PROPOSAL_MISSING,
  COLLAB_REPORT_REASON_IDS,
  COLLAB_REPORT_SENT,
  createCollaborationProposalSchema,
  type CollaborationReportReason,
  type CollaborationProposalStatus,
} from "@/lib/collaboration";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  CollabFilterProblem,
  MOBILE_COLLAB_CLIENT_MISSING,
  MOBILE_COLLAB_CLIENTS_LIMIT,
  MOBILE_COLLAB_IMPORT_UNCONFIRMED,
  MOBILE_COLLAB_OFFER_GONE,
  collabClientLabel,
  mobileCollabFilters,
  toMobileCollabImportResult,
  toMobileCollabOffer,
  toMobileCollabOfferPage,
  toMobileCollabOverview,
  toMobileCollabProposals,
  toMobileCollabThread,
  type MobileCollabFilters,
} from "@/lib/mobile-collaboration";

type Db = SupabaseClient<Database>;

/** Refuzurile scrise de regulile Colaborării ajung la agent cu propoziția lor; orice altceva rămâne o eroare de server. */
const REFUSALS: Record<string, number> = {
  [COLLAB_NO_AGENCY]: 403,
  [COLLAB_NOT_PARTICIPATING]: 409,
  [COLLAB_OFFER_UNAVAILABLE]: 409,
  [COLLAB_CONTACT_FOREIGN]: 400,
  [COLLAB_LEAD_FOREIGN]: 400,
  [COLLAB_PROPOSAL_MISSING]: 404,
  // IP3: și aplicația deja instalată primește propoziția, nu o eroare de server.
  [COLLAB_BLOCKED]: 409,
  [COLLAB_BLOCK_ADMIN_ONLY]: 403,
  [COLLAB_BLOCK_FAILED]: 409,
  // IP4: agenția demonstrativă primește propoziția ei, și în aplicația deja instalată.
  [REVIEW_DEMO_COLLABORATION]: 409,
};

function refusal(problem: unknown): never {
  if (problem instanceof CollabFilterProblem) throw apiError(400, problem.message);
  const message = problem instanceof Error ? problem.message : "";
  const status = REFUSALS[message];
  if (status) throw apiError(status, message);
  throw problem;
}

const core = () => import("@/lib/collaboration-core.server");

async function importStates(db: Db, userId: string, offerId?: string) {
  const [{ loadCollaborationImportStates }, { supabaseAdmin }] = await Promise.all([import("@/lib/collaboration-import.server"), import("@/integrations/supabase/client.server")]);
  type Reader = Parameters<typeof loadCollaborationImportStates>[0];
  return loadCollaborationImportStates(supabaseAdmin as unknown as Reader, db as unknown as Reader, userId, offerId);
}

export async function mobileCollaboration(userId: string) {
  await assertMobileOrgActive(userId);
  try {
    return toMobileCollabOverview(await (await core()).getCollaborationFacetsCore(userId));
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobileCollabOffers(db: Db, userId: string, input: MobileCollabFilters) {
  await assertMobileOrgActive(userId);
  try {
    const filters = mobileCollabFilters(input);
    const page = await (await core()).listCollaborationOffersCore(userId, filters);
    // Eticheta „Importat”: aceeași citire ca pe site; fără ea lista rămâne, doar fără etichetă.
    const imports = page.offers.length ? await importStates(db, userId).catch(() => ({})) : {};
    return toMobileCollabOfferPage(page, filters.offset ?? 0, imports);
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobileCollabOffer(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  try {
    const offer = await (await core()).getCollaborationOfferCore(userId, { id });
    if (!offer) throw apiError(404, MOBILE_COLLAB_OFFER_GONE);
    const states = await importStates(db, userId, id);
    return toMobileCollabOffer(offer, states[id] ?? null);
  } catch (problem) {
    return refusal(problem);
  }
}

/** Importul în portofoliu: regulile sunt în baza de date, cu identitatea agentului; a doua apăsare întoarce importul existent. */
export async function mobileCollabImport(db: Db, userId: string, id: string, confirm: boolean) {
  if (confirm !== true) throw apiError(400, MOBILE_COLLAB_IMPORT_UNCONFIRMED);
  await assertMobileOrgActive(userId);
  const { importCollaborationOfferCore } = await import("@/lib/collaboration-import");
  let result;
  try {
    // IP5: agenția demonstrativă nu importă oferte; primește propoziția ei.
    await (await import("@/lib/review-demo.server")).assertReviewDemoAllowsUser(userId, "import");
    result = await importCollaborationOfferCore(db as unknown as Parameters<typeof importCollaborationOfferCore>[0], id);
  } catch (problem) {
    // Importul aruncă doar propoziții scrise pentru agent (refuzul explicat sau textul general).
    throw apiError(409, problem instanceof Error && problem.message ? problem.message : "Oferta nu a putut fi importată. Reîncearcă.");
  }
  return toMobileCollabImportResult(result);
}

/** Clienții agentului pentru o propunere: contactele și lead-urile deschise pe care le vede el, ca în fereastra de pe site. */
export async function mobileCollabClients(db: Db, userId: string, q: string | undefined) {
  await assertMobileOrgActive(userId);
  const term = (q ?? "").replace(/[%,()\\]/g, " ").trim();
  let contacts = db.from("contacts").select("id,first_name,last_name").order("last_name").order("id").limit(MOBILE_COLLAB_CLIENTS_LIMIT);
  let leads = db.from("leads").select("id,name,stage").is("deleted_at", null).not("stage", "in", "(won,lost)").order("created_at", { ascending: false }).order("id").limit(MOBILE_COLLAB_CLIENTS_LIMIT);
  if (term) {
    contacts = contacts.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%`);
    leads = leads.ilike("name", `%${term}%`);
  }
  const [c, l] = await Promise.all([contacts, leads]);
  if (c.error) throw c.error;
  if (l.error) throw l.error;
  return {
    clients: [
      ...(c.data ?? []).map((row) => ({ kind: "contact" as const, id: row.id, label: collabClientLabel(row) || "Contact fără nume" })),
      ...(l.data ?? []).map((row) => ({ kind: "lead" as const, id: row.id, label: collabClientLabel(row) || "Lead fără nume" })),
    ],
  };
}

export async function mobileCollabProposals(userId: string) {
  await assertMobileOrgActive(userId);
  try {
    return toMobileCollabProposals(await (await core()).listCollaborationProposalsCore(userId));
  } catch (problem) {
    return refusal(problem);
  }
}

/** Propunere nouă. Numele clientului se citește cu drepturile agentului, nu se ia din cerere. */
export async function mobileCollabPropose(db: Db, userId: string, input: { offerId: string; kind: "contact" | "lead"; clientId: string; message?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const client = input.kind === "contact"
    ? await db.from("contacts").select("id,first_name,last_name").eq("id", input.clientId).maybeSingle()
    : await db.from("leads").select("id,name").is("deleted_at", null).eq("id", input.clientId).maybeSingle();
  if (client.error) throw client.error;
  if (!client.data) throw apiError(400, MOBILE_COLLAB_CLIENT_MISSING);
  const ask = createCollaborationProposalSchema.safeParse({
    propertyId: input.offerId,
    contactId: input.kind === "contact" ? input.clientId : null,
    leadId: input.kind === "lead" ? input.clientId : null,
    clientLabel: collabClientLabel(client.data),
    message: input.message?.trim() || undefined,
  });
  if (!ask.success) throw apiError(400, "Clientul ales nu are un nume complet. Completează-l și încearcă din nou.");
  try {
    return await (await core()).createCollaborationProposalCore(userId, ask.data);
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobileCollabThread(userId: string, id: string) {
  await assertMobileOrgActive(userId);
  try {
    return toMobileCollabThread(await (await core()).getCollaborationProposalCore(userId, { id }));
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobileCollabMessage(userId: string, id: string, body: string) {
  await assertMobileOrgActive(userId);
  try {
    const c = await core();
    await c.postCollaborationMessageCore(userId, { id, body: body.trim() });
    return toMobileCollabThread(await c.getCollaborationProposalCore(userId, { id }));
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobileCollabStatus(userId: string, id: string, status: CollaborationProposalStatus) {
  await assertMobileOrgActive(userId);
  try {
    const c = await core();
    await c.setCollaborationProposalStatusCore(userId, { id, status });
    return toMobileCollabThread(await c.getCollaborationProposalCore(userId, { id }));
  } catch (problem) {
    return refusal(problem);
  }
}

/** IP3: raportarea unei propuneri ajunge ca tichet la echipa Habitoo; aceeași cheie nu deschide două tichete. */
export async function mobileCollabReport(db: Db, userId: string, input: { id: string; reason: string; details?: string | undefined; requestId: string }) {
  await assertMobileOrgActive(userId);
  if (!(COLLAB_REPORT_REASON_IDS as readonly string[]).includes(input.reason)) throw apiError(400, "Alege motivul raportării.");
  try {
    const result = await (await core()).reportCollaborationProposalCore(
      { supabase: db, userId },
      { id: input.id, reason: input.reason as CollaborationReportReason, details: input.details?.trim() || undefined, requestId: input.requestId },
    );
    return { ticketId: result.ticketId, message: COLLAB_REPORT_SENT, repeated: result.repeated };
  } catch (problem) {
    return refusal(problem);
  }
}

/** IP3: blocarea sau deblocarea celeilalte agenții; regula e în baza de date, cu identitatea celui care cere. */
export async function mobileCollabBlock(db: Db, userId: string, id: string, blocked: boolean) {
  await assertMobileOrgActive(userId);
  try {
    return toMobileCollabThread(await (await core()).setCollaborationBlockCore({ supabase: db, userId }, { id, blocked }));
  } catch (problem) {
    return refusal(problem);
  }
}
