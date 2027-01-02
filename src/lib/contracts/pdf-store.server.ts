/**
 * Generarea și salvarea PDF-ului unui contract (CR4: mutată din `contracts.functions.ts`).
 *
 * - `renderAndStorePdf` face documentul curent al unui contract care nu este semnat de toate părțile. Un contract
 *   semnat de toate părțile trece prin `finalizeSignedContract`, care îi face documentul final o singură dată.
 * - `storeFinalPdf` face documentul final: cere imaginea fiecărei semnături și doar încarcă fișierul; legarea lui
 *   de contract o face finalizarea, condiționat.
 * - Datele agenției din antet și subsol sunt cele păstrate pe contract (`agency-snapshot.ts`); sigla este cea curentă.
 */
import { agencyForPdf } from "@/lib/contracts/agency-snapshot";
import { documentText, printedContractNumber } from "@/lib/contracts/numbering";
import { storedInventoryItems as inventoryItems } from "@/lib/contracts/inventory";
import { RESERVATION_KIND, RESERVATION_SIGNATURE_TITLES, isReservation, readReservation } from "@/lib/contracts/reservation";
import { FINAL_PDF_PENDING } from "@/lib/contracts/sign-document";
import { contractKindLabels, partyRoleLabels } from "@/lib/contracts/templates";

export const CONTRACTS_BUCKET = "contract-documents";

async function buildContractDocument(contractId: string, options: { final: boolean }) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { decryptPii } = await import("@/lib/contracts/crypto.server");
  const { buildContractPdf } = await import("@/lib/contracts/pdf.server");

  const { data: loaded } = await db.from("contracts").select("*").eq("id", contractId).single();
  if (!loaded) throw new Error("Contractul nu există.");
  // RZ2A: PDF-ul unei ciorne de rezervare se face cu leii, cursul BNR și contul bancar de acum.
  const contract = isReservation(loaded.kind) && loaded.status === "draft" && !options.final
    ? (await (await import("@/lib/contracts/reservation.server")).refreshReservationDraft(db, loaded)).contract
    : loaded.status === "draft" && !options.final
      // CT2: ciorna de închiriere sau de comodat fără notă GDPR o primește acum; contractele trimise rămân cum sunt.
      ? await (async () => {
          const { ensureDraftGdprNotice, realDraftNoticeDeps } = await import("@/lib/contracts/gdpr-notice.server");
          try { return await ensureDraftGdprNotice(db, loaded, await realDraftNoticeDeps()); }
          catch (error) { console.error("[contracts] draft gdpr notice failed", error instanceof Error ? error.name : "error"); return loaded; }
        })()
      : loaded;
  const reservation = isReservation(contract.kind) ? readReservation(contract.data) : null;
  const reservationTitle = (role: string) => (isReservation(contract.kind) && (role === "agent" || role === "client") ? RESERVATION_SIGNATURE_TITLES[role] : null);
  const { data: parties } = await db
    .from("contract_parties")
    .select("*")
    .eq("contract_id", contractId)
    .order("sign_order");
  const signedCount = (parties ?? []).filter((p) => p.signed_at).length;
  const allSigned = signedCount > 0 && signedCount === (parties ?? []).length;
  if (options.final && !allSigned) throw new Error("contract_not_fully_signed");
  const { data: org } = await db
    .from("organizations")
    .select("name,legal_name,cui,company_vat_payer,trade_registry_number,material_address,registered_address,registered_seat,city,county,material_phone,material_email,material_website,phone,email,logo_path,legal_representative,legal_representative_title")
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
      if (options.final && p.signed_at && !p.signature_path) throw new Error("signature_image_unavailable");
      if (p.signed_at && p.signature_path) {
        const { data: file } = await db.storage.from(CONTRACTS_BUCKET).download(p.signature_path);
        // CR4: documentul final nu se face fără imaginea fiecărei semnături.
        if (!file && options.final) throw new Error("signature_image_unavailable");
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
        roleLabel: reservationTitle(p.role) ?? partyRoleLabels[p.role] ?? p.role,
        ...(reservation?.signatureTitles && (p.role === "agent" || p.role === "client") ? { translatedRoleLabel: reservation.signatureTitles[p.role] } : {}),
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
  const templateOwnHeading = ["commission", "loan_for_use", "viewing", RESERVATION_KIND].includes(contract.kind);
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
  const { roDate } = await import("@/lib/contracts/printed");
  // CR4: antetul și subsolul tipăresc datele agenției păstrate pe contract, nu pe cele de azi.
  const { agency, keep } = agencyForPdf({ data: contract.data, status: contract.status, org, now: new Date().toISOString() });
  if (keep) {
    const previous = snapshot["agency"] && typeof snapshot["agency"] === "object" && !Array.isArray(snapshot["agency"]) ? snapshot["agency"] as Record<string, unknown> : {};
    const { error: keepError } = await db.from("contracts")
      .update({ data: { ...snapshot, agency: { ...previous, ...agency } } as never })
      .eq("id", contractId).neq("status", "draft");
    if (keepError) console.error("[contracts] agency snapshot not kept", keepError.code ?? "error");
  }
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
      name: agency.name || "Agenție",
      legalName: agency.legalName,
      cui: agency.cui,
      registry: agency.registry,
      address: agency.address,
      phone: agency.phone,
      email: agency.email,
      website: agency.website,
    },
    logo,
    parties: pdfParties,
    rentalAgreement: contract.kind === "rent_agreement",
    exclusiveRepresentation: contract.kind === "exclusive_representation",
    inventory: pdfInventory,
    translation: bilingual,
  });

  return { bytes, contract, allSigned, db };
}

type StoredPdf = { path: string; kind: "signed" | "draft"; sizeBytes: number };

async function upload(db: Awaited<ReturnType<typeof buildContractDocument>>["db"], path: string, bytes: Uint8Array) {
  const { error } = await db.storage
    .from(CONTRACTS_BUCKET)
    .upload(path, new Blob([bytes as unknown as BlobPart], { type: "application/pdf" }), {
      contentType: "application/pdf",
      upsert: true,
    });
  if (error) throw new Error(error.message);
}

/** PDF-ul apare în fișierele contractului și atașat la proprietate și la contact, în lista de documente. */
export async function recordContractPdf(
  contract: { id: string; organization_id: string; title: string; property_id: string | null; contact_id: string | null },
  stored: StoredPdf,
  actorId: string | null,
) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  await db.from("contract_documents").insert({
    contract_id: contract.id,
    organization_id: contract.organization_id,
    kind: stored.kind,
    storage_path: stored.path,
    created_by: actorId,
  } as never);
  for (const [entityType, entityId] of [
    ["property", contract.property_id],
    ["contact", contract.contact_id],
  ] as const) {
    if (!entityId) continue;
    await db.from("documents").insert({
      organization_id: contract.organization_id,
      entity_type: entityType,
      entity_id: entityId,
      name: `${contract.title}${stored.kind === "signed" ? " (semnat)" : ""}.pdf`,
      storage_path: stored.path,
      mime_type: "application/pdf",
      size_bytes: stored.sizeBytes,
      created_by: actorId,
    } as never);
  }
}

/** Documentul final, cu toate semnăturile: doar încărcat. Aruncă dacă lipsește o semnătură sau fișierul nu se salvează. */
export async function storeFinalPdf(contractId: string) {
  const { bytes, contract, db } = await buildContractDocument(contractId, { final: true });
  // Nume unic: două finalizări pornite în aceeași clipă nu își scriu și nu își șterg fișierul una alteia.
  const path = `${contract.organization_id}/${contractId}/signed-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.pdf`;
  await upload(db, path, bytes);
  return { contract, stored: { path, kind: "signed", sizeBytes: bytes.byteLength } satisfies StoredPdf };
}

export async function renderAndStorePdf(contractId: string, actorId: string | null): Promise<{ path: string; kind: string }> {
  const { bytes, contract, allSigned, db } = await buildContractDocument(contractId, { final: false });
  // CR4: după ultima semnătură documentul este cel final, făcut și legat de contract o singură dată.
  if (allSigned && contract.status !== "cancelled") {
    const { finalizeSignedContract } = await import("@/lib/contracts/finalize.server");
    const done = await finalizeSignedContract(contractId, { actorId });
    if (done.path) return { path: done.path, kind: "signed" };
    throw new Error(FINAL_PDF_PENDING);
  }
  const kind = allSigned ? "signed" : "draft";
  const path = `${contract.organization_id}/${contractId}/${kind}-${Date.now()}.pdf`;
  await upload(db, path, bytes);
  await db
    .from("contracts")
    .update(kind === "signed" ? { signed_document_path: path } : { document_path: path })
    .eq("id", contractId);
  await recordContractPdf(contract, { path, kind, sizeBytes: bytes.byteLength }, actorId);
  return { path, kind };
}
