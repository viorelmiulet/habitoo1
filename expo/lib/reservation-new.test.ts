// RZ3 — starea formularului „Contract de rezervare” din aplicație. Persoane și acte inventate; nicio regulă a
// contractului nu este aici: formularul și răspunsurile vin din datele demonstrative luate din funcțiile serverului.
import { expect, mock, test } from "bun:test";

import { addSecond, applyScan, confirmScan, dropSecond, fieldBadge, hasSecond, type IdentityScan, partyOf, setPartyField } from "./contract-new";
import {
  BUYER, BUYER2, chooseDocType, dateMask, dateShown, dateTyped, docTypeShown, fieldNotices, fieldProblem, fieldShown, forgetDocType, reservationDraft, type ReservationFieldInfo,
  type ReservationNew, reservationRequest, reservationReview, reservationStepLabel, reservationStepTitles, secondBuyerAllowed, setValue, startReservation, stepOfField, valueOf, withoutProperty, withProperty,
} from "./reservation-new";
import { sampleReservationCheck, sampleReservationForm } from "./sample-reservation";

// Datele demonstrative ale aplicației încarcă o imagine; aici nu este nevoie de ea.
mock.module("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
const { sampleContractForm } = await import("./sample-data");

const info = sampleReservationForm();
const form = sampleContractForm({});
const fields = info.steps.flatMap((step) => step.sections.flatMap((section) => section.fields));
const field = (name: string): ReservationFieldInfo => fields.find((item) => item.field === name)!;
const start = () => startReservation(info, form);
const set = (state: ReservationNew, name: string, value: string) => setValue(state, field(name), value);
const person = (state: ReservationNew, next: (people: ReservationNew["people"]) => ReservationNew["people"]): ReservationNew => ({ ...state, people: next(state.people) });
const SCAN: IdentityScan = {
  read: true, message: null, docType: "cei", addressSource: "certificat", verified: ["cnp"], warnings: [],
  values: { fullName: "Exemplu Dan", cnp: "9000101123457", idSeries: "", idNumber: "900001", idIssuer: "MAI Exemplu", idIssuedOn: "17.03.2021", birthDate: "01.01.1990", address: "Strada Exemplu 10, Orașul Exemplu", citizenship: "română" },
  pending: [{ field: "idIssuer", reasons: ["Încredere mică la citire"] }], needsAddress: false, needsAddressNote: null,
};

test("pașii sunt cei trimiși de CRM, între tipul contractului și verificarea finală", () => {
  const titles = reservationStepTitles(info);
  expect(titles).toEqual(["Tipul contractului", "Apartamentul", "Cotele indivize", "Cumpărătorul", "Prețul și suma de rezervare", "Notarul și agenția", "A doua limbă", "Verificarea finală"]);
  expect(reservationStepLabel(titles, 2)).toBe("Pasul 3 din 8");
  expect(stepOfField(info, "deedDate")).toBe(5);
  expect(stepOfField(info, "buyer")).toBe(3);
  expect(stepOfField(info, "necunoscut")).toBeNull();
});

test("valorile implicite sunt cele primite; stadiul, TVA-ul, plata și metoda rămân nealese", () => {
  const state = start();
  expect(state.values).toEqual(info.defaults);
  for (const name of ["stage", "vat", "payment", "reservationMethod"]) expect(valueOf(state, name)).toBe("");
  expect([valueOf(state, "landBook"), valueOf(state, "parking"), valueOf(state, "landShare"), valueOf(state, "roadShare"), valueOf(state, "notary"), valueOf(state, "buyerCommission"), valueOf(state, "vatRate")])
    .toEqual(["no", "none", "later", "later", "seller", "none", "21"]);
});

test("câmpurile se deschid și se ascund după alegerea de care depind", () => {
  let state = start();
  const shown = (name: string) => fieldShown(state, field(name));
  expect(["completionDate", "landBookNumber", "cadastralNumber", "uat", "parkingNumber", "roadShareValue", "roadCadastralNumber", "vatRate", "creditEur"].filter(shown)).toEqual([]);
  state = set(set(set(set(set(set(state, "stage", "future"), "landBook", "yes"), "parking", "included"), "roadShare", "set"), "vat", "excluded"), "payment", "credit");
  expect(["completionDate", "landBookNumber", "cadastralNumber", "uat", "parkingNumber", "roadShareValue", "roadCadastralNumber", "vatRate", "creditEur"].filter(shown)).toHaveLength(9);
  state = set(set(state, "stage", "finished"), "vat", "none");
  expect(shown("completionDate")).toBe(false);
  expect(shown("vatRate")).toBe(false);
});

test("sumele păstrează doar cifre, punct și virgulă; textul se oprește la lungimea primită", () => {
  expect(valueOf(set(start(), "priceEur", "98.765,50 EUR"), "priceEur")).toBe("98.765,50");
  expect(valueOf(set(start(), "apartment", "x".repeat(50)), "apartment")).toHaveLength(20);
});

test("data se scrie ZZ.LL.AAAA și pleacă doar ca zi întreagă, reală", () => {
  expect(dateMask("10/02/2027abc")).toBe("10022027");
  expect(dateTyped("10.02.2027")).toBe("2027-02-10");
  expect(dateTyped("5.3.2027")).toBe("2027-03-05");
  expect(dateTyped("31.02.2027")).toBe("");
  expect(dateTyped("10.02.20")).toBe("");
  expect(dateShown("2027-02-10")).toBe("10.02.2027");
  expect(dateShown("")).toBe("");
});

test("proprietatea aleasă aduce formularul completat de CRM; scoaterea ei păstrează ce este scris", () => {
  const typed = set(start(), "address", "Str. Scrisă de mână 1");
  const filled = withProperty(typed, { id: "00000000-0000-4000-8000-000000000050", label: "HB-1 · Apartament fictiv", form: { ...typed.values, floor: "3" }, fill: { floor: "3" } });
  expect([filled.propertyLabel, filled.values.address, filled.values.floor, filled.fill]).toEqual(["HB-1 · Apartament fictiv", "Str. Scrisă de mână 1", "3", { floor: "3" }]);
  const without = withoutProperty(filled);
  expect([without.propertyId, without.values.floor]).toEqual([null, "3"]);
});

test("„Tip act”: implicit carte de identitate, actul citit îl completează, alegerea agentului câștigă — la ambele persoane", () => {
  expect(secondBuyerAllowed(info, form)).toBe(true);
  let state = person(start(), (people) => addSecond(people, form, "client"));
  expect(hasSecond(state.people, "client")).toBe(true);
  expect([docTypeShown(state, form, BUYER, null, info), docTypeShown(state, form, BUYER2, null, info)]).toEqual(["ci", "ci"]);
  // Actul citit la fiecare persoană, cu aceeași funcție ca la celelalte contracte: câmp „de verificat” până la confirmare.
  for (const key of [BUYER, BUYER2]) {
    state = person(state, (people) => applyScan(people, form, key, SCAN));
    expect(docTypeShown(state, form, key, null, info)).toBe("cei");
    expect(fieldBadge(state.people, form, key, "idIssuer")).toBe("pending");
    expect(reservationDraft(state, form)[key === BUYER ? "buyer" : "buyer2"]).toMatchObject({ scanned: true, pending: ["idIssuer"], docType: "cei", cnp: "9000101123457" });
    state = person(state, (people) => confirmScan(people, form, key));
    expect(fieldBadge(state.people, form, key, "idIssuer")).toBeNull();
    expect(partyOf(state.people, form, key).pending).toEqual([]);
  }
  // Alegerea agentului câștigă, inclusiv în fața unei citiri făcute după ea.
  state = chooseDocType(state, BUYER2, "pasaport");
  state = person(state, (people) => applyScan(people, form, BUYER2, SCAN));
  expect(docTypeShown(state, form, BUYER2, null, info)).toBe("pasaport");
  expect(reservationDraft(state, form).buyer2?.docType).toBe("pasaport");
  expect(reservationDraft(state, form).buyer.docType).toBe("cei");
  expect(chooseDocType(state, BUYER, "ceva").docChosen).toEqual(state.docChosen);
  // Renunțarea la a doua persoană îi uită alegerea și o scoate din cerere.
  state = forgetDocType(person(state, (people) => dropSecond(people, "client")), BUYER2);
  expect(state.docChosen).toEqual({});
  expect("buyer2" in reservationDraft(state, form)).toBe(false);
});

test("tipul calculat de CRM (fișa clientului) se arată când agentul nu a ales și actul nu a fost citit", () => {
  const state = start();
  const answer = { ...sampleReservationCheck(reservationDraft(state, form)), docTypes: [{ value: "cei", printed: "carte electronică de identitate" }] };
  expect(docTypeShown(state, form, BUYER, answer, info)).toBe("cei");
  expect(docTypeShown(chooseDocType(state, BUYER, "altul"), form, BUYER, answer, info)).toBe("altul");
});

test("aceeași cerere retrimisă păstrează identificatorul; una schimbată primește altul", () => {
  let n = 0;
  const id = () => `id-${++n}`;
  const state = person(set(start(), "address", "Str. Exemplului nr. 7"), (people) => setPartyField(people, form, BUYER, "fullName", "Mihai Exemplu"));
  const first = reservationRequest(null, reservationDraft(state, form), id);
  // Reîncercare după o eroare de rețea sau a doua apăsare: aceeași cerere.
  expect(reservationRequest(first, { ...reservationDraft(state, form), requestId: first.id }, id)).toBe(first);
  const changed = reservationRequest(first, reservationDraft(set(state, "apartment", "12"), form), id);
  expect(changed.id).toBe("id-2");
});

test("mesajele unui câmp: cele marcate „mereu” imediat, restul după ce agentul a ajuns la ultimul pas", () => {
  const answer = { ...sampleReservationCheck(reservationDraft(start(), form)), errors: [{ field: "address", message: "Completează adresa imobilului.", always: false }, { field: "deedDate", message: "Data nu poate fi în trecut.", always: true }], notices: [{ field: "deedDate", tone: "info", title: null, text: "Rezervarea poate dura cel mult 60 de zile.", action: null }] };
  expect(fieldProblem(answer, "address", false)).toBeNull();
  expect(fieldProblem(answer, "address", true)).toBe("Completează adresa imobilului.");
  expect(fieldProblem(answer, "deedDate", false)).toBe("Data nu poate fi în trecut.");
  expect(fieldProblem(null, "address", true)).toBeNull();
  expect(fieldNotices(answer, "deedDate").map((notice) => notice.tone)).toEqual(["info"]);
});

test("verificarea finală nu scrie niciun număr de act", () => {
  let state = person(start(), (people) => applyScan(people, form, BUYER, SCAN));
  state = set(set(set(state, "address", "Str. Exemplului nr. 7"), "apartment", "12"), "deedDate", "2027-02-10");
  const rows = reservationReview(state, form, info, null, "Fără (doar în română)");
  expect(rows.find((row) => row.label === "Cumpărător")?.value).toBe("Exemplu Dan · act completat");
  expect(rows.find((row) => row.label === "Data actului autentic")?.value).toBe("10.02.2027");
  expect(JSON.stringify(rows)).not.toMatch(/9000101123457|900001/);
});

test("RZ7: bifa „Nu trece contul bancar în contract” apare numai la Transfer bancar, pleacă „yes” sau gol, iar atenționarea este avertisment, nu eroare", () => {
  const { CHECK_ON, isChecked, noticeTone, RESERVATION_FORM_KNOWS } = require("./reservation-new") as typeof import("./reservation-new");
  expect(RESERVATION_FORM_KNOWS).toEqual(["check"]);
  const tick = field("omitBankAccount");
  expect(tick).toMatchObject({ type: "check", label: "Nu trece contul bancar în contract", shownWhen: { field: "reservationMethod", values: ["transfer"] } });
  let state = start();
  expect(fieldShown(state, tick)).toBe(false);
  state = set(state, "reservationMethod", "cash");
  expect(fieldShown(state, tick)).toBe(false);
  state = set(state, "reservationMethod", "transfer");
  expect(fieldShown(state, tick)).toBe(true);
  // Implicit nebifată; o versiune care nu trimite câmpul înseamnă tot „nebifat”.
  expect(isChecked(state, "omitBankAccount")).toBe(false);
  expect(reservationDraft(state, form).form.omitBankAccount ?? "").toBe("");
  state = set(state, "omitBankAccount", CHECK_ON);
  expect(isChecked(state, "omitBankAccount")).toBe(true);
  expect(reservationDraft(state, form).form.omitBankAccount).toBe("yes");
  state = set(state, "omitBankAccount", "");
  expect(isChecked(state, "omitBankAccount")).toBe(false);
  // Atenționarea despre IBAN: galbenă, fără titlu roșu; cu bifa pusă dispare.
  const filled = (extra: Record<string, string>) => {
    let next = start();
    for (const [name, value] of Object.entries({ stage: "finished", address: "Str. Exemplului nr. 7", apartment: "12", priceEur: "100000", vat: "none", payment: "own", reservationEur: "1500", reservationMethod: "transfer", deedDate: "2027-02-10", ...extra })) next = set(next, name, value);
    return sampleReservationCheck({ ...reservationDraft(next, form), buyer: { ...reservationDraft(next, form).buyer, fullName: "Mihai Exemplu" } });
  };
  const notice = fieldNotices(filled({}), "reservationMethod");
  expect(notice.map((item) => [noticeTone(item), item.title])).toEqual([["warn", null]]);
  expect(notice[0]!.text).toContain("IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.");
  expect(fieldNotices(filled({ omitBankAccount: "yes" }), "reservationMethod")).toEqual([]);
});
