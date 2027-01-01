/**
 * Contracte — nucleele folosite și de pagina web (`contracts.functions.ts`), și de aplicația de
 * telefon (`mobile-contracts.server.ts`): lista, fișa, adresa temporară a PDF-ului, trimiterea la
 * semnat, verificarea traducerii și anularea. O singură regulă pentru amândouă.
 *
 * Accesul trece mereu prin `loadContract` (clientul apelantului, RLS). CNP-ul, seria și numărul
 * actului se decriptează doar aici, pe server; adresele temporare și linkurile de semnare nu se
 * scriu în jurnal.
 */
import { contractAudit as audit, loadContract, type ContractCtx } from "@/lib/contracts/access";
import { COMPANY_STRUCK_OFF_SEND, companyStruckOff } from "@/lib/contracts/agency-readiness";
import { readStoredTranslation } from "@/lib/contracts/bilingual";
import { joinedNames } from "@/lib/contracts/co-parties";
import { contractPartyRoleLabel, isReservation, reservationIbanMissing } from "@/lib/contracts/reservation";
import { FINAL_PDF_PENDING, finalizationDue, statusAfterLinkRequest } from "@/lib/contracts/sign-document";
import { maskCnp } from "@/lib/contracts/templates";
import { signatureSendRefusal, translationReview, withoutTranslationReview } from "@/lib/contracts/translation-edit";

export const CONTRACTS_BUCKET = "contract-documents";
export const SIGN_TOKEN_DAYS = 7;

export const CONTRACTS_UNREADABLE = "Contractele nu au putut fi citite.";
export const CONTRACT_CANCELLED = "Contractul este anulat.";
/** CR4: un contract semnat de toate părțile nu se mai anulează, nici pe site, nici pe telefon. */
export const CONTRACT_SIGNED_NOT_CANCELLABLE = "Contractul este semnat de toate părțile și nu mai poate fi anulat.";
export const CONTRACT_ALREADY_CANCELLED = "Contractul este deja anulat.";
export const CONTRACT_STATE_CHANGED = "Starea contractului s-a schimbat între timp. Reîncarcă pagina și încearcă din nou.";
export { FINAL_PDF_PENDING };

/** CR4: reia finalizarea rămasă în așteptare (au semnat toți, dar lipsește starea „semnat” sau documentul final). */
async function resumeIfDue(
  contract: { id: string; status: string; signed_document_path: string | null },
  parties: { signed_at: string | null }[],
): Promise<boolean> {
  if (!finalizationDue(contract, parties)) return false;
  const { finalizeSignedContract } = await import("@/lib/contracts/finalize.server");
  await finalizeSignedContract(contract.id);
  return true;
}
export const CONTRACT_DOCUMENT_INVALID = "Document invalid.";
export const TRANSLATION_REVIEW_LOCKED = "Contractul a fost deja trimis la semnat, iar verificarea traducerii nu mai poate fi schimbată.";
export const TRANSLATION_REVIEW_MISSING = "Acest contract nu are o traducere de verificat.";

const snapshotOf = (data: unknown) =>
  data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};

/* ------------------------------------------------------------------ */
/* Lista                                                               */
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
  /** CR6: există o cerere de ștergere fără răspuns („Ștergere cerută”). */
  deletionRequested: boolean;
};

export type ContractListFilters = {
  status?: string | undefined;
  kind?: string | undefined;
  propertyId?: string | undefined;
  contactId?: string | undefined;
  search?: string | undefined;
};

/** Contractele pe care le vede apelantul: totul se citește prin clientul lui. */
export async function listContractsCore(ctx: ContractCtx, data: ContractListFilters): Promise<ContractListRow[]> {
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
  if (error) throw new Error(CONTRACTS_UNREADABLE);
  const contracts = rows ?? [];
  if (contracts.length === 0) return [];

  const [{ data: parties }, { data: properties }] = await Promise.all([
    db
      .from("contract_parties")
      .select("contract_id,signed_at,full_name,role")
      .in(
        "contract_id",
        contracts.map((c) => c.id),
      )
      .order("sign_order"),
    db
      .from("properties")
      .select("id,title")
      .in(
        "id",
        contracts.map((c) => c.property_id).filter((v): v is string => Boolean(v)),
      ),
  ]);

  const { openDeletionRequests } = await import("@/lib/contracts/deletion.server");
  const asked = await openDeletionRequests(ctx, contracts.map((c) => c.id)).catch(() => new Set<string>());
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
      // DP1: partea cu două persoane le arată pe amândouă.
      clientName: client ? joinedNames(own.filter((p) => p.role === client.role).map((p) => p.full_name)) : null,
      partiesTotal: own.length,
      partiesSigned: own.filter((p) => p.signed_at).length,
      deletionRequested: asked.has(c.id),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Fișa                                                                */
/* ------------------------------------------------------------------ */

/** Detaliul contractului. Datele de act se decriptează doar la cerere explicită. */
export async function getContractCore(ctx: ContractCtx, data: { id: string; revealIdData: boolean }) {
  const loaded = await loadContract(ctx, data.id);
  const { orgId, db } = loaded;
  let contract = loaded.contract;
  const { decryptPii } = await import("@/lib/contracts/crypto.server");

  // RZ2A: ciorna unui contract de rezervare își aduce la zi leii, cursul BNR și contul bancar la fiecare deschidere.
  let reservationWarnings: string[] = [];
  if (isReservation(contract.kind) && contract.status === "draft") {
    const { refreshReservationDraft } = await import("@/lib/contracts/reservation.server");
    const refreshed = await refreshReservationDraft(db, contract);
    contract = refreshed.contract;
    reservationWarnings = refreshed.warnings;
  }

  // CR4: deschiderea contractului reia finalizarea rămasă în așteptare, apoi arată starea de după.
  const { data: marks } = await db.from("contract_parties").select("signed_at").eq("contract_id", data.id);
  if (await resumeIfDue(contract, marks ?? [])) {
    const { data: fresh } = await db.from("contracts").select("*").eq("id", data.id).maybeSingle();
    if (fresh) contract = fresh;
  }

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
      roleLabel: contractPartyRoleLabel(contract.kind, p.role),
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

  const { contractDeletionInfo } = await import("@/lib/contracts/deletion.server");
  const deletion = await contractDeletionInfo(ctx, contract);

  return {
    // RZ2A: fragmentele schimbate de mână într-o ciornă de rezervare, care nu se mai actualizează singure.
    reservationWarnings,
    // RZ2A-final: ciornă cu plata prin transfer, cât agenția nu are IBAN; dispare după setare, la următoarea deschidere.
    reservationIbanMissing: reservationIbanMissing(contract),
    // CR6: cererea de ștergere și dreptul apelantului de a șterge.
    deletion,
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
      // CR4: semnat de toate părțile, dar documentul final încă nu a putut fi făcut.
      finalPending: finalizationDue(contract, parties ?? []),
    },
    parties: mapped,
    documents: (documents ?? []).map((d) => ({
      id: d.id,
      kind: d.kind,
      path: d.storage_path,
      createdAt: d.created_at,
    })),
  };
}

export type ContractDetail = Awaited<ReturnType<typeof getContractCore>>;

/* ------------------------------------------------------------------ */
/* Verificarea traducerii și anularea                                  */
/* ------------------------------------------------------------------ */

export async function setTranslationReviewCore(ctx: ContractCtx, data: { id: string; verified: boolean }) {
  const { contract, orgId, db } = await loadContract(ctx, data.id);
  if (contract.status !== "draft") {
    throw new Error(TRANSLATION_REVIEW_LOCKED);
  }
  const stored = readStoredTranslation(contract.data);
  if (!stored) throw new Error(TRANSLATION_REVIEW_MISSING);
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
}

export async function cancelContractCore(ctx: ContractCtx, id: string) {
  const { contract, orgId, db } = await loadContract(ctx, id);
  if (contract.status === "cancelled") throw new Error(CONTRACT_ALREADY_CANCELLED);
  // CR4: contractul semnat de toate părțile nu se anulează, nici când starea lui încă nu a ajuns „semnat”.
  const { data: marks } = await db.from("contract_parties").select("signed_at").eq("contract_id", id);
  const everyoneSigned = (marks ?? []).length > 0 && (marks ?? []).every((party) => party.signed_at);
  if (contract.status === "signed" || everyoneSigned) {
    await resumeIfDue(contract, marks ?? []);
    throw new Error(CONTRACT_SIGNED_NOT_CANCELLABLE);
  }
  // Anularea se scrie numai dacă starea citită mai sus nu s-a schimbat între timp.
  const { data: moved, error } = await db.from("contracts").update({ status: "cancelled" }).eq("id", id).eq("status", contract.status).select("id");
  if (error) throw new Error(error.message);
  if ((moved ?? []).length === 0) {
    const { data: now } = await db.from("contracts").select("status").eq("id", id).maybeSingle();
    if (now?.status === "signed") throw new Error(CONTRACT_SIGNED_NOT_CANCELLABLE);
    if (now?.status === "cancelled") throw new Error(CONTRACT_ALREADY_CANCELLED);
    throw new Error(CONTRACT_STATE_CHANGED);
  }
  await db.from("contract_signature_tokens").delete().eq("contract_id", id);
  await audit({ orgId, actorId: ctx.userId, action: "contract.cancelled", entityId: id });
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

/** Generarea PDF-ului rămâne în `contracts.functions.ts` (`renderAndStorePdf`) și vine de la apelant. */
export type ContractPdfRenderer = (contractId: string, actorId: string | null) => Promise<{ path: string; kind: string }>;

export async function generateContractPdfCore(ctx: ContractCtx, id: string, renderPdf: ContractPdfRenderer) {
  const { orgId } = await loadContract(ctx, id);
  const result = await renderPdf(id, ctx.userId);
  await audit({
    orgId,
    actorId: ctx.userId,
    action: "contract.pdf_generated",
    entityId: id,
    values: { kind: result.kind },
  });
  return result;
}

/** Adresa temporară (10 minute) a unui fișier al contractului. Nu se scrie în jurnal. */
export async function contractDocumentUrlCore(ctx: ContractCtx, data: { id: string; path: string }) {
  const { contract, db } = await loadContract(ctx, data.id);
  if (!data.path.startsWith(`${contract.organization_id}/${contract.id}/`)) {
    throw new Error(CONTRACT_DOCUMENT_INVALID);
  }
  // CR4: descărcarea reia finalizarea rămasă în așteptare; documentul nesemnat nu se dă drept final.
  const { data: marks } = await db.from("contract_parties").select("signed_at").eq("contract_id", data.id);
  if (await resumeIfDue(contract, marks ?? [])) {
    const { data: fresh } = await db.from("contracts").select("status,signed_document_path").eq("id", data.id).maybeSingle();
    if (!fresh?.signed_document_path) throw new Error(FINAL_PDF_PENDING);
    if (data.path !== fresh.signed_document_path) return contractDocumentUrlCore(ctx, { id: data.id, path: fresh.signed_document_path });
  }
  const { data: signed } = await db.storage
    .from(CONTRACTS_BUCKET)
    .createSignedUrl(data.path, 600);
  return { url: signed?.signedUrl ?? null };
}

/* ------------------------------------------------------------------ */
/* Semnare la distanță                                                 */
/* ------------------------------------------------------------------ */

/**
 * `delivery: "in_person"` (MB5, „Semnează pe loc”): același link, aceleași verificări, dar fără emailul cu linkul —
 * semnatarul îl deschide pe telefonul agentului.
 */
export async function sendForSignatureCore(
  ctx: ContractCtx,
  data: { id: string; partyIds: string[]; delivery?: "email" | "in_person" },
  renderPdf: ContractPdfRenderer,
) {
  const inPerson = data.delivery === "in_person";
  const { contract, orgId, db } = await loadContract(ctx, data.id);
  if (contract.status === "cancelled") throw new Error(CONTRACT_CANCELLED);
  // IP4: agenția demonstrativă nu pornește semnarea la distanță (linkuri trimise părților); semnarea pe ecran merge.
  if (!inPerson) {
    const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
    await assertReviewDemoAllows(orgId, "remote_sign", db);
  }
  // CR2: o ciornă nu pleacă la semnat dacă firma agenției apare radiată; contractele deja trimise se pot semna.
  if (contract.status === "draft") {
    const { data: company } = await db.from("organizations").select("company_status").eq("id", orgId).maybeSingle();
    if (companyStruckOff(company)) throw new Error(COMPANY_STRUCK_OFF_SEND);
  }
  // BI4: un contract bilingv pleacă la semnat numai cu traducerea verificată de agent.
  const refusal = signatureSendRefusal(contract.data);
  if (refusal) throw new Error(refusal);
  // RZ2A: data actului, cursul BNR și IBAN-ul se verifică aici, apoi valorile se recalculează o ultimă dată.
  if (isReservation(contract.kind) && contract.status === "draft") {
    const { prepareReservationForSending } = await import("@/lib/contracts/reservation.server");
    await prepareReservationForSending(db, contract);
  }
  const { newSignatureToken, sha256Hex } = await import("@/lib/contracts/crypto.server");

  // PDF-ul curent, ca semnatarul să vadă exact documentul pe care semnează.
  await renderPdf(data.id, ctx.userId);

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

    if (party.email && !inPerson) {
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

  // MB5: cererea unui link nu coboară starea — cine a semnat rămâne semnat, iar contractul rămâne „semnat parțial”.
  const { data: everyone } = await db.from("contract_parties").select("signed_at").eq("contract_id", data.id);
  const next = statusAfterLinkRequest(contract.status, everyone ?? []);
  if (next) {
    // CR4: starea se schimbă numai dacă nu s-a schimbat între timp; un contract anulat sau semnat rămâne așa.
    const { data: moved } = await db
      .from("contracts")
      .update({ status: next, sent_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("status", contract.status)
      .select("id");
    if ((moved ?? []).length === 0) {
      const { data: now } = await db.from("contracts").select("status").eq("id", data.id).maybeSingle();
      if (now?.status === "cancelled") {
        await db.from("contract_signature_tokens").delete().eq("contract_id", data.id);
        throw new Error(CONTRACT_CANCELLED);
      }
    }
  }
  await audit({
    orgId,
    actorId: ctx.userId,
    action: "contract.sent_for_signature",
    entityId: data.id,
    values: inPerson ? { parties: links.length, in_person: true } : { parties: links.length },
  });

  return { links };
}
