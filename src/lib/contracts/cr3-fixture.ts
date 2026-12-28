// CR3: contracte fictive pentru verificarea așezării semnăturilor. Persoanele, agenția și valorile sunt inventate.
import { createHash } from "node:crypto";
import { contractBilingual, type ContractPdfTranslation } from "./bilingual";
import { ADDRESS, ANA, DAN, EXCLUSIVE, FIELDS, ION, MARA, ORG, PROPERTY, RENTAL, VIEWING } from "./dp1-fixture";
import { templateForSecondPersons } from "./co-parties";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import type { ContractLanguageCode } from "./languages";
import type { ContractPdfInput, ContractPdfParty } from "./pdf.server";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { contractTemplateVars } from "./template-vars";
import type { ContractKind, InventoryItem } from "./templates";
import { MarkerBook, markedExclusiveRepresentation, markedGdprNotice, markedRentalAgreement, markedTemplate } from "./translation-markers";
import { translateContractDocument, type TranslationDeps } from "./translation";

// PNG 1×1, transparent — ține locul unei semnături desenate.
export const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
export const KINDS = ["rent_agreement", "viewing", "commission", "loan_for_use", "exclusive_representation"] as const satisfies readonly ContractKind[];
export const KIND_LABEL: Record<(typeof KINDS)[number], string> = {
  rent_agreement: "închiriere", viewing: "vizionare", commission: "comision", loan_for_use: "comodat", exclusive_representation: "reprezentare exclusivă",
};
const agency = { name: ORG.name, legalName: ORG.legal_name, phone: ORG.phone, email: ORG.email, cui: ORG.cui, registry: ORG.trade_registry_number, address: ORG.material_address };

/** „Traducător” simulat: păstrează marcajele, numerele și trimiterile. */
const fake = (text: string) => (text.startsWith("|") ? text.split("|").map((cell) => (cell.trim() ? ` ${cell.trim()} ~en ` : cell)).join("|") : `${text} ~en`);
const deps: TranslationDeps = {
  async ai(request) {
    return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([key, text]) => [key, fake(text)])));
  },
  hash: async (text) => createHash("sha256").update(text).digest("hex"),
  cacheGet: async () => null,
  cachePut: async () => undefined,
};
const numbered = (text: string) => text
  .replaceAll("{{contract.serie_numar}}", "seria CM nr. 150").replaceAll("{{contract.serie}}", "CM")
  .replaceAll("{{contract.numar}}", "150").replaceAll("{{contract.numar_intern}}", "");

export const inventoryItems = (count: number): InventoryItem[] => Array.from({ length: count }, (_, index) => ({
  name: index % 7 === 3 ? `Obiect fictiv ${index + 1}, cu o denumire mai lunga, ca randul sa aiba doua linii` : `Obiect fictiv ${index + 1}`,
  quantity: 1 + (index % 3), condition: "Buna" as const, notes: index % 5 === 0 ? "fara observatii deosebite" : "",
}));

export type Cr3Options = {
  kind: (typeof KINDS)[number]; persons: 1 | 2; bilingual: boolean; signed: boolean;
  /** Rânduri de text adăugate la sfârșitul penultimului articol. */
  extra?: number;
  /** Numărul de articole din inventar (numai la închiriere); `null` = fără inventar. */
  items?: number | null;
  /** Fără nota GDPR, ca să se vadă doar contractul. */
  noNotice?: boolean;
  /** Rânduri adăugate în nota GDPR, înaintea ultimului punct. */
  noticeExtra?: number;
};

const party = (role: string, roleLabel: string, fullName: string, signed: boolean, n: number): ContractPdfParty => ({
  role, roleLabel, fullName, details: [],
  signature: signed ? { pngBase64: PNG, signedAt: `2026-01-15T1${n}:30:00.000Z`, ip: `192.0.2.${10 + n}`, userAgent: "test" } : null,
});
const isArticle = (line: string) => /^(Art\.|[IVXLC]+\.\s)/.test(line.trim());
/** Pune rândurile de probă la sfârșitul penultimului articol, ca ultimul articol să rămână întreg. */
function withExtra(lines: string[], count: number, text: (n: number) => string): { lines: string[]; at: number } {
  let at = lines.length - 1;
  while (at > 0 && !isArticle(lines[at]!)) at -= 1;
  while (at > 0 && !(lines[at - 1] ?? "").trim()) at -= 1;
  if (at <= 0) at = lines.length;
  const added = Array.from({ length: count }, (_, index) => text(index + 1));
  return { lines: [...lines.slice(0, at), ...added, ...lines.slice(at)], at };
}
const CLAUSE = (n: number) => `Clauza de proba ${n}: text inventat, pus numai pentru verificarea asezarii.`;
const NOTICE_LINE = (n: number) => `Rand de proba ${n} al notei, inventat pentru verificarea asezarii.`;

export async function cr3Input(options: Cr3Options): Promise<ContractPdfInput> {
  const { kind, persons, bilingual, signed } = options;
  const book = new MarkerBook();
  const two = persons === 2;
  let marked;
  let gdpr = null;
  let parties: ContractPdfParty[];
  let items: InventoryItem[] | null = null;
  let extraInput: Partial<ContractPdfInput> = {};
  if (kind === "rent_agreement") {
    marked = markedRentalAgreement({
      ...RENTAL, landlord: { ...ANA, role: "landlord" }, tenant: { ...ION, role: "tenant" },
      ...(two ? { landlord2: { ...MARA, role: "landlord" }, tenant2: { ...DAN, role: "tenant" } } : {}),
    } as never, book);
    parties = [
      party("landlord", "Proprietar", ANA.fullName, signed, 1), ...(two ? [party("landlord", "Proprietar", MARA.fullName, signed, 2)] : []),
      party("tenant", "Chiriaș", ION.fullName, signed, 3), ...(two ? [party("tenant", "Chiriaș", DAN.fullName, signed, 4)] : []),
    ];
    if (options.items !== null) items = inventoryItems(options.items ?? 12);
    extraInput = { title: "Contract de închiriere", rentalAgreement: true };
  } else {
    const role = kind === "exclusive_representation" ? "seller" : kind === "loan_for_use" ? "lender" : "client";
    const client = { ...ANA, role };
    const second = { ...MARA, role };
    const list = kind === "loan_for_use"
      ? [client, ...(two ? [second] : []), { ...ION, role: "borrower" }, ...(two ? [{ ...DAN, role: "borrower" }] : [])]
      : [client, ...(two ? [second] : [])];
    const vars = contractTemplateVars({
      kind, org: ORG, profile: { full_name: ION.fullName, phone: ION.phone, email: ION.email }, property: PROPERTY,
      client, parties: list, price: 98765, currency: "EUR", commission: "2%", durationMonths: 6, fields: FIELDS,
      viewingProperties: kind === "viewing" ? VIEWING : [],
    });
    if (kind !== "loan_for_use" && !options.noNotice) {
      const notice = GDPR_NOTICE_STANDARD_BODY.split("\n");
      const body = options.noticeExtra
        ? [...notice.slice(0, -4), ...Array.from({ length: options.noticeExtra }, (_, index) => NOTICE_LINE(index + 1)), ...notice.slice(-4)].join("\n")
        : notice.join("\n");
      gdpr = markedGdprNotice(body, vars, book);
    }
    if (kind === "exclusive_representation") {
      marked = markedExclusiveRepresentation({ ...EXCLUSIVE, beneficiary: client, ...(two ? { beneficiary2: second } : {}) } as never, book);
      extraInput = { title: "Contract de reprezentare exclusivă", exclusiveRepresentation: true, subtitle: "seria CM nr. 150 / 15.01.2026" };
    } else {
      const template = STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === kind)!.body;
      marked = markedTemplate(two ? templateForSecondPersons(template, kind, list) : template, vars, book);
      extraInput = { title: "" };
    }
    const label = kind === "exclusive_representation" ? "Vânzător / Proprietar" : "Client";
    parties = kind === "loan_for_use"
      ? [party("lender", "Comodant", ANA.fullName, signed, 1), ...(two ? [party("lender", "Comodant", MARA.fullName, signed, 2)] : []),
        party("borrower", "Comodatar", ION.fullName, signed, 3), ...(two ? [party("borrower", "Comodatar", DAN.fullName, signed, 4)] : [])]
      : [party("agent", "Agent", ION.fullName, signed, 1), party(role, label, ANA.fullName, signed, 2), ...(two ? [party(role, label, MARA.fullName, signed, 3)] : [])];
  }
  const savedBody = numbered(marked.ro);
  const grown = withExtra(savedBody.split("\n"), options.extra ?? 0, CLAUSE);
  const input: ContractPdfInput = {
    title: "", ...extraInput, body: grown.lines.join("\n"), agency, parties,
    gdprNotice: gdpr ? { body: gdpr.ro, signers: parties.filter((one) => one.role !== "agent") } : null,
    ...(items ? { inventory: { propertyAddress: ADDRESS, handoverDate: "01.02.2026", items } } : {}),
  };
  if (!bilingual) return input;
  const language: ContractLanguageCode = "en";
  const translation = await translateContractDocument(
    { language, book, body: marked, gdprNotice: gdpr, inventory: items ? { items } : null }, deps);
  const pdf: ContractPdfTranslation = contractBilingual({
    data: { secondLanguage: language, translation }, body: savedBody, gdprBody: gdpr?.ro ?? null, inventoryItems: items,
  })!;
  const added = Array.from({ length: options.extra ?? 0 }, (_, index) => ({ ro: CLAUSE(index + 1), translated: fake(CLAUSE(index + 1)) }));
  return { ...input, secondLanguage: language, translation: { ...pdf, body: [...pdf.body.slice(0, grown.at), ...added, ...pdf.body.slice(grown.at)] } };
}
