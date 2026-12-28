// DP1: două persoane pe aceeași parte — textul, traducerea și PDF-ul. Persoane fictive, AI simulat, fără rețea.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contractBilingual } from "./bilingual";
import { newContractText, renderContractBody, translationForSavedBody, type ContractBodySource } from "./bilingual-create";
import { buildC5Request, defaultC5Form } from "./c5";
import {
  DUPLICATE_CNP, LANDLORD_CREDITORS_CLAUSE, TEMPLATE_WITHOUT_PARTY_LINE, TOO_MANY_PERSONS, coPartyRefusal, joinedNames,
  solidarityClause, templateForSecondPersons,
} from "./co-parties";
import { ADDRESS, ANA, DAN, EVA, EXCLUSIVE, FIELDS, ION, MARA, ORG, PROPERTY, RENTAL, VIEWING, personal } from "./dp1-fixture";
import { GDPR_NOTICE_STANDARD_BODY, gdprNoticeSigners, renderGdprNotice, shouldAttachGdprNotice } from "./gdpr-notice";
import { buildContractPdfWithLayout, type ContractPdfParty } from "./pdf.server";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { contractTemplateVars } from "./template-vars";
import { CONTRACT_KINDS, partyRoleLabels, type ContractKind, type PartyRole, type TemplateVars } from "./templates";
import type { TranslationAiRequest, TranslationDeps } from "./translation";

type Person = typeof ANA;
type Party = Person & { role: string };
const as = (person: Person, role: string): Party => ({ ...person, role });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const OUT = process.env["DP1_OUT"];

/** Textul de azi (înainte de DP1) al fiecărui tip, cu o singură persoană pe fiecare parte: amprenta lui. */
const TODAY: Record<ContractKind, string> = {
  rent_agreement: "55584cf7b29a0a0d1c4d5ce74b6b85fdfa49bfa999e1f5c9309fb250f9d795cc",
  exclusive_representation: "7964d585577fafc09ab832770138ca955fb0b4edc58919c351d20774dbace505",
  // CR2: adresa imobilului are acum și localitatea și județul (singura diferență față de textul dinainte).
  commission: "d220ef4509f50dca2ff3e01fcfe039ce5b56ccb2a7f38f2f2af9fa6b157e15d3",
  loan_for_use: "d7ccc1f1f6c10292d4ac8d9aad324083227ca1840ca2fdd9b0914bf5eb965328",
  viewing: "1e0a3e6929cae37c9f596e15409a072bcc3fafdb80f317d678b97dddb1e1dc83",
};

/** Părțile unui tip: prima persoană a fiecărei părți, plus a doua acolo unde se cere. */
function partiesOf(kind: ContractKind, second: Partial<Record<string, Person>> = {}): Party[] {
  const side = (role: string, first: Person) => [as(first, role), ...(second[role] ? [as(second[role]!, role)] : [])];
  if (kind === "rent_agreement") return [...side("landlord", ANA), ...side("tenant", ION)];
  if (kind === "exclusive_representation") return [as(EVA, "agent"), ...side("seller", ANA)];
  if (kind === "loan_for_use") return [...side("lender", ANA), ...side("borrower", ION)];
  return [as(EVA, "agent"), ...side("client", ANA)];
}

/** Sursa textului, construită ca în `createContractCore`. */
function sourceOf(kind: ContractKind, parties: Party[]): { source: ContractBodySource; vars: TemplateVars } {
  const all = (role: string) => parties.filter((party) => party.role === role);
  const client = parties.find((party) => party.role !== "agent")!;
  const vars = contractTemplateVars({
    kind, org: ORG, profile: { full_name: "Agent Demo", phone: "0700", email: "a@exemplu.test" }, property: PROPERTY, client, parties,
    price: 98765, currency: "EUR", commission: "2% din pretul tranzactiei", durationMonths: 6, fields: FIELDS,
    viewingProperties: kind === "viewing" ? VIEWING : [],
  });
  vars["contract.data"] = "15.01.2026";
  if (kind === "rent_agreement") {
    const [landlord, landlord2] = all("landlord");
    const [tenant, tenant2] = all("tenant");
    return { vars, source: { type: "rental", values: { ...RENTAL, landlord, tenant, ...(landlord2 ? { landlord2 } : {}), ...(tenant2 ? { tenant2 } : {}) } as never } };
  }
  if (kind === "exclusive_representation") {
    const [beneficiary, beneficiary2] = all("seller");
    return { vars, source: { type: "exclusive", values: { ...EXCLUSIVE, beneficiary, ...(beneficiary2 ? { beneficiary2 } : {}) } as never } };
  }
  const body = STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === kind)!.body;
  return { vars, source: { type: "template", body: templateForSecondPersons(body, kind, parties), vars } };
}
const textOf = (kind: ContractKind, second: Partial<Record<string, Person>> = {}) => renderContractBody(sourceOf(kind, partiesOf(kind, second)).source);
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to));
const data = (person: Person) => [person.fullName, person.cnp, person.idSeries, person.idNumber, person.address];
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("o singură persoană pe fiecare parte", () => {
  for (const kind of CONTRACT_KINDS) {
    it(`${kind}: textul este exact cel de azi`, () => {
      const text = textOf(kind);
      expect(sha(text)).toBe(TODAY[kind]);
      expect(text).not.toMatch(/impreuna|împreună|solidar/);
    });
  }
  it("șablonul rămâne neatins, iar harta de variabile nu primește nimic în plus", () => {
    for (const item of STANDARD_CONTRACT_TEMPLATES) {
      expect(templateForSecondPersons(item.body, item.kind, partiesOf(item.kind))).toBe(item.body);
      expect(Object.keys(sourceOf(item.kind, partiesOf(item.kind)).vars).some((key) => /2\./.test(key))).toBe(false);
    }
  });
});

describe("două persoane pe aceeași parte: textul", () => {
  it("închiriere: doi proprietari și doi chiriași, cu denumirea comună și cele două clauze la locul lor", () => {
    const one = textOf("rent_agreement");
    const text = textOf("rent_agreement", { landlord: MARA, tenant: DAN });
    for (const person of [ANA, MARA, ION, DAN]) for (const value of [...data(person), person.idIssuer, person.idIssuedOn]) expect(text).toContain(value);
    const landlords = between(text, "1. PROPRIETAR (LOCATOR):", "2. CHIRIAS (LOCATAR):");
    expect(landlords).toContain(`Nume: ${ANA.fullName}`);
    expect(landlords).toContain(`\nsi\nNume: ${MARA.fullName}`);
    expect(landlords).toContain("Persoanele de mai sus sunt denumite in continuare impreuna \"PROPRIETAR\".");
    const tenants = between(text, "2. CHIRIAS (LOCATAR):", "I. OBIECTUL CONTRACTULUI");
    expect(tenants).toContain(`\nsi\nNume: ${DAN.fullName}`);
    expect(tenants).toContain("Persoanele de mai sus sunt denumite in continuare impreuna \"CHIRIAS\".");
    // Clauzele: creditorii solidari imediat după chirie, solidaritatea chiriașilor la obligațiile lor.
    expect(between(text, "IV. CHIRIA SI MODALITATI DE PLATA", "V. OBLIGATIILE SI DREPTURILE PROPRIETARULUI"))
      .toContain(`EUR/luna.\n${LANDLORD_CREDITORS_CLAUSE}\nGarantia in valoare de`);
    expect(between(text, "VI. OBLIGATIILE SI DREPTURILE CHIRIASULUI", "VII. PREDAREA IMOBILULUI").trimEnd().endsWith(solidarityClause("chirias", true))).toBe(true);
    expect(LANDLORD_CREDITORS_CLAUSE + solidarityClause("chirias", true)).not.toMatch(/[ăâîșț]/i);
    // Restul textului rămâne cel de azi, la singular.
    for (const line of one.split("\n")) expect(text).toContain(line);
    expect(text.split("\n").length - one.split("\n").length).toBe(2 * 8 + 2);
  });

  it("închiriere: clauza apare numai pentru partea care are două persoane", () => {
    const tenants = textOf("rent_agreement", { tenant: DAN });
    expect(tenants).toContain(solidarityClause("chirias", true));
    expect(tenants).not.toContain("creditori solidari");
    expect(tenants).not.toContain("\"PROPRIETAR\"");
    const landlords = textOf("rent_agreement", { landlord: MARA });
    expect(landlords).toContain(LANDLORD_CREDITORS_CLAUSE);
    expect(landlords).not.toContain("raspund solidar");
    expect(landlords).not.toContain("\"CHIRIAS\"");
  });

  it("reprezentare exclusivă: „Domnul(a)” la fiecare beneficiar, denumirea comună și solidaritatea la răspundere", () => {
    const one = textOf("exclusive_representation");
    const text = textOf("exclusive_representation", { seller: MARA });
    for (const person of [ANA, MARA]) for (const value of [...data(person), person.idIssuer, person.idIssuedOn]) expect(text).toContain(value);
    expect(text).toContain(`Domnul(a) ${ANA.fullName}, posesor al C.I. seria ${ANA.idSeries} , nr. ${ANA.idNumber}`);
    expect(text).toContain(`, si Domnul(a) ${MARA.fullName}, posesor al C.I. seria ${MARA.idSeries} , nr. ${MARA.idNumber}`);
    expect(text).toContain(`avand domiciliul in ${MARA.address}, in calitate de BENEFICIAR, denumiti in continuare impreuna "BENEFICIAR".`);
    expect(between(text, "VI. RASPUNDEREA", "VII. DURATA SI INCETAREA CONTRACTULUI").trimEnd().endsWith(`\n3. ${solidarityClause("beneficiar", true)}`)).toBe(true);
    const changed = one.split("\n").filter((line) => !text.includes(line));
    expect(changed).toHaveLength(1);
    expect(changed[0]).toContain("Domnul(a)");
  });

  it("comision și vizionare: doi clienți pe rândul părții, denumiți împreună \"client\", cu solidaritatea în articolul potrivit", () => {
    const commission = textOf("commission", { client: MARA });
    const line = commission.split("\n").find((row) => row.startsWith("1.2. "))!;
    for (const person of [ANA, MARA]) for (const value of [...data(person), person.idIssuer, person.idIssuedOn, person.phone]) expect(line).toContain(value);
    expect(line).toContain(`telefon ${ANA.phone}, și ${MARA.fullName}, CNP ${MARA.cnp}`);
    expect(line.endsWith(`telefon ${MARA.phone}, denumiți în continuare împreună "client", în calitate de client (vânzător),`)).toBe(true);
    expect(between(commission, "Art. 6. Obligațiile clientului", "Art. 7. Dispoziții finale").trimEnd().endsWith(`\n6.4. ${solidarityClause("client", false)}`)).toBe(true);
    expect(solidarityClause("client", false)).toBe("Persoanele care semnează în calitate de client răspund solidar pentru toate obligațiile ce le revin prin prezentul contract, potrivit art. 1443 și următoarele din Codul civil. Oricare dintre ele poate fi obligată la întreaga prestație.");

    const viewing = textOf("viewing", { client: MARA });
    const row = viewing.split("\n").find((item) => item.startsWith("1.2. "))!;
    expect(row).toContain(`, și ${MARA.fullName}, CNP ${MARA.cnp}`);
    expect(row.endsWith("denumiți în continuare împreună \"client\", în calitate de client.")).toBe(true);
    expect(between(viewing, "Art. 3. Comisionul", "Art. 4. Confidențialitate").trimEnd().endsWith(`\n3.4. ${solidarityClause("client", false)}`)).toBe(true);
    for (const text of [commission, viewing]) {
      expect(text).not.toContain("{{client");
      expect(count(text, "răspund solidar")).toBe(1);
    }
    // Restul textului: fiecare rând de azi, în afara rândului părții.
    for (const kind of ["commission", "viewing"] as const) {
      const changed = textOf(kind).split("\n").filter((item) => !textOf(kind, { client: MARA }).includes(item));
      expect(changed.map((item) => item.slice(0, 4))).toEqual(["1.2."]);
    }
  });

  it("comodat: doi comodanți fără nicio clauză, doi comodatari cu solidaritate", () => {
    const lenders = textOf("loan_for_use", { lender: MARA });
    expect(lenders.split("\n").find((row) => row.startsWith("1.1. "))).toContain(`, și ${MARA.fullName}, CNP ${MARA.cnp}`);
    expect(lenders).toContain("denumiți în continuare împreună \"comodant\", în calitate de comodant (proprietar), și");
    expect(lenders).not.toMatch(/solidar|creditori/);
    const both = textOf("loan_for_use", { lender: MARA, borrower: DAN });
    expect(both).toContain("denumiți în continuare împreună \"comodatar\", în calitate de comodatar,");
    expect(between(both, "Art. 4. Obligațiile comodatarului", "Art. 5. Încetarea contractului").trimEnd().endsWith(`\n4.5. ${solidarityClause("comodatar", false)}`)).toBe(true);
    expect(count(both, "răspund solidar")).toBe(1);
    for (const person of [ANA, MARA, ION, DAN]) for (const value of data(person)) expect(both).toContain(value);
    expect(both).not.toMatch(/\{\{comodant|\{\{comodatar/);
  });

  it("un șablon fără diacritice primește clauza fără diacritice; unul fără rândul părții este refuzat", () => {
    const plain = "Art. 1. Partile\n1.1. {{client.nume}}, CNP {{client.cnp}}, in calitate de client.\n\nArt. 2. Obligatiile clientului\n2.1. Sa plateasca.";
    const expanded = templateForSecondPersons(plain, "commission", partiesOf("commission", { client: MARA }));
    expect(expanded).toContain("1.1. {{client.nume}}, CNP {{client.cnp}}, si {{client2.nume}}, CNP {{client2.cnp}}, denumiti in continuare impreuna \"client\", in calitate de client.");
    expect(expanded.endsWith(`2.2. ${solidarityClause("client", true)}`)).toBe(true);
    expect(() => templateForSecondPersons("Text fara parti.", "commission", partiesOf("commission", { client: MARA }))).toThrow(TEMPLATE_WITHOUT_PARTY_LINE);
  });
});

describe("regulile părților", () => {
  it("trei persoane pe o parte și CNP-ul repetat sunt refuzate, fără CNP în mesaj", () => {
    expect(coPartyRefusal(partiesOf("rent_agreement", { landlord: MARA, tenant: DAN }))).toBeNull();
    expect(coPartyRefusal([...partiesOf("rent_agreement", { tenant: DAN }), as(EVA, "tenant")])).toBe(TOO_MANY_PERSONS);
    const repeated = [as(ANA, "landlord"), as({ ...ION, cnp: ` ${ANA.cnp} ` }, "tenant")];
    expect(coPartyRefusal(repeated)).toBe(DUPLICATE_CNP);
    expect(DUPLICATE_CNP).not.toMatch(/\d/);
    expect(coPartyRefusal([{ role: "landlord", cnp: "" }, { role: "tenant", cnp: null }, { role: "tenant" }])).toBeNull();
    expect(joinedNames([ANA.fullName, MARA.fullName])).toBe("Ana Exemplu și Mara Nascocita");
    expect(joinedNames([ANA.fullName])).toBe("Ana Exemplu");
  });

  it("cererea de comision, comodat și vizionare: a doua persoană urmează primei, cu același rol; fără ea e cererea de azi", () => {
    const form = { ...defaultC5Form("Orasul Test"), viewingPropertyIds: ["p1"] };
    const c5 = (person: Person, role: PartyRole) => ({ ...person, role });
    const agent = c5(EVA, "agent");
    const first = { client: c5(ANA, "client"), lender: c5(ANA, "lender"), borrower: c5(ION, "borrower") };
    expect(buildC5Request("commission", form, first, agent, { client: c5(MARA, "client") }).parties.map((p) => [p.role, p.fullName]))
      .toEqual([["agent", EVA.fullName], ["client", ANA.fullName], ["client", MARA.fullName]]);
    expect(buildC5Request("loan_for_use", form, first, agent, { lender: c5(MARA, "lender"), borrower: c5(DAN, "borrower") }).parties.map((p) => [p.role, p.fullName]))
      .toEqual([["lender", ANA.fullName], ["lender", MARA.fullName], ["borrower", ION.fullName], ["borrower", DAN.fullName]]);
    expect(buildC5Request("viewing", form, first, agent)).toEqual(buildC5Request("viewing", form, first, agent, {}));
    expect(buildC5Request("viewing", form, first, agent).parties).toHaveLength(2);
    expect(() => buildC5Request("commission", form, first, agent, { client: c5({ ...MARA, fullName: " " }, "client") }))
      .toThrow("Completează numele pentru al doilea client.");
  });

  it("nota GDPR se anexează dacă oricare dintre cei doi are date de act și o semnează amândoi", () => {
    const withoutIds = { cnp: "", idSeries: "", idNumber: "" };
    const parties = [as(EVA, "agent"), as({ ...ANA, ...withoutIds }, "client"), as(MARA, "client")];
    expect(shouldAttachGdprNotice("commission", parties)).toBe(true);
    expect(gdprNoticeSigners(parties).map((party) => party.fullName)).toEqual([ANA.fullName, MARA.fullName]);
    const notice = renderGdprNotice(`${GDPR_NOTICE_STANDARD_BODY}\n{{client.nume}} / {{client2.nume}} / {{client2.cnp}} / {{client2.numar}}`, sourceOf("commission", partiesOf("commission", { client: MARA })).vars);
    expect(notice).toContain(`${ANA.fullName} / ${MARA.fullName} / __________ / __________`);
    expect(notice).not.toContain(MARA.cnp);
  });
});

/* ------------------------------------------------------------------ */
/* Bilingv                                                             */
/* ------------------------------------------------------------------ */

const kept = (token: string) => {
  const letters = token.replace(/[^\p{L}]/gu, "");
  return /\[\[|\d|\||_/.test(token) || /^[IVXLC]+$/.test(letters) || /(?<![\p{L}\p{N}])[a-z]\)/u.test(token) || letters === "";
};
/** „Traducător” simulat: păstrează marcajele, numerele și literele de punct. */
const fake = (text: string) => text.split(/(\s+)/).map((token, index) => (index % 2 === 1 || kept(token) ? token : `${token}~`)).join("");
function fakeDeps() {
  const requests: TranslationAiRequest[] = [];
  const deps: TranslationDeps = {
    async ai(request) {
      requests.push(request);
      return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([key, text]) => [key, fake(text)])));
    },
    hash: async (text) => sha(text),
    cacheGet: async () => null,
    cachePut: async () => undefined,
  };
  return { deps, requests };
}
const SECOND: Record<ContractKind, Partial<Record<string, Person>>> = {
  rent_agreement: { landlord: MARA, tenant: DAN }, exclusive_representation: { seller: MARA }, commission: { client: MARA },
  loan_for_use: { lender: MARA, borrower: DAN }, viewing: { client: MARA },
};
const gdprOf = (kind: ContractKind, vars: TemplateVars) => (["commission", "viewing", "exclusive_representation"].includes(kind)
  ? { template: GDPR_NOTICE_STANDARD_BODY, vars, body: renderGdprNotice(GDPR_NOTICE_STANDARD_BODY, vars) } : null);

describe("două persoane pe aceeași parte: contractul bilingv", () => {
  for (const kind of CONTRACT_KINDS) {
    it(`${kind}: niciun nume, CNP, act sau adresă în textul trimis la AI, pentru ambele persoane`, async () => {
      const parties = partiesOf(kind, SECOND[kind]);
      const { source, vars } = sourceOf(kind, parties);
      const { deps, requests } = fakeDeps();
      const text = await newContractText({ source, language: "en", gdpr: gdprOf(kind, vars) }, () => deps);
      expect(requests.length).toBeGreaterThan(0);
      const sent = requests.map((request) => request.user).join("\n");
      for (const value of [...personal(parties), ORG.legal_name, ORG.cui, ADDRESS]) expect(sent).not.toContain(value);
      // Clauzele noi se traduc ca restul textului, iar datele ambelor persoane apar neschimbate în traducere.
      expect(sent).toMatch(kind === "rent_agreement" || kind === "exclusive_representation" ? /impreuna \\"(PROPRIETAR|BENEFICIAR)\\"/ : /împreună \\"(client|comodant)\\"/);
      if (kind !== "loan_for_use" || SECOND[kind]["borrower"]) expect(sent).toMatch(/raspund solidar|răspund solidar/);
      const rows = text.translation!.body.paragraphs;
      const translated = rows.map((row) => row.translated).join("\n");
      for (const party of parties.filter((item) => item.role !== "agent")) for (const value of data(party)) expect(translated).toContain(value);
      const clause = rows.find((row) => /r[aă]spund solidar/.test(row.ro))!;
      expect(clause.translated).toContain("1443");
      expect(clause.translated).not.toBe(clause.ro);
      expect(text.body).toBe(`${renderContractBody(source)}\n\n${rows.at(-1)!.ro}`);
    });
  }
});

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

// PNG 1×1, transparent — ține locul unei semnături desenate.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const pdfParty = (party: Party, signed: boolean): ContractPdfParty => ({
  role: party.role, roleLabel: partyRoleLabels[party.role] ?? party.role, fullName: party.fullName, details: [],
  signature: signed ? { pngBase64: PNG, signedAt: "2026-01-15T10:00:00.000Z", ip: "192.0.2.10", userAgent: "test" } : null,
});
const agency = { name: ORG.name, legalName: ORG.legal_name, phone: ORG.phone, email: ORG.email };
async function save(name: string, bytes: Uint8Array) {
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}.pdf`, bytes); }
}
function expectFourSlots(layout: Awaited<ReturnType<typeof buildContractPdfWithLayout>>["layout"]) {
  expect(layout.slots).toHaveLength(4);
  // Două coloane, două rânduri, fără suprapuneri și deasupra subsolului.
  expect(new Set(layout.slots.map((slot) => slot.x)).size).toBe(2);
  expect(new Set(layout.slots.map((slot) => `${slot.page}:${slot.top}`)).size).toBe(2);
  for (const [index, slot] of layout.slots.entries()) {
    expect(slot.bottom).toBeGreaterThanOrEqual(layout.floor);
    for (const other of layout.slots.slice(index + 1)) {
      const apart = slot.page !== other.page || slot.x + slot.width <= other.x || other.x + other.width <= slot.x || slot.bottom >= other.top || other.bottom >= slot.top;
      expect(apart).toBe(true);
    }
  }
  expect(layout.signatures.page).toBe(layout.tail!.page);
}

describe("PDF cu patru semnatari", () => {
  const parties = partiesOf("rent_agreement", { landlord: MARA, tenant: DAN });
  const { source } = sourceOf("rent_agreement", parties);

  it("simplu: patru locuri de semnătură pe două coloane, fiecare cu numele și calitatea lui, la fel înainte și după semnare", async () => {
    const body = renderContractBody(source);
    const build = (signed: number) => buildContractPdfWithLayout({
      title: "", body, agency, parties: parties.map((party, index) => pdfParty(party, index < signed)), rentalAgreement: true,
    });
    const draft = await build(0);
    const partial = await build(1);
    const full = await build(4);
    await save("simplu-ciorna", draft.bytes);
    await save("simplu-partial", partial.bytes);
    await save("simplu-semnat", full.bytes);
    for (const result of [draft, partial, full]) {
      expectFourSlots(result.layout);
      expect(result.layout.slots).toEqual(draft.layout.slots);
      expect(result.layout.pageCount).toBe(draft.layout.pageCount);
    }
  });

  it("bilingv: aceleași patru locuri, cu textul pe două coloane", async () => {
    const { deps } = fakeDeps();
    const text = await newContractText({ source, language: "en" }, () => deps);
    const aligned = translationForSavedBody(text.translation!, text.body)!;
    const stored = JSON.parse(JSON.stringify({ secondLanguage: "en", translation: aligned })) as unknown;
    const translation = contractBilingual({ data: stored, body: text.body, gdprBody: null, inventoryItems: null })!;
    const result = await buildContractPdfWithLayout({
      title: "", body: text.body, agency, parties: parties.map((party, index) => pdfParty(party, index % 2 === 0)), rentalAgreement: true, translation,
    });
    await save("bilingv", result.bytes);
    expectFourSlots(result.layout);
    expect(result.layout.rows!.some((row) => row.ro.includes("\"PROPRIETAR\"") && row.translated.includes("\"PROPRIETAR\""))).toBe(true);
  });

  it("comision cu doi clienți: nota GDPR are locuri de semnătură pentru amândoi", async () => {
    const commission = partiesOf("commission", { client: MARA });
    const { source: text, vars } = sourceOf("commission", commission);
    const list = commission.map((party) => pdfParty(party, false));
    const result = await buildContractPdfWithLayout({
      title: "", body: renderContractBody(text), agency, parties: list,
      gdprNotice: { body: renderGdprNotice(GDPR_NOTICE_STANDARD_BODY, vars), signers: gdprNoticeSigners(list) },
    });
    await save("comision-gdpr", result.bytes);
    expect(result.layout.slots).toHaveLength(3);
    expect(gdprNoticeSigners(list).map((party) => party.fullName)).toEqual([ANA.fullName, MARA.fullName]);
  });
});

describe("CR2: amprenta contractului de comision", () => {
  it("față de textul dinainte s-a schimbat doar adresa imobilului, care are acum localitatea și județul", () => {
    const text = textOf("commission");
    expect(text).toContain(`situat în ${ADDRESS}, Orasul Test, Judetul Demo (referința HB-TEST-77)`);
    expect(sha(text.replace(`${ADDRESS}, Orasul Test, Judetul Demo (referința`, `${ADDRESS} (referința`))).toBe("b32254dc983de08ed22d36003c81b6361a64531b1893ebeed2ee7c2ad945a2bd");
  });
});
