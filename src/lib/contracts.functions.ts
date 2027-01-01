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
import { createReservationInput } from "@/lib/contracts/reservation";
import { lazyTranslationDeps, translated } from "@/lib/contracts/translation-lazy";
import { isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import type { ContractTranslation } from "@/lib/contracts/translation";
import {
  applyTranslationCorrections, contractDataAfter, retranslateBody, translationReview,
  type CorrectionIssue,
} from "@/lib/contracts/translation-edit";
import { CONTRACT_KINDS } from "@/lib/contracts/templates";

export const CONTRACTS_BUCKET = "contract-documents";

type Ctx = ContractCtx;

const uuid = z.string().uuid();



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
        kind: z.enum([...CONTRACT_KINDS, "gdpr_notice", "reservation"]),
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

/** RZ2B: cursul BNR, contul bancar și datele tipărite ale agenției, pentru formularul și previzualizarea rezervării. */
export const getReservationFormContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { reservationFormContext } = await import("@/lib/contracts/reservation.server");
    return reservationFormContext(context as unknown as Ctx);
  });

/** RZ2A: crearea unui contract de rezervare, apelată de formularul din „Document nou” (RZ2B). */
export const createReservationContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createReservationInput.parse(data))
  .handler(async ({ data, context }) => {
    const { createReservationCore } = await import("@/lib/contracts/reservation.server");
    return createReservationCore(context as unknown as Ctx, data);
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

/* ------------------------------------------------------------------ */
/* CR6: ștergerea, cererile de ștergere și „Contracte șterse”          */
/* ------------------------------------------------------------------ */

export const deleteContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, reason: z.string().max(1000).optional() }).parse(data))
  .handler(async ({ data, context }) => {
    const { deleteContractCore } = await import("@/lib/contracts/deletion.server");
    return deleteContractCore(context as unknown as Ctx, data);
  });

export const restoreContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { restoreContractCore } = await import("@/lib/contracts/deletion.server");
    return restoreContractCore(context as unknown as Ctx, data.id);
  });

export const requestContractDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid, reason: z.string().max(1000) }).parse(data))
  .handler(async ({ data, context }) => {
    const { requestContractDeletionCore } = await import("@/lib/contracts/deletion.server");
    return requestContractDeletionCore(context as unknown as Ctx, data);
  });

export const withdrawContractDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { withdrawContractDeletionCore } = await import("@/lib/contracts/deletion.server");
    return withdrawContractDeletionCore(context as unknown as Ctx, data.requestId);
  });

export const decideContractDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: uuid, approve: z.boolean(), note: z.string().max(1000).optional() }).parse(data))
  .handler(async ({ data, context }) => {
    const { decideContractDeletionCore } = await import("@/lib/contracts/deletion.server");
    return decideContractDeletionCore(context as unknown as Ctx, data);
  });

export const listDeletedContracts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listDeletedContractsCore } = await import("@/lib/contracts/deletion.server");
    return listDeletedContractsCore(context as unknown as Ctx);
  });

export const deletedContractDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: uuid }).parse(data))
  .handler(async ({ data, context }) => {
    const { deletedContractDocumentUrlCore } = await import("@/lib/contracts/deletion.server");
    return deletedContractDocumentUrlCore(context as unknown as Ctx, data.id);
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

/**
 * CR4: generarea și salvarea PDF-ului stau în `contracts/pdf-store.server.ts`; un contract semnat de toate părțile
 * trece prin finalizare (`contracts/finalize.server.ts`) și își păstrează documentul final.
 */
export async function renderAndStorePdf(contractId: string, actorId: string | null) {
  const { renderAndStorePdf: run } = await import("@/lib/contracts/pdf-store.server");
  return run(contractId, actorId);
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
