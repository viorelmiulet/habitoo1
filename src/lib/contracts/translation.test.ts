// BI2: traducerea contractelor cu marcaje. Toate datele sunt fictive, iar AI-ul este simulat.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { contractTemplateVars } from "./template-vars";
import {
  CONTRACT_KINDS, DEFAULT_INVENTORY_ITEMS, renderExclusiveRepresentation, renderRentalAgreement, renderTemplate,
  type ContractKind, type InventoryItem,
} from "./templates";
import {
  MarkerBook, markedExclusiveRepresentation, markedGdprNotice, markedRentalAgreement, markedTemplate, restoreRomanian,
  type MarkedText,
} from "./translation-markers";
import {
  CONTRACT_DOCUMENT_TEXTS, ContractTranslationError, TRANSLATION_PROMPT_VERSION, fillDocumentText, prevalenceClause,
  segmentDeviation, translateContractDocument, translateLines, translationSystemPrompt, type TranslationAiRequest, type TranslationDeps,
} from "./translation";

type Person = { name: string; cnp: string; series: string; number: string; phone: string; email: string; address: string };
const ANA: Person = { name: "Ana Exemplu", cnp: "9000000000001", series: "ZX", number: "900001", phone: "0700 000 001", email: "ana@exemplu.test", address: "Str. Fictiva nr. 7, Orasul Test" };
const ION: Person = { name: "Ion Fictiv", cnp: "9000000000002", series: "ZY", number: "900002", phone: "0700 000 002", email: "ion@exemplu.test", address: "Aleea Inventata nr. 9, Satul Demo" };
const DAN: Person = { name: "Dan Nascocit", cnp: "9000000000003", series: "ZW", number: "900003", phone: "0700 000 003", email: "dan@exemplu.test", address: "Calea Plasmuita nr. 4, Comuna Proba" };
const ORG = {
  name: "Agentia Demo", legal_name: "Agentia Demo Imobiliare SRL", cui: "RO99000001", trade_registry_number: "J00/999/2020",
  material_address: "Bd. Inventat nr. 3, Orasul Test", phone: "0700 000 009", email: "contact@agentiademo.test",
  legal_representative: "Maria Inventata", legal_representative_title: "administrator",
};
const ISSUER = "SPCLEP Orasul Test";
const ISSUED = "17.03.2021";
const PROPERTY_ADDRESS = "Str. Nicaieri nr. 11";
const REFERENCE = "HB-TEST-77";

const party = (role: string, person: Person) => ({
  role, fullName: person.name, cnp: person.cnp, idSeries: person.series, idNumber: person.number, idIssuer: ISSUER,
  idIssuedOn: ISSUED, address: person.address, phone: person.phone, email: person.email, citizenship: "română", docType: "ci",
});
const personalOf = (...people: Person[]) => [
  ...people.flatMap((person) => [...Object.values(person), ...person.name.split(" ")]),
  ...Object.values(ORG).filter((value) => value !== "administrator"), "Inventata", ISSUER, ISSUED, PROPERTY_ADDRESS, REFERENCE,
];

type Fixture = {
  book: MarkerBook; body: MarkedText; plain: string; gdprNotice: MarkedText | null;
  inventory: { items: InventoryItem[] } | null; personal: string[];
};
type Options = { people?: [Person, Person]; destination?: string; templateBody?: string; notes?: string; standardInventory?: boolean };

function fixture(kind: ContractKind, options: Options = {}): Fixture {
  const [first, second] = options.people ?? [ANA, ION];
  const book = new MarkerBook();
  const personal = personalOf(first, second);
  if (kind === "rent_agreement") {
    const values = {
      signingDate: "15.01.2026", landlord: party("landlord", first), tenant: party("tenant", second), rooms: 2,
      propertyAddress: PROPERTY_ADDRESS, destination: options.destination, durationMonths: 12, startDate: "01.02.2026",
      rent: 4321, currency: "EUR", deposit: 4321,
    };
    const items: InventoryItem[] = [
      { ...DEFAULT_INVENTORY_ITEMS[0]!, condition: "Nou" },
      ...(options.standardInventory ? [] : [{ name: "Lampadar din sufragerie", quantity: 2, condition: "Uzata" as const, notes: options.notes ?? "" }]),
    ];
    return { book, body: markedRentalAgreement(values, book), plain: renderRentalAgreement(values), gdprNotice: null, inventory: { items }, personal };
  }
  const client = party(kind === "exclusive_representation" ? "seller" : kind === "loan_for_use" ? "lender" : "client", first);
  const parties = kind === "loan_for_use" ? [client, party("borrower", second)] : [client];
  const vars = contractTemplateVars({
    kind, org: ORG, profile: { full_name: second.name, phone: second.phone, email: second.email },
    property: { title: "Apartament de proba", reference: REFERENCE, address: PROPERTY_ADDRESS, city: "Orasul Test", county: "Judetul Demo", surface: 54, rooms: 2, price: 98765, property_type: "apartment" },
    client, parties, price: 98765, currency: "EUR", commission: "2% din pretul tranzactiei", durationMonths: 6,
    fields: {
      locality: "Orasul Test", copies: 2, clientCapacity: "vânzător", transactionType: "vânzare", commissionPaymentMoment: "semnarea antecontractului",
      protectionMonths: 12, usePurpose: "sediu social", durationText: "pe o perioada de 2 ani", startDate: "01.02.2026", viewingDate: "20.01.2026",
      landBook: "654321", cadastralNumber: "765432",
    },
    viewingProperties: kind === "viewing" ? [{ reference: REFERENCE, address: PROPERTY_ADDRESS, price: 98765, currency: "EUR" }] : [],
  });
  const gdprNotice = kind === "loan_for_use" ? null : markedGdprNotice(GDPR_NOTICE_STANDARD_BODY, vars, book);
  if (kind === "exclusive_representation") {
    const values = {
      agencyLegalName: ORG.legal_name, agencyAddress: ORG.material_address, tradeRegistryNumber: ORG.trade_registry_number, agencyCui: ORG.cui,
      legalRepresentative: ORG.legal_representative, legalRepresentativeTitle: ORG.legal_representative_title, beneficiary: client,
      locality: "Orasul Test", street: "Nicaieri", streetNumber: "11", county: "Judetul Demo", rooms: 2, layout: "decomandat", floor: 3,
      comfort: "1", bathrooms: 1, balconies: 1, usableSurface: 54, price: 98765, currency: "EUR", negotiable: "DA", commission: 2, durationMonths: 6,
    };
    return { book, body: markedExclusiveRepresentation(values, book), plain: renderExclusiveRepresentation(values), gdprNotice, inventory: null, personal: [...personal, "Nicaieri", "98765"] };
  }
  const template = options.templateBody ?? STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === kind)!.body;
  return { book, body: markedTemplate(template, vars, book), plain: renderTemplate(template, vars), gdprNotice, inventory: null, personal: [...personal, "654321", "765432", "98.765"] };
}

/** AI simulat: „traduce” adăugând ` ~en` la fiecare paragraf; `spoil` strică răspunsul. */
function fakeDeps(spoil?: (answer: Record<string, string>, call: number) => Record<string, string>) {
  const requests: TranslationAiRequest[] = [];
  const stored = new Map<string, string[]>();
  const key = (value: { hash: string; language: string; promptVersion: number }) => `${value.hash}|${value.language}|${value.promptVersion}`;
  const deps: TranslationDeps = {
    async ai(request) {
      requests.push(request);
      const answer = Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([index, text]) => [index, `${text} ~${request.language}`]));
      return JSON.stringify(spoil ? spoil(answer, requests.length) : answer);
    },
    hash: async (text) => createHash("sha256").update(text).digest("hex"),
    cacheGet: async (value) => stored.get(key(value)) ?? null,
    cachePut: async (value, segments) => { stored.set(key(value), segments); },
  };
  return { deps, requests, stored };
}
const input = (item: Fixture, language: "en" | "sr" = "en") => ({ language, book: item.book, body: item.body, gdprNotice: item.gdprNotice, inventory: item.inventory });
const sent = (requests: TranslationAiRequest[]) => requests.map((request) => `${request.system}\n${request.user}`).join("\n");

describe.each(CONTRACT_KINDS)("BI2: %s", (kind) => {
  it("cererea către AI nu conține nicio valoare personală", async () => {
    const item = fixture(kind, { destination: `locuinta pentru ${ION.name} si familia`, notes: `zgariat, anuntat la ${ANA.phone}` });
    const { deps, requests, stored } = fakeDeps();
    await translateContractDocument(input(item), deps);
    expect(requests.length).toBeGreaterThan(1);
    const text = sent(requests);
    expect(item.personal.filter((value) => text.includes(value))).toEqual([]);
    // Nici în tabelul de traduceri.
    const kept = [...stored.values()].flat().join("\n");
    expect(item.personal.filter((value) => kept.includes(value))).toEqual([]);
  });

  it("textul românesc este cel de acum, iar fiecare paragraf are perechea lui tradusă", async () => {
    const item = fixture(kind, { destination: "locuinta", notes: "usor zgariat" });
    expect(item.body.ro).toBe(item.plain);
    expect(restoreRomanian(item.body.marked, item.book)).toBe(item.plain);
    const result = await translateContractDocument(input(item), fakeDeps().deps);

    expect(result.body.ro).toBe(`${item.plain}\n\n${prevalenceClause("en")}`);
    expect(result.body.paragraphs.map((paragraph) => paragraph.ro).join("\n")).toBe(result.body.ro);
    for (const text of [result.body, ...(result.gdprNotice ? [result.gdprNotice] : [])]) {
      for (const paragraph of text.paragraphs) {
        // Liniile fără text (goale, separatoare) și rândurile cu valori ale tabelului rămân identice.
        const valuesOnly = paragraph.ro.startsWith("| ") && !paragraph.ro.includes("Referință");
        if (!/\p{L}/u.test(paragraph.ro) || valuesOnly) { expect(paragraph.translated).toBe(paragraph.ro); continue; }
        expect(paragraph.translated).toContain("~en");
        expect(paragraph.translated).not.toContain("[[");
      }
    }
    expect(result.gdprNotice === null).toBe(item.gdprNotice === null);
    if (item.gdprNotice) expect(result.gdprNotice!.ro).toBe(item.gdprNotice.ro);
    for (const key of Object.keys(CONTRACT_DOCUMENT_TEXTS)) expect(result.labels[key]).toContain("~en");
    expect(result.promptVersion).toBe(TRANSLATION_PROMPT_VERSION);
  });

  it("valorile ajung la loc, scrise exact ca în original", async () => {
    const item = fixture(kind, { destination: `locuinta pentru ${ION.name} si familia` });
    const result = await translateContractDocument(input(item), fakeDeps().deps);
    const [first] = result.body.translated.split("\n").filter((line) => line.includes(ANA.cnp));
    expect(first).toBeDefined();
    for (const value of [ANA.name, ANA.cnp, ANA.number, ANA.address]) expect(result.body.translated).toContain(value);
    // Fiecare paragraf tradus conține aceleași valori ca perechea lui românească.
    for (const paragraph of result.body.paragraphs) {
      for (const value of item.personal.filter((entry) => entry.length >= 6)) {
        expect(paragraph.translated.split(value).length).toBe(paragraph.ro.split(value).length);
      }
    }
  });
});

describe("BI2: valori traduse și texte fixe", () => {
  it("traduce valorile fără date personale și inventarul, cu valorile personale din textele libere puse la loc", async () => {
    const item = fixture("rent_agreement", { destination: `locuinta pentru ${ION.name} si familia`, notes: `zgariat, anuntat la ${ANA.phone}` });
    const { deps, requests } = fakeDeps();
    const result = await translateContractDocument(input(item), deps);
    expect(result.body.translated).toContain(`locuinta pentru ${ION.name} si familia ~en`);
    expect(result.body.translated).toContain("română ~en");
    expect(result.inventory!.items).toMatchObject([
      { name: "Frigider ~en", quantity: 1, condition: "Nou ~en", notes: "" },
      { name: "Lampadar din sufragerie ~en", quantity: 2, condition: "Uzata ~en", notes: `zgariat, anuntat la ${ANA.phone} ~en` },
    ]);
    // Textele libere pleacă într-o cerere separată, cu marcaje în locul valorilor.
    // BI4: părțile se cer în paralel, deci cererea se caută după conținut, nu după ordine.
    const free = JSON.parse(requests.find((request) => request.user.includes("Lampadar din sufragerie"))!.user) as Record<string, string>;
    expect(Object.values(free).sort()).toEqual(["Lampadar din sufragerie", "locuinta pentru [[V", "zgariat, anuntat la [[V"].map((start) =>
      Object.values(free).find((text) => text.startsWith(start))).sort());
    expect(Object.values(free)).toHaveLength(3);
  });

  it("traduce calitatea, tranzacția, actul, tipul proprietății, comisionul și momentul plății din șabloane", async () => {
    const result = await translateContractDocument(input(fixture("commission")), fakeDeps().deps);
    for (const text of ["vânzător ~en", "vânzare ~en", "CI ~en", "Apartament ~en", "2% din pretul tranzactiei ~en", "semnarea antecontractului ~en"]) {
      expect(result.body.translated).toContain(text);
    }
    const loan = await translateContractDocument(input(fixture("loan_for_use")), fakeDeps().deps);
    expect(loan.body.translated).toContain("sediu social ~en");
    expect(loan.body.translated).toContain("pe o perioada de 2 ani ~en");
    const exclusive = await translateContractDocument(input(fixture("exclusive_representation")), fakeDeps().deps);
    expect(exclusive.body.translated).toContain("decomandat ~en");
    expect(exclusive.body.translated).toContain("DA ~en");
  });

  it("textele fixe sunt cele tipărite în PDF și primesc valorile la loc", () => {
    const pdf = readFileSync(new URL("./pdf.server.ts", import.meta.url), "utf8");
    for (const key of ["title.rent_agreement", "title.exclusive_representation", "signedElectronically", "signatures", "signature", "inventoryTitle", "inventoryClosing", "role.provider", "role.beneficiary"]) {
      expect(pdf).toContain(CONTRACT_DOCUMENT_TEXTS[key]);
    }
    for (const key of ["signedProof", "signedIp", "page", "inventoryIntro", "inventoryTotal"]) {
      for (const part of CONTRACT_DOCUMENT_TEXTS[key]!.split(/\[\[V\d\]\]/)) expect(pdf).toContain(part.trim());
    }
    expect(fillDocumentText("Page [[V1]] of [[V2]]", "1", "3")).toBe("Page 1 of 3");
  });
});

describe("BI2: verificarea traducerii", () => {
  it("recunoaște marcajul lipsă, numărul schimbat, trimiterea schimbată și alfabetul greșit", () => {
    const source = "Garantia de [[V3]] se restituie in 30 de zile, conform art. 6 alin. (1) lit. b) si cap. III.";
    expect(segmentDeviation(source, "The deposit of [[V3]] is returned within 30 days, under art. 6 para. (1) letter b) and chapter III.", "en")).toBeNull();
    expect(segmentDeviation(source, "The deposit is returned within 30 days, under art. 6 para. (1) letter b) and chapter III.", "en")).toBe("markers");
    expect(segmentDeviation(source, "The deposit of [[V3]] [[V3]] is returned within 30 days, under art. 6 para. (1) letter b) and chapter III.", "en")).toBe("markers");
    expect(segmentDeviation(source, "The deposit of [[V3]] is returned within 60 days, under art. 6 para. (1) letter b) and chapter III.", "en")).toBe("numbers");
    expect(segmentDeviation(source, "The deposit of [[V3]] is returned within thirty days, under art. 6 para. (1) letter b) and chapter III.", "en")).toBe("numbers");
    expect(segmentDeviation(source, "The deposit of [[V3]] is returned within 30 days, under art. 6 para. (1) letter c) and chapter III.", "en")).toBe("references");
    expect(segmentDeviation(source, "The deposit of [[V3]] is returned within 30 days, under art. 6 para. (1) letter b) and chapter IV.", "en")).toBe("references");
    expect(segmentDeviation("• sa predea imobilul", "to hand over the property", "en")).toBe("structure");
    expect(segmentDeviation("Proprietar", "   ", "en")).toBe("empty");
    expect(segmentDeviation("Proprietar", "Власник", "sr")).toBe("script");
    expect(segmentDeviation("Proprietar", "Vlasnik", "sr")).toBeNull();
    expect(segmentDeviation("IL si IP nu sunt numerale", "IL e IP non sono numeri, IL CONTRATTO", "it")).toBeNull();
  });

  it("instrucțiunea cere traducere fidelă, fără adaptare la altă lege, iar sârba cu alfabet latin", () => {
    const prompt = translationSystemPrompt("sr");
    expect(prompt).toContain("Add nothing, omit nothing");
    expect(prompt).toContain("Do not adapt the contract to the law of any other country");
    expect(prompt).toContain("Latin alphabet");
    expect(translationSystemPrompt("en")).not.toContain("Serbian");
  });

  const spoilers: [string, (answer: Record<string, string>) => Record<string, string>, string][] = [
    ["marcaj lipsă", (answer) => Object.fromEntries(Object.entries(answer).map(([index, text]) => [index, text.replace(/\[\[V\d+\]\]/, "")])), "markers"],
    ["număr schimbat", (answer) => Object.fromEntries(Object.entries(answer).map(([index, text]) => [index, text.replace(/(?<![VT\d])\d+/, (found) => `${found}9`)])), "numbers"],
    ["paragraf în minus", (answer) => Object.fromEntries(Object.entries(answer).slice(1)), "paragraphs"],
  ];
  it.each(spoilers)("%s: se reia o dată, apoi traducerea este refuzată", async (_name, spoil, deviation) => {
    const item = fixture("rent_agreement", { destination: "locuinta" });
    const { deps, requests, stored } = fakeDeps((answer) => spoil(answer));
    const error = await translateContractDocument(input(item), deps).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(ContractTranslationError);
    expect((error as ContractTranslationError).code).toBe("deviation");
    expect((error as ContractTranslationError).deviation).toBe(deviation);
    expect((error as ContractTranslationError).message).toContain("Traducerea în limba engleză nu a trecut verificarea");
    expect(item.personal.filter((value) => (error as Error).message.includes(value))).toEqual([]);
    // BI4: părțile se cer în paralel; fiecare are o încercare și o singură reluare, apoi refuz.
    // CR1: reluarea unei părți cu doar câteva paragrafe respinse le cere numai pe acelea.
    const [first, again] = [requests.filter((request) => !request.system.includes("Correction round")), requests.filter((request) => request.system.includes("Correction round"))];
    const tries = new Map<string, number>();
    for (const request of first) tries.set(request.user, (tries.get(request.user) ?? 0) + 1);
    expect(Math.max(...tries.values())).toBe(deviation === "paragraphs" ? 2 : 1);
    expect(again.length).toBe(deviation === "paragraphs" ? 0 : new Set(again.map((request) => request.user)).size);
    expect(requests.length).toBeLessThanOrEqual(2 * tries.size);
    expect(stored.size).toBe(0);
  });

  it("dacă reluarea corespunde, traducerea este acceptată", async () => {
    const item = fixture("rent_agreement", { standardInventory: true });
    const { deps, requests } = fakeDeps((answer, call) => (call === 1 ? Object.fromEntries(Object.entries(answer).slice(1)) : answer));
    const result = await translateContractDocument(input(item), deps);
    expect(result.labels["signatures"]).toBe("SEMNĂTURI ~en");
    // Textele fixe de două ori, apoi textul contractului o dată.
    expect(requests).toHaveLength(3);
  });

  it("un răspuns care nu este JSON este tratat ca abatere", async () => {
    const deps = { ...fakeDeps().deps, ai: async () => "Sure! Here is the translation." };
    await expect(translateContractDocument(input(fixture("commission")), deps)).rejects.toMatchObject({ code: "deviation", deviation: "paragraphs" });
  });
});

describe("CR1: alarme false ale verificării, fără să scape o lipsă", () => {
  it("litera din paranteza lipită de un cuvânt nu este trimitere; „a)”, „lit. b)” și „lit. (b)” rămân", () => {
    const person = "Domnul(a) [[V1]], posesor al C.I. seria [[V2]], nr. [[V3]], in calitate de BENEFICIAR.";
    expect(segmentDeviation(person, "Mr./Ms. [[V1]], holder of identity card series [[V2]], no. [[V3]], as BENEFICIARY.", "en")).toBeNull();
    expect(segmentDeviation(person, "M./Mme [[V1]], titulaire de la carte d'identité série [[V2]], n° [[V3]], en qualité de BÉNÉFICIAIRE.", "fr")).toBeNull();
    expect(segmentDeviation(person, "Herr/Frau [[V1]], Inhaber(in) des Personalausweises Serie [[V2]], Nr. [[V3]], als BEGÜNSTIGTE(R).", "de")).toBeNull();
    expect(segmentDeviation(person, "O(A) Senhor(a) [[V1]], titular do bilhete de identidade série [[V2]], n.º [[V3]], na qualidade de BENEFICIÁRIO.", "pt")).toBeNull();
    expect(segmentDeviation(person, "Pan(i) [[V1]], posiadacz(ka) dowodu osobistego seria [[V2]], nr [[V3]], jako BENEFICJENT.", "pl")).toBeNull();
    const plural = "Chiriasul va putea prelungi acest contract numai cu acordul scris al proprietarului.";
    expect(segmentDeviation(plural, "The tenant(s) may extend this contract only with the written consent of the owner(s).", "en")).toBeNull();
    expect(segmentDeviation(plural, "A bérlő(k) a jelen szerződést kizárólag a tulajdonos(ok) írásbeli hozzájárulásával hosszabbíthatja(ák) meg.", "hu")).toBeNull();
    expect(segmentDeviation(plural, "Le(s) locataire(s) pourra(ont) prolonger le présent contrat uniquement avec l'accord écrit du (des) propriétaire(s).", "fr")).toBeNull();

    // Trimiterile adevărate se verifică în continuare, în toate formele lor.
    const listed = "• a) instraineaza imobilul catre un client prezentat de Prestator;";
    expect(segmentDeviation(listed, "• a) transfers the property to a client introduced by the Provider;", "en")).toBeNull();
    expect(segmentDeviation(listed, "• (a) transfers the property to a client introduced by the Provider;", "en")).toBeNull();
    expect(segmentDeviation(listed, "• transfers the property to a client introduced by the Provider;", "en")).toBe("references");
    expect(segmentDeviation(listed, "• b) transfers the property to a client introduced by the Provider;", "en")).toBe("references");
    expect(segmentDeviation(listed, "• a) transfers the property(s) to a client introduced by the Provider, see b);", "en")).toBe("references");
    const law = "conform art. 6 alin. (1) lit. b) din Regulament";
    expect(segmentDeviation(law, "under art. 6 para. (1) letter b) of the Regulation", "en")).toBeNull();
    expect(segmentDeviation(law, "under Article 6(1)(b) of the Regulation", "en")).toBeNull();
    expect(segmentDeviation(law, "under art. 6 para. (1) letter c) of the Regulation", "en")).toBe("references");
    expect(segmentDeviation(law, "under art. 6 para. (1) of the Regulation", "en")).toBe("references");
    const bracketed = "conform art. 6 alin. (1) lit. (b) din Regulament";
    expect(segmentDeviation(bracketed, "under art. 6 para. (1) letter (b) of the Regulation", "en")).toBeNull();
    expect(segmentDeviation(bracketed, "under art. 6 para. (1) letter b) of the Regulation", "en")).toBeNull();
    expect(segmentDeviation(bracketed, "under art. 6 para. (1) of the Regulation", "en")).toBe("references");
    expect(segmentDeviation(bracketed, "under art. 6 para. (1) letter (c) of the Regulation", "en")).toBe("references");
    // „Domnul(a)” păstrat cuvânt cu cuvânt trece și el; o literă de punct apărută din senin nu.
    expect(segmentDeviation(person, "Mister(a) [[V1]], holder of identity card series [[V2]], no. [[V3]], as BENEFICIARY.", "en")).toBeNull();
    expect(segmentDeviation(person, "Mr./Ms. [[V1]], holder of identity card series [[V2]], no. [[V3]], as BENEFICIARY under a).", "en")).toBe("references");
  });

  it("cifre scrise cu alt separator: același număr trece, un număr schimbat sau lipsă nu", () => {
    // Comisionul și observațiile sunt texte scrise de agent, traduse întregi.
    expect(segmentDeviation("2,5% + TVA din pretul de vanzare", "2.5% + VAT of the sale price", "en")).toBeNull();
    expect(segmentDeviation("2,5% + TVA din pretul de vanzare", "2,5 % + TVA du prix de vente", "fr")).toBeNull();
    expect(segmentDeviation("comision minim 1.500 EUR", "minimum commission of 1,500 EUR", "en")).toBeNull();
    expect(segmentDeviation("comision minim 1.500 EUR", "commission minimale de 1 500 EUR", "fr")).toBeNull();
    expect(segmentDeviation("comision minim 1.500 EUR", "commission minimale de 1\u202f500 EUR", "fr")).toBeNull();
    expect(segmentDeviation("comision minim 1.500 EUR", "minimální provize 1\u00a0500 EUR", "cs")).toBeNull();
    expect(segmentDeviation("garantie de 12.345,50 lei", "deposit of 12,345.50 lei", "en")).toBeNull();
    expect(segmentDeviation("garantie de 12.345,50 lei", "dépôt de 12 345,50 lei", "fr")).toBeNull();
    for (const wrong of ["25% + VAT of the sale price", "2.6% + VAT of the sale price", "2% + VAT of the sale price", "a percentage + VAT of the sale price", "2.5.1% + VAT of the sale price"]) {
      expect(segmentDeviation("2,5% + TVA din pretul de vanzare", wrong, "en"), wrong).toBe("numbers");
    }
    for (const wrong of ["minimum commission of 1,600 EUR", "minimum commission of 1 EUR", "minimum commission of 15,000 EUR", "commission minimale de 1 500 000 EUR", "minimum commission in EUR"]) {
      expect(segmentDeviation("comision minim 1.500 EUR", wrong, "en"), wrong).toBe("numbers");
    }
    // Două numere despărțite prin spațiu rămân două numere și se verifică amândouă.
    expect(segmentDeviation("art. 2 si 100 de zile", "art. 2 and 100 days", "en")).toBeNull();
    expect(segmentDeviation("art. 2 si 100 de zile", "art. 2 and 101 days", "en")).toBe("numbers");
    expect(segmentDeviation("Legea nr. 129/2019", "Law no. 129/2019", "en")).toBeNull();
    expect(segmentDeviation("Legea nr. 129/2019", "Law no. 129 of 2018", "en")).toBe("numbers");
  });

  it("„%” cu spațiu și ordinalele nu dau alarmă; numărul lipsă este refuzat", () => {
    const percent = "1. Comisionul perceput de catre Prestator este de [[V1]]% din valoarea imobilului.";
    expect(segmentDeviation(percent, "1. La commission perçue par le Prestataire est de [[V1]] % de la valeur du bien.", "fr")).toBeNull();
    expect(segmentDeviation(percent, "1. Provision som Tjänsteleverantören tar ut är [[V1]] % av fastighetens värde.", "sv")).toBeNull();
    expect(segmentDeviation(percent, "1. Hizmet Sağlayıcının aldığı komisyon, taşınmaz değerinin %[[V1]] oranındadır.", "tr")).toBeNull();
    expect(segmentDeviation(percent, "1. A Szolgáltató által felszámított jutalék az ingatlan értékének [[V1]]%-a.", "hu")).toBeNull();
    expect(segmentDeviation(percent, "La commission perçue par le Prestataire est de [[V1]] % de la valeur du bien.", "fr")).toBe("numbers");
    const article = "actul aditional prevazut la art. 2 de la pct. VI se semneaza in 5 zile.";
    const ordinals: [string, string][] = [
      ["hu", "a VI. pont 2. cikkében előírt kiegészítő megállapodást 5 napon belül írják alá."],
      ["fr", "l'avenant prévu à l'article 2 du point VI est signé dans un délai de 5 jours."],
      ["es", "el anexo previsto en el art. 2.º del punto VI se firma en un plazo de 5 días."],
      ["it", "l'atto aggiuntivo previsto all'art. 2° del punto VI è firmato entro 5 giorni."],
      ["en", "the addendum under art. 2 of point VI is signed within 5 days, on the 5th day at the latest."],
      ["sv", "tilläggsavtalet enligt art. 2 i punkt VI undertecknas inom 5 dagar."],
      ["hr", "dodatak iz čl. 2. točke VI. potpisuje se u roku od 5 dana."],
      ["de", "der in Art. 2 von Punkt VI vorgesehene Nachtrag wird innerhalb von 5 Tagen unterzeichnet."],
    ];
    for (const [language, text] of ordinals) {
      expect(segmentDeviation(article, text, language as "en"), language).toBe(language === "en" ? "numbers" : null);
    }
    expect(segmentDeviation("in termen de 5 zile de la art. 1", "within 5 days of the 1st article", "en")).toBeNull();
    expect(segmentDeviation("in termen de 5 zile de la art. 1", "within five days of the 1st article", "en")).toBe("numbers");
    expect(segmentDeviation(article, "a pont 2. cikkében előírt kiegészítő megállapodást 5 napon belül írják alá.", "hu")).toBe("references");
  });

  it("un cuvânt obișnuit care arată ca un numeral roman nu este trimitere, doar în limba lui", () => {
    // Rânduri scrise cu majuscule, cum le pun unele agenții în șabloanele lor.
    const notice = "VA INFORMAM CA DATELE SE PASTREAZA 5 ANI.";
    expect(segmentDeviation(notice, "VI INFORMIAMO CHE I DATI SONO CONSERVATI PER 5 ANNI.", "it")).toBeNull();
    expect(segmentDeviation(notice, "VI INFORMERAR DIG OM ATT UPPGIFTERNA SPARAS I 5 ÅR.", "sv")).toBeNull();
    expect(segmentDeviation(notice, "VI OPLYSER, AT OPLYSNINGERNE OPBEVARES I 5 ÅR.", "da")).toBeNull();
    expect(segmentDeviation(notice, "VI OPPLYSER OM AT OPPLYSNINGENE OPPBEVARES I 5 ÅR.", "no")).toBeNull();
    expect(segmentDeviation("CE DATE PRELUCRAM", "XI DATA NIPPROĊESSAW", "mt")).toBeNull();
    // În altă limbă, „VI” apărut în plus rămâne o trimitere adăugată.
    expect(segmentDeviation(notice, "VI INFORM YOU THAT THE DATA ARE KEPT FOR 5 YEARS.", "en")).toBe("references");
    expect(segmentDeviation(notice, "VII INFORMIAMO CHE I DATI SONO CONSERVATI PER 5 ANNI.", "it")).toBe("references");
    // Trimiterea la capitolul VI nu poate lipsi nici în aceste limbi, iar alt numeral nu o înlocuiește.
    const chapter = "CONFORM CAP. VI SI CAP. III, DATELE SE PASTREAZA 5 ANI.";
    expect(segmentDeviation(chapter, "AI SENSI DEL CAP. VI E DEL CAP. III, VI INFORMIAMO CHE I DATI SONO CONSERVATI PER 5 ANNI.", "it")).toBeNull();
    expect(segmentDeviation(chapter, "AI SENSI DEL CAP. III, I DATI SONO CONSERVATI PER 5 ANNI.", "it")).toBe("references");
    expect(segmentDeviation(chapter, "AI SENSI DEL CAP. VI, VI INFORMIAMO CHE I DATI SONO CONSERVATI PER 5 ANNI.", "it")).toBe("references");
    expect(segmentDeviation(chapter, "ENLIGT KAP. VI OCH KAP. IV SPARAS UPPGIFTERNA I 5 ÅR.", "sv")).toBe("references");
  });
});

describe("CR1: reluarea cere doar paragrafele respinse", () => {
  const LINES = [
    "Garantia se restituie in 30 de zile de la predarea imobilului.",
    "Chiriasul [[V1]] raspunde potrivit art. 6 alin. (1) lit. b) din contract.",
    "Proprietarul preda cheile la data inceperii contractului.",
  ];
  /** Traducător simulat; `spoil` strică paragraful 2 la cererile alese. */
  function translator(spoil: (request: TranslationAiRequest) => boolean, how: (text: string) => string) {
    const base = fakeDeps();
    const requests: TranslationAiRequest[] = [];
    const deps: TranslationDeps = {
      ...base.deps,
      async ai(request) {
        requests.push(request);
        const answer = JSON.parse(await base.deps.ai(request)) as Record<string, string>;
        if (spoil(request) && answer["2"]) answer["2"] = how(answer["2"]);
        return JSON.stringify(answer);
      },
    };
    return { deps, requests };
  }
  const dropLetter = (text: string) => text.replace(" lit. b)", "");

  it("paragraf respins și apoi corectat: a doua cerere are doar acel paragraf și motivul lui, restul se păstrează", async () => {
    const { deps, requests } = translator((request) => !request.system.includes("Correction round"), dropLetter);
    const translated = await translateLines(LINES, "en", deps);
    expect(translated).toEqual(LINES.map((line) => `${line} ~en`));
    expect(requests).toHaveLength(2);
    expect(Object.keys(JSON.parse(requests[0]!.user) as object)).toEqual(["1", "2", "3"]);
    expect(JSON.parse(requests[1]!.user)).toEqual({ "2": LINES[1] });
    expect(requests[1]!.system.startsWith(translationSystemPrompt("en"))).toBe(true);
    expect(requests[1]!.system).toContain("Correction round");
    expect(requests[1]!.system).toContain("2: an enumeration letter such as a) or a Roman numeral such as III was missing, changed or written in another alphabet");
    // Motivul este o propoziție fixă: nici traducerea respinsă, nici textul contractului nu apar în instrucțiune.
    expect(requests[1]!.system).not.toContain("Chiriasul");
    expect(requests[1]!.system).not.toContain("~en");
  });

  it("fiecare paragraf respins își primește motivul", async () => {
    const base = fakeDeps((answer, call) => (call === 1
      ? { ...answer, "1": answer["1"]!.replace("30", "thirty"), "2": answer["2"]!.replace("[[V1]]", "") } : answer));
    expect(await translateLines(LINES, "en", base.deps)).toEqual(LINES.map((line) => `${line} ~en`));
    expect(Object.keys(JSON.parse(base.requests[1]!.user) as object)).toEqual(["1", "2"]);
    expect(base.requests[1]!.system).toContain("1: a number written with digits was missing, changed or spelled out in words");
    expect(base.requests[1]!.system).toContain("2: a [[V#]] or [[T#]] token was missing, altered or repeated a different number of times");
  });

  it("trimitere pierdută cu adevărat: după reluare traducerea este refuzată, cu paragraful arătat", async () => {
    const { deps, requests } = translator(() => true, dropLetter);
    const error = await translateLines(LINES, "en", deps).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(ContractTranslationError);
    expect(error).toMatchObject({ code: "deviation", deviation: "references" });
    expect((error as Error).message).toBe("Traducerea în limba engleză nu a trecut verificarea: o trimitere la un articol, punct sau capitol diferă (paragraful 2). Contractul nu a fost tradus; încearcă din nou sau creează contractul doar în română.");
    // O încercare și o singură reluare, nu mai multe.
    expect(requests).toHaveLength(2);
  });

  it("paragraful corectat greșit la reluare (alt număr) este refuzat și el", async () => {
    const { deps, requests } = translator(() => true, (text) => (text.includes("lit. b)") ? text.replace("art. 6", "art. 7") : text));
    await expect(translateLines(LINES, "en", deps)).rejects.toMatchObject({ code: "deviation", deviation: "numbers" });
    expect(requests).toHaveLength(2);
  });

  it("un răspuns întreg de nefolosit se cere din nou întreg, fără motive pe paragrafe", async () => {
    const base = fakeDeps((answer, call) => (call === 1 ? { "1": answer["1"]! } : answer));
    expect(await translateLines(LINES, "en", base.deps)).toEqual(LINES.map((line) => `${line} ~en`));
    expect(base.requests[1]!.user).toBe(base.requests[0]!.user);
    expect(base.requests[1]!.system).toBe(translationSystemPrompt("en"));
  });

  it("textul păstrat în tabel este cel complet, după corectare; un text refuzat nu se păstrează", async () => {
    const item = fixture("rent_agreement", { standardInventory: true });
    const firstTry = (request: TranslationAiRequest) => !request.system.includes("Correction round");
    const spoilNumber = (text: string) => text.replace(/(?<![VT\d])\d+/, (found) => `${found}9`);
    const good = fakeDeps();
    const fixedLater: TranslationDeps = { ...good.deps, async ai(request) {
      const answer = JSON.parse(await good.deps.ai(request)) as Record<string, string>;
      const key = Object.keys(answer).find((index) => /\d/.test(answer[index]!.replace(/\[\[[VT]\d+\]\]/g, "")));
      if (firstTry(request) && key) answer[key] = spoilNumber(answer[key]!);
      return JSON.stringify(answer);
    } };
    const result = await translateContractDocument(input(item), fixedLater);
    expect(result.body.paragraphs.every((row) => !/\p{L}/u.test(row.ro) || row.translated.endsWith("~en"))).toBe(true);
    expect(good.stored.size).toBeGreaterThan(0);
    for (const segments of good.stored.values()) expect(segments.every((segment) => segment.endsWith("~en"))).toBe(true);
    expect(item.personal.filter((value) => sent(good.requests).includes(value))).toEqual([]);
  });
});

describe("BI2: traduceri păstrate", () => {
  it("al doilea contract cu același text și aceeași limbă nu mai apelează AI-ul", async () => {
    const { deps, requests, stored } = fakeDeps();
    await translateContractDocument(input(fixture("rent_agreement", { standardInventory: true })), deps);
    const first = requests.length;
    expect(first).toBe(2);
    const result = await translateContractDocument(input(fixture("rent_agreement", { people: [DAN, ANA], standardInventory: true })), deps);
    expect(requests).toHaveLength(first);
    expect(result.body.translated).toContain(DAN.name);
    expect(result.body.translated).not.toContain(ION.name);
    expect(stored.size).toBe(2);
    // Altă limbă: traducere nouă.
    await translateContractDocument(input(fixture("rent_agreement", { standardInventory: true }), "sr"), deps);
    expect(requests).toHaveLength(first + 2);
  });

  it("textele scrise liber se traduc de fiecare dată și nu se păstrează", async () => {
    const { deps, requests, stored } = fakeDeps();
    await translateContractDocument(input(fixture("rent_agreement", { destination: "depozit" })), deps);
    const before = stored.size;
    for (let round = 0; round < 2; round += 1) {
      const calls = requests.length;
      await translateContractDocument(input(fixture("rent_agreement", { destination: "birou de proiectare" })), deps);
      expect(requests).toHaveLength(calls + 1);
      expect(JSON.parse(requests.at(-1)!.user)).toEqual({ "1": "birou de proiectare", "2": "Lampadar din sufragerie" });
    }
    expect(stored.size).toBe(before);
    expect([...stored.values()].flat().join("\n")).not.toContain("birou de proiectare");
  });

  it("șablonul modificat de agenție primește o traducere nouă, nu pe cea veche", async () => {
    const { deps, requests } = fakeDeps();
    const standard = STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === "commission")!.body;
    await translateContractDocument(input(fixture("commission")), deps);
    const calls = requests.length;
    const changed = `${standard}\n7.4. Clientul primeste un exemplar tiparit in 3 zile.`;
    const result = await translateContractDocument(input(fixture("commission", { templateBody: changed })), deps);
    // Textul contractului se traduce din nou (plus valorile scrise liber); textele fixe și nota GDPR rămân cele păstrate.
    expect(requests).toHaveLength(calls + 2);
    expect(requests.slice(calls).some((request) => request.user.includes("Clientul primeste un exemplar tiparit in 3 zile."))).toBe(true);
    expect(result.body.translated).toContain("7.4. Clientul primeste un exemplar tiparit in 3 zile. ~en");
  });
});

describe("BI2: clauza de prevalență", () => {
  it("este ultimul paragraf al contractului bilingv, cu traducerea ei", async () => {
    const result = await translateContractDocument(input(fixture("viewing")), fakeDeps().deps);
    const last = result.body.paragraphs.at(-1)!;
    expect(last.ro).toBe("Prezentul contract a fost întocmit în limba română și în limba engleză. În caz de neconcordanță între cele două versiuni, prevalează versiunea în limba română.");
    expect(last.translated).toBe(`${last.ro} ~en`);
    expect(result.body.paragraphs.at(-2)!.ro).toBe("");
  });

  it("nu apare în contractele doar în română și nici în șabloane", () => {
    for (const kind of CONTRACT_KINDS) expect(fixture(kind).plain).not.toContain("prevalează");
    for (const file of ["./templates.ts", "./standard-templates.ts", "./gdpr-notice.ts", "./pdf.server.ts"]) {
      expect(readFileSync(new URL(file, import.meta.url), "utf8")).not.toContain("prevalează");
    }
  });
});
