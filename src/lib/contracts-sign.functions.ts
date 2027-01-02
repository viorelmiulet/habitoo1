/**
 * Semnare la distanță — flux public, fără autentificare.
 * Accesul se face exclusiv cu tokenul din email: hash SHA-256 în baza de date,
 * valabil 7 zile pentru semnare și consumat o singură dată; după semnare
 * rămâne valabil doar pentru citirea documentului. Nu expune date de identitate.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { CONTRACTS_BUCKET, renderAndStorePdf } from "@/lib/contracts.functions";
import { contractPartyRoleLabel } from "@/lib/contracts/reservation";
import { contractKindLabels } from "@/lib/contracts/templates";
import { SIGN_REFUSALS, finalizationDue, signDocumentVersion } from "@/lib/contracts/sign-document";
import { finalEmailAddress } from "@/lib/contracts/final-email";
import { decideSignConfirmation, signConfirmationFor, signConfirmationLog, type SignConfirmation } from "@/lib/contracts/sign-confirmation";
import { realSignDocumentDeps, resolveSignLink, signDocumentUrl } from "@/lib/contracts/sign-document.server";

const tokenSchema = z.string().trim().min(20).max(200);
export const SIGNATURE_NOT_SAVED = "Semnătura nu a putut fi salvată. Încearcă din nou.";

/** CR4: deschiderea linkului reia finalizarea rămasă în așteptare (contract semnat de toți, fără document final). */
async function resumeForLink(link: { contract: { id: string; status: string; signed_document_path: string | null } | null; parties: { signed_at: string | null }[] } | null) {
  if (!link?.contract || !finalizationDue(link.contract, link.parties)) return false;
  const { finalizeSignedContract } = await import("@/lib/contracts/finalize.server");
  await finalizeSignedContract(link.contract.id);
  return true;
}

/**
 * CT2: documentul arătat semnatarului vorbește despre protecția datelor — printr-o clauză din textul lui sau prin
 * nota de informare anexată, hotărâtă cu aceeași regulă ca în PDF.
 */
async function documentCoversGdpr(
  db: { from(table: string): any }, // eslint-disable-line @typescript-eslint/no-explicit-any
  contract: { id: string; kind: string; body: string; data: unknown },
): Promise<boolean> {
  const { documentMentionsGdpr, gdprNoticeForDocument } = await import("@/lib/contracts/gdpr-notice");
  if (documentMentionsGdpr(contract.body)) return true;
  const { decryptPii } = await import("@/lib/contracts/crypto.server");
  const { data: rows } = await db.from("contract_parties").select("role,cnp_enc,id_series_enc,id_number_enc,signed_at").eq("contract_id", contract.id);
  const parties = ((rows ?? []) as { role: string; cnp_enc: string | null; id_series_enc: string | null; id_number_enc: string | null; signed_at: string | null }[]);
  return gdprNoticeForDocument({
    kind: contract.kind, data: contract.data,
    parties: parties.map((p) => ({ role: p.role, cnp: decryptPii(p.cnp_enc), idSeries: decryptPii(p.id_series_enc), idNumber: decryptPii(p.id_number_enc) })),
    signingStarted: parties.some((p) => p.signed_at),
  }) !== null;
}

export type SignatureRequestView =
  | { state: "invalid" | "used" | "expired" | "cancelled" | "deleted" }
  | {
      state: "ready" | "signed";
      contractTitle: string;
      contractKind: string;
      agencyName: string;
      partyName: string;
      partyRole: string;
      /** Există un document de văzut; adresa lui se cere separat, la apăsare. */
      hasDocument: boolean;
      /** Documentul oferit este cel final, semnat de toate părțile. */
      final: boolean;
      /** Mai sunt părți care trebuie să semneze. */
      pendingSignatures: boolean;
      /** Partea are adresă de email, deci primește documentul final și pe email. */
      finalByEmail: boolean;
      signedAt: string | null;
      /** CT1: confirmarea pe care o bifează acest semnatar; `null` la cel care semnează pentru agenție. */
      confirmation: SignConfirmation | null;
    };

export const getSignatureRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ token: tokenSchema }).parse(data))
  .handler(async ({ data }): Promise<SignatureRequestView> => {
    const deps = await realSignDocumentDeps();
    let { link, access } = await resolveSignLink(deps, data.token);
    if (access.canRead && (await resumeForLink(link))) ({ link, access } = await resolveSignLink(deps, data.token));
    if (!link?.contract || !link.party || !access.canRead) {
      return { state: access.state === "ready" || access.state === "signed" ? "invalid" : access.state };
    }
    const { contract, party } = link;

    const { data: org } = await deps.db
      .from("organizations")
      .select("name")
      .eq("id", contract.organization_id)
      .maybeSingle();
    const version = signDocumentVersion(contract, link.parties);

    return {
      state: access.canSign ? "ready" : "signed",
      contractTitle: contract.title,
      contractKind: contractKindLabels[contract.kind] ?? "Document",
      agencyName: org?.name ?? "Agenție imobiliară",
      partyName: party.full_name,
      partyRole: contractPartyRoleLabel(contract.kind, party.role),
      hasDocument: version.path !== null,
      final: version.final,
      pendingSignatures: version.pending > 0,
      finalByEmail: finalEmailAddress(party) !== null,
      signedAt: party.signed_at,
      confirmation: access.canSign
        ? signConfirmationFor({ role: party.role, body: contract.body, gdpr: party.role === "agent" ? true : await documentCoversGdpr(deps.db, contract) })
        : null,
    };
  });

/**
 * Adresa documentului, cerută la apăsarea butonului: tokenul se verifică din
 * nou, adresa trăiește 5 minute, iar deschiderea se notează în jurnal.
 */
export const getSignatureDocumentUrl = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ token: tokenSchema, mode: z.enum(["view", "download"]) }).parse(data),
  )
  .handler(async ({ data }): Promise<{ url: string | null; error: string | null }> => {
    const deps = await realSignDocumentDeps();
    const { link, access } = await resolveSignLink(deps, data.token);
    if (access.canRead) await resumeForLink(link);
    const result = await signDocumentUrl(deps, data);
    if (result.ok) return { url: result.url, error: null };
    return {
      url: null,
      error:
        result.state === "deleted"
          ? SIGN_REFUSALS.deleted
          : result.state === "missing"
          ? "Documentul nu este disponibil acum. Încearcă din nou mai târziu."
          : "Linkul nu mai dă acces la document.",
    };
  });

export const submitSignature = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        token: tokenSchema,
        signaturePngBase64: z.string().min(500).max(4_000_000),
        // CT1: bifa este cerută după rolul salvat al semnatarului, în handler; pagina de dinainte o trimite mereu.
        agreed: z.boolean().optional(),
        confirmationVersion: z.string().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const deps = await realSignDocumentDeps();
    const db = deps.db;
    const { link, access } = await resolveSignLink(deps, data.token);
    if (!access.canSign || access.state !== "ready" || !link?.contract) {
      throw new Error(access.state === "ready" ? SIGN_REFUSALS.invalid : SIGN_REFUSALS[access.state]);
    }
    const row = link.token;
    const contract = link.contract;
    const confirmation = decideSignConfirmation({ role: link.party?.role, agreed: data.agreed, version: data.confirmationVersion });
    if (!confirmation.ok) throw new Error(confirmation.message);

    const base64 = data.signaturePngBase64.replace(/^data:image\/png;base64,/, "");
    const bytes = Buffer.from(base64, "base64");
    const path = `${contract.organization_id}/${contract.id}/signatures/${row.party_id}.png`;
    const { error: uploadError } = await db.storage
      .from(CONTRACTS_BUCKET)
      .upload(path, new Blob([bytes as unknown as BlobPart], { type: "image/png" }), {
        contentType: "image/png",
        upsert: true,
      });
    if (uploadError) throw new Error(uploadError.message);

    // CR4: semnătura se scrie o singură dată; dacă scrierea eșuează, linkul rămâne bun pentru o nouă încercare.
    const now = new Date().toISOString();
    const { data: written, error: signError } = await db
      .from("contract_parties")
      .update({
        signed_at: now,
        signature_path: path,
        signature_ip: getRequestIP({ xForwardedFor: true }) ?? null,
        signature_user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
      })
      .eq("id", row.party_id)
      .is("signed_at", null)
      .select("id");
    // CR6: baza de date refuză semnătura pe un contract șters chiar în acest timp.
    if (signError) throw new Error(signError.message.includes(SIGN_REFUSALS.deleted) ? SIGN_REFUSALS.deleted : SIGNATURE_NOT_SAVED);
    if ((written ?? []).length === 0) throw new Error(SIGN_REFUSALS.used);

    // De aici semnătura este salvată: nimic din ce urmează nu mai oprește confirmarea către semnatar.
    const quiet = async (stage: string, run: () => PromiseLike<unknown>) => {
      try { await run(); } catch (error) { console.error(`[contracts] after signature: ${stage} failed`, error instanceof Error ? error.name : "error"); }
    };
    await quiet("link", () => db.from("contract_signature_tokens").update({ used_at: now }).eq("id", row.id));

    // Contractul anulat chiar în timpul semnării rămâne anulat.
    const { data: current } = await db.from("contracts").select("status").eq("id", contract.id).maybeSingle();
    if (current?.status === "cancelled") throw new Error(SIGN_REFUSALS.cancelled);

    const { data: parties } = await db
      .from("contract_parties")
      .select("id,signed_at")
      .eq("contract_id", contract.id);
    const allSigned = (parties ?? []).length > 0 && (parties ?? []).every((p) => p.signed_at);

    let announced = false;
    if (allSigned) {
      // Contractul devine „semnat”, documentul final se face (și se reia la nevoie), apoi pleacă emailurile finale.
      const { finalizeSignedContract } = await import("@/lib/contracts/finalize.server");
      const done = await finalizeSignedContract(contract.id, { actorId: contract.created_by });
      announced = done.becameSigned;
      if (done.state === "cancelled") throw new Error(SIGN_REFUSALS.cancelled);
    } else {
      // Starea nu coboară niciodată un contract semnat sau anulat între timp.
      await quiet("status", () => db.from("contracts").update({ status: "partially_signed" }).eq("id", contract.id).not("status", "in", "(signed,cancelled)"));
      // Documentul curent, cu semnăturile de până acum; dacă nu iese, îl reface următoarea semnare sau agentul.
      await quiet("pdf", () => renderAndStorePdf(contract.id, contract.created_by));
    }

    await quiet("audit", () => db.from("audit_logs").insert({
      organization_id: contract.organization_id,
      actor_id: null,
      action: "contract.signed_by_party",
      entity: "contracts",
      entity_id: contract.id,
      new_values: { party_id: row.party_id, all_signed: allSigned, confirmation: signConfirmationLog(confirmation.confirmed, now) } as never,
    } as never));

    // „Semnat de toate părțile” îl anunță finalizarea, o singură dată.
    if (contract.created_by && !announced) {
      await quiet("notification", () => db.from("notifications").insert({
        organization_id: contract.organization_id,
        user_id: contract.created_by,
        type: "contract",
        title: "Document semnat de o parte",
        body: contract.title,
        link: `/app/contracts/${contract.id}`,
      } as never));
    }

    return { allSigned };
  });
