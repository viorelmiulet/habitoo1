import { expect, test } from "bun:test";

import {
  activeContractFilters,
  canSignHere,
  handoverRole,
  handoverTitle,
  signHereOutcome,
  bilingualTextNote,
  CANCEL_NOTE,
  clearContractFilters,
  contractCardLine,
  type ContractDetail,
  contractFacts,
  contractFilterInput,
  contractProblem,
  contractSignatures,
  contractsNarrowed,
  contractsTotal,
  contractTone,
  contractDate,
  contractDateTime,
  filtersLabel,
  linkNote,
  linkShareText,
  NO_CONTRACT_FILTERS,
  partyNote,
  partyTone,
  pdfNote,
  sendSelection,
  sendState,
  shortKind,
  translationNote,
} from "./contracts";
import { GRID_GROUPS } from "./home-grid";

const NOW = new Date(2026, 11, 28, 10, 0);
const at = (day: number, hour = 9, minute = 5, year = 2026) => new Date(year, 11, day, hour, minute).toISOString();
const NOT_VERIFIED = "Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.";

const party = (id: string, over: Partial<ContractDetail["parties"][number]> = {}): ContractDetail["parties"][number] => ({
  id, roleLabel: "Chiriaș", fullName: "Persoană Fictivă", email: null, phone: null, state: "waiting", stateLabel: "În așteptare", signedAt: null, linkExpiresAt: null, canSend: true, ...over,
});
const contract = (over: Partial<ContractDetail> = {}): ContractDetail => ({
  id: "c-1", title: "Contract fictiv", kind: "rent_agreement", kindLabel: "Contract de închiriere", status: "draft", statusLabel: "Ciornă", statusTone: "neutral", number: "CT-2026-0001",
  clientName: "Persoană Fictivă", propertyTitle: "Apartament fictiv", createdAt: at(20), signedAt: null, partiesTotal: 2, partiesSigned: 0, sentAt: null,
  property: null, contactId: null, price: 1450.5, currency: "EUR", commission: null, durationDays: 365, language: null, translation: null, text: [], gdprNotice: null, inventory: null,
  parties: [party("p-1"), party("p-2", { roleLabel: "Proprietar" })], send: { possible: true, refusal: null }, canCancel: true, ...over,
});

test("„Contracte” stă în grila de pe Acasă, la Organizare, ca în meniul site-ului", () => {
  const group = GRID_GROUPS.find((g) => g.title === "Organizare");
  expect(group?.items.map((row) => row.name)).toEqual(["Calendar și activități", "Contracte"]);
  expect(group?.items[1]?.pathname).toBe("/contracts");
});

test("filtrele: câte sunt active, ce se cere serverului și ce șterge „Șterge filtrele”", () => {
  expect(activeContractFilters(NO_CONTRACT_FILTERS)).toBe(0);
  expect(contractFilterInput(NO_CONTRACT_FILTERS)).toEqual({});
  const chosen = { q: "  mandat ", status: "signed", kind: "viewing" };
  expect(activeContractFilters(chosen)).toBe(2);
  expect(contractFilterInput(chosen)).toEqual({ q: "mandat", status: "signed", kind: "viewing" });
  // Căutarea nu e un filtru și rămâne la ștergere.
  expect(activeContractFilters({ q: "mandat", status: null, kind: null })).toBe(0);
  expect(contractsNarrowed({ q: "mandat", status: null, kind: null })).toBe(true);
  expect(contractsNarrowed(NO_CONTRACT_FILTERS)).toBe(false);
  expect(clearContractFilters(chosen)).toEqual({ q: "  mandat ", status: null, kind: null });
  expect([filtersLabel(0), filtersLabel(1), filtersLabel(2)]).toEqual(["Filtre", "Filtre, un filtru activ", "Filtre, 2 filtre active"]);
});

test("numele scurte ale tipurilor pentru filtre", () => {
  expect(shortKind("Contract de închiriere")).toBe("Închiriere");
  expect(shortKind("Contract de reprezentare exclusivă")).toBe("Reprezentare exclusivă");
  expect(shortKind("Proces-verbal")).toBe("Proces-verbal");
});

test("textele cardului: tip, părți, proprietate, dată, semnături, total", () => {
  expect(contractCardLine({ kindLabel: "Contract de comision", clientName: "Client Fictiv", propertyTitle: "Casă fictivă" })).toBe("Contract de comision · Client Fictiv · Casă fictivă");
  expect(contractCardLine({ kindLabel: "Contract de comision", clientName: null, propertyTitle: null })).toBe("Contract de comision");
  expect(contractDate(at(20), NOW)).toBe("20 dec");
  expect(contractDate(at(20, 9, 5, 2025), NOW)).toBe("20 dec 2025");
  expect(contractDateTime(at(20), NOW)).toBe("20 dec, 09:05");
  expect(contractDate("nu e dată", NOW)).toBe("");
  expect(contractDate(null, NOW)).toBe("");
  expect([contractSignatures(0, 0), contractSignatures(0, 1), contractSignatures(1, 1), contractSignatures(1, 2), contractSignatures(20, 20)]).toEqual([
    "Fără semnatari", "Nesemnat", "Semnat", "1 din 2 semnături", "20 din 20 de semnături",
  ]);
  expect([contractsTotal(0, false), contractsTotal(1, false), contractsTotal(7, false), contractsTotal(20, false), contractsTotal(300, true)]).toEqual([
    "Niciun contract", "Un contract", "7 contracte", "20 de contracte", "Primele 300 de contracte",
  ]);
});

test("culorile stărilor, și o stare necunoscută acestei versiuni", () => {
  expect(["neutral", "success", "warning", "info", "danger", "__unknown__"].map(contractTone)).toEqual(["quiet", "good", "waiting", "info", "bad", "quiet"]);
  expect(["signed", "link", "waiting", "__unknown__"].map(partyTone)).toEqual(["good", "waiting", "quiet", "quiet"]);
});

test("datele principale: doar ce are contractul, în ordine", () => {
  expect(contractFacts(contract(), NOW)).toEqual([
    { label: "Tip", value: "Contract de închiriere" },
    { label: "Număr", value: "CT-2026-0001" },
    { label: "Client", value: "Persoană Fictivă" },
    { label: "Preț", value: "1.450,5 EUR" },
    { label: "Durată", value: "365 de zile" },
    { label: "Creat", value: "20 dec, 09:05" },
    { label: "Semnături", value: "0 din 2 semnături" },
  ]);
  const signed = contractFacts(contract({ number: null, price: null, durationDays: null, clientName: null, commission: " 2% ", sentAt: at(21), signedAt: at(22), partiesSigned: 2, language: { code: "en", name: "Engleză", label: "Română + engleză" } }), NOW);
  expect(signed.map((row) => row.label)).toEqual(["Tip", "Limbi", "Comision", "Creat", "Trimis la semnat", "Semnat complet", "Semnături"]);
  expect(signed.find((row) => row.label === "Comision")?.value).toBe("2%");
});

test("starea fiecărei semnături", () => {
  expect(partyNote({ state: "signed", signedAt: at(23, 10, 0), linkExpiresAt: null }, NOW)).toBe("Semnat la 23 dec, 10:00");
  expect(partyNote({ state: "link", signedAt: null, linkExpiresAt: at(30, 10, 0) }, NOW)).toBe("Link valabil până la 30 dec, 10:00");
  expect(partyNote({ state: "waiting", signedAt: null, linkExpiresAt: null }, NOW)).toBeNull();
});

test("contract bilingv: bifa și avertismentul de pe site", () => {
  const open = { verified: false, verifiedByName: null, verifiedAt: null, canVerify: true, locked: false, problem: null };
  expect(translationNote(open, NOW)).toBe("Citește traducerea și bifează. Fără bifă, contractul nu poate fi trimis la semnat. Orice schimbare a textului sau a traducerii o anulează.");
  expect(translationNote({ ...open, verified: true, verifiedByName: "Agent Fictiv", verifiedAt: at(27, 16, 30) }, NOW)).toBe("Verificată de Agent Fictiv la 27 dec, 16:30.");
  expect(translationNote({ ...open, canVerify: false, locked: true }, NOW)).toBe("Traducerea nu a fost verificată.");
  expect(bilingualTextNote({ code: "en", name: "Engleză", label: "Română + engleză" })).toBe("Română, cu traducerea în engleză sub fiecare paragraf.");
  expect(bilingualTextNote(null)).toBeNull();
});

test("„Trimite la semnat”: ascuns, blocat fără bifă, blocat fără părți alese, liber", () => {
  expect(sendState(contract({ send: { possible: false, refusal: null } }), ["p-1"], false).visible).toBe(false);
  // Fără bifa traducerii: butonul stă pe ecran, blocat, cu textul serverului.
  expect(sendState(contract({ send: { possible: true, refusal: NOT_VERIFIED } }), ["p-1"], false)).toEqual({ visible: true, disabled: true, note: NOT_VERIFIED, alert: true });
  expect(sendState(contract(), [], false)).toEqual({ visible: true, disabled: true, note: "Bifează părțile care primesc link de semnare.", alert: false });
  expect(sendState(contract(), ["p-1"], false)).toEqual({ visible: true, disabled: false, note: null, alert: false });
  // O a doua apăsare cât prima e pe drum nu pornește altă trimitere.
  expect(sendState(contract(), ["p-1"], true).disabled).toBe(true);
  // O parte care a semnat între timp iese din alegere.
  const half = contract({ parties: [party("p-1", { state: "signed", canSend: false }), party("p-2")] });
  expect(sendSelection(half, ["p-1", "p-2", "p-9"])).toEqual(["p-2"]);
  expect(sendState(half, ["p-1"], false).disabled).toBe(true);
});

test("linkul unui semnatar: ce spune rândul și ce se distribuie", () => {
  expect(linkNote({ email: "client@example.com" })).toBe("Trimis pe email la client@example.com");
  expect(linkNote({ email: null })).toBe("Fără email — trimite manual");
  expect(linkShareText("Contract fictiv", { url: "https://example.com/semnare?t=fictiv" })).toBe("Contract fictiv\nhttps://example.com/semnare?t=fictiv");
});

test("PDF și anulare: textele", () => {
  expect(pdfNote(10)).toBe("Adresa PDF-ului este temporară: merge 10 minute.");
  expect(CANCEL_NOTE).toBe("Linkurile de semnare active vor fi invalidate. Documentul rămâne în listă cu starea „Anulat”.");
});

test("stările ecranelor: fără internet, fără acces, sesiune, contract inexistent, previzualizare, eroare", () => {
  expect(contractProblem("offline", "list")).toMatchObject({ title: "Fără internet", retry: true });
  expect(contractProblem("access", "list", "Contul agenției este suspendat.")).toMatchObject({ title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(contractProblem("access", "list").message).toBe("Contul agenției nu are acces la contracte.");
  expect(contractProblem("session", "contract").retry).toBe(false);
  expect(contractProblem("gone", "contract")).toMatchObject({ title: "Contractul nu există", message: "Contractul nu există sau nu ai acces la el.", retry: false });
  expect(contractProblem("preview", "list").retry).toBe(false);
  expect(contractProblem("server", "list").title).toBe("Contractele nu au putut fi încărcate");
  expect(contractProblem("server", "contract")).toMatchObject({ title: "Contractul nu a putut fi încărcat", retry: true });
});

test("„Semnează pe loc”: butonul apare doar când serverul îl permite", () => {
  // Server mai vechi: nu trimite câmpul, deci aplicația nu arată butonul.
  expect(canSignHere(contract(), party("p-1"))).toBe(false);
  expect(canSignHere(contract(), party("p-1", { canSignHere: true }))).toBe(true);
  expect(canSignHere(contract(), party("p-1", { canSignHere: false }))).toBe(false);
  // Contract bilingv fără bifa traducerii: nici trimiterea, nici semnarea pe loc.
  expect(canSignHere(contract({ send: { possible: true, refusal: NOT_VERIFIED } }), party("p-1", { canSignHere: true }))).toBe(false);
});

test("„Semnează pe loc”: ecranul de predare spune cine semnează și în ce calitate", () => {
  expect(handoverTitle(party("p-1", { fullName: "Ioana Fictivă" }))).toBe("Dă telefonul lui Ioana Fictivă");
  expect(handoverRole(party("p-1", { roleLabel: "Proprietar" }))).toBe("Semnează în calitate de proprietar");
});

test("„Semnează pe loc”: după ce telefonul revine la agent, ecranul spune cine a semnat și că se poate relua", () => {
  const a = party("p-1", { fullName: "Ioana Fictivă" });
  const b = party("p-2", { fullName: "Mihai Fictiv" });
  const c = party("p-3", { fullName: "Agent Fictiv" });
  const signed = { state: "signed" as const, stateLabel: "Semnat" };
  // Pagina a fost închisă fără semnătură.
  expect(signHereOutcome(contract({ parties: [a, b] }), "p-1")).toEqual({ signed: false, message: "Ioana Fictivă nu a semnat încă. Poți relua cu „Semnează pe loc”." });
  expect(signHereOutcome(contract({ parties: [{ ...a, ...signed }, b] }), "p-1")).toEqual({ signed: true, message: "Ioana Fictivă a semnat. Mai are de semnat o persoană." });
  expect(signHereOutcome(contract({ parties: [{ ...a, ...signed }, b, c] }), "p-1").message).toBe("Ioana Fictivă a semnat. Mai au de semnat 2 persoane.");
  expect(signHereOutcome(contract({ parties: [{ ...a, ...signed }, { ...b, ...signed }] }), "p-2").message).toBe("Mihai Fictiv a semnat. Au semnat toate părțile.");
  expect(signHereOutcome(null, "p-1").signed).toBe(false);
  expect(signHereOutcome(contract({ parties: [a] }), "p-9").signed).toBe(false);
});

test("DP2 — patru persoane semnează pe loc, pe rând: fiecare are butonul ei, iar ecranul spune câte persoane au rămas", () => {
  const people = [
    party("p-1", { fullName: "Ana Exemplu", roleLabel: "Proprietar", canSignHere: true }), party("p-2", { fullName: "Mara Născocită", roleLabel: "Proprietar", canSignHere: true }),
    party("p-3", { fullName: "Ion Fictiv", roleLabel: "Chiriaș", canSignHere: true }), party("p-4", { fullName: "Dan Imaginar", roleLabel: "Chiriaș", canSignHere: true }),
  ];
  const after = (signed: number) => contract({ partiesTotal: 4, partiesSigned: signed, clientName: "Ana Exemplu și Mara Născocită", parties: people.map((p, i) => (i < signed ? { ...p, state: "signed" as const, stateLabel: "Semnat", canSend: false, canSignHere: false } : p)) });
  // La început fiecare dintre cei patru are rândul și butonul lui, iar predarea îl numește cu calitatea lui.
  expect(after(0).parties.map((p) => canSignHere(after(0), p))).toEqual([true, true, true, true]);
  expect(handoverTitle(people[1]!)).toBe("Dă telefonul lui Mara Născocită");
  expect(handoverRole(people[1]!)).toBe("Semnează în calitate de proprietar");
  expect(handoverRole(people[3]!)).toBe("Semnează în calitate de chiriaș");
  const said = [1, 2, 3, 4].map((n) => signHereOutcome(after(n), `p-${n}`).message);
  expect(said).toEqual([
    "Ana Exemplu a semnat. Mai au de semnat 3 persoane.",
    "Mara Născocită a semnat. Mai au de semnat 2 persoane.",
    "Ion Fictiv a semnat. Mai are de semnat o persoană.",
    "Dan Imaginar a semnat. Au semnat toate părțile.",
  ]);
  // Cine a semnat nu mai are buton; „Trimite la semnat” îi mai poate alege doar pe ceilalți.
  expect(after(2).parties.map((p) => canSignHere(after(2), p))).toEqual([false, false, true, true]);
  expect(sendSelection(after(2), ["p-1", "p-2", "p-3", "p-4"])).toEqual(["p-3", "p-4"]);
  expect(contractSignatures(2, 4)).toBe("2 din 4 semnături");
  // Lista și fișa arată ambele persoane ale părții.
  expect(contractCardLine(after(0))).toBe("Contract de închiriere · Ana Exemplu și Mara Născocită · Apartament fictiv");
  expect(contractFacts(after(0), NOW).find((row) => row.label === "Client")?.value).toBe("Ana Exemplu și Mara Născocită");
});
