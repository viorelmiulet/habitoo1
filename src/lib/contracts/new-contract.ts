// MB4: formularul „Document nou” ca date, pentru aplicația de telefon: tipurile, părțile fiecărui tip, valorile
// implicite, completarea din proprietate și cererea trimisă la `createContractCore`. Modul pur.
// Cele trei tipuri C5 trec prin `buildC5Request`, ca pe site; închirierea și reprezentarea exclusivă urmează pas cu
// pas ce trimite fereastra „Document nou” de pe site (`NewContractDialog`).
import { buildC5Request, C5_PARTY_SLOTS, commissionText, isC5Kind, type C5Form, type C5Target } from "./c5";
import { idGenerationBlockers, type IdFormKey, type PartyIdState, emptyPartyIdState } from "./id/form-state";
import { GDPR_NOTICE_INFO, shouldAttachGdprNotice } from "./gdpr-notice";
import { NUMBERED_CONTRACT_KINDS } from "./numbering";
import { CONTRACT_KINDS, contractKindLabels, isValidCnp, type ContractKind, type InventoryItem, type PartyRole } from "./templates";

export type NewContractTarget = "landlord" | "tenant" | "beneficiary" | C5Target;
export const NEW_CONTRACT_TARGETS = ["landlord", "tenant", "beneficiary", "client", "lender", "borrower"] as const satisfies readonly NewContractTarget[];

export type NewContractParty = {
  fullName: string; email: string; phone: string; address: string; cnp: string; idSeries: string; idNumber: string;
  idIssuer: string; idIssuedOn: string; birthDate: string; citizenship: string;
  docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul" | undefined;
  addressSource?: "act" | "certificat_domiciliu" | "manual" | undefined;
  /** Contactul din CRM de care e legată partea (doar la părțile care se pot lega, ca pe site). */
  contactId?: string | undefined;
  /** „Salvează datele și pe fișa clientului”, după o citire a actului. */
  saveIdentity?: boolean | undefined;
  /** Starea citirii actului: ce mai are agentul de verificat. */
  scanned?: boolean | undefined;
  pending?: string[] | undefined;
  needsAddress?: boolean | undefined;
  /** Domiciliul așa cum a venit din act; o schimbare de mână îl face „manual”. */
  scannedAddress?: string | undefined;
};

export const emptyNewContractParty = (): NewContractParty => ({
  fullName: "", email: "", phone: "", address: "", cnp: "", idSeries: "", idNumber: "", idIssuer: "", idIssuedOn: "", birthDate: "", citizenship: "romana",
});

export type NewContractSlot = { target: NewContractTarget; role: PartyRole; label: string; title: string; linkable: boolean };

/** Părțile fiecărui tip, cu titlurile din fereastra de pe site. Proprietarul de la închiriere nu se leagă de un contact. */
export function newContractSlots(kind: ContractKind): NewContractSlot[] {
  if (isC5Kind(kind)) return C5_PARTY_SLOTS[kind].map((slot, index) => ({ ...slot, title: `${index + 1}. ${slot.label}`, linkable: true }));
  if (kind === "rent_agreement") {
    return [
      { target: "landlord", role: "landlord", label: "Proprietar", title: "1. Proprietar (locator)", linkable: false },
      { target: "tenant", role: "tenant", label: "Chiriaș", title: "2. Chiriaș (locatar)", linkable: true },
    ];
  }
  return [{ target: "beneficiary", role: "seller", label: "Beneficiar", title: "Beneficiar", linkable: true }];
}

/** Partea în care ajunge contactul din care s-a pornit: chiriașul, beneficiarul sau clientul; la comodat, comodatarul. */
export function newContractStartTarget(kind: ContractKind): NewContractTarget {
  if (kind === "rent_agreement") return "tenant";
  if (kind === "exclusive_representation") return "beneficiary";
  return kind === "loan_for_use" ? "borrower" : "client";
}

export const EXCLUSIVE_PROPERTY_LABELS = {
  locality: "Localitate", street: "Stradă", streetNumber: "Număr", county: "Județ", rooms: "Camere", layout: "Compartimentare", floor: "Etaj",
  comfort: "Confort", bathrooms: "Băi", balconies: "Balcoane", usableSurface: "Suprafață utilă", price: "Preț", currency: "Monedă",
} as const;
export type ExclusivePropertyForm = Record<keyof typeof EXCLUSIVE_PROPERTY_LABELS, string>;

export type ClassicForm = {
  manualPropertyAddress: string; manualRooms: string;
  destination: string; durationMonths: string; startDate: string; rent: string; currency: string; deposit: string;
  includeInventory: boolean; inventory: InventoryItem[];
  commission: string; negotiable: "DA" | "NU"; exclusiveProperty: ExclusivePropertyForm;
};

const emptyExclusiveProperty = (): ExclusivePropertyForm => ({
  locality: "", street: "", streetNumber: "", county: "", rooms: "", layout: "", floor: "", comfort: "", bathrooms: "", balconies: "", usableSurface: "", price: "", currency: "EUR",
});

/** Valorile cu care se deschide fereastra de pe site. */
export const defaultClassicForm = (): ClassicForm => ({
  manualPropertyAddress: "", manualRooms: "", destination: "locuinta", durationMonths: "", startDate: "", rent: "", currency: "EUR", deposit: "",
  includeInventory: false, inventory: [], commission: "3", negotiable: "DA", exclusiveProperty: emptyExclusiveProperty(),
});

export type NewContractProperty = {
  id: string; title: string | null; reference: string | null; address: string | null; city: string | null; county: string | null;
  street: string | null; street_number: string | null; rooms: number | null; layout: string | null; floor: number | null; floor_label: string | null;
  comfort: string | null; bathrooms: number | null; balconies: number | null; usable_surface: number | null; surface: number | null;
  price: number | null; currency: string | null; negotiable: boolean | null; commission: string | null; owner_contact_id: string | null;
};
export const NEW_CONTRACT_PROPERTY_COLUMNS =
  "id,title,reference,address,city,county,street,street_number,rooms,layout,floor,floor_label,comfort,bathrooms,balconies,usable_surface,surface,price,currency,negotiable,commission,owner_contact_id";

export const propertyLabel = (property: { reference: string | null; title: string | null }) => `${property.reference ? `${property.reference} · ` : ""}${property.title ?? ""}`.trim();

const text = (value: number | null) => (value == null ? "" : String(value));

/** Ce completează alegerea proprietății, ca în fereastra de pe site. */
export function propertyPrefill(found: NewContractProperty) {
  const address = [found.address, found.city, found.county].filter(Boolean).join(", ");
  return {
    id: found.id,
    label: propertyLabel(found),
    address,
    classic: {
      rent: found.price ? String(found.price) : "",
      currency: found.currency ?? "EUR",
      commission: found.commission ?? "3",
      negotiable: (found.negotiable ? "DA" : "NU") as "DA" | "NU",
      exclusiveProperty: {
        locality: found.city ?? "", street: found.street ?? "", streetNumber: found.street_number ?? "", county: found.county ?? "",
        rooms: text(found.rooms), layout: found.layout ?? "", floor: found.floor_label ?? text(found.floor), comfort: found.comfort ?? "",
        bathrooms: text(found.bathrooms), balconies: text(found.balconies),
        usableSurface: found.usable_surface == null ? text(found.surface) : String(found.usable_surface),
        price: text(found.price), currency: found.currency ?? "EUR",
      } satisfies ExclusivePropertyForm,
    },
    c5: {
      propertyAddress: address,
      commission: { "vânzare": commissionText(found.commission, "vânzare"), "închiriere": commissionText(found.commission, "închiriere") },
    },
    ownerContactId: found.owner_contact_id,
  };
}
export type PropertyPrefill = ReturnType<typeof propertyPrefill>;

/** Agentul ca parte a contractului: numele din profil, altfel reprezentantul sau numele agenției. */
export function agentParty(input: { profileName?: string | null | undefined; legalRepresentative?: string | null | undefined; orgName?: string | null | undefined; email?: string | null | undefined }) {
  return { ...emptyNewContractParty(), role: "agent" as PartyRole, fullName: input.profileName || input.legalRepresentative || input.orgName || "Reprezentant agenție", email: input.email || "" };
}

/** Domiciliul schimbat de mână după citirea actului nu mai are ca sursă actul. */
function addressSource(party: NewContractParty) {
  if (party.scanned && party.scannedAddress !== undefined && party.address !== party.scannedAddress && party.addressSource !== "certificat_domiciliu") return "manual" as const;
  return party.addressSource;
}

function payloadParty(party: NewContractParty, role: PartyRole, linkable: boolean) {
  const contactId = linkable ? party.contactId || undefined : undefined;
  const source = addressSource(party);
  return {
    role,
    fullName: party.fullName,
    email: party.email.trim(),
    phone: party.phone.trim() || undefined,
    address: party.address.trim() || undefined,
    cnp: party.cnp.trim() || undefined,
    idSeries: party.idSeries.trim() || undefined,
    idNumber: party.idNumber.trim() || undefined,
    idIssuer: party.idIssuer.trim() || undefined,
    idIssuedOn: party.idIssuedOn.trim() || undefined,
    birthDate: party.birthDate.trim() || undefined,
    citizenship: party.citizenship.trim() || undefined,
    ...(party.docType ? { docType: party.docType } : {}),
    ...(source ? { addressSource: source } : {}),
    contactId,
    saveIdentity: Boolean(contactId) && party.scanned === true && party.saveIdentity === true,
  };
}

export type NewContractDraft = {
  kind: ContractKind;
  templateId: string;
  propertyId?: string | undefined;
  leadId?: string | undefined;
  secondLanguage?: string | undefined;
  requestId?: string | undefined;
  classic: ClassicForm;
  c5: C5Form;
  parties: Partial<Record<NewContractTarget, NewContractParty>>;
};

const number = (value: string) => (value ? Number(value) : undefined);

/** Cererea pentru `createContractCore`. Aruncă propoziția de pe site când lipsește ceva. */
export function newContractRequest(draft: NewContractDraft, agent: ReturnType<typeof agentParty>) {
  const { kind, classic } = draft;
  const slots = newContractSlots(kind);
  const party = (target: NewContractTarget) => draft.parties[target] ?? emptyNewContractParty();
  const common = {
    templateId: draft.templateId,
    propertyId: draft.propertyId || undefined,
    ...(draft.leadId ? { leadId: draft.leadId } : {}),
    ...(draft.secondLanguage ? { secondLanguage: draft.secondLanguage } : {}),
    ...(draft.requestId ? { requestId: draft.requestId } : {}),
  };
  if (kind === "rent_agreement" && !draft.propertyId && !classic.manualPropertyAddress.trim()) throw new Error("Completează adresa imobilului.");
  const cnpCheck = (parties: { cnp?: string | undefined; fullName: string }[]) => {
    for (const p of parties) if (p.cnp && !isValidCnp(p.cnp)) throw new Error(`CNP-ul pentru ${p.fullName} nu este valid.`);
  };
  if (isC5Kind(kind)) {
    const withMeta = Object.fromEntries(slots.map((slot) => [slot.target, payloadParty(party(slot.target), slot.role, slot.linkable)])) as Partial<Record<C5Target, ReturnType<typeof payloadParty>>>;
    cnpCheck(Object.values(withMeta));
    const { saveIdentity: _s, contactId: _c, ...agentPayload } = payloadParty(agent, "agent", false);
    const request = buildC5Request(kind, draft.c5, withMeta, { ...agentPayload, contactId: undefined, saveIdentity: false });
    return { ...common, contactId: party("client").contactId || undefined, ...request };
  }
  const clients = slots.map((slot) => payloadParty(party(slot.target), slot.role, slot.linkable));
  if (clients.some((p) => p.fullName.trim().length < 3)) throw new Error("Completează numele tuturor părților.");
  cnpCheck(clients);
  const exclusive = kind === "exclusive_representation";
  const cleanInventory = classic.inventory.filter((item) => item.name.trim());
  const contactId = party(exclusive ? "beneficiary" : "tenant").contactId || undefined;
  return {
    ...common,
    kind,
    manualPropertyAddress: !exclusive && !draft.propertyId ? classic.manualPropertyAddress : undefined,
    manualRooms: !exclusive && !draft.propertyId ? classic.manualRooms : undefined,
    contactId,
    price: exclusive ? number(classic.exclusiveProperty.price) : number(classic.rent),
    currency: exclusive ? classic.exclusiveProperty.currency : classic.currency,
    durationMonths: classic.durationMonths ? Number(classic.durationMonths) : exclusive ? 6 : undefined,
    startDate: classic.startDate || undefined,
    destination: classic.destination.trim() || undefined,
    deposit: number(classic.deposit),
    includeInventory: !exclusive && classic.includeInventory,
    inventory: classic.includeInventory ? cleanInventory : undefined,
    commission: exclusive ? classic.commission : undefined,
    negotiable: exclusive ? classic.negotiable : undefined,
    exclusiveProperty: exclusive ? classic.exclusiveProperty : undefined,
    parties: exclusive ? [{ ...payloadParty(agent, "agent", false), contactId: undefined }, ...clients] : clients,
  };
}

/** Motivele pentru care documentul nu poate fi creat încă: câmpuri „de verificat” și domiciliul lipsă la actul cu cip. */
export function newContractBlockers(draft: NewContractDraft): string[] {
  return idGenerationBlockers(
    newContractSlots(draft.kind).map((slot) => {
      const party = draft.parties[slot.target];
      const state: PartyIdState = { ...emptyPartyIdState, scanned: party?.scanned === true, pending: (party?.pending ?? []) as IdFormKey[], needsAddress: party?.needsAddress === true };
      return { label: slot.label, state, address: party?.address ?? "" };
    }),
  );
}

export const NUMBER_SERIES_NOTE = "Setează seria în Setări → Numerotare contracte";
export const numberedKind = (kind: string) => (NUMBERED_CONTRACT_KINDS as readonly string[]).includes(kind);

/** „Se anexează nota de informare GDPR”, după aceeași regulă ca în fereastra de pe site. */
export function newContractGdprNote(draft: NewContractDraft, storedIdentity: (contactId: string) => boolean): string | null {
  const target: NewContractTarget | null = draft.kind === "exclusive_representation" ? "beneficiary" : draft.kind === "commission" || draft.kind === "viewing" ? "client" : null;
  if (!target) return null;
  const party = draft.parties[target] ?? emptyNewContractParty();
  const role = newContractSlots(draft.kind)[0]!.role;
  const stored = draft.kind !== "exclusive_representation" && Boolean(party.contactId) && storedIdentity(party.contactId!);
  return shouldAttachGdprNotice(draft.kind, [{ role, cnp: party.cnp || (stored ? "stored" : ""), idSeries: party.idSeries, idNumber: party.idNumber }]) ? GDPR_NOTICE_INFO : null;
}

export const newContractKinds = () => CONTRACT_KINDS.map((kind) => ({ kind, label: contractKindLabels[kind] ?? kind }));
