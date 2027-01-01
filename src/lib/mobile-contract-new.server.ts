// MB4 — operațiile „Contract nou” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă ce cheamă
// și pagina web: `createContractCore`, `updateContractInventoryCore`, `scanIdentityCore`. CNP-ul, seria și numărul
// actului trec doar prin cererea de verificare și de creare; nu se scriu în jurnal și nu apar în mesaje sau răspunsuri.
import { displayLocality } from "@/lib/locality-name";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod/v4";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import type { ContractDraft } from "@/lib/api-schemas/mobile";
import { CONTRACT_DELETED, CONTRACT_NOT_FOUND, contractAdmin, contractOrgContext } from "@/lib/contracts/access";
import { createContractInput, updateContractInventoryInput } from "@/lib/contracts/create-input";
import { contractLanguage } from "@/lib/contracts/languages";
import {
  agentParty, NEW_CONTRACT_PROPERTY_COLUMNS, newContractBlockers, newContractGdprNote, newContractRequest, propertyLabel, propertyPrefill, secondOf, type NewContractDraft, type NewContractProperty,
} from "@/lib/contracts/new-contract";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  MOBILE_CONTRACT_CONTACT_MISSING, MOBILE_CONTRACT_INVALID, MOBILE_CONTRACT_NO_TEMPLATE, MOBILE_CONTRACT_PROPERTY_MISSING, MOBILE_CONTRACT_SCAN_EMPTY, MOBILE_CONTRACT_SCAN_FAILED,
  MOBILE_CONTRACT_STORED_NOTE, mobileContractFieldProblems, mobileContractFormChoices, mobileContractRuleSentence, mobileContractScanAnswer, mobileContractScanRefusal,
} from "@/lib/mobile-contract-new";

type Db = SupabaseClient<Database>;
/** Formularul așa cum îl trimite telefonul; listele de alegeri se verifică mai jos, cu schema de pe site. */
type PhoneDraft = z.infer<typeof ContractDraft>;
const asDraft = (draft: PhoneDraft) => draft as unknown as NewContractDraft;
type Ctx = { supabase: Db; userId: string };

const name = (contact: { first_name: string | null; last_name: string | null }) => [contact.first_name, contact.last_name].filter(Boolean).join(" ");

/** Doar propozițiile regulilor ajung la agent; un text tehnic rămâne eroare de server, fără conținut. */
async function ruled<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (problem) {
    if (problem instanceof Error && "status" in problem) throw problem;
    const message = problem instanceof Error ? problem.message : "";
    if (message === CONTRACT_NOT_FOUND || message === CONTRACT_DELETED) throw apiError(404, message);
    if (mobileContractRuleSentence(message)) throw apiError(409, message);
    // Doar tipul erorii: mesajul bazei de date poate cita valori din cerere.
    console.error("mobile contract operation failed", problem instanceof Error ? problem.name : "unknown");
    throw new Error("Contract operation failed");
  }
}

async function propertyFor(db: Db, id: string) {
  const { data } = await db.from("properties").select(NEW_CONTRACT_PROPERTY_COLUMNS).eq("id", id).is("archived_at", null).maybeSingle();
  return (data as NewContractProperty | null) ?? null;
}

async function ownerOf(db: Db, contactId: string | null) {
  if (!contactId) return null;
  const { data } = await db.from("contacts").select("id,first_name,last_name,email,phone").eq("id", contactId).maybeSingle();
  return data ? { id: data.id, fullName: name(data), email: data.email ?? "", phone: data.phone ?? "" } : null;
}

async function propertyAnswer(db: Db, id: string) {
  const found = await propertyFor(db, id);
  if (!found) return null;
  const { ownerContactId, c5, ...rest } = propertyPrefill(found);
  return {
    ...rest,
    c5: { propertyAddress: c5.propertyAddress, commission: { sale: c5.commission["vânzare"], rent: c5.commission["închiriere"] } },
    owner: await ownerOf(db, ownerContactId),
  };
}

/** Contactul ales pentru o parte: numele și datele de contact, plus ce are fișa lui în afara numerelor de act. */
async function contactAnswer(db: Db, id: string) {
  const { data: contact } = await db.from("contacts").select("id,first_name,last_name,email,phone").eq("id", id).maybeSingle();
  if (!contact) return null;
  const { data: allowed } = await db.rpc("can_access_contact_identity", { _contact_id: id });
  const canAccessIdentity = allowed === true;
  const { data: identity } = canAccessIdentity
    ? await db.from("contact_identities").select("full_name,address,citizenship,id_issuer,id_issued_on,birth_date").eq("contact_id", id).maybeSingle()
    : { data: null };
  return {
    id: contact.id,
    fullName: name(contact),
    email: contact.email ?? "",
    phone: contact.phone ?? "",
    canAccessIdentity,
    identity: identity
      ? {
          fullName: identity.full_name ?? "", address: identity.address ?? "", citizenship: identity.citizenship ?? "", idIssuer: identity.id_issuer ?? "",
          idIssuedOn: identity.id_issued_on ?? "", birthDate: identity.birth_date ?? "",
        }
      : null,
    storedNote: identity ? MOBILE_CONTRACT_STORED_NOTE : null,
  };
}

export async function mobileContractForm(db: Db, userId: string, ask: { propertyId?: string | undefined; contactId?: string | undefined; leadId?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { orgId } = await contractOrgContext(ctx);
    const admin = await contractAdmin();
    const [{ data: templates }, { data: org }, { data: series, error: seriesError }, lead] = await Promise.all([
      admin.from("contract_templates").select("id,kind,name,organization_id").or(`organization_id.is.null,organization_id.eq.${orgId}`).eq("is_active", true)
        .order("organization_id", { nullsFirst: true }).order("kind"),
      admin.from("organizations").select("city").eq("id", orgId).maybeSingle(),
      db.from("contract_number_series").select("kind,series"),
      ask.leadId ? db.from("leads").select("id,contact_id,property_id,name,email,phone").eq("id", ask.leadId).is("deleted_at", null).maybeSingle().then((r) => r.data) : Promise.resolve(null),
    ]);
    const { contractReadinessCore } = await import("@/lib/contracts/readiness.server");
    const readiness = await contractReadinessCore(ctx);
    // RZ5: „Contract de rezervare” apare în „Contract nou” numai cui îi dă voie agenția; o citire nereușită îl ascunde.
    const reservation = await import("@/lib/contracts/reservation.server").then((server) => server.reservationCanCreate(ctx)).catch(() => false);
    const propertyId = ask.propertyId ?? lead?.property_id ?? null;
    const contactId = ask.contactId ?? lead?.contact_id ?? null;
    const [property, contact] = await Promise.all([propertyId ? propertyAnswer(db, propertyId) : null, contactId ? contactAnswer(db, contactId) : null]);
    return {
      ...mobileContractFormChoices({
        templates: (templates ?? []).map((t) => ({ id: t.id, kind: t.kind, name: t.name, isPlatform: t.organization_id === null })),
        series: seriesError ? null : (series ?? []),
        agencyCity: displayLocality(org?.city),
        readiness,
      }),
      reservation,
      start: {
        property, contact, leadId: lead?.id ?? null,
        person: lead && !contact ? { fullName: lead.name ?? "", email: lead.email ?? "", phone: lead.phone ?? "" } : null,
      },
    };
  });
}

/** Proprietățile din care se alege, ca în fereastra de pe site (cele mai noi 100, nearhivate), prin clientul apelantului. */
export async function mobileContractProperties(db: Db, userId: string, q: string | undefined) {
  await assertMobileOrgActive(userId);
  const needle = (q ?? "").replace(/[%,()*\\]/g, " ").trim();
  let query = db.from("properties").select("id,title,reference").is("archived_at", null).order("created_at", { ascending: false }).limit(100);
  if (needle) query = query.or(`title.ilike.%${needle}%,reference.ilike.%${needle}%`);
  const { data, error } = await query;
  if (error) throw new Error("Contract properties unreadable");
  return { properties: (data ?? []).map((row) => ({ id: row.id, label: propertyLabel(row) || "Proprietate fără titlu" })) };
}

export async function mobileContractProperty(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const found = await propertyAnswer(db, id);
  if (!found) throw apiError(404, MOBILE_CONTRACT_PROPERTY_MISSING);
  return found;
}

export async function mobileContractContact(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const found = await contactAnswer(db, id);
  if (!found) throw apiError(404, MOBILE_CONTRACT_CONTACT_MISSING);
  return found;
}

type ScanAsk = {
  contactId?: string | undefined;
  images: { contentType: string; base64: string }[];
  certificate?: { contentType: string; base64: string } | undefined;
  docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul" | undefined;
};

/** Citirea actului, cu aceeași funcție ca pe site. Imaginile rămân în memoria cererii; nimic nu se salvează. */
export async function mobileContractScan(db: Db, userId: string, ask: ScanAsk) {
  await assertMobileOrgActive(userId);
  if (ask.images.length === 0 && !ask.certificate) return mobileContractScanRefusal(MOBILE_CONTRACT_SCAN_EMPTY);
  const { scanIdentityCore } = await import("@/lib/contracts/identity-scan.server");
  try {
    const answer = await scanIdentityCore({ supabase: db, userId }, { contactId: ask.contactId ?? null, images: ask.images, certificate: ask.certificate ?? null, docType: ask.docType ?? null });
    return answer.state === "read" ? mobileContractScanAnswer(answer.result) : mobileContractScanRefusal(answer.message);
  } catch (problem) {
    // Doar propoziția unei reguli (accesul la client); niciodată conținutul cererii.
    const message = problem instanceof Error ? problem.message : "";
    return mobileContractScanRefusal(mobileContractRuleSentence(message) ? message : MOBILE_CONTRACT_SCAN_FAILED);
  }
}

/** Formularul telefonului devine cererea de pe site; întoarce cererea validată sau propozițiile care o opresc. */
async function requestOf(ctx: Ctx, draft: NewContractDraft) {
  const { orgId } = await contractOrgContext(ctx);
  const admin = await contractAdmin();
  const [{ data: profile }, { data: org }, { data: user }] = await Promise.all([
    admin.from("profiles").select("full_name,email").eq("id", ctx.userId).maybeSingle(),
    admin.from("organizations").select("name,legal_representative").eq("id", orgId).maybeSingle(),
    ctx.supabase.auth.getUser(),
  ]);
  const agent = agentParty({ profileName: profile?.full_name, legalRepresentative: org?.legal_representative, orgName: org?.name, email: user?.user?.email ?? profile?.email });
  const blockers = newContractBlockers(draft);
  let built: ReturnType<typeof newContractRequest>;
  try {
    if (!draft.templateId) throw new Error(MOBILE_CONTRACT_NO_TEMPLATE);
    built = newContractRequest(draft, agent);
  } catch (problem) {
    const message = problem instanceof Error && mobileContractRuleSentence(problem.message) ? problem.message : MOBILE_CONTRACT_INVALID;
    return { request: null, problems: [message, ...blockers] };
  }
  const parsed = createContractInput.safeParse(built);
  if (!parsed.success) {
    // Doar numele câmpului respins; valoarea lui nu ajunge în răspuns.
    const paths = parsed.error.issues.map((issue) => issue.path.filter((part) => typeof part === "string").join("."));
    return { request: null, problems: [...mobileContractFieldProblems(paths), ...blockers] };
  }
  return { request: parsed.data, problems: blockers };
}

/** „Verificarea finală”: aceleași verificări ca la creare, fără să se creeze nimic. */
export async function mobileContractCheck(db: Db, userId: string, phone: PhoneDraft) {
  await assertMobileOrgActive(userId);
  const draft = asDraft(phone);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { problems: formProblems } = await requestOf(ctx, draft);
    // CR2: aceleași opriri ca la creare, spuse înainte: firma radiată și datele agenției pe care tipul le tipărește.
    const { contractReadinessCore } = await import("@/lib/contracts/readiness.server");
    const readiness = await contractReadinessCore(ctx);
    const agencyProblem = readiness.blocked ?? (draft.templateId ? readiness.templates[draft.templateId] : undefined);
    const problems = agencyProblem ? [agencyProblem, ...formProblems] : formProblems;
    const linked = [draft.parties.client?.contactId, secondOf(draft, "client")?.contactId].filter((id): id is string => Boolean(id));
    const stored = new Set<string>();
    for (const id of linked) {
      const { data } = await db.from("contact_identities").select("contact_id").eq("contact_id", id).maybeSingle();
      if (data) stored.add(id);
    }
    const language = contractLanguage(draft.secondLanguage);
    const notes = [
      readiness.warning,
      newContractGdprNote(draft, (id) => stored.has(id)),
      language ? `Contractul va fi în română și în ${language.name.toLowerCase()}. Durează mai mult, pentru că se traduce tot textul.` : null,
    ].filter((note): note is string => note !== null);
    return { problems, notes };
  });
}

export async function mobileContractCreate(db: Db, userId: string, phone: PhoneDraft) {
  await assertMobileOrgActive(userId);
  const draft = asDraft(phone);
  const ctx: Ctx = { supabase: db, userId };
  return ruled(async () => {
    const { request, problems } = await requestOf(ctx, draft);
    if (!request || problems.length > 0) throw apiError(422, problems[0] ?? MOBILE_CONTRACT_INVALID);
    const { createContractCore } = await import("@/lib/contracts/create.server");
    const created = await createContractCore(ctx, request);
    return { id: created.id, warning: [created.identityWarning, created.companyWarning].filter(Boolean).join(" ") || null };
  });
}

export async function mobileContractInventory(db: Db, userId: string, id: string, items: unknown) {
  await assertMobileOrgActive(userId);
  const parsed = updateContractInventoryInput.safeParse({ id, items });
  if (!parsed.success) throw apiError(422, mobileContractFieldProblems(["inventory"])[0]!);
  const { updateContractInventoryCore } = await import("@/lib/contracts/create.server");
  await ruled(() => updateContractInventoryCore({ supabase: db, userId }, parsed.data));
  return { ok: true };
}
