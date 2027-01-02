/**
 * Crearea unui contract și editarea inventarului unei ciorne, într-un singur loc pentru pagina web și pentru
 * aplicația de telefon. Refuzurile rămân `Error` cu propoziția românească; CNP-ul, seria și numărul actului se
 * criptează aici și nu ajung în jurnal sau în mesaje.
 */
import type { Database } from "@/integrations/supabase/types";
import { contractAdmin, contractAudit as audit, contractOrgContext, loadContract, type ContractCtx } from "@/lib/contracts/access";
import { agencyDataGaps, agencyDataRefusal, gdprNoticeAgencyGaps, COMPANY_INACTIVE_WARNING, COMPANY_STRUCK_OFF_CREATE, companyInactive, companyStruckOff } from "@/lib/contracts/agency-readiness";
import { isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import { newContractText, translationForSavedBody, type ContractBodySource } from "@/lib/contracts/bilingual-create";
import { DUPLICATE_CNP, TOO_MANY_PERSONS, repeatedCnp, secondPerson, templateForSecondPersons, tooManyPersons } from "@/lib/contracts/co-parties";
import type { CreateContractInput, UpdateContractInventoryInput } from "@/lib/contracts/create-input";
import { agencySnapshot } from "@/lib/contracts/agency-snapshot";
import { orgPrintedCui } from "@/lib/company-vat";
import { agencySeat, commaDiacriticsDeep, commissionIsSum, fullPropertyAddress, printedCommission, roAmount, roDate } from "@/lib/contracts/printed";
import { contractTemplateVars, mergeStoredIdentity } from "@/lib/contracts/template-vars";
import { RESERVATION_KIND, RESERVATION_KIND_LABEL, RESERVATION_PARTIES_MISSING, withReservationDocTypes } from "@/lib/contracts/reservation";
import { contractKindLabels, renderTemplate, type TemplateVars } from "@/lib/contracts/templates";
import type { ContractTranslation, TranslationDeps } from "@/lib/contracts/translation";
import { contractDataAfter, retranslateInventory } from "@/lib/contracts/translation-edit";
import { lazyTranslationDeps, translated } from "@/lib/contracts/translation-lazy";

/** Testele înlocuiesc furnizorul AI al traducerii; în rest e cel al platformei. */
export type ContractWriteDeps = { translation: (userId: string) => TranslationDeps };
const realDeps: ContractWriteDeps = { translation: lazyTranslationDeps };
export const realContractWriteDeps = realDeps;

/** RZ2A: contractul de rezervare trece prin aceeași creare; tipul lui nu este în lista formularului și a telefonului. */
export type ContractCreateInput = Omit<CreateContractInput, "kind"> & { kind: CreateContractInput["kind"] | typeof RESERVATION_KIND };
/** Ce adaugă un tip cu opțiuni peste șablon: textul șablonului cu variantele alese, valorile lui și datele păstrate pe contract. */
export type ContractCreateExtension = (info: {
  org: Record<string, unknown> & { email?: string | null; phone?: string | null; legal_representative_title?: string | null } | null;
  parties: readonly { role: string; email?: string | undefined; phone?: string | undefined }[];
}) => {
  body: (template: string) => string; vars: TemplateVars; data: Record<string, unknown>;
  /**
   * RZ7: numai la un contract bilingv, după traducerea textului: date în plus de pus pe contract, cu rânduri de șablon
   * traduse prin aceeași cale ca textul (valorile ca marcaje). Ce întoarce înlocuiește cheile din `data`.
   */
  translatedData?: (info: {
    template: string;
    rows: readonly { ro: string; translated: string }[];
    render: (line: string) => string;
    translateLine: (line: string) => Promise<{ ro: string; translated: string; values?: string[] }>;
  }) => Promise<Record<string, unknown>>;
};

/** CR1: numărul tipărit este unic pe agenție, tip, serie și număr (`contracts_c2_document_number_uidx`). */
export const CONTRACT_NUMBER_TAKEN = "Numărul contractului este deja folosit în agenția ta.";
export const CONTRACT_PROPERTY_MISSING = "Proprietatea nu a fost găsită în agenția ta.";

function isoDate(value: string | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const ro = raw.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
  if (ro) return `${ro[3]}-${ro[2]}-${ro[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return null;
}

export async function createContractCore(ctx: ContractCtx, input: ContractCreateInput, deps: ContractWriteDeps = realDeps, extension?: ContractCreateExtension) {
  // CR2: ş/ţ cu sedilă devin ș/ț în tot ce intră în contractul nou; datele deja salvate nu se rescriu.
  const data = commaDiacriticsDeep(input);
  if (data.kind === "rent_agreement" && !data.propertyId && !data.manualPropertyAddress) {
    throw new Error("Completează adresa imobilului.");
  }
  // DP1: cel mult două persoane pe aceeași parte.
  if (tooManyPersons(data.parties)) throw new Error(TOO_MANY_PERSONS);
  const { orgId, isAdmin } = await contractOrgContext(ctx);
  const db = await contractAdmin();
  const createdBefore = async () => {
    if (!data.requestId) return null;
    const { data: found } = await db.from("contracts").select("id")
      .eq("organization_id", orgId).eq("data->>createRequestId", data.requestId).maybeSingle();
    return found ? { id: found.id as string, identityWarning: null as string | null, companyWarning: null as string | null } : null;
  };
  const already = await createdBefore();
  if (already) return already;
  const { encryptPii } = await import("@/lib/contracts/crypto.server");
  const { assertContactIdentityAccess, identityPartyValues } = await import("@/lib/contracts/contact-identity.server");
  const identities = new Map<string, Database["public"]["Tables"]["contact_identities"]["Row"]>();
  const defaultClientIndex = data.parties.findIndex((p) => p.role === (data.kind === "rent_agreement" ? "tenant" : data.kind === RESERVATION_KIND ? "client" : "seller"));
  const mergedParties = await Promise.all(data.parties.map(async (p, index) => {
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
  // RZ2C: la rezervare, cumpărătorul fără tip de act (nici trimis, nici pe fișa clientului) primește cartea de identitate.
  const parties = commaDiacriticsDeep(data.kind === RESERVATION_KIND ? withReservationDocTypes(mergedParties) : mergedParties);
  // DP1: același CNP nu poate apărea de două ori în contract, nici completat din fișa clientului. Mesajul nu îl arată.
  if (repeatedCnp(parties)) throw new Error(DUPLICATE_CNP);

  const [{ data: template }, { data: orgRow }, { data: profileRow }] = await Promise.all([
    db.from("contract_templates").select("*").eq("id", data.templateId).maybeSingle(),
    db.from("organizations").select("*").eq("id", orgId).maybeSingle(),
    db.from("profiles").select("full_name,phone,email").eq("id", ctx.userId).maybeSingle(),
  ]);
  const org = commaDiacriticsDeep(orgRow);
  const profile = commaDiacriticsDeep(profileRow);
  if (!template) throw new Error("Șablonul nu există.");
  if (template.organization_id !== null && template.organization_id !== orgId) {
    throw new Error("Șablonul nu aparține agenției tale.");
  }

  // CR2: firma radiată la ANAF nu mai creează contracte.
  if (companyStruckOff(org)) throw new Error(COMPANY_STRUCK_OFF_CREATE);

  const property = data.propertyId
    ? commaDiacriticsDeep((
        await db
          .from("properties")
          .select("id,title,property_type,reference,address,city,county,street,street_number,rooms,layout,floor,floor_label,comfort,bathrooms,balconies,usable_surface,surface,price,currency,commission,negotiable")
          .eq("id", data.propertyId)
          .eq("organization_id", orgId)
          .maybeSingle()
      ).data)
    : null;
  // CR1: contractul nu se leagă de o proprietate care nu este a agenției celui care cere.
  if (data.propertyId && !property) throw new Error(CONTRACT_PROPERTY_MISSING);

  const client = parties.find((p) => p.role !== "agent") ?? parties[0];
  if (!client) throw new Error("Adaugă cel puțin o parte contractantă.");
  const price = data.price ?? property?.price ?? null;
  const currency = data.currency ?? property?.currency ?? "EUR";
  // CR2: „3”, „3%” și „3 %” se tipăresc „3%”; sumele fixe rămân sume.
  const commission = printedCommission(data.commission ?? property?.commission) || null;
  const viewingIds = [...new Set(data.viewingPropertyIds ?? [])];
  const { data: viewingRows, error: viewingError } = viewingIds.length
    ? await ctx.supabase.from("properties").select("id,reference,address,city,county,price,currency").eq("organization_id",orgId).in("id",viewingIds)
    : { data: [], error: null };
  if (viewingError || viewingRows?.length !== viewingIds.length) throw new Error("Imobilele alese pentru vizionare nu au putut fi citite.");
  const viewingProperties = viewingIds.flatMap((id) => { const row = viewingRows?.find((p) => p.id === id);
    // CR2: adresa imobilului vizionat cu localitatea și județul.
    return row ? [{ id: row.id, reference: row.reference, address: commaDiacriticsDeep(fullPropertyAddress(row)) || row.address, price: row.price, currency: row.currency }] : [];
  });

  const vars = contractTemplateVars({
    kind: data.kind, org, profile, property, client, parties, price, currency, commission,
    durationDays: data.durationDays, durationMonths: data.durationMonths, startDate: data.startDate,
    fields: data.fields, viewingProperties,
    propertyPlace: !/\{\{\s*proprietate\.(localitate|judet)\s*\}\}/i.test(template.body),
  });
  const { buildGdprNoticeSnapshot } = await import("@/lib/contracts/gdpr-notice");
  const { data: gdprTemplates } = await db.from("contract_templates")
    .select("id,kind,organization_id,is_active,body")
    .eq("kind", "gdpr_notice").or(`organization_id.is.null,organization_id.eq.${orgId}`);
  // CR2: datele agenției pe care acest tip le tipărește trebuie să existe; altfel contractul nu se creează.
  const { gdprNoticeTemplate } = await import("@/lib/contracts/gdpr-notice");
  // CT2: la închiriere și comodat nota standard are două fraze proprii; aceeași formă se tipărește și se traduce.
  const gdprTemplateBody = gdprNoticeTemplate(data.kind, gdprTemplates ?? [], orgId).body;
  const agencyRefusal = agencyDataRefusal(agencyDataGaps({ kind: data.kind, org, templateBody: template.body, gdprBody: gdprTemplateBody }), isAdmin);
  if (agencyRefusal) throw new Error(agencyRefusal);
  const gdprVars = { ...vars, "contract.data": vars["contract.data"] ?? roDate() };
  // CT2: închirierea și comodatul nu sunt oprite de datele agenției; cât lipsesc cele tipărite de notă, nota nu se anexează.
  const { GDPR_NOTICE_NON_PARTY_KINDS } = await import("@/lib/contracts/gdpr-notice");
  const noticeWithheld = (GDPR_NOTICE_NON_PARTY_KINDS as readonly string[]).includes(data.kind) && gdprNoticeAgencyGaps(org, gdprTemplateBody).length > 0;
  const gdprNotice = noticeWithheld ? null : buildGdprNoticeSnapshot({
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
  if (data.kind === RESERVATION_KIND && (!parties.some((p) => p.role === "agent") || !parties.some((p) => p.role === "client")))
    throw new Error(RESERVATION_PARTIES_MISSING);
  // RZ2A: varianta aleasă a fiecărei opțiuni intră în șablon înainte de randare și de traducere.
  const extra = extension ? extension({ org, parties }) : null;
  if (data.kind === "viewing" && viewingProperties.length < 1)
    throw new Error("Alege cel puțin un imobil vizionat.");
  const contractNumber = data.kind === "exclusive_representation" ? "{{contract.numar}}" : "";
  const signingDate = roDate();
  const propertyAddress = data.propertyId
    ? fullPropertyAddress(property)
    : data.kind === "rent_agreement"
      ? data.manualPropertyAddress ?? ""
      : "";
  const rentalRooms = data.propertyId ? property?.rooms : data.manualRooms;
  const exclusiveProperty = data.exclusiveProperty;
  const exclusiveCommission = printedCommission(data.commission);
  const agencyAddress = agencySeat(org);
  const bodySource: ContractBodySource =
    data.kind === "exclusive_representation" && beneficiary
      ? { type: "exclusive", values: {
          contractNumber,
          signingDate,
          agencyLegalName: org?.legal_name,
          agencyAddress,
          tradeRegistryNumber: org?.trade_registry_number,
          agencyCui: orgPrintedCui(org) ?? undefined,
          legalRepresentative: org?.legal_representative,
          legalRepresentativeTitle: org?.legal_representative_title,
          beneficiary,
          ...(secondPerson(parties, "seller") ? { beneficiary2: secondPerson(parties, "seller") } : {}),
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
          price: roAmount(exclusiveProperty?.price) ?? exclusiveProperty?.price,
          currency: exclusiveProperty?.currency,
          negotiable: data.negotiable,
          commission: exclusiveCommission,
          commissionIsSum: commissionIsSum(exclusiveCommission),
          durationMonths: data.durationMonths,
        } }
      : data.kind === "rent_agreement" && landlord && tenant
      ? { type: "rental", values: {
          signingDate,
          landlord,
          tenant,
          ...(secondPerson(parties, "landlord") ? { landlord2: secondPerson(parties, "landlord") } : {}),
          ...(secondPerson(parties, "tenant") ? { tenant2: secondPerson(parties, "tenant") } : {}),
          rooms: rentalRooms,
          propertyAddress,
          destination: data.destination,
          durationMonths: data.durationMonths,
          startDate: data.startDate,
          rent: roAmount(price),
          currency,
          deposit: roAmount(data.deposit),
        } }
      : extra
        ? { type: "template", body: extra.body(template.body), vars: { ...vars, ...extra.vars } }
        : { type: "template", body: templateForSecondPersons(template.body, data.kind, parties), vars };
  const inventoryForContract = data.includeInventory ? (data.inventory ?? []) : [];
  // BI4: traducerea se face înainte de salvare; dacă nu reușește, contractul nu se creează.
  const { body, translation } = await translated(() => newContractText({
    source: bodySource,
    language: data.secondLanguage,
    gdpr: gdprNotice ? {
      template: gdprTemplateBody,
      vars: gdprVars, body: gdprNotice.body,
    } : null,
    inventory: data.includeInventory === true ? inventoryForContract : null,
  }, () => deps.translation(ctx.userId))); // furnizorul AI se încarcă doar pentru contractele bilingve

  const extraTranslated = extra?.translatedData && translation && data.secondLanguage
    ? await extra.translatedData({
        template: template.body,
        rows: translation.body.paragraphs,
        render: (line) => renderTemplate(line, { ...vars, ...extra.vars }),
        translateLine: async (line) => {
          const one = await translated(() => newContractText(
            { source: { type: "template", body: line, vars: { ...vars, ...extra.vars } }, language: data.secondLanguage }, () => deps.translation(ctx.userId)));
          const row = one.translation?.body.paragraphs[0];
          if (!row) throw new Error("Rândul nu a putut fi tradus.");
          return row;
        },
      })
    : null;

  const title = data.title ?? (
    data.kind === "rent_agreement" && !data.propertyId
      ? `${contractKindLabels.rent_agreement} — ${data.manualPropertyAddress}`.slice(0, 200)
      : `${data.kind === RESERVATION_KIND ? RESERVATION_KIND_LABEL : contractKindLabels[data.kind] ?? "Contract"}${property?.title ? ` — ${property.title}` : ""}`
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
        // CR4: datele agenției păstrate pe contract; PDF-ul le folosește la orice regenerare.
        agency: agencySnapshot(org, new Date().toISOString()),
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
        ...(extra ? extra.data : {}),
        ...(extraTranslated ?? {}),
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
    if (error.message.includes("contracts_c2_document_number_uidx")) throw new Error(CONTRACT_NUMBER_TAKEN);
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

  // CR2: firma inactivă fiscal poate continua, cu avertisment.
  return { id: contract.id, identityWarning, companyWarning: companyInactive(org) ? COMPANY_INACTIVE_WARNING : null };
}

export async function updateContractInventoryCore(ctx: ContractCtx, data: UpdateContractInventoryInput, deps: ContractWriteDeps = realDeps) {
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
      { translation: stored as ContractTranslation, items: data.items, known }, deps.translation(ctx.userId),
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
}
