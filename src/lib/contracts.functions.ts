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
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { contractAdmin as admin, contractAudit as audit, contractOrgContext as orgContext, loadContract, type ContractCtx } from "@/lib/contracts/access";
import { createContractInput, updateContractInventoryInput } from "@/lib/contracts/create-input";
import { lazyTranslationDeps, translated } from "@/lib/contracts/translation-lazy";
import { documentText, printedContractNumber } from "@/lib/contracts/numbering";
import { storedInventoryItems } from "@/lib/contracts/inventory";
import { isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import type { ContractTranslation } from "@/lib/contracts/translation";
import {
  applyTranslationCorrections, contractDataAfter, retranslateBody, translationReview,
  type CorrectionIssue,
} from "@/lib/contracts/translation-edit";
import {
  CONTRACT_KINDS,
  contractKindLabels,
  partyRoleLabels,
} from "@/lib/contracts/templates";

export const CONTRACTS_BUCKET = "contract-documents";

type Ctx = ContractCtx;

const uuid = z.string().uuid();

const inventoryItems = storedInventoryItems;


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
    if (error) throw new Error(error.message);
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

export type { ContractListRow } from "@/lib/contracts/core.server";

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
  .handler(async ({ data, context }): Promise<import("@/lib/contracts/core.server").ContractListRow[]> => {
    const { listContractsCore } = await import("@/lib/contracts/core.server");
    return listContractsCore(context as unknown as Ctx, data);
  });


const snapshotOf = (data: unknown) =>
  data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};

/** CR2: ce oprește sau însoțește un contract nou (date ale agenției lipsă, firmă radiată sau inactivă). */
export const getContractReadiness = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { contractReadinessCore } = await import("@/lib/contracts/readiness.server");
    return contractReadinessCore(context as unknown as Ctx);
  });

export const createContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createContractInput.parse(data))
  .handler(async ({ data, context }) => {
    const { createContractCore } = await import("@/lib/contracts/create.server");
    return createContractCore(context as unknown as Ctx, data);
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
  .inputValidator((data: unknown) => updateContractInventoryInput.parse(data))
  .handler(async ({ data, context }) => {
    const { updateContractInventoryCore } = await import("@/lib/contracts/create.server");
    return updateContractInventoryCore(context as unknown as Ctx, data);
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
    const { setTranslationReviewCore } = await import("@/lib/contracts/core.server");
    return setTranslationReviewCore(context as unknown as Ctx, data);
  });

export const cancelContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { cancelContractCore } = await import("@/lib/contracts/core.server");
    return cancelContractCore(context as unknown as Ctx, data.id);
  });

/** Detaliul contractului. Datele de act se decriptează doar la cerere explicită. */
export const getContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ id: uuid, revealIdData: z.boolean().default(false) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { getContractCore } = await import("@/lib/contracts/core.server");
    return getContractCore(context as unknown as Ctx, data);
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
    .select("name,legal_name,cui,trade_registry_number,material_address,registered_address,city,county,material_phone,material_email,material_website,phone,email,logo_path,legal_representative,legal_representative_title")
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
  const { agencySeat, roDate } = await import("@/lib/contracts/printed");
  const printedDate = roDate();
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
      address: agencySeat(org),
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
    const { generateContractPdfCore } = await import("@/lib/contracts/core.server");
    return generateContractPdfCore(context as unknown as Ctx, data.id, renderAndStorePdf);
  });

export const contractDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, path: z.string().min(3) }).parse(data))
  .handler(async ({ data, context }) => {
    const { contractDocumentUrlCore } = await import("@/lib/contracts/core.server");
    return contractDocumentUrlCore(context as unknown as Ctx, data);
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
    const { sendForSignatureCore } = await import("@/lib/contracts/core.server");
    return sendForSignatureCore(context as unknown as Ctx, data, renderAndStorePdf);
  });
