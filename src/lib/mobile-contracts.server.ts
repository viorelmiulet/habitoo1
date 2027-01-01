// Operațiile „Contracte” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă nucleele pe care
// le cheamă și pagina web (`contracts/core.server.ts`), prin clientul apelantului: RLS decide ce vede fiecare.
// Adresele temporare și linkurile de semnare se întorc doar apelantului; nu se scriu în jurnal.
import { isReviewDemoRefusal } from "@/lib/review-demo";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { CONTRACT_DELETED, CONTRACT_NOT_FOUND } from "@/lib/contracts/access";
import { COMPANY_STRUCK_OFF_SEND } from "@/lib/contracts/agency-readiness";
import { BNR_RATE_UNAVAILABLE, RESERVATION_IBAN_MISSING, RESERVATION_TOO_LONG } from "@/lib/contracts/reservation";
import { TRANSLATION_NOT_VERIFIED } from "@/lib/contracts/translation-edit";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  MOBILE_CONTRACT_SIGNERS_CHANGED, mobileContractCancelRefusal, mobileContractFilters, mobileContractSendable, toMobileContractDetail, toMobileContractList,
} from "@/lib/mobile-contracts";

type Db = SupabaseClient<Database>;

export const MOBILE_CONTRACT_DOCUMENT_FAILED = "Documentul nu a putut fi deschis. Încearcă din nou.";

/** Doar propozițiile scrise de regulile contractelor ajung la agent, cu starea potrivită; restul rămân erori de server. */
async function ruled<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (problem) {
    if (problem instanceof Error && "status" in problem) throw problem;
    const message = problem instanceof Error ? problem.message : "";
    const core = await import("@/lib/contracts/core.server");
    if (message === CONTRACT_NOT_FOUND || message === CONTRACT_DELETED) throw apiError(404, message);
    if (problem instanceof Error && problem.name === "ContractBilingualError") throw apiError(409, message);
    // CR4: refuzurile de stare (semnat de toți, deja anulat, stare schimbată, document final în pregătire).
    if ([core.CONTRACT_SIGNED_NOT_CANCELLABLE, core.CONTRACT_ALREADY_CANCELLED, core.CONTRACT_STATE_CHANGED, core.FINAL_PDF_PENDING].includes(message)) throw apiError(409, message);
    if ([core.CONTRACT_CANCELLED, COMPANY_STRUCK_OFF_SEND, TRANSLATION_NOT_VERIFIED, core.TRANSLATION_REVIEW_LOCKED, core.TRANSLATION_REVIEW_MISSING].includes(message)) throw apiError(409, message);
    // IP4: agenția demonstrativă nu trimite contracte la semnat la distanță; și aplicația instalată primește propoziția.
    if (isReviewDemoRefusal(message)) throw apiError(409, message);
    // RZ2B: refuzurile contractului de rezervare la „Trimite la semnat” ajung pe telefon cu propoziția lor.
    if ([RESERVATION_TOO_LONG, BNR_RATE_UNAVAILABLE, RESERVATION_IBAN_MISSING].includes(message)) throw apiError(409, message);
    if (message === core.CONTRACT_DOCUMENT_INVALID) throw apiError(400, message);
    if (message === core.CONTRACTS_UNREADABLE) throw apiError(500, message);
    throw problem;
  }
}

/** PDF-ul se generează cu funcția paginii web. */
async function pdfRenderer() {
  const { renderAndStorePdf } = await import("@/lib/contracts.functions");
  return renderAndStorePdf;
}

export async function mobileContracts(db: Db, userId: string, ask: { q?: string | undefined; status?: string | undefined; kind?: string | undefined; knows?: string[] | undefined }) {
  await assertMobileOrgActive(userId);
  const { listContractsCore } = await import("@/lib/contracts/core.server");
  return toMobileContractList(await ruled(() => listContractsCore({ supabase: db, userId }, mobileContractFilters(ask))), ask.knows);
}

export async function mobileContract(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { getContractCore } = await import("@/lib/contracts/core.server");
  // Fără `revealIdData`: datele de act nu se cer și nu se trimit telefonului.
  return toMobileContractDetail(await ruled(() => getContractCore({ supabase: db, userId }, { id, revealIdData: false })));
}

/** Adresa temporară a PDF-ului: documentul semnat, dacă există, altfel PDF-ul curent, generat ca la butonul „PDF” de pe site. */
export async function mobileContractDocument(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const core = await import("@/lib/contracts/core.server");
  const ctx = { supabase: db, userId };
  return ruled(async () => {
    const detail = await core.getContractCore(ctx, { id, revealIdData: false });
    // CR4: cât documentul final lipsește, telefonul primește mesajul, nu documentul nesemnat.
    if (detail.contract.finalPending) throw apiError(409, core.FINAL_PDF_PENDING);
    const signed = detail.contract.status === "signed" ? detail.documents.find((document) => document.kind === "signed") : undefined;
    const path = signed?.path ?? (await core.generateContractPdfCore(ctx, id, await pdfRenderer())).path;
    const { url } = await core.contractDocumentUrlCore(ctx, { id, path });
    if (!url) throw apiError(502, MOBILE_CONTRACT_DOCUMENT_FAILED);
    return { url, signed: signed !== undefined, validMinutes: 10 };
  });
}

/** „Trimite la semnat”: aceleași verificări ca pe site, plus ce face acolo pagina (doar părți nesemnate ale contractului). */
export async function mobileContractSend(db: Db, userId: string, id: string, partyIds: string[]) {
  await assertMobileOrgActive(userId);
  const core = await import("@/lib/contracts/core.server");
  const ctx = { supabase: db, userId };
  return ruled(async () => {
    const detail = await core.getContractCore(ctx, { id, revealIdData: false });
    if (detail.contract.status === "cancelled") throw apiError(409, core.CONTRACT_CANCELLED);
    const sendable = mobileContractSendable(detail);
    const wanted = [...new Set(partyIds)];
    if (wanted.some((partyId) => !sendable.includes(partyId))) throw apiError(409, MOBILE_CONTRACT_SIGNERS_CHANGED);
    const { links } = await core.sendForSignatureCore(ctx, { id, partyIds: wanted }, await pdfRenderer());
    return { links: links.map((link) => ({ partyId: link.partyId, fullName: link.fullName, email: link.email, url: link.url })) };
  });
}

/**
 * MB5 — „Semnează pe loc”: linkul unei singure părți, creat de aceeași funcție ca „Trimite la semnat” (aceleași
 * verificări, un singur link activ per parte), dar fără emailul cu linkul. Semnarea o face pagina `/semnare`.
 */
export async function mobileContractSignHere(db: Db, userId: string, id: string, partyId: string) {
  await assertMobileOrgActive(userId);
  const core = await import("@/lib/contracts/core.server");
  const ctx = { supabase: db, userId };
  return ruled(async () => {
    const detail = await core.getContractCore(ctx, { id, revealIdData: false });
    if (detail.contract.status === "cancelled") throw apiError(409, core.CONTRACT_CANCELLED);
    if (!mobileContractSendable(detail).includes(partyId)) throw apiError(409, MOBILE_CONTRACT_SIGNERS_CHANGED);
    const { links } = await core.sendForSignatureCore(ctx, { id, partyIds: [partyId], delivery: "in_person" }, await pdfRenderer());
    const link = links.find((found) => found.partyId === partyId);
    if (!link) throw apiError(409, MOBILE_CONTRACT_SIGNERS_CHANGED);
    return { url: link.url };
  });
}

export async function mobileContractReview(db: Db, userId: string, id: string, verified: boolean) {
  await assertMobileOrgActive(userId);
  const { setTranslationReviewCore } = await import("@/lib/contracts/core.server");
  const { review } = await ruled(() => setTranslationReviewCore({ supabase: db, userId }, { id, verified }));
  return { verified: review !== null, verifiedByName: review?.verifiedByName ?? null, verifiedAt: review?.verifiedAt ?? null };
}

export async function mobileContractCancel(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { loadContract } = await import("@/lib/contracts/access");
  const { cancelContractCore } = await import("@/lib/contracts/core.server");
  const ctx = { supabase: db, userId };
  return ruled(async () => {
    const { contract } = await loadContract(ctx, id);
    const refusal = mobileContractCancelRefusal(contract.status);
    if (refusal) throw apiError(409, refusal);
    await cancelContractCore(ctx, id);
    return { ok: true };
  });
}
