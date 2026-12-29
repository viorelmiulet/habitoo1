// Administratorul de platformă în aplicația de telefon. Fiecare operație întreabă întâi baza de date dacă cel care cheamă
// este superadmin (`is_superadmin()` pe sesiunea lui, nu ce trimite telefonul), apoi cheamă nucleele paginilor SuperAdmin
// de pe site: aceeași aprobare, aceeași activare, aceleași emailuri. Un cont de agenție primește refuz înainte de orice citire.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import {
  PLATFORM_ONLY,
  PLATFORM_REQUEST_GONE,
  REGISTRATION_APPROVED,
  REGISTRATION_APPROVED_NO_EMAIL,
  REGISTRATION_REJECTED,
  REGISTRATIONS_EMPTY,
  SUBSCRIPTION_REASON_NEEDED,
  SUBSCRIPTION_REJECTED,
  SUBSCRIPTIONS_EMPTY,
  SUBSCRIPTIONS_EMPTY_ALL,
  platformFigure,
  platformLinks,
  registrationAlready,
  subscriptionAlready,
  subscriptionApproved,
  subscriptionWindow,
  subscriptionsForPhone,
  toMobileRegistration,
  toMobileRegistrationRow,
  toMobileSubscriptionRow,
  type SubscriptionListRow,
} from "@/lib/mobile-platform";

type Db = SupabaseClient<Database>;

/** Rolul vine din baza de date, pentru sesiunea celui care cheamă. Orice altceva decât „da” este refuz. */
export async function assertPlatformAdmin(db: Db): Promise<void> {
  const { data, error } = await db.rpc("is_superadmin");
  if (error || data !== true) throw apiError(403, PLATFORM_ONLY);
}

/** Propoziția unei reguli a bazei de date ajunge la administrator; fără ea, eroarea rămâne eroare de server. */
export function refusal(problem: unknown): never {
  if (problem instanceof Error && "status" in problem) throw problem;
  const text = problem instanceof Error ? problem.message.trim() : "";
  if (text && /^[A-ZĂÂÎȘȚ]/.test(text) && !/[{}<>]|\bat\b .*:\d+/.test(text) && text.length <= 300) throw apiError(409, text);
  throw problem;
}

export async function mobilePlatformHome(db: Db, base: string) {
  await assertPlatformAdmin(db);
  const { readPlatformCounts } = await import("@/lib/platform-counts.server");
  const counts = await readPlatformCounts();
  return {
    registrations: platformFigure(counts.registrations),
    subscriptions: platformFigure(counts.subscriptions),
    tickets: platformFigure(counts.tickets),
    links: platformLinks(base),
  };
}

/* ------------------------------ Cereri de înscriere ------------------------------ */

export async function mobileRegistrations(db: Db) {
  await assertPlatformAdmin(db);
  // Aceeași citire ca lista de pe site: cererile în așteptare, cele mai noi întâi, cu accesul celui care cheamă.
  const { data, error } = await db
    .from("agency_registration_requests")
    .select("id,agency_name,legal_name,cui,trade_registry_number,full_name,created_at,anaf_status,anaf_inactive_since,anaf_verified_at")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);
  if (error) throw error;
  return { requests: (data ?? []).map(toMobileRegistrationRow), empty: REGISTRATIONS_EMPTY };
}

async function registrationDetails(id: string) {
  const { registrationRequestDetailsCore } = await import("@/lib/registration-request-details.server");
  try {
    return await registrationRequestDetailsCore({ requestId: id });
  } catch (problem) {
    if (problem instanceof Error && problem.message === PLATFORM_REQUEST_GONE) throw apiError(404, PLATFORM_REQUEST_GONE);
    throw problem;
  }
}

export async function mobileRegistration(db: Db, input: { id: string }) {
  await assertPlatformAdmin(db);
  return toMobileRegistration(await registrationDetails(input.id));
}

export async function mobileRegistrationDecide(db: Db, userId: string, input: { id: string; decision: "approve" | "reject"; reason?: string | undefined }) {
  await assertPlatformAdmin(db);
  const before = await registrationDetails(input.id);
  // Rezolvată între timp, de altcineva sau la o apăsare anterioară: se spune de cine, fără să se mai încerce nimic.
  if (before.request.status !== "pending") return { done: false, message: registrationAlready(before.request), request: toMobileRegistration(before) };
  let message = REGISTRATION_REJECTED;
  try {
    if (input.decision === "approve") {
      const { approveRegistrationCore } = await import("@/lib/registration-approval.server");
      const result = await approveRegistrationCore({ supabase: db as never, userId }, { requestId: input.id });
      message = result.emailSent ? REGISTRATION_APPROVED : REGISTRATION_APPROVED_NO_EMAIL;
    } else {
      const reason = input.reason?.trim();
      const { error } = await db.rpc("reject_registration_request", reason ? { _request_id: input.id, _reason: reason } : { _request_id: input.id });
      if (error) throw new Error(error.message);
    }
  } catch (problem) {
    // Baza de date refuză a doua hotărâre: dacă cererea nu mai e în așteptare, altcineva a fost mai rapid.
    const now = await registrationDetails(input.id);
    if (now.request.status !== "pending") return { done: false, message: registrationAlready(now.request), request: toMobileRegistration(now) };
    refusal(problem);
  }
  return { done: true, message, request: toMobileRegistration(await registrationDetails(input.id)) };
}

/* ------------------------------ Cereri de abonament ------------------------------ */

async function subscriptionRows(db: Db): Promise<SubscriptionListRow[]> {
  const { listSubscriptionRequestsCore } = await import("@/lib/subscription-requests.server");
  return (await listSubscriptionRequestsCore(db)) as SubscriptionListRow[];
}

export async function mobileSubscriptions(db: Db) {
  await assertPlatformAdmin(db);
  const rows = await subscriptionRows(db);
  return {
    requests: subscriptionsForPhone(rows).map((row) => toMobileSubscriptionRow(row)),
    pending: rows.filter((row) => row.status === "pending").length,
    empty: SUBSCRIPTIONS_EMPTY,
    emptyAll: SUBSCRIPTIONS_EMPTY_ALL,
  };
}

async function subscriptionRow(db: Db, id: string): Promise<SubscriptionListRow> {
  const row = (await subscriptionRows(db)).find((candidate) => candidate.id === id);
  if (!row) throw apiError(404, PLATFORM_REQUEST_GONE);
  return row;
}

export async function mobileSubscriptionDecide(db: Db, userId: string, input: { id: string; decision: "approve" | "reject"; reason?: string | undefined }) {
  await assertPlatformAdmin(db);
  const before = await subscriptionRow(db, input.id);
  if (before.status !== "pending") return { done: false, message: subscriptionAlready(before.status), request: toMobileSubscriptionRow(before) };
  const reason = input.reason?.trim() ?? "";
  if (input.decision === "reject" && !reason) throw apiError(400, SUBSCRIPTION_REASON_NEEDED);
  const window = subscriptionWindow(before.term);
  try {
    const [{ resolveSubscriptionRequestCore }, { subscriptionResolutionSchema }] = await Promise.all([import("@/lib/subscription-requests.server"), import("@/lib/subscription-requests")]);
    const resolution = subscriptionResolutionSchema.parse(
      input.decision === "approve" ? { requestId: input.id, status: "approved", starts: window.starts, expires: window.expires } : { requestId: input.id, status: "rejected", reason },
    );
    await resolveSubscriptionRequestCore(db, userId, resolution);
  } catch (problem) {
    const now = await subscriptionRow(db, input.id);
    if (now.status !== "pending") return { done: false, message: subscriptionAlready(now.status), request: toMobileSubscriptionRow(now) };
    refusal(problem);
  }
  return { done: true, message: input.decision === "approve" ? subscriptionApproved(window.expiryDay) : SUBSCRIPTION_REJECTED, request: toMobileSubscriptionRow(await subscriptionRow(db, input.id)) };
}
