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
import { contractKindLabels, partyRoleLabels } from "@/lib/contracts/templates";
import { SIGN_REFUSALS, signDocumentVersion } from "@/lib/contracts/sign-document";
import { deliverFinalDocument, finalEmailAddress } from "@/lib/contracts/final-email";
import { realFinalEmailDeps } from "@/lib/contracts/final-email.server";
import { realSignDocumentDeps, resolveSignLink, signDocumentUrl } from "@/lib/contracts/sign-document.server";

const tokenSchema = z.string().trim().min(20).max(200);

export type SignatureRequestView =
  | { state: "invalid" | "used" | "expired" | "cancelled" }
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
    };

export const getSignatureRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ token: tokenSchema }).parse(data))
  .handler(async ({ data }): Promise<SignatureRequestView> => {
    const deps = await realSignDocumentDeps();
    const { link, access } = await resolveSignLink(deps, data.token);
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
      partyRole: partyRoleLabels[party.role] ?? party.role,
      hasDocument: version.path !== null,
      final: version.final,
      pendingSignatures: version.pending > 0,
      finalByEmail: finalEmailAddress(party) !== null,
      signedAt: party.signed_at,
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
    const result = await signDocumentUrl(await realSignDocumentDeps(), data);
    if (result.ok) return { url: result.url, error: null };
    return {
      url: null,
      error:
        result.state === "missing"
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
        agreed: z.literal(true),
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

    const now = new Date().toISOString();
    await db
      .from("contract_parties")
      .update({
        signed_at: now,
        signature_path: path,
        signature_ip: getRequestIP({ xForwardedFor: true }) ?? null,
        signature_user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
      })
      .eq("id", row.party_id);
    await db
      .from("contract_signature_tokens")
      .update({ used_at: now })
      .eq("id", row.id);

    const { data: parties } = await db
      .from("contract_parties")
      .select("id,signed_at,full_name,email")
      .eq("contract_id", contract.id);
    const allSigned = (parties ?? []).every((p) => p.signed_at);

    // Trecerea la „semnat” o face `deliverFinalDocument`, o singură dată (CS2).
    if (!allSigned) {
      await db.from("contracts").update({ status: "partially_signed" }).eq("id", contract.id);
    }

    // Documentul final se regenerează cu semnăturile aplicate.
    await renderAndStorePdf(contract.id, contract.created_by);

    // CS2: după ultima semnătură, fiecare parte cu email primește linkul de citire.
    if (allSigned) {
      const { data: org } = await db
        .from("organizations")
        .select("name")
        .eq("id", contract.organization_id)
        .maybeSingle();
      await deliverFinalDocument(await realFinalEmailDeps(), {
        contract,
        agencyName: org?.name ?? "Agenție imobiliară",
        parties: parties ?? [],
        allSigned,
      });
    }

    await db.from("audit_logs").insert({
      organization_id: contract.organization_id,
      actor_id: null,
      action: "contract.signed_by_party",
      entity: "contracts",
      entity_id: contract.id,
      new_values: { party_id: row.party_id, all_signed: allSigned } as never,
    } as never);

    if (contract.created_by) {
      await db.from("notifications").insert({
        organization_id: contract.organization_id,
        user_id: contract.created_by,
        type: "contract",
        title: allSigned ? "Document semnat de toate părțile" : "Document semnat de o parte",
        body: contract.title,
        link: `/app/contracts/${contract.id}`,
      } as never);
    }

    return { allSigned };
  });
