/**
 * CR4 — finalizarea unui contract semnat de toate părțile. Un singur loc, chemat după ultima semnătură și reluat la
 * deschiderea contractului (site, telefon), a linkului de citire și la descărcarea PDF-ului.
 *
 * Pașii, fiecare făcut o singură dată prin scriere condiționată în baza de date:
 *  1. contractul devine „semnat” (numai dacă nu este deja semnat sau anulat) — atunci pleacă notificarea agentului;
 *  2. documentul final se generează (cu reîncercări imediate) și se leagă de contract numai dacă acesta nu are deja
 *     unul; cine îl leagă trimite și emailurile finale, o dată pentru fiecare parte.
 * Nu aruncă niciodată: semnătura salvată rămâne salvată orice s-ar întâmpla aici.
 */
import { finalizationDue } from "@/lib/contracts/sign-document";

/** De câte ori se încearcă pe loc generarea documentului final. */
export const FINAL_PDF_ATTEMPTS = 3;
/** CS2: emailul final există din 27 decembrie 2026 (ora României); semnările încheiate înainte nu primesc email. */
export const FINAL_EMAIL_SINCE = "2026-12-26T22:00:00.000Z";

export type FinalizeResult = {
  /** `final`: semnat, cu document final · `pending`: semnat, documentul final încă lipsește · `not_due`: nu e cazul. */
  state: "final" | "pending" | "not_due" | "cancelled";
  /** Această cerere a trecut contractul la „semnat”. */
  becameSigned: boolean;
  path: string | null;
};

const failure = (stage: string, error: unknown) =>
  console.error(`[contracts] finalize ${stage} failed`, error instanceof Error ? error.name : "error");

export async function finalizeSignedContract(contractId: string, options: { actorId?: string | null } = {}): Promise<FinalizeResult> {
  const none: FinalizeResult = { state: "not_due", becameSigned: false, path: null };
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const read = async () => (await db.from("contracts").select("*").eq("id", contractId).maybeSingle()).data;
    let contract = await read();
    if (!contract) return none;
    const { data: parties } = await db.from("contract_parties").select("id,signed_at,full_name,email").eq("contract_id", contractId);
    const everyone = parties ?? [];
    if (contract.status === "cancelled") return { ...none, state: "cancelled" };
    if (everyone.length === 0 || everyone.some((party) => !party.signed_at)) return none;
    if (!finalizationDue(contract, everyone)) return { state: "final", becameSigned: false, path: contract.signed_document_path };

    // 1. „Semnat”, o singură dată.
    let becameSigned = false;
    let sendEmails = false;
    if (contract.status !== "signed") {
      const { data: moved, error } = await db.from("contracts")
        .update({ status: "signed", signed_at: new Date().toISOString() })
        .eq("id", contractId).not("status", "in", "(signed,cancelled)").select("id");
      if (error) { failure("status", error); return { state: "pending", becameSigned: false, path: null }; }
      becameSigned = (moved ?? []).length > 0;
      // Un contract care avea deja documentul final (stare veche) îl trimite acum, tot o singură dată.
      sendEmails = becameSigned && Boolean(contract.signed_document_path);
      if (becameSigned) await announce(db, contract);
      contract = await read();
      if (!contract || contract.status === "cancelled") return { state: "cancelled", becameSigned, path: null };
      if (contract.status !== "signed") return { state: "pending", becameSigned, path: null };
    }

    // 2. Documentul final, legat de contract o singură dată.
    if (!contract.signed_document_path) {
      const { storeFinalPdf, recordContractPdf, CONTRACTS_BUCKET } = await import("@/lib/contracts/pdf-store.server");
      let made: Awaited<ReturnType<typeof storeFinalPdf>> | null = null;
      for (let attempt = 1; attempt <= FINAL_PDF_ATTEMPTS && !made; attempt += 1) {
        try { made = await storeFinalPdf(contractId); } catch (error) { failure(`pdf (attempt ${attempt})`, error); }
      }
      if (!made) return { state: "pending", becameSigned, path: null };
      const { data: linked, error } = await db.from("contracts")
        .update({ signed_document_path: made.stored.path })
        .eq("id", contractId).eq("status", "signed").is("signed_document_path", null).select("id");
      if (error) { failure("link", error); return { state: "pending", becameSigned, path: null }; }
      if ((linked ?? []).length > 0) {
        sendEmails = true;
        try { await recordContractPdf(made.contract, made.stored, options.actorId ?? made.contract.created_by); } catch (problem) { failure("record", problem); }
      } else {
        // Altă cerere a legat documentul final între timp; fișierul acesta nu mai este al nimănui.
        try { await db.storage.from(CONTRACTS_BUCKET).remove([made.stored.path]); } catch { /* fișierul rămâne nefolosit */ }
      }
      contract = await read();
      if (!contract?.signed_document_path) return { state: contract?.status === "cancelled" ? "cancelled" : "pending", becameSigned, path: null };
    }

    // 3. Emailul final: numai cu documentul final făcut, o dată pentru fiecare parte.
    const lastSignature = everyone.map((party) => party.signed_at ?? "").sort().at(-1) ?? "";
    if (sendEmails && new Date(lastSignature).getTime() >= new Date(FINAL_EMAIL_SINCE).getTime()) {
      const { deliverFinalDocument } = await import("@/lib/contracts/final-email");
      const { realFinalEmailDeps } = await import("@/lib/contracts/final-email.server");
      const { data: org, error: orgError } = await db.from("organizations").select("name,review_demo").eq("id", contract.organization_id).maybeSingle();
      // IP4: agenția demonstrativă nu trimite e-mailul final; nici când marcajul nu a putut fi citit nu pleacă nimic.
      if (!orgError && org?.review_demo !== true) {
        await deliverFinalDocument(
          { ...(await realFinalEmailDeps()), claim: async () => true },
          { contract, agencyName: org?.name ?? "Agenție imobiliară", parties: everyone, allSigned: true },
        );
      }
    }
    return { state: "final", becameSigned, path: contract.signed_document_path };
  } catch (error) {
    failure("run", error);
    return { state: "pending", becameSigned: false, path: null };
  }
}

/** Jurnalul și notificarea agentului, o singură dată: le scrie doar cererea care a trecut contractul la „semnat”. */
async function announce(
  db: (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"],
  contract: { id: string; organization_id: string; title: string; created_by: string | null },
) {
  try {
    await db.from("audit_logs").insert({
      organization_id: contract.organization_id, actor_id: null, action: "contract.signed_by_all",
      entity: "contracts", entity_id: contract.id, new_values: null as never,
    } as never);
  } catch (error) { failure("audit", error); }
  if (!contract.created_by) return;
  try {
    await db.from("notifications").insert({
      organization_id: contract.organization_id, user_id: contract.created_by, type: "contract",
      title: "Document semnat de toate părțile", body: contract.title, link: `/app/contracts/${contract.id}`,
    } as never);
  } catch (error) { failure("notification", error); }
}

/** Reluarea de la deschidere: nu face nimic dacă nu e cazul și nu aruncă. */
export async function resumeFinalization(
  contract: { id: string; status: string; signed_document_path: string | null },
  parties: { signed_at: string | null }[],
): Promise<FinalizeResult | null> {
  if (!finalizationDue(contract, parties)) return null;
  return finalizeSignedContract(contract.id);
}
