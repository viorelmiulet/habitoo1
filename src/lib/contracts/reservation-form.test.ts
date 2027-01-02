// RZ2B — formularul „Contract de rezervare”: valorile implicite, câmpurile ascunse, fiecare grup de opțiuni schimbă numai
// fragmentul lui, completarea din proprietate, avertismentele, 60/61 de zile și previzualizarea. Modul pur, date inventate.
import { describe, expect, it } from "vitest";
import { ContractSummary } from "@/lib/api-schemas/mobile";
import { mobileContractChoices, mobileContractFilters, toMobileContractSummary } from "@/lib/mobile-contracts";
import { renderContractBody } from "./bilingual-create";
import { documentLabels } from "./c3-fields";
import { partyInput } from "./create-input";
import { RESERVATION_DEFAULT_DOC_TYPE, RESERVATION_DOC_TYPES, reservationBuyerDocType, withReservationDocTypes } from "./reservation";
import { newContractKinds } from "./new-contract";
import {
  RESERVATION_OPTION_VARIABLES, RESERVATION_TEMPLATE_VARIABLES, expandReservationTemplate, reservationInput, reservationPeople, reservationVars,
  type ReservationPrinted,
} from "./reservation";
import {
  RESERVATION_CHOICES, RESERVATION_DEED_DATE_MISSING, RESERVATION_DEED_DATE_PAST, changedLines, checkReservationForm, emptyReservationForm,
  fillReservationFromProperty, parseAmount, reservationDeedDateProblem, reservationFormWarnings, reservationPreviewText, reservationRateLine,
  type ReservationForm,
} from "./reservation-form";
import { RESERVATION_TEMPLATE_BODY } from "./reservation-template";
import { contractTemplateVars } from "./template-vars";
import { CONTRACT_KINDS, TEMPLATE_VARIABLES, templateVariables } from "./templates";

const TODAY = "2027-01-04";
const RATE = { day: "2027-01-04", rate: 5.3494 };
const ORG = {
  name: "Agenția Fictivă", legal_name: "AGENTIA FICTIVA SRL", cui: "99000170", trade_registry_number: "J40/9999/2020", registered_seat: "București, Str. Sediului nr. 10",
  registered_address: null, material_address: null, city: "București", county: "București", phone: "0700 000 900", email: "contact@agentie-fictiva.test",
  legal_representative: "Maria Inventată", legal_representative_title: "administrator", company_vat_payer: true,
};
const PROFILE = { full_name: "Andrei Agent", phone: "0700 000 901", email: "agent@agentie-fictiva.test" };
const AGENT = { role: "agent", fullName: "Andrei Agent", email: "agent@agentie-fictiva.test" };
const BUYER = {
  role: "client", fullName: "Ana Exemplu", email: "ana@exemplu.test", phone: "0700 000 001", address: "Str. Fictivă nr. 1", cnp: "2900101123456",
  idSeries: "ZA", idNumber: "900001", idIssuer: "SPCLEP Test", idIssuedOn: "11.03.2021", docType: "ci",
};
const FULL: ReservationForm = {
  ...emptyReservationForm("Orașul Test"), stage: "finished", address: "Str. Inventată nr. 7, Orașul Test", apartment: "12", priceEur: "100000", vat: "included",
  payment: "own", reservationEur: "1500", reservationMethod: "cash", deedDate: "2027-02-10",
};
const form = (extra: Partial<ReservationForm> = {}): ReservationForm => ({ ...FULL, ...extra });
const preview = (value: ReservationForm, more: { bank?: { iban: string | null; bankName: string | null } | null; parties?: typeof BUYER[]; rate?: typeof RATE | null } = {}) =>
  reservationPreviewText({ templateBody: RESERVATION_TEMPLATE_BODY, form: value, rate: more.rate === undefined ? RATE : more.rate, bank: more.bank ?? null, org: ORG, profile: PROFILE, parties: [AGENT, ...(more.parties ?? [BUYER])] });
/** Rândurile care diferă între două texte, din al doilea. */
const diff = (before: string, after: string) => { const lines = after.split("\n"); return changedLines(before.split("\n"), lines).map((index) => lines[index]!); };

describe("RZ2B valorile implicite și câmpurile formularului", () => {
  it("numai variantele notate implicit sunt alese dinainte, plus „Nu este cazul” la parcare", () => {
    expect(emptyReservationForm("Orașul Test")).toMatchObject({
      stage: "", vat: "", payment: "", reservationMethod: "", landBook: "no", parking: "none", landShare: "later", roadShare: "later",
      notary: "seller", buyerCommission: "none", vatRate: "21", locality: "Orașul Test", deedDate: "",
    });
  });

  it("textele opțiunilor sunt cele din machetă, în ordinea ei", () => {
    const labels = (key: keyof typeof RESERVATION_CHOICES) => [RESERVATION_CHOICES[key].label, ...RESERVATION_CHOICES[key].options.map((option) => option.label)];
    expect(labels("stage")).toEqual(["Stadiu", "În construcție", "Finalizat și recepționat"]);
    expect(labels("landBook")).toEqual(["Carte funciară", "Nu se completează", "Se completează"]);
    expect(labels("parking")).toEqual(["Parcare / boxă", "Inclusă în preț", "Neinclusă", "Nu este cazul"]);
    expect(labels("landShare")).toEqual(["Cota de teren", "Se stabilește la finalizarea lucrărilor cadastrale", "Calculată proporțional cu suprafața utilă"]);
    expect(labels("roadShare")).toEqual(["Cota din drumul de acces", "Se stabilește la finalizarea lucrărilor cadastrale", "Este deja stabilită"]);
    expect(labels("vat")).toEqual(["TVA", "Inclus în preț", "Neinclus, se adaugă", "Nu se aplică"]);
    expect(labels("payment")).toEqual(["Plata diferenței de preț", "Surse proprii", "Credit bancar"]);
    expect(labels("reservationMethod")).toEqual(["Cum se plătește", "Numerar", "Transfer bancar"]);
    expect(labels("notary")).toEqual(["Notarul este ales", "De vânzător", "De ambele părți"]);
    expect(labels("buyerCommission")).toEqual(["Comision de la cumpărător", "Nu datorează comision", "Conform contractului de intermediere"]);
  });

  it("sumele se citesc cu punct la mii sau cu virgulă la zecimale", () => {
    expect(parseAmount("100000")).toBe(100000);
    expect(parseAmount("100.000")).toBe(100000);
    expect(parseAmount("1.500,50")).toBe(1500.5);
    expect(parseAmount("1500,5")).toBe(1500.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });

  it("formularul complet dă alegerile acceptate de schema serverului; câmpurile ascunse nu pleacă", () => {
    const check = checkReservationForm(form({ landBookNumber: "rămas", parkingNumber: "7", roadShareValue: "1/2", completionDate: "2027-09-30", creditEur: "5000" }), TODAY);
    expect(check.errors).toEqual({});
    expect(check.input).toEqual(reservationInput.parse({
      stage: "finished", address: "Str. Inventată nr. 7, Orașul Test", apartment: "12", landShare: "later", roadShare: "later", priceEur: 100000, vat: "included",
      payment: "own", reservationEur: 1500, reservationMethod: "cash", deedDate: "2027-02-10", locality: "Orașul Test",
    }));
    expect(check.input?.landBookNumber).toBeUndefined();
    expect(check.input?.completionDate).toBeUndefined();
    expect(check.input?.parkingNumber).toBeUndefined();
    expect(check.input?.creditEur).toBeUndefined();
  });

  it("fiecare câmp obligatoriu lipsă are mesajul lui, pe câmpul lui", () => {
    const { input, errors } = checkReservationForm(emptyReservationForm(""), TODAY);
    expect(input).toBeNull();
    expect(errors).toEqual({
      stage: "Alege stadiul apartamentului.", address: "Completează adresa imobilului.", apartment: "Completează numărul apartamentului.",
      priceEur: "Completează prețul, în EUR.", vat: "Alege varianta de TVA.", payment: "Alege cum se plătește diferența de preț.",
      reservationEur: "Completează suma de rezervare, în EUR.", reservationMethod: "Alege cum se plătește suma de rezervare.",
      locality: "Completează localitatea încheierii.", deedDate: RESERVATION_DEED_DATE_MISSING,
    });
    expect(checkReservationForm(form({ stage: "future" }), TODAY).errors).toEqual({ completionDate: "Completează termenul de finalizare." });
    expect(checkReservationForm(form({ landBook: "yes" }), TODAY).errors).toEqual({
      landBookNumber: "Completează numărul cărții funciare.", cadastralNumber: "Completează numărul cadastral.", uat: "Completează UAT-ul.",
    });
    expect(checkReservationForm(form({ roadShare: "set" }), TODAY).errors).toEqual({
      roadShareValue: "Completează cota din drumul de acces.", roadCadastralNumber: "Completează numărul cadastral al drumului de acces.",
    });
    expect(checkReservationForm(form({ reservationEur: "200000" }), TODAY).errors).toEqual({ reservationEur: "Suma de rezervare nu poate depăși prețul." });
  });
});

describe("RZ2B data actului autentic", () => {
  it("60 de zile trec, 61 nu; lipsa și trecutul opresc și ele", () => {
    expect(reservationDeedDateProblem("2027-03-05", TODAY)).toBeNull(); // 60 de zile
    expect(reservationDeedDateProblem("2027-03-06", TODAY)).toBe("Sunt 61 zile până la această dată. Rezervarea poate dura cel mult 60 de zile.");
    expect(reservationDeedDateProblem(TODAY, TODAY)).toBeNull();
    expect(reservationDeedDateProblem("2027-01-03", TODAY)).toBe(RESERVATION_DEED_DATE_PAST);
    expect(reservationDeedDateProblem("", TODAY)).toBe(RESERVATION_DEED_DATE_MISSING);
    expect(checkReservationForm(form({ deedDate: "2027-03-06" }), TODAY).input).toBeNull();
    expect(checkReservationForm(form({ deedDate: "2027-03-05" }), TODAY).input).not.toBeNull();
  });
});

describe("RZ2B avertismentele și suma în lei", () => {
  it("rândul de sub sumă: leii, cursul BNR și data lui", () => {
    expect(reservationRateLine("1500", RATE)).toBe("8.024,10 lei, la cursul BNR 5,3494 din 04.01.2027. Cursul este preluat automat.");
    expect(reservationRateLine("", RATE)).toBeNull();
    expect(reservationRateLine("1500", null)).toBeNull();
  });

  it("peste 5% din prețul fără TVA, la locuința în construcție: avertismentul stă la sumă și nu blochează", () => {
    const value = form({ stage: "future", completionDate: "2027-09-30", reservationEur: "6000", reservationMethod: "transfer" });
    expect(reservationFormWarnings(value, RATE)).toEqual({
      amount: "Suma depășește 5% din prețul fără TVA (maximum 4.132,23 EUR). La locuințele în construcție, rezervarea ar fi nulă.", method: null,
    });
    expect(checkReservationForm(value, TODAY).input).not.toBeNull();
    expect(reservationFormWarnings(form({ reservationEur: "6000", reservationMethod: "transfer" }), RATE)).toEqual({ amount: null, method: null });
  });

  it("numerar peste plafon: avertismentul stă la metoda de plată și nu blochează", () => {
    const value = form({ reservationEur: "2000" });
    expect(reservationFormWarnings(value, RATE)).toEqual({
      amount: null, method: "Suma trece de plafon. O firmă poate încasa cel mult 10.000 lei pe zi în numerar de la o persoană fizică.",
    });
    expect(checkReservationForm(value, TODAY).input).not.toBeNull();
    expect(reservationFormWarnings(form({ reservationEur: "2000", reservationMethod: "transfer" }), RATE).method).toBeNull();
    expect(reservationFormWarnings(value, null).method).toBeNull();
    expect(reservationFormWarnings(form({ reservationEur: "1500" }), RATE).method).toBeNull();
  });
});

describe("RZ2B completarea din proprietate", () => {
  const property = { address: "Str. Nicăieri nr. 11", city: "Orașul Test", county: "Județul Test", floor: 3, floor_label: null, rooms: 2, price: 98000, currency: "EUR" };

  it("completează adresa, etajul, camerele și prețul în EUR", () => {
    const { form: next } = fillReservationFromProperty(emptyReservationForm(""), property);
    expect(next).toMatchObject({ address: "Str. Nicăieri nr. 11, Orașul Test, Județul Test", floor: "3", rooms: "2", priceEur: "98000" });
  });

  it("prețul în altă monedă nu se completează", () => {
    expect(fillReservationFromProperty(emptyReservationForm(""), { ...property, currency: "RON" }).form.priceEur).toBe("");
  });

  it("nu suprascrie ce a scris agentul, dar înlocuiește ce a pus proprietatea aleasă înainte", () => {
    const typed = { ...emptyReservationForm(""), address: "Adresa scrisă de agent", priceEur: "91000" };
    const first = fillReservationFromProperty(typed, property);
    expect(first.form).toMatchObject({ address: "Adresa scrisă de agent", priceEur: "91000", floor: "3", rooms: "2" });
    const other = fillReservationFromProperty(first.form, { ...property, floor: null, floor_label: "Parter", rooms: 4 }, first.fill);
    expect(other.form).toMatchObject({ address: "Adresa scrisă de agent", priceEur: "91000", floor: "Parter", rooms: "4" });
    const edited = fillReservationFromProperty({ ...other.form, rooms: "5" }, property, other.fill);
    expect(edited.form).toMatchObject({ rooms: "5", floor: "3" });
  });
});

describe("RZ2B previzualizarea", () => {
  it("este textul pe care îl creează serverul pentru aceleași date (aceleași funcții, aceleași valori)", () => {
    const value = form({ stage: "future", completionDate: "2027-09-30", staircase: "B", floor: "3", rooms: "2", landBook: "yes", landBookNumber: "123456", cadastralNumber: "654321", uat: "Orașul Test",
      parking: "included", parkingNumber: "14", landShare: "proportional", roadShare: "set", roadShareValue: "1/24", roadCadastralNumber: "777", vat: "excluded", payment: "credit", creditEur: "70000",
      reservationMethod: "transfer", notary: "both", buyerCommission: "brokerage" });
    const bank = { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" };
    const input = checkReservationForm(value, TODAY).input!;
    const printed: ReservationPrinted = { ron: 8024.1, rate: 5.3494, rateDay: "2027-01-04", iban: bank.iban, bankName: bank.bankName };
    const parties = [AGENT, BUYER];
    // Ce face serverul la creare: opțiunile în șablon, apoi variabilele comune și cele ale rezervării.
    const server = renderContractBody({
      type: "template", body: expandReservationTemplate(RESERVATION_TEMPLATE_BODY, input, reservationPeople(ORG, parties), { iban: true, bank: true }),
      vars: {
        ...contractTemplateVars({ kind: "reservation", org: ORG, profile: PROFILE, property: null, client: BUYER, parties, price: 100000, currency: "EUR", commission: null, viewingProperties: [], propertyPlace: true }),
        ...reservationVars(input, printed, { representativeTitle: "administrator" }),
      },
    }).replace("{{contract.serie_numar_scurt}}", "__________");
    expect(preview(value, { bank })).toBe(server);
    expect(server).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată");
    expect(server).not.toContain("{{");
  });

  it("câmpurile goale și opțiunile nealese apar ca linie, fără „NaN” și fără variabile rămase", () => {
    const text = preview(emptyReservationForm(""), { parties: [{ ...BUYER, fullName: "", cnp: "", idSeries: "", idNumber: "", address: "", idIssuer: "", idIssuedOn: "", email: "", phone: "" }], rate: null });
    expect(text).toContain("NR. __________ / DATA:");
    expect(text).toContain("b) __________, domiciliat(ă) în __________");
    expect(text).toContain("prețul final al apartamentului este de __________ EURO__________, echivalent în lei");
    expect(text).toContain("achită suma de __________ EUR, echivalentul a __________ lei la cursul BNR de __________ lei/EUR din __________, __________, denumită");
    expect(text).toContain("\n- __________\n");
    expect(text).toContain("valabil până la data de __________,");
    expect(text).not.toMatch(/NaN|undefined|null|\{\{/);
  });

  it("datele actului din fișa clientului rămân mascate", () => {
    const text = preview(FULL, { parties: [{ ...BUYER, cnp: "2•••••••••456", idSeries: "••", idNumber: "•••001" }] });
    expect(text).toContain("seria •• nr. •••001");
    expect(text).toContain("având CNP 2•••••••••456");
  });

  it("la Numerar contul bancar nu apare, chiar dacă agenția îl are", () => {
    const text = preview(FULL, { bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    expect(text).toContain("în numerar, în limita plafonului legal");
    expect(text).not.toContain("RO49");
  });

  // Fiecare grup schimbă numai rândurile lui: cuvintele care trebuie să apară în rândurile schimbate și câte sunt.
  const GROUPS: { name: string; from: Partial<ReservationForm>; to: Partial<ReservationForm>; lines: string[] }[] = [
    { name: "Stadiu", from: {}, to: { stage: "future", completionDate: "2027-09-30" }, lines: ["- locuință viitoare (în construcție), cu termen de finalizare 30.09.2027.", "Art. 8 "] },
    { name: "Carte funciară", from: {}, to: { landBook: "yes", landBookNumber: "123456", cadastralNumber: "654321", uat: "Orașul Test" }, lines: ["- carte funciară nr. 123456, nr. cadastral 654321, UAT Orașul Test;"] },
    { name: "Parcare / boxă", from: {}, to: { parking: "included", parkingNumber: "14" }, lines: ["- loc de parcare/boxă nr. 14, inclus în preț;"] },
    { name: "Parcare neinclusă", from: { parking: "included" }, to: { parking: "excluded" }, lines: ["- loc de parcare/boxă, neinclus în preț;"] },
    { name: "Cota de teren", from: {}, to: { landShare: "proportional" }, lines: ["Art. 2 "] },
    { name: "Cota din drumul de acces", from: {}, to: { roadShare: "set", roadShareValue: "1/24", roadCadastralNumber: "777" }, lines: ["Art. 2 "] },
    { name: "TVA neinclus", from: {}, to: { vat: "excluded" }, lines: ["Art. 4 "] },
    { name: "TVA nu se aplică", from: {}, to: { vat: "none" }, lines: ["Art. 4 "] },
    { name: "Plata diferenței", from: {}, to: { payment: "credit" }, lines: ["Art. 4 ", "d) În cazul în care nu poate fi obținută finanțarea", "e) "] },
    { name: "Cum se plătește", from: {}, to: { reservationMethod: "transfer" }, lines: ["Art. 5 "] },
    { name: "Notarul", from: {}, to: { notary: "both" }, lines: ["Art. 8 "] },
    { name: "Comision de la cumpărător", from: {}, to: { buyerCommission: "brokerage" }, lines: ["Comisionul datorat de cumpărător este cel prevăzut în contractul de intermediere încheiat separat."] },
  ];
  for (const group of GROUPS) {
    it(`grupul „${group.name}” schimbă exact fragmentul lui`, () => {
      const changed = diff(preview(form(group.from)), preview(form({ ...group.from, ...group.to })));
      expect(changed).toHaveLength(group.lines.length);
      group.lines.forEach((start, index) => expect(changed[index]).toContain(start));
    });
  }

  it("rândurile schimbate se găsesc și când un rând apare sau dispare", () => {
    expect(changedLines(["a", "b", "c"], ["a", "x", "b", "c"])).toEqual([1]);
    expect(changedLines(["a", "b", "c"], ["a", "c"])).toEqual([]);
    expect(changedLines(["a", "b"], ["a", "B"])).toEqual([1]);
    expect(changedLines(["a"], ["a", ""])).toEqual([]);
  });
});

describe("RZ2B editorul de șabloane și aplicația de telefon", () => {
  it("toate variabilele șablonului Habitoo sunt explicate în editor", () => {
    const known = new Set([...TEMPLATE_VARIABLES, ...RESERVATION_TEMPLATE_VARIABLES].flatMap((group) => group.items.map((item) => item.key)));
    expect(templateVariables(RESERVATION_TEMPLATE_BODY).filter((key) => !known.has(key))).toEqual([]);
    const explained = new Set(RESERVATION_TEMPLATE_VARIABLES[0]!.items.map((item) => item.key));
    expect(RESERVATION_OPTION_VARIABLES.filter((key) => !explained.has(key))).toEqual([]);
  });

  it("telefonul nu primește tipul în lista de creare și nici în filtre, dar un contract de rezervare trece prin contractul lui de date", () => {
    expect(CONTRACT_KINDS).not.toContain("reservation");
    expect(newContractKinds().map((kind) => kind.kind)).not.toContain("reservation");
    expect(mobileContractChoices().kinds.map((kind) => kind.value)).not.toContain("reservation");
    expect(mobileContractFilters({ kind: "reservation" })).toEqual({});
    const summary = toMobileContractSummary({
      id: "00000000-0000-4000-8000-000000000901", title: "Contract de rezervare — Str. Inventată nr. 7, ap. 12", kind: "reservation", status: "draft", number: "CT-2027-0001",
      docSeries: "RZ", docNumber: 1, clientName: "Ana Exemplu", propertyTitle: null, createdAt: "2027-01-04T10:00:00.000Z", signedAt: null, partiesTotal: 2, partiesSigned: 0,
    } as never);
    expect(summary).toMatchObject({ kind: "reservation", kindLabel: "Contract de rezervare", statusLabel: "Ciornă" });
    expect(ContractSummary.safeParse(summary).success).toBe(true);
  });
});

describe("RZ2C tipul actului la cumpărător", () => {
  const LINE = (text: string) => text.split("\n").find((line) => line.startsWith("b) "))!;
  const manual = (docType?: string) => ({ ...BUYER, ...(docType ? { docType } : { docType: undefined as unknown as string }) });

  it("variantele sunt exact cele acceptate de server, iar implicit este cartea de identitate", () => {
    expect([...RESERVATION_DOC_TYPES]).toEqual(partyInput.shape.docType.unwrap().options);
    expect(Object.keys(documentLabels)).toEqual([...RESERVATION_DOC_TYPES]);
    expect(RESERVATION_DEFAULT_DOC_TYPE).toBe("ci");
  });

  it("alegerea agentului câștigă; apoi actul scanat, apoi cel de pe fișa clientului, apoi cartea de identitate", () => {
    expect(reservationBuyerDocType(undefined, undefined, undefined)).toBe("ci");
    expect(reservationBuyerDocType(undefined, undefined, "pasaport")).toBe("pasaport");
    expect(reservationBuyerDocType(undefined, "cei", "pasaport")).toBe("cei");
    expect(reservationBuyerDocType("permis_sedere", "cei", "pasaport")).toBe("permis_sedere");
    expect(reservationBuyerDocType("necunoscut", null, "")).toBe("ci");
  });

  it("fără tip de act, cumpărătorul primește cartea de identitate; agentul și un tip existent rămân neatinși", () => {
    const agent = { role: "agent", fullName: "Andrei Agent" };
    const second = { role: "client", fullName: "Ion Fictiv", docType: "pasaport" };
    const out = withReservationDocTypes([agent, { role: "client", fullName: "Ana Exemplu" }, second, { role: "client", fullName: "Dan Imaginar", docType: null }]);
    expect(out[0]).toBe(agent);
    expect(out[2]).toBe(second);
    expect(out.map((party) => (party as { docType?: string | null }).docType)).toEqual([undefined, "ci", "pasaport", "ci"]);
  });

  it("previzualizarea tipărește tipul ales cu denumirile existente, la ambii cumpărători; fără tip, „CI”, niciodată linie", () => {
    expect(LINE(preview(form(), { parties: [manual()] }))).toContain("identificat(ă) cu CI seria ZA nr. 900001,");
    for (const [type, label] of Object.entries(documentLabels))
      expect(LINE(preview(form(), { parties: [manual(type)] }))).toContain(`identificat(ă) cu ${label} seria ZA nr. 900001,`);
    const two = preview(form(), { parties: [manual("cei"), { ...BUYER, fullName: "Ion Fictiv", cnp: "1900101123457", docType: "permis_sedere" }] });
    expect(two).toContain("Ana Exemplu, domiciliat(ă) în Str. Fictivă nr. 1, identificat(ă) cu carte electronică de identitate seria ZA nr. 900001,");
    expect(two).toContain("Ion Fictiv, domiciliat(ă) în Str. Fictivă nr. 1, identificat(ă) cu permis de ședere seria ZA nr. 900001,");
    expect(two).not.toMatch(/identificat\(ă\) cu _+/);
  });

  it("act fără serie (pașaport): rândul rămâne cel din șablon, cu seria ca linie", () => {
    expect(LINE(preview(form(), { parties: [{ ...manual("pasaport"), idSeries: "", idNumber: "058812345" }] })))
      .toContain("identificat(ă) cu pașaport seria __________ nr. 058812345, eliberat(ă) de SPCLEP Test");
  });
});
