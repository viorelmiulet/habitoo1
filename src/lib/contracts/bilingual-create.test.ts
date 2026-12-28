// BI4: crearea, corectarea și verificarea contractelor bilingve. Date fictive, AI simulat.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contractBilingual, translatedSubtitle } from "./bilingual";
import { newContractText, renderContractBody, translationForSavedBody, type ContractBodySource } from "./bilingual-create";
import { GDPR_NOTICE_STANDARD_BODY, renderGdprNotice } from "./gdpr-notice";
import { buildContractPdfWithLayout, type ContractPdfParty } from "./pdf.server";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { contractTemplateVars } from "./template-vars";
import { CONTRACT_KINDS, DEFAULT_INVENTORY_ITEMS, type ContractKind, type InventoryItem, type TemplateVars } from "./templates";
import {
  ContractTranslationError, prevalenceClause, type ContractTranslation, type TranslationAiRequest, type TranslationDeps,
} from "./translation";
import {
  TRANSLATION_NOT_VERIFIED, applyTranslationCorrections, contractDataAfter, languageLabel, retranslateBody,
  retranslateInventory, signatureSendRefusal, translationReview, withPrevalenceClause,
} from "./translation-edit";

const ANA = { fullName: "Ana Exemplu", cnp: "9000000000001", idSeries: "ZX", idNumber: "900001", idIssuer: "SPCLEP Orasul Test", idIssuedOn: "17.03.2021", address: "Str. Fictiva nr. 7, Orasul Test", phone: "0700 000 001", email: "ana@exemplu.test", citizenship: "română", docType: "ci" };
const ION = { ...ANA, fullName: "Ion Fictiv", cnp: "9000000000002", idSeries: "ZY", idNumber: "900002", address: "Aleea Inventata nr. 9, Satul Demo", phone: "0700 000 002", email: "ion@exemplu.test" };
const ORG = {
  name: "Agentia Demo", legal_name: "Agentia Demo Imobiliare SRL", cui: "RO99000001", trade_registry_number: "J00/999/2020",
  material_address: "Bd. Inventat nr. 3, Orasul Test", phone: "0700 000 009", email: "contact@agentiademo.test",
  legal_representative: "Maria Inventata", legal_representative_title: "administrator",
};
const ADDRESS = "Str. Nicaieri nr. 11";
const PERSONAL = [
  ANA.fullName, "Exemplu", ANA.cnp, ANA.idNumber, ANA.address, ANA.phone, ANA.email, ION.fullName, "Fictiv", ION.cnp, ION.idNumber,
  ION.address, ION.phone, ION.email, ORG.legal_name, ORG.cui, ORG.trade_registry_number, ORG.material_address, "Inventata", ADDRESS,
];
const KNOWN = {
  values: [ANA.cnp, ANA.idSeries, ANA.idNumber, ANA.address, ANA.phone, ANA.email, ION.cnp, ION.idSeries, ION.idNumber, ION.address, ION.phone, ION.email, ADDRESS],
  names: [ANA.fullName, ION.fullName, ORG.legal_name, ORG.legal_representative],
};

const kept = (token: string) => {
  const letters = token.replace(/[^\p{L}]/gu, "");
  return /\[\[|\d|\||_/.test(token) || /^[IVXLC]+$/.test(letters) || /(?<![\p{L}\p{N}])[a-z]\)/u.test(token) || letters === "";
};
/** „Traducător” simulat: păstrează marcajele, numerele și literele de punct. */
const fake = (text: string) => text.split(/(\s+)/).map((token, index) => (index % 2 === 1 || kept(token) ? token : `${token}~`)).join("");

function fakeDeps(options: { fail?: boolean; delayMs?: number; timeLimitMs?: number } = {}) {
  const requests: TranslationAiRequest[] = [];
  let running = 0;
  const state = { requests, maxRunning: 0 };
  const deps: TranslationDeps = {
    ...(options.timeLimitMs ? { timeLimitMs: options.timeLimitMs } : {}),
    async ai(request) {
      requests.push(request);
      running += 1;
      state.maxRunning = Math.max(state.maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 1));
      running -= 1;
      if (options.fail) throw new ContractTranslationError("unavailable", "Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou.");
      return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(request.user) as Record<string, string>).map(([key, text]) => [key, fake(text)])));
    },
    hash: async (text) => createHash("sha256").update(text).digest("hex"),
    cacheGet: async () => null,
    cachePut: async () => undefined,
  };
  return { deps, state };
}

/** Ce face baza de date la salvare: pune numărul tipărit în text. */
const numbered = (text: string) => text
  .replaceAll("{{contract.serie_numar}}", "seria CM nr. 150").replaceAll("{{contract.serie}}", "CM")
  .replaceAll("{{contract.numar}}", "150").replaceAll("{{contract.numar_intern}}", "");

type Case = { source: ContractBodySource; gdpr: { template: string; vars: TemplateVars; body: string } | null; inventory: InventoryItem[] | null; parties: ContractPdfParty[] };
const pdfParty = (role: string, roleLabel: string, fullName: string): ContractPdfParty => ({ role, roleLabel, fullName, details: [], signature: null });

function contractCase(kind: ContractKind): Case {
  if (kind === "rent_agreement") {
    return {
      source: { type: "rental", values: {
        signingDate: "15.01.2026", landlord: { ...ANA, role: "landlord" }, tenant: { ...ION, role: "tenant" }, rooms: 2,
        propertyAddress: ADDRESS, destination: "locuinta", durationMonths: 12, startDate: "01.02.2026", rent: 4321, currency: "EUR", deposit: 4321,
      } as never },
      gdpr: null,
      inventory: [
        ...DEFAULT_INVENTORY_ITEMS.slice(0, 3).map((item) => ({ ...item, condition: "Nou" as const })),
        { name: "Lampadar din sufragerie", quantity: 2, condition: "Uzata", notes: "usor zgariat pe picior" },
      ],
      parties: [pdfParty("landlord", "Proprietar", ANA.fullName), pdfParty("tenant", "Chiriaș", ION.fullName)],
    };
  }
  const client = { ...ANA, role: kind === "exclusive_representation" ? "seller" : kind === "loan_for_use" ? "lender" : "client" };
  const parties = kind === "loan_for_use" ? [client, { ...ION, role: "borrower" }] : [client];
  const vars = contractTemplateVars({
    kind, org: ORG, profile: { full_name: ION.fullName, phone: ION.phone, email: ION.email },
    property: { title: "Apartament de proba", reference: "HB-TEST-77", address: ADDRESS, city: "Orasul Test", county: "Judetul Demo", surface: 54, rooms: 2, price: 98765, property_type: "apartment" },
    client, parties, price: 98765, currency: "EUR", commission: "2% din pretul tranzactiei", durationMonths: 6,
    fields: {
      locality: "Orasul Test", copies: 2, clientCapacity: "vânzător", transactionType: "vânzare", commissionPaymentMoment: "semnarea antecontractului",
      protectionMonths: 12, usePurpose: "sediu social", durationText: "pe o perioada de 2 ani", startDate: "01.02.2026", viewingDate: "20.01.2026",
    },
    viewingProperties: kind === "viewing" ? [
      { reference: "HB-TEST-77", address: ADDRESS, price: 98765, currency: "EUR" },
      { reference: "HB-TEST-78", address: "Aleea Plasmuita nr. 2", price: 87000, currency: "EUR" },
    ] : [],
  });
  const source: ContractBodySource = kind === "exclusive_representation"
    ? { type: "exclusive", values: {
        contractNumber: "{{contract.numar}}", signingDate: "15.01.2026",
        agencyLegalName: ORG.legal_name, agencyAddress: ORG.material_address, tradeRegistryNumber: ORG.trade_registry_number, agencyCui: ORG.cui,
        legalRepresentative: ORG.legal_representative, legalRepresentativeTitle: ORG.legal_representative_title, beneficiary: client,
        locality: "Orasul Test", street: "Nicaieri", streetNumber: "11", county: "Judetul Demo", rooms: 2, layout: "decomandat", floor: 3,
        comfort: "1", bathrooms: 1, balconies: 1, usableSurface: 54, price: 98765, currency: "EUR", negotiable: "DA", commission: 2, durationMonths: 6,
      } as never }
    : { type: "template", body: STANDARD_CONTRACT_TEMPLATES.find((item) => item.kind === kind)!.body, vars };
  return {
    source,
    gdpr: kind === "loan_for_use" ? null : { template: GDPR_NOTICE_STANDARD_BODY, vars, body: renderGdprNotice(GDPR_NOTICE_STANDARD_BODY, vars) },
    inventory: null,
    parties: kind === "loan_for_use"
      ? [pdfParty("lender", "Comodant", ANA.fullName), pdfParty("borrower", "Comodatar", ION.fullName)]
      : [pdfParty("agent", "Agent", ION.fullName), pdfParty(client.role, "Client", ANA.fullName)],
  };
}

/** Creează contractul bilingv ca `createContract`: traducere, salvare (numărul pus de bază), aliniere. */
async function created(kind: ContractKind, deps = fakeDeps().deps) {
  const item = contractCase(kind);
  const text = await newContractText({ source: item.source, language: "en", gdpr: item.gdpr, inventory: item.inventory }, () => deps);
  const body = numbered(text.body);
  const aligned = translationForSavedBody(text.translation!, body);
  expect(aligned).not.toBeNull();
  // Așa ajunge în coloana jsonb.
  const data = JSON.parse(JSON.stringify({ secondLanguage: "en", translation: aligned })) as { secondLanguage: string; translation: ContractTranslation };
  return { item, body, data };
}
async function pdf(item: Case, body: string, data: unknown) {
  const translation = contractBilingual({ data, body, gdprBody: item.gdpr?.body ?? null, inventoryItems: item.inventory });
  expect(translation).not.toBeNull();
  const result = await buildContractPdfWithLayout({
    title: "Contract", body, agency: { name: ORG.name, legalName: ORG.legal_name, phone: ORG.phone, email: ORG.email },
    parties: item.parties, translation,
    gdprNotice: item.gdpr ? { body: item.gdpr.body, signers: item.parties.filter((party) => party.role !== "agent") } : null,
    ...(item.inventory ? { rentalAgreement: true, inventory: { propertyAddress: ADDRESS, handoverDate: "01.02.2026", items: item.inventory } } : {}),
  });
  expect(result.bytes.byteLength).toBeGreaterThan(1000);
  return result.layout;
}

describe("BI4 — crearea contractului bilingv", () => {
  for (const kind of CONTRACT_KINDS) {
    it(`${kind}: text, anexe și PDF generat fără eroare`, async () => {
      const { deps, state } = fakeDeps();
      const { item, body, data } = await created(kind, deps);
      // Coloana `body`: textul românesc de acum, plus clauza de prevalență.
      expect(body).toBe(`${numbered(renderContractBody(item.source))}\n\n${prevalenceClause("en")}`);
      expect(body).not.toContain("{{contract.");
      const rows = data.translation.body.paragraphs;
      expect(rows.map((row) => row.ro).join("\n")).toBe(body);
      for (const row of rows) {
        expect(row.translated).not.toContain("{{contract.");
        if (/\p{L}/u.test(row.ro)) expect(row.translated.trim()).not.toBe("");
      }
      if (kind === "commission" || kind === "viewing") {
        const printed = rows.find((row) => row.ro.includes("seria CM nr. 150"));
        expect(printed?.translated).toContain("CM");
        expect(printed?.translated).toContain("150");
      }
      if (kind === "exclusive_representation") {
        // Numărul acestui contract stă în subtitlul documentului, nu în text.
        const subtitle = translatedSubtitle(data.translation.labels, { kind, printedNumber: "seria CM nr. 150", signingDate: "15.01.2026" });
        expect(subtitle).toContain("CM");
        expect(subtitle).toContain("150");
        expect(subtitle).not.toBe("seria CM nr. 150 / 15.01.2026");
      }
      expect(Boolean(data.translation.gdprNotice)).toBe(item.gdpr !== null);
      expect(data.translation.inventory?.items.length ?? 0).toBe(item.inventory?.length ?? 0);
      // Nicio valoare personală în cererile către AI.
      for (const request of state.requests) for (const value of PERSONAL) expect(request.user).not.toContain(value);
      const layout = await pdf(item, body, data);
      expect(layout.rows?.length).toBeGreaterThan(5);
    });
  }

  it("fără a doua limbă: același text ca acum, fără apel AI", async () => {
    for (const kind of CONTRACT_KINDS) {
      const item = contractCase(kind);
      const text = await newContractText({ source: item.source, gdpr: item.gdpr, inventory: item.inventory }, () => {
        throw new Error("AI-ul nu trebuie atins pentru un contract doar în română");
      });
      expect(text).toEqual({ body: renderContractBody(item.source), translation: null });
      expect(text.body).not.toContain("Prezentul contract a fost întocmit în limba română și în limba");
      expect(contractBilingual({ data: {}, body: text.body, gdprBody: null, inventoryItems: null })).toBeNull();
    }
  });

  it("traducere eșuată: nu rezultă niciun text de salvat, iar mesajul spune de ce", async () => {
    const item = contractCase("commission");
    const failing = fakeDeps({ fail: true });
    await expect(newContractText({ source: item.source, language: "en", gdpr: item.gdpr }, () => failing.deps))
      .rejects.toThrow("Serviciul de traducere nu este disponibil acum.");
    const wrong: TranslationDeps = { ...fakeDeps().deps, ai: async (request) => request.user.replace(/\d/g, "7") };
    const refused = await newContractText({ source: item.source, language: "en", gdpr: item.gdpr }, () => wrong).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ContractTranslationError);
    expect((refused as Error).message).toContain("nu a trecut verificarea");
    for (const value of PERSONAL) expect((refused as Error).message).not.toContain(value);
  });

  it("părțile se cer în paralel și au o limită de timp clară", async () => {
    const item = contractCase("commission");
    const parallel = fakeDeps({ delayMs: 20 });
    await newContractText({ source: item.source, language: "en", gdpr: item.gdpr }, () => parallel.deps);
    expect(parallel.state.maxRunning).toBeGreaterThanOrEqual(3);
    const slow = fakeDeps({ delayMs: 400, timeLimitMs: 50 });
    await expect(newContractText({ source: item.source, language: "en", gdpr: item.gdpr }, () => slow.deps))
      .rejects.toThrow(/a durat mai mult de .* și a fost oprită/);
  });
});

describe("BI4 — schimbarea textului românesc", () => {
  it("se retraduce doar paragraful schimbat, corecturile rămân, bifa se anulează, PDF-ul merge", async () => {
    const { item, body, data } = await created("rent_agreement");
    const lines = body.split("\n");
    const kept = lines.findIndex((line) => /\p{L}/u.test(line) && line.length > 60);
    const target = lines.findIndex((line, index) => index > kept + 3 && /\p{L}/u.test(line) && line.length > 60);
    // O corectură a agentului la alt paragraf.
    const corrected = applyTranslationCorrections(data.translation, [
      { section: "body", index: kept, translated: `${data.translation.body.paragraphs[kept]!.translated} (corectat)` },
    ]);
    expect(corrected.issues).toEqual([]);
    const edited = [...lines];
    edited[target] = `${lines[target]} Chiriasul ${ION.fullName}, CNP ${ION.cnp}, raspunde si pentru 3 chei predate.`;
    const { deps, state } = fakeDeps();
    const result = await retranslateBody({ translation: corrected.translation, body: edited.join("\n"), known: KNOWN }, deps);
    // Un singur apel, cu un singur paragraf, fără date personale.
    expect(state.requests).toHaveLength(1);
    const sent = JSON.parse(state.requests[0]!.user) as Record<string, string>;
    expect(Object.keys(sent)).toEqual(["1"]);
    for (const value of PERSONAL) expect(state.requests[0]!.user).not.toContain(value);
    expect(sent["1"]).toContain("[[V");
    expect(result.retranslated).toBe(1);
    expect(result.changed).toBe(true);
    const rows = result.translation.body.paragraphs;
    expect(rows[target]!.ro).toBe(edited[target]);
    expect(rows[target]!.translated).toContain(ION.fullName);
    expect(rows[target]!.translated).toContain(ION.cnp);
    expect(rows[target]!.values).toEqual(expect.arrayContaining([ION.cnp]));
    expect(rows[kept]!.translated).toMatch(/\(corectat\)$/);
    rows.forEach((row, index) => { if (index !== target) expect(row).toEqual(corrected.translation.body.paragraphs[index]); });
    // Bifa se anulează, deci trimiterea la semnat este refuzată până la o nouă verificare.
    const review = { verifiedBy: "agent-1", verifiedByName: "Agent Fictiv", verifiedAt: "2026-12-28T08:00:00.000Z" };
    const next = contractDataAfter({ ...data, translationReview: review }, result.translation, result.changed);
    expect(translationReview(next)).toBeNull();
    expect(signatureSendRefusal(next)).toBe(TRANSLATION_NOT_VERIFIED);
    await pdf(item, result.body, JSON.parse(JSON.stringify(next)));
  });

  it("text neschimbat: niciun apel AI și bifa rămâne; clauza de prevalență ștearsă se pune la loc", async () => {
    const { body, data } = await created("loan_for_use");
    const { deps, state } = fakeDeps();
    const same = await retranslateBody({ translation: data.translation, body, known: KNOWN }, deps);
    expect(state.requests).toHaveLength(0);
    expect(same.changed).toBe(false);
    const review = { verifiedBy: "agent-1", verifiedByName: "Agent Fictiv", verifiedAt: "2026-12-28T08:00:00.000Z" };
    expect(translationReview(contractDataAfter({ ...data, translationReview: review }, same.translation, same.changed))).toEqual(review);
    const cut = body.slice(0, body.lastIndexOf(prevalenceClause("en"))).trimEnd();
    expect(withPrevalenceClause(cut, "en")).toBe(body);
    const restored = await retranslateBody({ translation: data.translation, body: cut, known: KNOWN }, deps);
    expect(restored.body).toBe(body);
    expect(state.requests).toHaveLength(0);
  });

  it("inventar schimbat: se traduce doar obiectul nou, corectura veche rămâne", async () => {
    const { item, body, data } = await created("rent_agreement");
    const corrected = applyTranslationCorrections(data.translation, [{ section: "inventory", index: 3, field: "name", translated: "Floor lamp" }]);
    expect(corrected.issues).toEqual([]);
    const items: InventoryItem[] = [...item.inventory!, { name: `Birou folosit de ${ION.fullName}`, quantity: 1, condition: "Nou", notes: "" }];
    const { deps, state } = fakeDeps();
    const result = await retranslateInventory({ translation: corrected.translation, items, known: KNOWN }, deps);
    expect(state.requests).toHaveLength(1);
    expect(Object.keys(JSON.parse(state.requests[0]!.user) as object)).toEqual(["1"]);
    expect(state.requests[0]!.user).not.toContain("Fictiv");
    const translated = result.translation.inventory!.items;
    expect(translated).toHaveLength(5);
    expect(translated[3]!.name).toBe("Floor lamp");
    expect(translated[4]!.name).toContain(ION.fullName);
    expect(translated[4]!.condition).toBe(translated[0]!.condition);
    await pdf({ ...item, inventory: items }, body, JSON.parse(JSON.stringify(contractDataAfter(data, result.translation, true))));
  });
});

describe("BI4 — corecturile agentului", () => {
  it("număr schimbat, valoare ștearsă sau traducere goală: refuzate, cu mesaj; nimic nu se schimbă", async () => {
    const { data } = await created("rent_agreement");
    const rows = data.translation.body.paragraphs;
    const withNumber = rows.findIndex((row) => /\d/.test(row.ro.replace(ANA.cnp, "")) && /\p{L}/u.test(row.ro) && !(row.values ?? []).length);
    const withValue = rows.findIndex((row) => (row.values ?? []).includes(ANA.fullName));
    expect(withNumber).toBeGreaterThanOrEqual(0);
    expect(withValue).toBeGreaterThanOrEqual(0);
    const digit = /\d/.exec(rows[withNumber]!.translated)![0];
    const result = applyTranslationCorrections(data.translation, [
      { section: "body", index: withNumber, translated: rows[withNumber]!.translated.replace(digit, digit === "9" ? "8" : "9") },
      { section: "body", index: withValue, translated: rows[withValue]!.translated.replace(ANA.fullName, "the landlord") },
      { section: "body", index: withValue + 1 < rows.length && /\p{L}/u.test(rows[withValue + 1]!.ro) ? withValue + 1 : 0, translated: "   " },
    ]);
    expect(result.changed).toBe(0);
    expect(result.translation).toBe(data.translation);
    expect(result.issues.map((issue) => issue.deviation)).toEqual(["numbers", "values", "empty"]);
    expect(result.issues[0]!.message).toBe(`Paragraful ${withNumber + 1}: un număr diferă față de textul românesc.`);
    expect(result.issues[1]!.message).toContain("un nume, un act, o adresă sau altă valoare din contract lipsește sau a fost schimbată");
    for (const issue of result.issues) for (const value of PERSONAL) expect(issue.message).not.toContain(value);
  });

  it("o corectură de formulare este primită și anulează bifa", async () => {
    const { data } = await created("commission");
    const index = data.translation.body.paragraphs.findIndex((row) => /\p{L}/u.test(row.ro) && row.ro.length > 80);
    const before = data.translation.body.paragraphs[index]!.translated;
    const result = applyTranslationCorrections(data.translation, [
      { section: "body", index, translated: `${before} (reformulat)` },
      { section: "gdprNotice", index: 0, translated: "INFORMATION NOTICE ON THE PROCESSING OF PERSONAL DATA" },
    ]);
    expect(result.issues).toEqual([]);
    expect(result.changed).toBe(2);
    expect(result.translation.body.paragraphs[index]!.translated).toBe(`${before} (reformulat)`);
    expect(result.translation.gdprNotice!.paragraphs[0]!.translated).toBe("INFORMATION NOTICE ON THE PROCESSING OF PERSONAL DATA");
    const review = { verifiedBy: "agent-1", verifiedByName: "Agent Fictiv", verifiedAt: "2026-12-28T08:00:00.000Z" };
    expect(signatureSendRefusal(contractDataAfter({ ...data, translationReview: review }, result.translation, true))).toBe(TRANSLATION_NOT_VERIFIED);
  });
});

describe("BI4 — trimiterea la semnat", () => {
  it("fără bifă este refuzată; cu bifă este permisă; contractele doar în română nu au bifă", async () => {
    const { data } = await created("viewing");
    expect(signatureSendRefusal(data)).toBe(TRANSLATION_NOT_VERIFIED);
    expect(signatureSendRefusal({ secondLanguage: "en" })).toBe(TRANSLATION_NOT_VERIFIED);
    const review = { verifiedBy: "agent-1", verifiedByName: "Agent Fictiv", verifiedAt: "2026-12-28T08:00:00.000Z" };
    expect(signatureSendRefusal({ ...data, translationReview: review })).toBeNull();
    expect(signatureSendRefusal({ fields: {}, inventory: { included: false } })).toBeNull();
    expect(signatureSendRefusal(null)).toBeNull();
    expect(languageLabel("en")).toBe("Română + engleză");
    expect(languageLabel(null)).toBeNull();
  });
});
