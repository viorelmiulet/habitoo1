// RZ3 — operațiile „Contract de rezervare” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă
// ce cheamă și site-ul: `reservationFormContext`, `checkReservationForm`, `reservationPreviewText`,
// `createReservationCore`. IBAN-ul apare doar în textul contractului, ca pe site; nu este trimis separat.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod/v4";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import type { ReservationDraft } from "@/lib/api-schemas/mobile";
import { CONTRACT_DELETED, CONTRACT_NOT_FOUND, contractAdmin, contractOrgContext } from "@/lib/contracts/access";
import { contractLanguage } from "@/lib/contracts/languages";
import { agentParty, payloadParty, propertyLabel } from "@/lib/contracts/new-contract";
import { RESERVATION_KIND, createReservationInput } from "@/lib/contracts/reservation";
import { RESERVATION_ACCESS_DENIED } from "@/lib/contracts/reservation-access";
import { checkReservationForm, fillReservationFromProperty, type ReservationFill } from "@/lib/contracts/reservation-form";
import { displayLocality } from "@/lib/locality-name";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { MOBILE_CONTRACT_INVALID, MOBILE_CONTRACT_NO_TEMPLATE, MOBILE_CONTRACT_PROPERTY_MISSING, mobileContractRuleSentence } from "@/lib/mobile-contract-new";
import {
  MOBILE_RESERVATION_BANK_PATH, mobileReservationAnswer, mobileReservationFormInfo, reservationBuyerBlockers, reservationBuyers, reservationFormOf,
} from "@/lib/mobile-reservation";

type Db = SupabaseClient<Database>;
type Ctx = { supabase: Db; userId: string };
type PhoneDraft = z.infer<typeof ReservationDraft>;

/** Doar propozițiile regulilor ajung la agent; un text tehnic rămâne eroare de server, fără conținut. */
async function ruled<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (problem) {
    if (problem instanceof Error && "status" in problem) throw problem;
    const message = problem instanceof Error ? problem.message : "";
    // RZ5: refuzul administratorului sosește cu propoziția lui, ca „fără acces”, nu ca eroare de server.
    if (message === RESERVATION_ACCESS_DENIED) throw apiError(403, message);
    if (message === CONTRACT_NOT_FOUND || message === CONTRACT_DELETED) throw apiError(404, message);
    if (mobileContractRuleSentence(message)) throw apiError(409, message);
    console.error("mobile reservation operation failed", problem instanceof Error ? problem.name : "unknown");
    throw new Error("Reservation operation failed");
  }
}

const PROPERTY_COLUMNS = "id,title,reference,address,city,county,floor,floor_label,rooms,price,currency,commission";
type PropertyRow = {
  id: string; title: string | null; reference: string | null; address: string | null; city: string | null; county: string | null;
  floor: number | null; floor_label: string | null; rooms: number | null; price: number | null; currency: string | null; commission: string | null;
};
/** Proprietatea, prin clientul apelantului: una la care nu are acces nu completează nimic. */
async function propertyFor(db: Db, id: string | undefined) {
  if (!id) return null;
  const { data } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", id).is("archived_at", null).maybeSingle();
  return (data as PropertyRow | null) ?? null;
}

async function templatesFor(orgId: string) {
  const admin = await contractAdmin();
  const { data } = await admin.from("contract_templates").select("id,name,body,organization_id").or(`organization_id.is.null,organization_id.eq.${orgId}`)
    .eq("kind", RESERVATION_KIND).eq("is_active", true);
  return (data ?? []).map((row) => ({ id: row.id, name: row.name, body: row.body, isPlatform: row.organization_id === null }));
}

export async function mobileReservationForm(db: Db, userId: string, ask: { propertyId?: string | undefined; leadId?: string | undefined; knows?: string[] | undefined }) {
  await assertMobileOrgActive(userId);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { orgId } = await contractOrgContext(ctx);
    const admin = await contractAdmin();
    const { contractReadinessCore } = await import("@/lib/contracts/readiness.server");
    const { reservationFormContext, assertReservationAccess } = await import("@/lib/contracts/reservation.server");
    await assertReservationAccess(ctx);
    const [templates, { data: org }, { data: series, error: seriesError }, readiness, context, lead] = await Promise.all([
      templatesFor(orgId),
      admin.from("organizations").select("city").eq("id", orgId).maybeSingle(),
      db.from("contract_number_series").select("kind,series"),
      contractReadinessCore(ctx),
      reservationFormContext(ctx),
      ask.leadId ? db.from("leads").select("property_id").eq("id", ask.leadId).is("deleted_at", null).maybeSingle().then((r) => r.data) : Promise.resolve(null),
    ]);
    const locality = displayLocality(org?.city) ?? "";
    const property = await propertyFor(db, ask.propertyId ?? lead?.property_id ?? undefined);
    const filled = property ? fillReservationFromProperty(reservationFormOf({ locality }), property) : null;
    return mobileReservationFormInfo({
      templates, series: seriesError ? null : (series ?? []), readiness, locality, today: context.today, knows: ask.knows,
      start: property && filled ? { id: property.id, label: propertyLabel(property) || "Proprietate fără titlu", form: filled.form, fill: filled.fill as Record<string, string> } : null,
    });
  });
}

/** Alegerea proprietății: adresa, etajul, camerele și prețul în EUR, fără să suprascrie ce a scris agentul (regula site-ului). */
export async function mobileReservationProperty(db: Db, userId: string, ask: { propertyId: string; form: Record<string, string>; fill?: Record<string, string> | undefined }) {
  await assertMobileOrgActive(userId);
  await ruled(async () => (await import("@/lib/contracts/reservation.server")).assertReservationAccess({ supabase: db, userId }));
  const property = await propertyFor(db, ask.propertyId);
  if (!property) throw apiError(404, MOBILE_CONTRACT_PROPERTY_MISSING);
  const filled = fillReservationFromProperty(reservationFormOf(ask.form), property, (ask.fill ?? {}) as ReservationFill);
  return { id: property.id, label: propertyLabel(property) || "Proprietate fără titlu", form: filled.form, fill: filled.fill as Record<string, string> };
}

/** Actul de pe fișa clientului legat: doar tipul lui și faptul că există; numerele nu se citesc aici. */
async function storedFor(db: Db, contactId: string | undefined): Promise<{ docType: string | null } | null> {
  if (!contactId) return null;
  const { data: allowed } = await db.rpc("can_access_contact_identity", { _contact_id: contactId });
  if (allowed !== true) return null;
  const { data } = await db.from("contact_identities").select("doc_type").eq("contact_id", contactId).maybeSingle();
  return data ? { docType: data.doc_type } : null;
}

async function agentFor(ctx: Ctx, context: { org: Record<string, unknown> | null; profile: { full_name?: string | null; email?: string | null } | null }) {
  const { data: user } = await ctx.supabase.auth.getUser();
  const agent = agentParty({
    profileName: context.profile?.full_name, legalRepresentative: context.org?.["legal_representative"] as string | null | undefined,
    orgName: context.org?.["name"] as string | null | undefined, email: user?.user?.email ?? context.profile?.email,
  });
  // Ca la celelalte tipuri: agentul pleacă fără contact și fără salvarea actului.
  const { saveIdentity: _s, contactId: _c, ...payload } = payloadParty(agent, "agent", false);
  return payload;
}

/** Previzualizarea și verificarea, la fiecare modificare: aceleași funcții ca pe site, fără să se creeze nimic. */
export async function mobileReservationCheck(db: Db, userId: string, draft: PhoneDraft, linkBase: string) {
  await assertMobileOrgActive(userId);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { orgId } = await contractOrgContext(ctx);
    const { contractReadinessCore } = await import("@/lib/contracts/readiness.server");
    const { reservationFormContext, assertReservationAccess } = await import("@/lib/contracts/reservation.server");
    await assertReservationAccess(ctx);
    const { phonePageUrl } = await import("@/lib/mobile-links");
    const buyers = reservationBuyers(draft);
    const [templates, readiness, context, property, ...stored] = await Promise.all([
      templatesFor(orgId), contractReadinessCore(ctx), reservationFormContext(ctx), propertyFor(db, draft.propertyId),
      ...buyers.map((buyer) => storedFor(db, buyer.contactId)),
    ]);
    const template = templates.find((item) => item.id === draft.templateId) ?? null;
    const language = contractLanguage(draft.secondLanguage);
    return mobileReservationAnswer({
      templateBody: template?.body ?? null,
      form: reservationFormOf(draft.form),
      context,
      agent: await agentFor(ctx, context),
      buyers,
      stored,
      blockers: reservationBuyerBlockers(draft),
      agencyProblem: template ? (readiness.blocked ?? readiness.templates[template.id] ?? null) : MOBILE_CONTRACT_NO_TEMPLATE,
      notes: [
        readiness.warning,
        language ? `Contractul va fi în română și în ${language.name.toLowerCase()}. Durează mai mult, pentru că se traduce tot textul.` : null,
      ].filter((note): note is string => note !== null),
      bankUrl: phonePageUrl(linkBase, MOBILE_RESERVATION_BANK_PATH),
      property,
    });
  });
}

export async function mobileReservationCreate(db: Db, userId: string, draft: PhoneDraft) {
  await assertMobileOrgActive(userId);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { reservationFormContext, createReservationCore, assertReservationAccess } = await import("@/lib/contracts/reservation.server");
    await assertReservationAccess(ctx);
    const context = await reservationFormContext(ctx);
    const check = checkReservationForm(reservationFormOf(draft.form), context.today);
    const firstError = Object.values(check.errors)[0];
    if (!check.input) throw apiError(422, firstError ?? MOBILE_CONTRACT_INVALID);
    const buyers = reservationBuyers(draft);
    const { reservationBuyerProblem } = await import("@/lib/contracts/reservation-form");
    const problem = reservationBuyerProblem(buyers) ?? reservationBuyerBlockers(draft)[0] ?? null;
    if (problem) throw apiError(422, problem);
    const agent = await agentFor(ctx, context);
    const parsed = createReservationInput.safeParse({
      templateId: draft.templateId,
      ...(draft.propertyId ? { propertyId: draft.propertyId } : {}),
      ...(buyers[0]?.contactId ? { contactId: buyers[0].contactId } : {}),
      ...(draft.leadId ? { leadId: draft.leadId } : {}),
      ...(draft.secondLanguage ? { secondLanguage: draft.secondLanguage } : {}),
      ...(draft.requestId ? { requestId: draft.requestId } : {}),
      parties: [agent, ...buyers],
      reservation: check.input,
    });
    if (!parsed.success) throw apiError(422, MOBILE_CONTRACT_INVALID);
    const created = await createReservationCore(ctx, parsed.data);
    return { id: created.id, warning: [created.identityWarning, created.companyWarning].filter(Boolean).join(" ") || null };
  });
}
