/**
 * Modul Contracte — logică de server.
 *
 * Reguli respectate în tot fișierul:
 * - datele sensibile (CNP, serie și număr act) se stochează criptat AES-256-GCM
 *   și se decriptează exclusiv pe server, doar pentru creatorul contractului sau
 *   administratorul agenției;
 * - fiecare extragere din act și fiecare afișare a datelor în clar intră în audit;
 * - imaginea actului nu se salvează niciodată automat.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { documentText, printedContractNumber } from "@/lib/contracts/numbering";
import { c3ContractFields } from "@/lib/contracts/c3-fields";
import { contractTemplateVars, mergeStoredIdentity } from "@/lib/contracts/template-vars";
import { inventoryItemInput, storedInventoryItems } from "@/lib/contracts/inventory";
import { CONTRACT_LANGUAGE_CODES } from "@/lib/contracts/languages";
import { isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import { newContractText, translationForSavedBody, type ContractBodySource } from "@/lib/contracts/bilingual-create";
import type { ContractTranslation } from "@/lib/contracts/translation";
import {
  applyTranslationCorrections, contractDataAfter, retranslateBody, retranslateInventory, signatureSendRefusal, translationReview,
  withoutTranslationReview, type CorrectionIssue,
} from "@/lib/contracts/translation-edit";
import {
  CONTRACT_KINDS,
  PARTY_ROLES,
  contractKindLabels,
  partyRoleLabels,
  maskCnp,
} from "@/lib/contracts/templates";

export const CONTRACTS_BUCKET = "contract-documents";
const SIGN_TOKEN_DAYS = 7;

type Ctx = {
  supabase: SupabaseClient<Database>;
  userId: string;
};

const uuid = z.string().uuid();
const exclusivePropertyInput = z.object({
  locality: z.string().trim().max(120).optional(),
  street: z.string().trim().max(180).optional(),
  streetNumber: z.string().trim().max(30).optional(),
  county: z.string().trim().max(120).optional(),
  rooms: z.string().trim().max(20).optional(),
  layout: z.string().trim().max(120).optional(),
  floor: z.string().trim().max(40).optional(),
  comfort: z.string().trim().max(80).optional(),
  bathrooms: z.string().trim().max(20).optional(),
  balconies: z.string().trim().max(20).optional(),
  usableSurface: z.string().trim().max(30).optional(),
  price: z.string().trim().max(40).optional(),
  currency: z.string().trim().max(6).optional(),
});

const inventoryItems = storedInventoryItems;

async function orgContext(ctx: Ctx) {
  const [{ data: org }, { data: isAdmin }] = await Promise.all([
    ctx.supabase.rpc("current_org"),
    ctx.supabase.rpc("is_org_admin"),
  ]);
  if (!org || typeof org !== "string") throw new Error("Agenția nu este configurată.");
  return { orgId: org, isAdmin: isAdmin === true };
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function audit(params: {
  orgId: string;
  actorId: string;
  action: string;
  entityId?: string | null;
  values?: Record<string, unknown>;
}) {
  try {
    const db = await admin();
    await db.from("audit_logs").insert({
      organization_id: params.orgId,
      actor_id: params.actorId,
      action: params.action,
      entity: "contracts",
      entity_id: params.entityId ?? null,
      new_values: (params.values ?? null) as never,
      created_by: params.actorId,
    } as never);
  } catch {
    /* auditul nu blochează fluxul */
  }
}

/** Verifică accesul la un contract: creator sau administrator al agenției. */
async function loadContract(ctx: Ctx, contractId: string) {
  const { data: contract } = await ctx.supabase
    .from("contracts")
    .select("*")
    .eq("id", contractId)
    .maybeSingle();
  if (!contract) throw new Error("Contractul nu există sau nu ai acces la el.");
  const db = await admin();
  const { data: isAdmin } = await ctx.supabase.rpc("is_org_admin");
  return { contract, orgId: contract.organization_id, isAdmin: isAdmin === true, db };
}

/* ------------------------------------------------------------------ */
/* Șabloane                                                            */
/* ------------------------------------------------------------------ */

export const listTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const { orgId } = await orgContext(ctx);
    const db = await admin();
    const { data } = await db
      .from("contract_templates")
      .select("*")
      .or(`organization_id.is.null,organization_id.eq.${orgId}`)
      .eq("is_active", true)
      .order("organization_id", { nullsFirst: true })
      .order("kind");
    return (data ?? []).map((t) => ({ ...t, isPlatform: t.organization_id === null }));
  });

export const saveTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: uuid.optional(),
        kind: z.enum([...CONTRACT_KINDS, "gdpr_notice"]),
        name: z.string().trim().min(3).max(160),
        body: z.string().min(10),
        copyOf: uuid.optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { orgId, isAdmin } = await orgContext(ctx);
    if (!isAdmin) throw new Error("Doar administratorul agenției poate modifica șabloanele.");
    const db = await admin();

    if (data.id) {
      const { data: existing } = await db
        .from("contract_templates")
        .select("organization_id")
        .eq("id", data.id)
        .maybeSingle();
      if (!existing || existing.organization_id !== orgId) {
        throw new Error("Șablonul nu aparține agenției tale.");
      }
      const { error } = await db
        .from("contract_templates")
        .update({ name: data.name, body: data.body, kind: data.kind })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      await audit({
        orgId,
        actorId: ctx.userId,
        action: "contract_template.updated",
        entityId: data.id,
      });
      return { id: data.id };
    }

    const { data: inserted, error } = await db
      .from("contract_templates")
      .insert({
        organization_id: orgId,
        kind: data.kind,
        name: data.name,
        body: data.body,
        source_template_id: data.copyOf ?? null,
        created_by: ctx.userId,
      } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract_template.created",
      entityId: inserted.id,
    });
    return { id: inserted.id };
  });

export const deleteTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { orgId, isAdmin } = await orgContext(ctx);
    if (!isAdmin) throw new Error("Doar administratorul agenției poate șterge șabloanele.");
    const db = await admin();
    const { error } = await db
      .from("contract_templates")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", orgId);
    if (error) {
      if (error.message.includes("contracts_org_contract_number_uidx")) {
        throw new Error("Numărul contractului este deja folosit în agenția ta.");
      }
      throw new Error(error.message);
    }
    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract_template.deleted",
      entityId: data.id,
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Contracte                                                           */
/* ------------------------------------------------------------------ */

export type ContractListRow = {
  id: string;
  number: string | null;
  docSeries: string | null;
  docNumber: number | null;
  kind: string;
  title: string;
  status: string;
  createdAt: string;
  signedAt: string | null;
  propertyId: string | null;
  propertyTitle: string | null;
  contactId: string | null;
  clientName: string | null;
  partiesTotal: number;
  partiesSigned: number;
};

export const listContracts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        status: z.string().optional(),
        kind: z.string().optional(),
        propertyId: uuid.optional(),
        contactId: uuid.optional(),
        search: z.string().trim().max(120).optional(),
      })
      .default({})
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }): Promise<ContractListRow[]> => {
    const ctx = context as unknown as Ctx;
    const db = ctx.supabase;

    let query = db
      .from("contracts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    if (data.status) query = query.eq("status", data.status);
    if (data.kind) query = query.eq("kind", data.kind);
    if (data.propertyId) query = query.eq("property_id", data.propertyId);
    if (data.contactId) query = query.eq("contact_id", data.contactId);
    if (data.search) query = query.ilike("title", `%${data.search}%`);

    const { data: rows, error } = await query;
    if (error) throw new Error("Contractele nu au putut fi citite.");
    const contracts = rows ?? [];
    if (contracts.length === 0) return [];

    const [{ data: parties }, { data: properties }] = await Promise.all([
      db
        .from("contract_parties")
        .select("contract_id,signed_at,full_name,role")
        .in(
          "contract_id",
          contracts.map((c) => c.id),
        ),
      db
        .from("properties")
        .select("id,title")
        .in(
          "id",
          contracts.map((c) => c.property_id).filter((v): v is string => Boolean(v)),
        ),
    ]);

    const propertyTitles = new Map((properties ?? []).map((p) => [p.id, p.title]));
    return contracts.map((c) => {
      const own = (parties ?? []).filter((p) => p.contract_id === c.id);
      const client = own.find((p) => p.role !== "agent");
      return {
        id: c.id,
        number: c.number,
        docSeries: c.doc_series,
        docNumber: c.doc_number,
        kind: c.kind,
        title: c.title,
        status: c.status,
        createdAt: c.created_at,
        signedAt: c.signed_at,
        propertyId: c.property_id,
        propertyTitle: c.property_id ? (propertyTitles.get(c.property_id) ?? null) : null,
        contactId: c.contact_id,
        clientName: client?.full_name ?? null,
        partiesTotal: own.length,
        partiesSigned: own.filter((p) => p.signed_at).length,
      };
    });
  });

const partyInput = z.object({
  contactId: uuid.optional(),
  role: z.enum(PARTY_ROLES),
  fullName: z.string().trim().min(3).max(160),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  cnp: z.string().trim().max(20).optional(),
  idSeries: z.string().trim().max(10).optional(),
  idNumber: z.string().trim().max(20).optional(),
  idIssuer: z.string().trim().max(120).optional(),
  idIssuedOn: z.string().trim().max(20).optional(),
  birthDate: z.string().trim().max(20).optional(),
  citizenship: z.string().trim().max(80).optional(),
  docType: z.enum(["ci", "cei", "pasaport", "permis_sedere", "altul"]).optional(),
  /** C6: party scanned in the dialog; also save it to contact_identities at creation (any kind). */
  saveIdentity: z.boolean().optional(),
  addressSource: z.enum(["act", "certificat_domiciliu", "manual"]).optional(),
});

function isoDate(value: string | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const ro = raw.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
  if (ro) return `${ro[3]}-${ro[2]}-${ro[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return null;
}

/** BI4: furnizorul AI și tabelul de traduceri se încarcă doar când un contract are a doua limbă. */
function lazyTranslationDeps(userId: string) {
  const real = import("@/lib/contracts/translation.server").then((module) => module.realTranslationDeps({ userId }));
  return {
    ai: async (request) => (await real).ai(request),
    hash: async (text) => (await real).hash(text),
    cacheGet: async (key) => (await real).cacheGet(key),
    cachePut: async (key, segments) => (await real).cachePut(key, segments),
  } satisfies import("@/lib/contracts/translation").TranslationDeps;
}

/** Mesajul traducerii refuzate ajunge la agent ca text simplu (fără valori din contract). */
async function translated<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Error && error.name === "ContractTranslationError") throw new Error(error.message);
    throw error;
  }
}

const snapshotOf = (data: unknown) =>
  data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};

export const createContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        templateId: uuid,
        kind: z.enum(CONTRACT_KINDS),
        title: z.string().trim().min(3).max(200).optional(),
        propertyId: uuid.optional(),
        manualPropertyAddress: z.string().trim().max(300).optional(),
        manualRooms: z.string().trim().max(20).optional(),
        contactId: uuid.optional(),
        leadId: uuid.optional(),
        price: z.number().nonnegative().optional(),
        currency: z.string().trim().max(6).optional(),
        commission: z.string().trim().max(60).optional(),
        durationDays: z.number().int().positive().max(3650).optional(),
        durationMonths: z.number().int().positive().max(1200).optional(),
        startDate: z.string().trim().max(20).optional(),
        destination: z.string().trim().max(160).optional(),
        deposit: z.number().nonnegative().optional(),
        includeInventory: z.boolean().optional(),
        inventory: z.array(inventoryItemInput).max(100).optional(),
        contractNumber: z.string().trim().max(60).optional(),
        negotiable: z.enum(["DA", "NU"]).optional(),
        exclusiveProperty: exclusivePropertyInput.optional(),
        fields: c3ContractFields.optional(),
        viewingPropertyIds: z.array(uuid).max(100).optional(),
        parties: z.array(partyInput).min(1).max(6),
        /** BI4: a doua limbă a contractului; lipsa ei = contract doar în română, exact ca până acum. */
        secondLanguage: z.enum(CONTRACT_LANGUAGE_CODES).optional(),
        /** BI4: aceeași cerere trimisă de două ori dă același contract. */
        requestId: uuid.optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    if (data.kind === "rent_agreement" && !data.propertyId && !data.manualPropertyAddress) {
      throw new Error("Completează adresa imobilului.");
    }
    const { orgId } = await orgContext(ctx);
    const db = await admin();
    const createdBefore = async () => {
      if (!data.requestId) return null;
      const { data: found } = await db.from("contracts").select("id")
        .eq("organization_id", orgId).eq("data->>createRequestId", data.requestId).maybeSingle();
      return found ? { id: found.id as string, identityWarning: null as string | null } : null;
    };
    const already = await createdBefore();
    if (already) return already;
    const { encryptPii } = await import("@/lib/contracts/crypto.server");
    const { assertContactIdentityAccess, identityPartyValues } = await import("@/lib/contracts/contact-identity.server");
    const identities = new Map<string, Database["public"]["Tables"]["contact_identities"]["Row"]>();
    const defaultClientIndex = data.parties.findIndex((p) => p.role === (data.kind === "rent_agreement" ? "tenant" : "seller"));
    const parties = await Promise.all(data.parties.map(async (p, index) => {
      const contactId = p.contactId ?? (index === defaultClientIndex ? data.contactId : undefined);
      if (!contactId) return p;
      await assertContactIdentityAccess(ctx.supabase, contactId);
      const { data: identity, error } = await ctx.supabase.from("contact_identities").select("*").eq("contact_id", contactId).maybeSingle();
      if (error) throw new Error("Identitatea clientului nu a putut fi citită.");
      if (!identity) return { ...p, contactId };
      identities.set(contactId, identity);
      // C6: valorile din fereastră câștigă; identitatea salvată completează doar câmpurile goale.
      return { ...mergeStoredIdentity(p, { ...identityPartyValues(identity), docType: identity.doc_type }), contactId } as typeof p & { contactId: string };
    }));

    const [{ data: template }, { data: org }, { data: profile }] = await Promise.all([
      db.from("contract_templates").select("*").eq("id", data.templateId).maybeSingle(),
      db.from("organizations").select("*").eq("id", orgId).maybeSingle(),
      db.from("profiles").select("full_name,phone,email").eq("id", ctx.userId).maybeSingle(),
    ]);
    if (!template) throw new Error("Șablonul nu există.");
    if (template.organization_id !== null && template.organization_id !== orgId) {
      throw new Error("Șablonul nu aparține agenției tale.");
    }

    const property = data.propertyId
      ? (
          await db
            .from("properties")
            .select("id,title,property_type,reference,address,city,county,street,street_number,rooms,layout,floor,floor_label,comfort,bathrooms,balconies,usable_surface,surface,price,currency,commission,negotiable")
            .eq("id", data.propertyId)
            .eq("organization_id", orgId)
            .maybeSingle()
        ).data
      : null;

    const client = parties.find((p) => p.role !== "agent") ?? parties[0];
    if (!client) throw new Error("Adaugă cel puțin o parte contractantă.");
    const price = data.price ?? property?.price ?? null;
    const currency = data.currency ?? property?.currency ?? "EUR";
    const commission = data.commission ?? property?.commission ?? null;
    const viewingIds = [...new Set(data.viewingPropertyIds ?? [])];
    const { data: viewingRows, error: viewingError } = viewingIds.length
      ? await ctx.supabase.from("properties").select("id,reference,address,price,currency").eq("organization_id",orgId).in("id",viewingIds)
      : { data: [], error: null };
    if (viewingError || viewingRows?.length !== viewingIds.length) throw new Error("Imobilele alese pentru vizionare nu au putut fi citite.");
    const viewingProperties = viewingIds.flatMap((id) => { const row = viewingRows?.find((p) => p.id === id); return row ? [row] : []; });

    const vars = contractTemplateVars({
      kind: data.kind, org, profile, property, client, parties, price, currency, commission,
      durationDays: data.durationDays, durationMonths: data.durationMonths, startDate: data.startDate,
      fields: data.fields, viewingProperties,
    });
    const { buildGdprNoticeSnapshot } = await import("@/lib/contracts/gdpr-notice");
    const { data: gdprTemplates } = await db.from("contract_templates")
      .select("id,kind,organization_id,is_active,body")
      .eq("kind", "gdpr_notice").or(`organization_id.is.null,organization_id.eq.${orgId}`);
    const gdprVars = { ...vars, "contract.data": vars["contract.data"] ?? new Date().toLocaleDateString("ro-RO") };
    const gdprNotice = buildGdprNoticeSnapshot({
      kind: data.kind, parties, templates: gdprTemplates ?? [], orgId, vars: gdprVars,
    });

    const landlord = parties.find((p) => p.role === "landlord");
    const tenant = parties.find((p) => p.role === "tenant");
    const beneficiary = parties.find((p) => p.role === "seller");
    if (data.kind === "rent_agreement" && (!landlord || !tenant)) {
      throw new Error("Contractul de închiriere necesită proprietar și chiriaș.");
    }
    if (data.kind === "exclusive_representation" && !beneficiary) {
      throw new Error("Contractul de reprezentare exclusivă necesită beneficiarul.");
    }
    if ((data.kind === "commission" || data.kind === "viewing") && !parties.some((p) => p.role === "client"))
      throw new Error("Contractul necesită clientul.");
    if (data.kind === "loan_for_use" && (!parties.some((p) => p.role === "lender") || !parties.some((p) => p.role === "borrower")))
      throw new Error("Contractul de comodat necesită comodantul și comodatarul.");
    if (data.kind === "viewing" && viewingProperties.length < 1)
      throw new Error("Alege cel puțin un imobil vizionat.");
    const contractNumber = data.kind === "exclusive_representation" ? "{{contract.numar}}" : "";
    const signingDate = new Date().toLocaleDateString("ro-RO");
    const propertyAddress = data.propertyId
      ? [property?.address, property?.city, property?.county].filter(Boolean).join(", ")
      : data.kind === "rent_agreement"
        ? data.manualPropertyAddress ?? ""
        : "";
    const rentalRooms = data.propertyId ? property?.rooms : data.manualRooms;
    const exclusiveProperty = data.exclusiveProperty;
    const bodySource: ContractBodySource =
      data.kind === "exclusive_representation" && beneficiary
        ? { type: "exclusive", values: {
            contractNumber,
            signingDate,
            agencyLegalName: org?.legal_name,
            agencyAddress: org?.material_address,
            tradeRegistryNumber: org?.trade_registry_number,
            agencyCui: org?.cui,
            legalRepresentative: org?.legal_representative,
            legalRepresentativeTitle: org?.legal_representative_title,
            beneficiary,
            locality: exclusiveProperty?.locality,
            street: exclusiveProperty?.street,
            streetNumber: exclusiveProperty?.streetNumber,
            county: exclusiveProperty?.county,
            rooms: exclusiveProperty?.rooms,
            layout: exclusiveProperty?.layout,
            floor: exclusiveProperty?.floor,
            comfort: exclusiveProperty?.comfort,
            bathrooms: exclusiveProperty?.bathrooms,
            balconies: exclusiveProperty?.balconies,
            usableSurface: exclusiveProperty?.usableSurface,
            price: exclusiveProperty?.price,
            currency: exclusiveProperty?.currency,
            negotiable: data.negotiable,
            commission: data.commission,
            durationMonths: data.durationMonths,
          } }
        : data.kind === "rent_agreement" && landlord && tenant
        ? { type: "rental", values: {
            signingDate,
            landlord,
            tenant,
            rooms: rentalRooms,
            propertyAddress,
            destination: data.destination,
            durationMonths: data.durationMonths,
            startDate: data.startDate,
            rent: price,
            currency,
            deposit: data.deposit,
          } }
        : { type: "template", body: template.body, vars };
    const inventoryForContract = data.includeInventory ? (data.inventory ?? []) : [];
    // BI4: traducerea se face înainte de salvare; dacă nu reușește, contractul nu se creează.
    const { pickGdprTemplate, GDPR_NOTICE_STANDARD_BODY } = await import("@/lib/contracts/gdpr-notice");
    const { body, translation } = await translated(() => newContractText({
      source: bodySource,
      language: data.secondLanguage,
      gdpr: gdprNotice ? {
        template: pickGdprTemplate(gdprTemplates ?? [], orgId)?.body ?? GDPR_NOTICE_STANDARD_BODY,
        vars: gdprVars, body: gdprNotice.body,
      } : null,
      inventory: data.includeInventory === true ? inventoryForContract : null,
    }, () => lazyTranslationDeps(ctx.userId))); // furnizorul AI se încarcă doar pentru contractele bilingve

    const title = data.title ?? (
      data.kind === "rent_agreement" && !data.propertyId
        ? `${contractKindLabels.rent_agreement} — ${data.manualPropertyAddress}`.slice(0, 200)
        : `${contractKindLabels[data.kind] ?? "Contract"}${property?.title ? ` — ${property.title}` : ""}`
    );

    const { data: contract, error } = await db
      .from("contracts")
      .insert({
        organization_id: orgId,
        template_id: data.templateId,
        kind: data.kind,
        title,
        status: "draft",
        property_id: data.propertyId ?? null,
        contact_id: data.contactId ?? null,
        lead_id: data.leadId ?? null,
        body,
        data: {
          fields: data.fields ?? {},
          gdprNotice,
          viewingProperties,
          agency: {
            name: org?.name ?? "",
            legalName: org?.legal_name ?? null,
            cui: org?.cui ?? null,
            registry: org?.trade_registry_number ?? null,
            address: org?.material_address ?? null,
            phone: org?.phone ?? null,
            email: org?.email ?? null,
            website: org?.material_website ?? null,
            legalRepresentative: org?.legal_representative ?? null,
            legalRepresentativeTitle: org?.legal_representative_title ?? null,
          },
          contractNumber: contractNumber || null,
          signingDate,
          exclusiveProperty: data.kind === "exclusive_representation" ? exclusiveProperty ?? {} : null,
          negotiable: data.kind === "exclusive_representation" ? data.negotiable ?? "NU" : null,
          rental:
            data.kind === "rent_agreement"
              ? {
                  signingDate,
                  destination: data.destination ?? null,
                  durationMonths: data.durationMonths ?? null,
                  startDate: data.startDate ?? null,
                  deposit: data.deposit ?? null,
                  propertyAddress,
                }
              : null,
          inventory: {
            included: data.includeInventory === true,
            items: inventoryForContract,
            propertyAddress,
            handoverDate: data.startDate ?? null,
          },
          ...(data.requestId ? { createRequestId: data.requestId } : {}),
          ...(translation ? { secondLanguage: translation.language, translation } : {}),
        } as never,
        price,
        currency,
        commission,
        duration_days: data.durationDays ?? null,
        created_by: ctx.userId,
        assigned_to: ctx.userId,
      } as never)
      .select("id,number,body,data")
      .single();
    if (error) {
      // BI4: aceeași cerere a creat deja contractul (a doua apăsare sau reîncercare).
      if (error.message.includes("contracts_create_request_uidx")) {
        const existing = await createdBefore();
        if (existing) return existing;
      }
      if (error.message.includes("contracts_org_contract_number_uidx")) {
        throw new Error("Numărul contractului este deja folosit în agenția ta.");
      }
      throw new Error(error.message);
    }

    if (translation) {
      // Numărul pus de baza de date în text ajunge și în rândurile traducerii.
      const aligned = translationForSavedBody(translation, contract.body);
      if (aligned) {
        await db.from("contracts")
          .update({ data: { ...(contract.data as Record<string, unknown>), translation: aligned } as never })
          .eq("id", contract.id);
      }
    }

    const rows = parties.map((p, index) => ({
      contract_id: contract.id,
      organization_id: orgId,
      role: p.role,
      doc_type: p.docType ?? null,
      contact_id: p.contactId ?? null,
      ...(p.contactId && identities.has(p.contactId) ? (() => {
        const identity = identities.get(p.contactId);
        if (!identity) return {};
        return { doc_type: identity.doc_type, birth_place: identity.birth_place, sex: identity.sex,
          expires_at: identity.expires_at, address_source: identity.address_source,
          extracted_at: identity.extracted_at, confirmed_by: identity.confirmed_by };
      })() : {}),
      full_name: p.fullName,
      email: p.email || null,
      phone: p.phone || null,
      address: p.address || null,
      birth_date: isoDate(p.birthDate),
      id_issued_on: isoDate(p.idIssuedOn),
      id_issuer: p.idIssuer || null,
      cnp_enc: encryptPii(p.cnp),
      id_series_enc: encryptPii(p.idSeries),
      id_number_enc: encryptPii(p.idNumber),
      citizenship: p.citizenship || null,
      sign_order: index + 1,
    }));
    const { error: partyError } = await db.from("contract_parties").insert(rows as never);
    if (partyError) throw new Error(partyError.message);

    // C6: identities scanned in the dialog are saved on the client only now, at creation, for every kind.
    // A failed save never fails the created contract: the client opens it and shows a warning.
    const { encryptedIdentityValues } = await import("@/lib/contracts/contact-identity.server");
    const { saveIdentitiesAfterCreate } = await import("@/lib/contracts/c6");
    const identityWarning = await saveIdentitiesAfterCreate(parties, async (p) => {
      const enc = encryptedIdentityValues({ cnp: p.cnp, idSeries: p.idSeries, idNumber: p.idNumber });
      const { error: identityError } = await db.from("contact_identities").upsert({
        contact_id: p.contactId, doc_type: p.docType ?? "ci", full_name: p.fullName,
        birth_date: isoDate(p.birthDate), citizenship: p.citizenship || null,
        id_issuer: p.idIssuer || null, id_issued_on: isoDate(p.idIssuedOn), address: p.address || null,
        address_source: p.addressSource ?? "act", extracted_at: new Date().toISOString(), confirmed_by: ctx.userId,
        updated_at: new Date().toISOString(),
        ...(p.cnp ? { cnp_enc: enc.cnp_enc } : {}),
        ...(p.idSeries ? { id_series_enc: enc.id_series_enc } : {}),
        ...(p.idNumber ? { id_number_enc: enc.id_number_enc } : {}),
      } as never, { onConflict: "contact_id" });
      if (identityError) throw new Error("identity_save_failed");
      await audit({ orgId, actorId: ctx.userId, action: "contact_identity.confirmed", entityId: p.contactId, values: { source: "contract" } });
    });

    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract.created",
      entityId: contract.id,
      values: {
        kind: data.kind, property_id: data.propertyId ?? null, parties: rows.length,
        ...(translation ? { second_language: translation.language } : {}),
      },
    });

    return { id: contract.id, identityWarning };
  });

export const updateContractBody = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, body: z.string().min(10), title: z.string().trim().min(3).max(200) }).parse(
      data,
    ),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    if (contract.status !== "draft") {
      throw new Error("Contractul a fost deja trimis la semnat și nu mai poate fi modificat.");
    }
    // Contractele doar în română se salvează exact ca până acum.
    if (!isBilingualContract(contract.data)) {
      const { error } = await db
        .from("contracts")
        .update({ body: data.body, title: data.title })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      await audit({ orgId, actorId: ctx.userId, action: "contract.updated", entityId: data.id });
      return { ok: true };
    }
    // BI4: se retraduc numai paragrafele schimbate; corecturile agentului la celelalte rămân.
    const stored = readStoredTranslation(contract.data);
    if (!stored) throw new Error("Traducerea contractului lipsește sau nu mai poate fi citită. Textul nu a fost salvat.");
    const { contractKnownValues } = await import("@/lib/contracts/bilingual.server");
    const known = await contractKnownValues(contract);
    const result = await translated(() => retranslateBody(
      { translation: stored as ContractTranslation, body: data.body, known }, lazyTranslationDeps(ctx.userId),
    ));
    const snapshot = snapshotOf(contract.data);
    const changed = result.changed || result.body !== contract.body;
    const nextData = contractDataAfter(snapshot, result.translation, changed);
    const { error } = await db
      .from("contracts")
      .update({ body: result.body, title: data.title, data: nextData as never })
      .eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    await audit({
      orgId, actorId: ctx.userId, action: "contract.updated", entityId: data.id,
      values: { retranslated_paragraphs: result.retranslated, translation_review_cleared: changed && translationReview(snapshot) !== null },
    });
    return { ok: true };
  });

export const updateContractInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, items: z.array(inventoryItemInput).max(100) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    if (contract.status !== "draft") {
      throw new Error("Inventarul nu mai poate fi modificat după trimiterea la semnat.");
    }
    const snapshot =
      contract.data && typeof contract.data === "object" && !Array.isArray(contract.data)
        ? (contract.data as Record<string, unknown>)
        : {};
    const currentInventory =
      snapshot["inventory"] &&
      typeof snapshot["inventory"] === "object" &&
      !Array.isArray(snapshot["inventory"])
        ? (snapshot["inventory"] as Record<string, unknown>)
        : {};
    if (currentInventory["included"] !== true) {
      throw new Error("Acest document nu include o anexă de inventar.");
    }
    let nextData: Record<string, unknown> = {
      ...snapshot,
      inventory: { ...currentInventory, items: data.items },
    };
    let retranslated: number | null = null;
    if (isBilingualContract(contract.data)) {
      // BI4: se retraduc numai obiectele schimbate, iar bifa de verificare se anulează.
      const stored = readStoredTranslation(contract.data);
      if (!stored) throw new Error("Traducerea contractului lipsește sau nu mai poate fi citită. Inventarul nu a fost salvat.");
      const { contractKnownValues } = await import("@/lib/contracts/bilingual.server");
      const known = await contractKnownValues(contract);
      const result = await translated(() => retranslateInventory(
        { translation: stored as ContractTranslation, items: data.items, known }, lazyTranslationDeps(ctx.userId),
      ));
      retranslated = result.retranslated;
      nextData = contractDataAfter(nextData, result.translation, true);
    }
    const { error } = await db.from("contracts").update({ data: nextData as never }).eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract.inventory.updated",
      entityId: data.id,
      values: { item_count: data.items.length, ...(retranslated === null ? {} : { retranslated_texts: retranslated }) },
    });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* BI4: corectarea și verificarea traducerii                           */
/* ------------------------------------------------------------------ */

const correctionInput = z.discriminatedUnion("section", [
  z.object({ section: z.literal("body"), index: z.number().int().min(0).max(5000), translated: z.string().max(20000) }),
  z.object({ section: z.literal("gdprNotice"), index: z.number().int().min(0).max(5000), translated: z.string().max(20000) }),
  z.object({
    section: z.literal("inventory"), index: z.number().int().min(0).max(100),
    field: z.enum(["name", "notes"]), translated: z.string().max(2000),
  }),
]);

export const saveContractTranslation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, corrections: z.array(correctionInput).min(1).max(600) }).parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; changed: number } | { ok: false; issues: CorrectionIssue[] }> => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    if (contract.status !== "draft") {
      throw new Error("Contractul a fost deja trimis la semnat, iar traducerea nu mai poate fi modificată.");
    }
    const stored = readStoredTranslation(contract.data);
    if (!stored) throw new Error("Acest contract nu are o traducere care poate fi corectată.");
    const result = applyTranslationCorrections(stored as ContractTranslation, data.corrections);
    if (result.issues.length) return { ok: false, issues: result.issues };
    if (result.changed === 0) return { ok: true, changed: 0 };
    const snapshot = snapshotOf(contract.data);
    const { error } = await db.from("contracts")
      .update({ data: contractDataAfter(snapshot, result.translation, true) as never })
      .eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    // Jurnalul notează doar câte paragrafe s-au corectat, niciodată textul lor.
    await audit({
      orgId, actorId: ctx.userId, action: "contract.translation_corrected", entityId: data.id,
      values: { corrected: result.changed, translation_review_cleared: translationReview(snapshot) !== null },
    });
    return { ok: true, changed: result.changed };
  });

export const setContractTranslationReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, verified: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    if (contract.status !== "draft") {
      throw new Error("Contractul a fost deja trimis la semnat, iar verificarea traducerii nu mai poate fi schimbată.");
    }
    const stored = readStoredTranslation(contract.data);
    if (!stored) throw new Error("Acest contract nu are o traducere de verificat.");
    const snapshot = snapshotOf(contract.data);
    let review: ReturnType<typeof translationReview> = null;
    if (data.verified) {
      const { data: profile } = await db.from("profiles").select("full_name,email").eq("id", ctx.userId).maybeSingle();
      review = {
        verifiedBy: ctx.userId,
        verifiedByName: profile?.full_name?.trim() || profile?.email || "Agent",
        verifiedAt: new Date().toISOString(),
      };
    }
    const nextData = review ? { ...snapshot, translationReview: review } : withoutTranslationReview(snapshot);
    const { error } = await db.from("contracts").update({ data: nextData as never }).eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    await audit({
      orgId, actorId: ctx.userId,
      action: data.verified ? "contract.translation_verified" : "contract.translation_verification_removed",
      entityId: data.id,
      values: { language: stored.language, ...(review ? { verified_by_name: review.verifiedByName, verified_at: review.verifiedAt } : {}) },
    });
    return { review };
  });

export const cancelContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { orgId, db } = await loadContract(ctx, data.id);
    await db.from("contracts").update({ status: "cancelled" }).eq("id", data.id);
    await db.from("contract_signature_tokens").delete().eq("contract_id", data.id);
    await audit({ orgId, actorId: ctx.userId, action: "contract.cancelled", entityId: data.id });
    return { ok: true };
  });

/** Detaliul contractului. Datele de act se decriptează doar la cerere explicită. */
export const getContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, revealIdData: z.boolean().default(false) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    const { decryptPii } = await import("@/lib/contracts/crypto.server");

    const [{ data: parties }, { data: tokens }, { data: documents }, { data: property }] =
      await Promise.all([
        db.from("contract_parties").select("*").eq("contract_id", data.id).order("sign_order"),
        db.from("contract_signature_tokens").select("*").eq("contract_id", data.id),
        db
          .from("contract_documents")
          .select("*")
          .eq("contract_id", data.id)
          .order("created_at", { ascending: false }),
        contract.property_id
          ? db
              .from("properties")
              .select("id,title,reference")
              .eq("id", contract.property_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

    if (data.revealIdData) {
      await audit({
        orgId,
        actorId: ctx.userId,
        action: "contract.id_data_viewed",
        entityId: data.id,
      });
    }

    const mapped = (parties ?? []).map((p) => {
      const cnp = decryptPii(p.cnp_enc);
      const series = decryptPii(p.id_series_enc);
      const number = decryptPii(p.id_number_enc);
      const token = (tokens ?? []).find((t) => t.party_id === p.id && !t.used_at);
      return {
        id: p.id,
        role: p.role,
        roleLabel: partyRoleLabels[p.role] ?? p.role,
        fullName: p.full_name,
        email: p.email,
        phone: p.phone,
        address: p.address,
        idIssuer: p.id_issuer,
        idIssuedOn: p.id_issued_on,
        birthDate: p.birth_date,
        citizenship: p.citizenship,
        cnp: data.revealIdData ? cnp : maskCnp(cnp),
        idSeries: data.revealIdData ? series : series ? "••" : null,
        idNumber: data.revealIdData ? number : number ? "••••" : null,
        signedAt: p.signed_at,
        signatureIp: p.signature_ip,
        hasPendingLink: Boolean(token && new Date(token.expires_at) > new Date()),
        linkExpiresAt: token?.expires_at ?? null,
      };
    });

    return {
      contract: {
        id: contract.id,
        number: contract.number,
        docSeries: contract.doc_series,
        docNumber: contract.doc_number,
        kind: contract.kind,
        title: contract.title,
        status: contract.status,
        body: contract.body,
        price: contract.price,
        currency: contract.currency,
        commission: contract.commission,
        durationDays: contract.duration_days,
        createdAt: contract.created_at,
        sentAt: contract.sent_at,
        signedAt: contract.signed_at,
        propertyId: contract.property_id,
        contactId: contract.contact_id,
        leadId: contract.lead_id,
        propertyTitle: property?.title ?? null,
        propertyReference: property?.reference ?? null,
        data: contract.data,
      },
      parties: mapped,
      documents: (documents ?? []).map((d) => ({
        id: d.id,
        kind: d.kind,
        path: d.storage_path,
        createdAt: d.created_at,
      })),
    };
  });

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

export async function renderAndStorePdf(contractId: string, actorId: string | null) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { decryptPii } = await import("@/lib/contracts/crypto.server");
  const { buildContractPdf } = await import("@/lib/contracts/pdf.server");

  const { data: contract } = await db.from("contracts").select("*").eq("id", contractId).single();
  if (!contract) throw new Error("Contractul nu există.");
  const { data: parties } = await db
    .from("contract_parties")
    .select("*")
    .eq("contract_id", contractId)
    .order("sign_order");
  const { data: org } = await db
    .from("organizations")
    .select("name,legal_name,cui,trade_registry_number,material_address,material_phone,material_email,material_website,phone,email,logo_path,legal_representative,legal_representative_title")
    .eq("id", contract.organization_id)
    .maybeSingle();

  let logo: { bytes: Uint8Array; mime: string } | null = null;
  if (org?.logo_path && /\.(png|jpe?g)$/i.test(org.logo_path)) {
    const { data: file } = await db.storage.from("agency-logos").download(org.logo_path);
    if (file) {
      logo = {
        bytes: new Uint8Array(await file.arrayBuffer()),
        mime: /\.png$/i.test(org.logo_path) ? "image/png" : "image/jpeg",
      };
    }
  }

  const pdfParties = await Promise.all(
    (parties ?? []).map(async (p) => {
      let signature: {
        pngBase64: string;
        signedAt: string;
        ip: string | null;
        userAgent: string | null;
      } | null = null;
      if (p.signed_at && p.signature_path) {
        const { data: file } = await db.storage.from(CONTRACTS_BUCKET).download(p.signature_path);
        if (file) {
          signature = {
            pngBase64: Buffer.from(await file.arrayBuffer()).toString("base64"),
            signedAt: p.signed_at,
            ip: p.signature_ip,
            userAgent: p.signature_user_agent,
          };
        }
      }
      const series = decryptPii(p.id_series_enc);
      const number = decryptPii(p.id_number_enc);
      const cnp = decryptPii(p.cnp_enc);
      return {
        role: p.role,
        roleLabel: partyRoleLabels[p.role] ?? p.role,
        fullName: p.full_name,
        details: [
          cnp ? `CNP ${cnp}` : "",
          series && number
            ? `Act de identitate seria ${series} nr. ${number}`
            : number
              ? `Act de identitate nr. ${number}`
              : series
                ? `Act de identitate seria ${series}`
                : "",
          p.address ?? "",
          [p.phone, p.email].filter(Boolean).join(" · "),
        ].filter(Boolean),
        signature,
        citizenship: p.citizenship,
      };
    }),
  );

  const snapshot = contract.data && typeof contract.data === "object" && !Array.isArray(contract.data)
    ? contract.data as Record<string, unknown>
    : {};
  const templateOwnHeading = ["commission", "loan_for_use", "viewing"].includes(contract.kind);
  const { gdprNoticeForDocument, gdprNoticeSigners } = await import("@/lib/contracts/gdpr-notice");
  const decryptedIds = (parties ?? []).map((p) => ({
    role: p.role, cnp: decryptPii(p.cnp_enc), idSeries: decryptPii(p.id_series_enc), idNumber: decryptPii(p.id_number_enc),
  }));
  // C7: frozen once signing started; before that the attach decision follows the current parties.
  const gdprBody = gdprNoticeForDocument({
    kind: contract.kind, data: contract.data, parties: decryptedIds,
    signingStarted: (parties ?? []).some((p) => p.signed_at),
  });
  const pdfInventory = (() => {
    const rawInventory = snapshot["inventory"];
    if (!rawInventory || typeof rawInventory !== "object" || Array.isArray(rawInventory)) return null;
    const record = rawInventory as Record<string, unknown>;
    if (record["included"] !== true) return null;
    return {
      propertyAddress: typeof record["propertyAddress"] === "string" ? record["propertyAddress"] : "",
      handoverDate: typeof record["handoverDate"] === "string" ? record["handoverDate"] : "",
      items: inventoryItems(record["items"]),
    };
  })();
  const printedDate = new Date().toLocaleDateString("ro-RO");
  const documentBody = documentText(contract.body, contract.number);
  // BI3: un contract marcat bilingv fără traducere validă dă eroare, nu un PDF doar în română.
  const { contractBilingual, translatedSubtitle } = await import("@/lib/contracts/bilingual");
  const translation = contractBilingual({
    data: contract.data, body: documentBody, gdprBody, inventoryItems: pdfInventory?.items ?? null,
  });
  const bilingual = translation && {
    ...translation,
    subtitle: templateOwnHeading ? null : contract.doc_number != null
      ? translatedSubtitle(translation.labels, {
          kind: contract.kind,
          printedNumber: printedContractNumber(contract.doc_series, contract.doc_number),
          signingDate: typeof snapshot["signingDate"] === "string" ? snapshot["signingDate"] : "__________",
        })
      : translatedSubtitle(translation.labels, { kind: contract.kind, generatedOn: printedDate }),
  };
  const bytes = await buildContractPdf({
    gdprNotice: gdprBody ? { body: gdprBody, signers: gdprNoticeSigners(pdfParties) } : null,
    title: templateOwnHeading ? "" : documentText(contract.title, contract.number),
    subtitle: templateOwnHeading ? null : contract.doc_number != null
      ? `${printedContractNumber(contract.doc_series, contract.doc_number)} / ${typeof snapshot["signingDate"] === "string" ? snapshot["signingDate"] : "__________"}`
      : `${contractKindLabels[contract.kind] ?? "Contract"} · generat la ${printedDate}`,
    body: documentBody,
    agency: {
      name: org?.name ?? "Agenție",
      legalName: org?.legal_name ?? null,
      cui: org?.cui ?? null,
      registry: org?.trade_registry_number ?? null,
      address: org?.material_address ?? null,
      phone: org?.phone ?? null,
      email: org?.email ?? null,
      website: org?.material_website ?? null,
    },
    logo,
    parties: pdfParties,
    rentalAgreement: contract.kind === "rent_agreement",
    exclusiveRepresentation: contract.kind === "exclusive_representation",
    inventory: pdfInventory,
    translation: bilingual,
  });

  const signedCount = (parties ?? []).filter((p) => p.signed_at).length;
  const kind = signedCount > 0 && signedCount === (parties ?? []).length ? "signed" : "draft";
  const path = `${contract.organization_id}/${contractId}/${kind}-${Date.now()}.pdf`;
  const { error } = await db.storage
    .from(CONTRACTS_BUCKET)
    .upload(path, new Blob([bytes as unknown as BlobPart], { type: "application/pdf" }), {
      contentType: "application/pdf",
      upsert: true,
    });
  if (error) throw new Error(error.message);

  await db.from("contract_documents").insert({
    contract_id: contractId,
    organization_id: contract.organization_id,
    kind,
    storage_path: path,
    created_by: actorId,
  } as never);

  await db
    .from("contracts")
    .update(kind === "signed" ? { signed_document_path: path } : { document_path: path })
    .eq("id", contractId);

  // PDF-ul apare atașat la proprietate și la contact, în lista de documente.
  for (const [entityType, entityId] of [
    ["property", contract.property_id],
    ["contact", contract.contact_id],
  ] as const) {
    if (!entityId) continue;
    await db.from("documents").insert({
      organization_id: contract.organization_id,
      entity_type: entityType,
      entity_id: entityId,
      name: `${contract.title}${kind === "signed" ? " (semnat)" : ""}.pdf`,
      storage_path: path,
      mime_type: "application/pdf",
      size_bytes: bytes.byteLength,
      created_by: actorId,
    } as never);
  }

  return { path, kind };
}

export const generateContractPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { orgId } = await loadContract(ctx, data.id);
    const result = await renderAndStorePdf(data.id, ctx.userId);
    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract.pdf_generated",
      entityId: data.id,
      values: { kind: result.kind },
    });
    return result;
  });

export const contractDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, path: z.string().min(3) }).parse(data))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, db } = await loadContract(ctx, data.id);
    if (!data.path.startsWith(`${contract.organization_id}/${contract.id}/`)) {
      throw new Error("Document invalid.");
    }
    const { data: signed } = await db.storage
      .from(CONTRACTS_BUCKET)
      .createSignedUrl(data.path, 600);
    return { url: signed?.signedUrl ?? null };
  });

/* ------------------------------------------------------------------ */
/* Semnare la distanță                                                 */
/* ------------------------------------------------------------------ */

export const sendForSignature = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, partyIds: z.array(uuid).min(1).max(6) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { contract, orgId, db } = await loadContract(ctx, data.id);
    if (contract.status === "cancelled") throw new Error("Contractul este anulat.");
    // BI4: un contract bilingv pleacă la semnat numai cu traducerea verificată de agent.
    const refusal = signatureSendRefusal(contract.data);
    if (refusal) throw new Error(refusal);
    const { newSignatureToken, sha256Hex } = await import("@/lib/contracts/crypto.server");

    // PDF-ul curent, ca semnatarul să vadă exact documentul pe care semnează.
    await renderAndStorePdf(data.id, ctx.userId);

    const { data: parties } = await db
      .from("contract_parties")
      .select("*")
      .eq("contract_id", data.id)
      .in("id", data.partyIds);

    const expiresAt = new Date(Date.now() + SIGN_TOKEN_DAYS * 86_400_000).toISOString();
    const links: { partyId: string; fullName: string; email: string | null; url: string }[] = [];

    for (const party of parties ?? []) {
      if (party.signed_at) continue;
      const token = newSignatureToken();
      // Un singur link activ per parte.
      await db
        .from("contract_signature_tokens")
        .delete()
        .eq("party_id", party.id)
        .is("used_at", null);
      const { error } = await db.from("contract_signature_tokens").insert({
        contract_id: data.id,
        party_id: party.id,
        token_hash: sha256Hex(token),
        expires_at: expiresAt,
      } as never);
      if (error) throw new Error(error.message);

      const url = `https://crm.habitoo.ro/semnare?t=${token}`;
      links.push({ partyId: party.id, fullName: party.full_name, email: party.email, url });

      if (party.email) {
        try {
          const apiKey = process.env["LOVABLE_API_KEY"];
          if (apiKey) {
            const { sendLovableEmail } = await import("@lovable.dev/email-js");
            await sendLovableEmail(
              {
                to: party.email,
                from: "Habitoo CRM <noreply@habitoo.ro>",
                sender_domain: "notify.habitoo.ro",
                subject: `Semnează documentul: ${contract.title}`,
                html: `<p>Bună, ${party.full_name},</p><p>Ai primit un document de semnat: <strong>${contract.title}</strong>.</p><p><a href="${url}" style="background:#16233f;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Deschide și semnează</a></p><p>Linkul este valabil 7 zile și poate fi folosit o singură dată.</p>`,
                text: `Bună, ${party.full_name}. Ai primit un document de semnat: ${contract.title}. Deschide linkul (valabil 7 zile, o singură utilizare): ${url}`,
                purpose: "transactional",
                idempotency_key: `contract-sign-${party.id}-${Date.now()}`,
              },
              { apiKey, sendUrl: process.env["LOVABLE_SEND_URL"] },
            );
          }
        } catch (e) {
          console.error("[contracts] sign email failed", e);
        }
      }
    }

    await db
      .from("contracts")
      .update({ status: "pending_signature", sent_at: new Date().toISOString() })
      .eq("id", data.id);
    await audit({
      orgId,
      actorId: ctx.userId,
      action: "contract.sent_for_signature",
      entityId: data.id,
      values: { parties: links.length },
    });

    return { links };
  });
