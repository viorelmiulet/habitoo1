// Datele cerute la crearea unui contract: aceeași schemă pentru pagina web și pentru aplicația de telefon.
// Modul pur (fără importuri de server).
import { z } from "zod";
import { c3ContractFields } from "@/lib/contracts/c3-fields";
import { inventoryItemInput } from "@/lib/contracts/inventory";
import { CONTRACT_LANGUAGE_CODES } from "@/lib/contracts/languages";
import { CONTRACT_KINDS, PARTY_ROLES } from "@/lib/contracts/templates";

const uuid = z.string().uuid();

export const exclusivePropertyInput = z.object({
  locality: z.string().trim().max(120).optional(),
  street: z.string().trim().max(180).optional(),
  streetNumber: z.string().trim().max(30).optional(),
  county: z.string().trim().max(120).optional(),
  rooms: z.string().trim().max(20).optional(),
  layout: z.string().trim().max(120).optional(),
  floor: z.string().trim().max(40).optional(),
  comfort: z.string().trim().max(80).optional(),
  bathrooms: z.string().trim().max(20).optional(),
  balconies: z.string().trim().max(20).optional(),
  usableSurface: z.string().trim().max(30).optional(),
  price: z.string().trim().max(40).optional(),
  currency: z.string().trim().max(6).optional(),
});

export const partyInput = z.object({
  contactId: uuid.optional(),
  role: z.enum(PARTY_ROLES),
  fullName: z.string().trim().min(3).max(160),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  cnp: z.string().trim().max(20).optional(),
  idSeries: z.string().trim().max(10).optional(),
  idNumber: z.string().trim().max(20).optional(),
  idIssuer: z.string().trim().max(120).optional(),
  idIssuedOn: z.string().trim().max(20).optional(),
  birthDate: z.string().trim().max(20).optional(),
  citizenship: z.string().trim().max(80).optional(),
  docType: z.enum(["ci", "cei", "pasaport", "permis_sedere", "altul"]).optional(),
  /** C6: party scanned in the dialog; also save it to contact_identities at creation (any kind). */
  saveIdentity: z.boolean().optional(),
  addressSource: z.enum(["act", "certificat_domiciliu", "manual"]).optional(),
});

export const createContractInput = z
  .object({
    templateId: uuid,
    kind: z.enum(CONTRACT_KINDS),
    title: z.string().trim().min(3).max(200).optional(),
    propertyId: uuid.optional(),
    manualPropertyAddress: z.string().trim().max(300).optional(),
    manualRooms: z.string().trim().max(20).optional(),
    contactId: uuid.optional(),
    leadId: uuid.optional(),
    price: z.number().nonnegative().optional(),
    currency: z.string().trim().max(6).optional(),
    commission: z.string().trim().max(60).optional(),
    durationDays: z.number().int().positive().max(3650).optional(),
    durationMonths: z.number().int().positive().max(1200).optional(),
    startDate: z.string().trim().max(20).optional(),
    destination: z.string().trim().max(160).optional(),
    deposit: z.number().nonnegative().optional(),
    includeInventory: z.boolean().optional(),
    inventory: z.array(inventoryItemInput).max(100).optional(),
    contractNumber: z.string().trim().max(60).optional(),
    negotiable: z.enum(["DA", "NU"]).optional(),
    exclusiveProperty: exclusivePropertyInput.optional(),
    fields: c3ContractFields.optional(),
    viewingPropertyIds: z.array(uuid).max(100).optional(),
    parties: z.array(partyInput).min(1).max(6),
    /** BI4: a doua limbă a contractului; lipsa ei = contract doar în română, exact ca până acum. */
    secondLanguage: z.enum(CONTRACT_LANGUAGE_CODES).optional(),
    /** BI4: aceeași cerere trimisă de două ori dă același contract. */
    requestId: uuid.optional(),
  });

export type CreateContractInput = z.infer<typeof createContractInput>;

export const updateContractInventoryInput = z.object({ id: uuid, items: z.array(inventoryItemInput).max(100) });
export type UpdateContractInventoryInput = z.infer<typeof updateContractInventoryInput>;
