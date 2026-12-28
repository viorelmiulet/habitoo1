import { expect, test } from "bun:test";

import {
  addSecond, DROP_SECOND_QUESTION, dropSecond, hasSecond, secondFilled, secondKey, setSaveIdentity,
  applyContact, applyProperty, applyScan, chooseKind, confirmScan, type ContractForm, contractSteps, createFailure, createLabel, decimal, digits, fieldBadge, ID_PHOTO_STEPS, inventoryCount,
  kindInfo, languageChoices, languageName, namedItems, newInventoryItem, partyInfo, partyOf, partyWaits, requestFor, reviewRows, setPartyField, shrinkIdPhoto, startContract, stepLabel,
  toggleViewing, unlinkContact,
} from "./contract-new";

// Persoane și acte inventate.
const T = (n: number) => `00000000-0000-4000-8000-0000000009${n}`;
const emptyParty = { fullName: "", email: "", phone: "", address: "", cnp: "", idSeries: "", idNumber: "", idIssuer: "", idIssuedOn: "", birthDate: "", citizenship: "romana" };
const form = (): ContractForm => ({
  kinds: [
    { kind: "rent_agreement", label: "Contract de închiriere", note: null, startTarget: "tenant", inventory: true, templates: [{ id: T(50), name: "Închiriere agenție" }, { id: T(51), name: "Închiriere · Habitoo" }], slots: [{ target: "landlord", label: "Proprietar", title: "1. Proprietar (locator)", linkable: false, second: { add: "Adaugă al doilea proprietar", drop: "Renunță la a doua persoană", title: "Al doilea proprietar (locator)", label: "Al doilea proprietar", linkable: false } }, { target: "tenant", label: "Chiriaș", title: "2. Chiriaș (locatar)", linkable: true, second: { add: "Adaugă al doilea chiriaș", drop: "Renunță la a doua persoană", title: "Al doilea chiriaș (locatar)", label: "Al doilea chiriaș", linkable: true } }] },
    { kind: "exclusive_representation", label: "Contract de reprezentare exclusivă", note: null, startTarget: "beneficiary", inventory: false, templates: [{ id: T(52), name: "Exclusivă · Habitoo" }], slots: [{ target: "beneficiary", label: "Beneficiar", title: "Beneficiar", linkable: true, second: { add: "Adaugă al doilea beneficiar", drop: "Renunță la a doua persoană", title: "Al doilea beneficiar", label: "Al doilea beneficiar", linkable: true } }] },
    { kind: "commission", label: "Contract de comision", note: null, startTarget: "client", inventory: false, templates: [{ id: T(53), name: "Comision · Habitoo" }], slots: [{ target: "client", label: "Client", title: "1. Client", linkable: true, second: { add: "Adaugă al doilea client", drop: "Renunță la a doua persoană", title: "Al doilea client", label: "Al doilea client", linkable: true } }] },
    { kind: "loan_for_use", label: "Contract de comodat", note: null, startTarget: "borrower", inventory: false, templates: [{ id: T(54), name: "Comodat · Habitoo" }], slots: [{ target: "lender", label: "Comodant", title: "1. Comodant", linkable: true, second: { add: "Adaugă al doilea comodant", drop: "Renunță la a doua persoană", title: "Al doilea comodant", label: "Al doilea comodant", linkable: true } }, { target: "borrower", label: "Comodatar", title: "2. Comodatar", linkable: true, second: { add: "Adaugă al doilea comodatar", drop: "Renunță la a doua persoană", title: "Al doilea comodatar", label: "Al doilea comodatar", linkable: true } }] },
    { kind: "viewing", label: "Contract de vizionare", note: "Setează seria în Setări → Numerotare contracte", startTarget: "client", inventory: false, templates: [{ id: T(55), name: "Vizionare · Habitoo" }], slots: [{ target: "client", label: "Client", title: "1. Client", linkable: true, second: { add: "Adaugă al doilea client", drop: "Renunță la a doua persoană", title: "Al doilea client", label: "Al doilea client", linkable: true } }] },
  ],
  languages: [{ code: "en", name: "Engleză", nativeName: "English" }, { code: "de", name: "Germană", nativeName: "Deutsch" }, { code: "el", name: "Greacă", nativeName: "Ελληνικά" }],
  noLanguageLabel: "Fără (doar în română)",
  choices: { clientCapacities: ["vânzător", "cumpărător"], transactionTypes: ["vânzare", "închiriere"], paymentMoments: ["semnarea antecontractului"], usePurposes: ["locuință"], inventoryConditions: ["Nou", "Foarte buna", "Buna", "Uzata", "Defecta"], docTypes: [], exclusiveProperty: [] },
  defaults: {
    classic: { manualPropertyAddress: "", manualRooms: "", destination: "locuinta", durationMonths: "", startDate: "", rent: "", currency: "EUR", deposit: "", includeInventory: false, inventory: [], commission: "3", negotiable: "DA", exclusiveProperty: { locality: "", street: "", streetNumber: "", county: "", rooms: "", layout: "", floor: "", comfort: "", bathrooms: "", balconies: "", usableSurface: "", price: "", currency: "EUR" } },
    c5: { locality: "Orașul Test", copies: "2", clientCapacity: "vânzător", transactionType: "vânzare", commission: "", durationMonths: "6", paymentMoment: "semnarea antecontractului", protectionMonths: "12", propertyAddress: "", landBook: "", cadastralNumber: "", usePurpose: "locuință", loanIndefinite: false, loanMonths: "12", startDate: "", viewingDate: "28.12.2026", viewingPropertyIds: [] },
    party: emptyParty,
  },
  texts: { scanPrivacy: "", scanHint: "", inventoryNote: "", translationWait: "" },
  start: { property: null, contact: null, leadId: null, person: null },
});
const CONTACT = { id: "00000000-0000-4000-8000-000000000061", fullName: "Ion Fictiv", email: "ion@exemplu.test", phone: "0700 000 002", canAccessIdentity: true, identity: { fullName: "Ion Fictiv", address: "Aleea Inventată nr. 9", citizenship: "română", idIssuer: "SPCLEP Orașul Test", idIssuedOn: "2021-03-17", birthDate: "1990-02-02" }, storedNote: "Datele actului sunt salvate pe fișa clientului și se completează automat la creare." };
const PROPERTY = {
  id: "00000000-0000-4000-8000-000000000050", label: "HB-1 · Apartament fictiv", address: "Str. Nicăieri nr. 11, Orașul Test",
  classic: { rent: "450", currency: "EUR", commission: "2", negotiable: "NU" as const, exclusiveProperty: { locality: "Orașul Test", street: "Nicăieri", streetNumber: "11", county: "Județul Test", rooms: "2", layout: "", floor: "3", comfort: "", bathrooms: "1", balconies: "1", usableSurface: "54", price: "450", currency: "EUR" } },
  c5: { propertyAddress: "Str. Nicăieri nr. 11, Orașul Test", commission: { sale: "2% + TVA din prețul de vânzare", rent: "2% + TVA din prețul de închiriere" } },
  owner: { id: "00000000-0000-4000-8000-000000000060", fullName: "Ana Exemplu", email: "ana@exemplu.test", phone: "0700 000 001" },
};
const SCAN = {
  read: true, message: null, docType: "cei" as const, addressSource: null, verified: ["cnp", "idNumber"], warnings: ["Actul este expirat. Verifică valabilitatea înainte de semnare."],
  values: { fullName: "Exemplu Ana", cnp: "9000101123457", idSeries: "ZX", idNumber: "900001", birthDate: "01.01.1990" },
  pending: [{ field: "idIssuer", reasons: ["Încredere mică la citire"] }], needsAddress: true, needsAddressNote: "Buletinul cu cip nu are domiciliul tipărit.",
};

test("formularul se deschide cu primul tip, primul lui șablon și valorile de pe site", () => {
  const f = form();
  const state = startContract(f);
  expect(state.draft.kind).toBe("rent_agreement");
  expect(state.draft.templateId).toBe(f.kinds[0]!.templates[0]!.id);
  expect(state.draft.classic).toEqual(f.defaults.classic);
  expect(state.draft.parties).toEqual({});
  expect(state.draft.propertyId).toBeUndefined();
});

test("pașii: inventarul apare doar la închiriere, iar numărătoarea îl urmează", () => {
  const f = form();
  expect(contractSteps(kindInfo(f, "rent_agreement"))).toEqual(["kind", "property", "parties", "terms", "inventory", "language", "review"]);
  const commission = contractSteps(kindInfo(f, "commission"));
  expect(commission).toEqual(["kind", "property", "parties", "terms", "language", "review"]);
  expect(stepLabel(commission, 2)).toBe("Pasul 3 din 6");
});

test("schimbarea tipului păstrează tot ce s-a completat și alege șablonul tipului nou", () => {
  const f = form();
  let state = setPartyField(startContract(f), f, "tenant", "fullName", "Ion Fictiv");
  state = { ...state, draft: { ...state.draft, classic: { ...state.draft.classic, rent: "500" } } };
  const commission = chooseKind(state, f, "commission");
  expect(commission.draft.templateId).toBe(kindInfo(f, "commission").templates[0]!.id);
  const back = chooseKind(commission, f, "rent_agreement");
  expect(partyOf(back, f, "tenant").fullName).toBe("Ion Fictiv");
  expect(back.draft.classic.rent).toBe("500");
});

test("din fișa proprietății: chiria, comisionul, datele imobilului și proprietarul vin completate", () => {
  const f = form();
  const state = applyProperty(startContract(f), f, PROPERTY);
  expect(state.propertyLabel).toBe("HB-1 · Apartament fictiv");
  expect(state.draft.propertyId).toBe(PROPERTY.id);
  expect(state.draft.classic).toMatchObject({ rent: "450", commission: "2", negotiable: "NU" });
  expect(state.draft.classic.exclusiveProperty.usableSurface).toBe("54");
  expect(state.draft.c5).toMatchObject({ commission: "2% + TVA din prețul de vânzare", propertyAddress: "Str. Nicăieri nr. 11, Orașul Test" });
  // Proprietarul: nume și contact la închiriere (fără legătură), legat de contact la reprezentare exclusivă.
  expect(partyOf(state, f, "landlord")).toMatchObject({ fullName: "Ana Exemplu", phone: "0700 000 001" });
  expect(partyOf(state, f, "landlord").contactId).toBeUndefined();
  expect(partyOf(state, f, "beneficiary").contactId).toBe(PROPERTY.owner.id);
  // Scoaterea proprietății lasă ce s-a completat.
  const without = applyProperty(state, f, null);
  expect(without.draft.propertyId).toBeUndefined();
  expect(without.draft.classic.rent).toBe("450");
});

test("din fișa contactului sau a lead-ului: contactul ajunge în partea potrivită fiecărui tip, fără numere de act", () => {
  const f = { ...form(), start: { property: null, contact: CONTACT, leadId: "00000000-0000-4000-8000-000000000070", person: null } };
  const state = startContract(f);
  expect(state.draft.leadId).toBe("00000000-0000-4000-8000-000000000070");
  expect(partyOf(state, f, "tenant")).toMatchObject({ fullName: "Ion Fictiv", email: "ion@exemplu.test", contactId: CONTACT.id, address: "Aleea Inventată nr. 9", cnp: "", idSeries: "", idNumber: "" });
  expect(partyInfo(state, "tenant")).toMatchObject({ contactName: "Ion Fictiv", canSaveIdentity: true, storedNote: CONTACT.storedNote });
  expect(partyOf(chooseKind(state, f, "commission"), f, "client").contactId).toBe(CONTACT.id);
  expect(partyOf(chooseKind(state, f, "loan_for_use"), f, "borrower").fullName).toBe("Ion Fictiv");
  // O parte care nu se leagă de un contact primește doar numele și datele de contact.
  const landlord = applyContact(state, f, "landlord", CONTACT, false);
  expect(partyOf(landlord, f, "landlord").contactId).toBeUndefined();
  expect(partyInfo(landlord, "landlord").storedNote).toBeNull();
  // Un lead fără contact în CRM își dă numele și telefonul, fără nicio legătură.
  const lead = startContract({ ...form(), start: { property: null, contact: null, leadId: "00000000-0000-4000-8000-000000000071", person: { fullName: "Dan Inventat", email: "", phone: "0700 000 003" } } });
  expect(lead.draft.parties.tenant).toMatchObject({ fullName: "Dan Inventat", phone: "0700 000 003" });
  expect(lead.draft.parties.tenant?.contactId).toBeUndefined();
  const unlinked = unlinkContact(state, f, "tenant");
  expect(partyOf(unlinked, f, "tenant").contactId).toBeUndefined();
  expect(partyOf(unlinked, f, "tenant").fullName).toBe("Ion Fictiv");
});

test("citirea actului completează partea, marchează ce e de verificat și cere verificarea agentului", () => {
  const f = form();
  let state = applyContact(startContract(f), f, "tenant", CONTACT, true);
  state = applyScan(state, f, "tenant", SCAN);
  const party = partyOf(state, f, "tenant");
  expect(party).toMatchObject({ fullName: "Exemplu Ana", cnp: "9000101123457", docType: "cei", scanned: true, pending: ["idIssuer"], needsAddress: true, saveIdentity: true });
  expect(fieldBadge(state, f, "tenant", "idIssuer")).toBe("pending");
  expect(fieldBadge(state, f, "tenant", "cnp")).toBe("verified");
  expect(fieldBadge(state, f, "tenant", "address")).toBeNull();
  expect(partyInfo(state, "tenant")).toMatchObject({ reasons: { idIssuer: ["Încredere mică la citire"] }, storedNote: null, needsAddressNote: "Buletinul cu cip nu are domiciliul tipărit." });
  expect(partyWaits(state, f, "tenant")).toBe(true);
  const confirmed = confirmScan(state, f, "tenant");
  expect(partyOf(confirmed, f, "tenant").pending).toEqual([]);
  expect(partyWaits(confirmed, f, "tenant")).toBe(false); // domiciliul din fișă e completat
  expect(partyWaits(setPartyField(confirmed, f, "tenant", "address", " "), f, "tenant")).toBe(true);
  // O citire eșuată nu schimbă nimic; fără contact legat nu se salvează nimic pe fișă.
  expect(applyScan(state, f, "tenant", { ...SCAN, read: false, message: "Actul nu a putut fi citit." })).toBe(state);
  expect(partyOf(applyScan(startContract(f), f, "landlord", SCAN), f, "landlord").saveIdentity).toBe(false);
});

test("câmpurile: CNP doar cifre, cel mult 13; sume și durate curățate", () => {
  const f = form();
  expect(partyOf(setPartyField(startContract(f), f, "tenant", "cnp", "9 000-101 12345 789"), f, "tenant").cnp).toBe("9000101123457");
  expect(digits("12 luni")).toBe("12");
  expect(decimal("450,50 EUR")).toBe("45050");
  expect(decimal("450.5")).toBe("450.5");
});

test("a doua limbă: căutare fără diacritice, după numele românesc sau cel nativ", () => {
  const f = form();
  expect(languageChoices(f, "")).toHaveLength(f.languages.length);
  expect(languageChoices(f, "engl").map((l) => l.code)).toEqual(["en"]);
  expect(languageChoices(f, "deutsch").map((l) => l.code)).toEqual(["de"]);
  expect(languageChoices(f, "xyz")).toEqual([]);
  expect(languageName(f, undefined)).toBe("Fără (doar în română)");
  expect(languageName(f, "en")).toBe("Engleză · English");
});

test("inventarul: starea „Nou” prima, fără locație, iar rândurile fără nume nu se numără", () => {
  const f = form();
  const item = newInventoryItem(f.choices.inventoryConditions);
  expect(item).toEqual({ name: "", quantity: 1, condition: "Nou", notes: "" });
  expect(Object.keys(item)).not.toContain("location");
  expect(namedItems([item, { ...item, name: "Frigider" }])).toHaveLength(1);
  expect([inventoryCount(0), inventoryCount(1), inventoryCount(3)]).toEqual(["Niciun articol", "Un articol", "3 articole"]);
});

test("imobilele vizionate se adaugă și se scot, cu numele lor", () => {
  const f = form();
  let state = chooseKind(startContract(f), f, "viewing");
  state = toggleViewing(state, { id: "a", label: "HB-1 · Apartament" });
  state = toggleViewing(state, { id: "b", label: "HB-2 · Casă" });
  expect(state.draft.c5.viewingPropertyIds).toEqual(["a", "b"]);
  state = toggleViewing(state, { id: "a", label: "HB-1 · Apartament" });
  expect(state.draft.c5.viewingPropertyIds).toEqual(["b"]);
  expect(reviewRows(state, f).find((row) => row.label === "Imobile vizionate")?.value).toBe("HB-2 · Casă");
});

test("verificarea finală arată ce s-a completat, fără să scrie numerele din act", () => {
  const f = form();
  let state = applyProperty(startContract(f), f, PROPERTY);
  state = applyScan(state, f, "tenant", { ...SCAN, pending: [], needsAddress: false });
  const rows = reviewRows(state, f);
  expect(rows.map((row) => row.label)).toEqual(["Tip", "Șablon", "Proprietate", "Proprietar", "Chiriaș", "Chirie lunară", "Inventar", "A doua limbă"]);
  expect(rows.find((row) => row.label === "Chiriaș")?.value).toBe("Exemplu Ana · act completat");
  expect(rows.find((row) => row.label === "Proprietar")?.value).toBe("Ana Exemplu · fără date de act");
  expect(rows.find((row) => row.label === "Chirie lunară")?.value).toBe("450 EUR");
  expect(JSON.stringify(rows)).not.toContain("9000101123457");
  expect(JSON.stringify(rows)).not.toContain("900001");
  const empty = reviewRows(startContract(f), f);
  expect(empty.find((row) => row.label === "Chiriaș")?.value).toBe("Necompletat");
  expect(empty.find((row) => row.label === "Proprietate")?.value).toBe("Fără proprietate");
});

test("apăsarea dublă sau reîncercarea păstrează aceeași cerere; un formular schimbat e o cerere nouă", () => {
  const f = form();
  const state = startContract(f);
  let n = 0;
  const newId = () => `cerere-${++n}`;
  const first = requestFor(null, state.draft, newId);
  expect(first.id).toBe("cerere-1");
  expect(requestFor(first, state.draft, newId)).toBe(first);
  expect(requestFor(first, { ...state.draft, requestId: first.id }, newId)).toBe(first);
  const changed = setPartyField(state, f, "tenant", "fullName", "Ion Fictiv");
  expect(requestFor(first, changed.draft, newId).id).toBe("cerere-2");
});

test("textele creării: cât se traduce, ecranul spune că durează; la eșec, datele rămân", () => {
  expect(createLabel(false, true)).toBe("Creează contractul");
  expect(createLabel(true, false)).toBe("Se creează…");
  expect(createLabel(true, true)).toBe("Se traduce contractul…");
  expect(createFailure("Serviciul de traducere nu este disponibil acum.")).toBe("Contractul nu a fost creat. Serviciul de traducere nu este disponibil acum. Datele completate au rămas în formular.");
});

test("fotografia actului: fiecare fișier temporar se șterge la reușită, la eroare și la renunțare", async () => {
  const run = async (render: (step: { edge: number; quality: number }, n: number) => Promise<{ uri: string; base64: string }>, original: string | null = "file:///cache/camera.jpg") => {
    const removed: string[] = [];
    let n = 0;
    const result = await shrinkIdPhoto(original, (step) => render(step, ++n), async (uri) => void removed.push(uri), 100).then((base64) => ({ base64 }), () => ({ base64: "eroare" }));
    return { ...result, removed, tries: n };
  };
  // Reușită la a doua încercare: originalul și ambele copii au dispărut.
  const ok = await run(async (_step, n) => ({ uri: `file:///cache/copie-${n}.jpg`, base64: "x".repeat(n === 1 ? 500 : 80) }));
  expect(ok.base64).toHaveLength(80);
  expect(ok.removed).toEqual(["file:///cache/camera.jpg", "file:///cache/copie-1.jpg", "file:///cache/copie-2.jpg"]);
  // Prea mare la orice mărime: nimic de trimis, toate fișierele șterse.
  const big = await run(async (_step, n) => ({ uri: `file:///cache/copie-${n}.jpg`, base64: "x".repeat(500) }));
  expect(big.base64).toBeNull();
  expect(big.tries).toBe(ID_PHOTO_STEPS.length);
  expect(big.removed).toHaveLength(ID_PHOTO_STEPS.length + 1);
  // Eroare la pregătire: ce s-a făcut până atunci se șterge.
  const failed = await run(async (_step, n) => { if (n === 2) throw new Error("resize failed"); return { uri: `file:///cache/copie-${n}.jpg`, base64: "x".repeat(500) }; });
  expect(failed.base64).toBe("eroare");
  expect(failed.removed).toEqual(["file:///cache/camera.jpg", "file:///cache/copie-1.jpg"]);
  // Renunțare: nu s-a ales nimic, nu rămâne nimic.
  const none = await run(async () => ({ uri: "x", base64: "" }), null);
  expect(none).toMatchObject({ base64: null, removed: [], tries: 0 });
  // O ștergere care eșuează nu oprește ștergerea celorlalte.
  const removed: string[] = [];
  await shrinkIdPhoto("file:///a.jpg", async () => ({ uri: "file:///b.jpg", base64: "ok" }), async (uri) => { if (uri.endsWith("a.jpg")) throw new Error("busy"); removed.push(uri); }, 100);
  expect(removed).toEqual(["file:///b.jpg"]);
});

/* ----- DP2: a doua persoană a unei părți ----- */

const SCAN_2 = { ...SCAN, values: { fullName: "Născocită Mara", cnp: "9000303987657", idSeries: "ZY", idNumber: "900003", birthDate: "03.03.1990" } };
const OTHER_CONTACT = { ...CONTACT, id: "00000000-0000-4000-8000-000000000062", fullName: "Mara Născocită", email: "mara@exemplu.test", phone: "0700 000 003", identity: null, storedNote: null };

test("DP2 — fiecare tip: a doua persoană se adaugă pe fiecare parte permisă, cu denumirea de pe site, și se scoate", () => {
  const f = form();
  const expected: Record<string, string[]> = {
    rent_agreement: ["Adaugă al doilea proprietar", "Adaugă al doilea chiriaș"], exclusive_representation: ["Adaugă al doilea beneficiar"], commission: ["Adaugă al doilea client"],
    loan_for_use: ["Adaugă al doilea comodant", "Adaugă al doilea comodatar"], viewing: ["Adaugă al doilea client"],
  };
  for (const info of f.kinds) {
    expect(info.slots.map((slot) => slot.second?.add)).toEqual(expected[info.kind]!);
    const start = chooseKind(startContract(f), f, info.kind);
    expect(start.draft.second).toBeUndefined();
    let state = start;
    for (const slot of info.slots) {
      state = addSecond(state, f, slot.target);
      expect(hasSecond(state, slot.target)).toBe(true);
      // Aceleași câmpuri ca prima persoană, goale la început; fără date nu e nimic de confirmat la renunțare.
      expect(partyOf(state, f, secondKey(slot.target))).toEqual(f.defaults.party);
      expect(secondFilled(state, f, slot.target)).toBe(false);
      state = setPartyField(state, f, secondKey(slot.target), "fullName", "Mara Născocită");
      expect(secondFilled(state, f, slot.target)).toBe(true);
      // Prima persoană a părții nu se schimbă.
      expect(partyOf(state, f, slot.target)).toEqual(partyOf(start, f, slot.target));
      // A doua apăsare pe „Adaugă” nu șterge ce s-a completat.
      expect(addSecond(state, f, slot.target)).toBe(state);
    }
    expect(Object.keys(state.draft.second ?? {})).toEqual(info.slots.map((slot) => slot.target));
    const labels = reviewRows(state, f).map((row) => row.label);
    for (const slot of info.slots) expect(labels.slice(labels.indexOf(slot.label), labels.indexOf(slot.label) + 2)).toEqual([slot.label, slot.second!.label]);
    expect(reviewRows(state, f).find((row) => row.label === info.slots[0]!.second!.label)?.value).toBe("Mara Născocită · fără date de act");
    // Scoasă de pe fiecare parte: cererea este din nou exact cea cu o singură persoană.
    for (const slot of info.slots) state = dropSecond(state, slot.target);
    expect(state.draft).toEqual(start.draft);
    expect("second" in state.draft).toBe(false);
    expect(state.info).toEqual(start.info);
    expect(reviewRows(state, f)).toEqual(reviewRows(start, f));
  }
  expect(DROP_SECOND_QUESTION).toBe("Renunți la a doua persoană?");
});

test("DP2 — un server mai vechi nu spune că partea admite a doua persoană: aplicația nu adaugă nimic", () => {
  const f = form();
  const old: ContractForm = { ...f, kinds: f.kinds.map((info) => ({ ...info, slots: info.slots.map(({ second: _second, ...slot }) => slot) })) };
  const state = startContract(old);
  expect(addSecond(state, old, "tenant")).toBe(state);
  expect(reviewRows(state, old).map((row) => row.label)).not.toContain("Al doilea chiriaș");
  // O parte care nu ține de tipul ales nu primește a doua persoană.
  expect(addSecond(startContract(f), f, "client")).toEqual(startContract(f));
});

test("DP2 — a doua persoană: contact, citirea actului, verificare și legătură, ca la prima", () => {
  const f = form();
  let state = addSecond(applyContact(startContract(f), f, "tenant", CONTACT, true), f, "tenant");
  const key = secondKey("tenant");
  state = applyContact(state, f, key, OTHER_CONTACT, true);
  expect(partyOf(state, f, key)).toMatchObject({ fullName: "Mara Născocită", email: "mara@exemplu.test", contactId: OTHER_CONTACT.id });
  expect(partyInfo(state, key)).toMatchObject({ contactName: "Mara Născocită", canSaveIdentity: true });
  state = applyScan(state, f, key, SCAN_2);
  expect(partyOf(state, f, key)).toMatchObject({ fullName: "Născocită Mara", cnp: "9000303987657", idNumber: "900003", scanned: true, pending: ["idIssuer"], needsAddress: true, saveIdentity: true });
  expect(fieldBadge(state, f, key, "idIssuer")).toBe("pending");
  expect(fieldBadge(state, f, key, "cnp")).toBe("verified");
  expect(partyWaits(state, f, key)).toBe(true);
  // Prima persoană nu a primit nimic din actul celei de-a doua.
  expect(partyOf(state, f, "tenant")).toMatchObject({ fullName: "Ion Fictiv", contactId: CONTACT.id });
  expect(partyOf(state, f, "tenant").scanned).toBeUndefined();
  expect(fieldBadge(state, f, "tenant", "cnp")).toBeNull();
  state = setSaveIdentity(state, f, key, false);
  expect(partyOf(state, f, key).saveIdentity).toBe(false);
  const confirmed = setPartyField(confirmScan(state, f, key), f, key, "address", "Bd. Plăsmuit nr. 3");
  expect(partyWaits(confirmed, f, key)).toBe(false);
  const unlinked = unlinkContact(confirmed, f, key);
  expect(partyOf(unlinked, f, key).contactId).toBeUndefined();
  expect(partyOf(unlinked, f, key).fullName).toBe("Născocită Mara");
  expect(partyInfo(unlinked, key).contactName).toBeNull();
  // Proprietarul de la închiriere nu se leagă de un contact, nici a doua persoană a lui.
  const owner = applyContact(addSecond(startContract(f), f, "landlord"), f, secondKey("landlord"), OTHER_CONTACT, kindInfo(f, "rent_agreement").slots[0]!.second!.linkable);
  expect(partyOf(owner, f, secondKey("landlord")).contactId).toBeUndefined();
  // Verificarea finală nu scrie numerele din actul niciuneia.
  expect(JSON.stringify(reviewRows(state, f))).not.toContain("9000303987657");
  expect(reviewRows(state, f).find((row) => row.label === "Al doilea chiriaș")?.value).toBe("Născocită Mara · act completat");
  // Un formular cu a doua persoană schimbată e o cerere nouă; același formular păstrează cererea.
  let n = 0;
  const first = requestFor(null, state.draft, () => `cerere-${++n}`);
  expect(requestFor(first, state.draft, () => `cerere-${++n}`)).toBe(first);
  expect(requestFor(first, confirmed.draft, () => `cerere-${++n}`).id).toBe("cerere-2");
});

test("DP2 — fotografia actului celei de-a doua persoane: ștearsă la reușită, la eroare și la renunțare; nimic din ea nu rămâne în formular", async () => {
  const f = form();
  const key = secondKey("tenant");
  const files = new Set<string>();
  const camera = () => { const uri = `file:///cache/act-persoana-2-${files.size}.jpg`; files.add(uri); return uri; };
  const copy = (n: number) => { const uri = `file:///cache/copie-persoana-2-${n}-${files.size}.jpg`; files.add(uri); return uri; };
  const remove = async (uri: string) => void files.delete(uri);
  // Reușită: fotografia devine text în memorie, fișierele dispar, iar citirea completează a doua persoană.
  const text = await shrinkIdPhoto(camera(), async () => ({ uri: copy(1), base64: "FOTOGRAFIE-ACT-2" }), remove, 100);
  expect(text).toBe("FOTOGRAFIE-ACT-2");
  expect([...files]).toEqual([]);
  let state = applyScan(addSecond(startContract(f), f, "tenant"), f, key, SCAN_2);
  expect(partyOf(state, f, key).scanned).toBe(true);
  // Formularul (singurul lucru trimis și ținut în ecran) nu conține fotografia.
  expect(JSON.stringify(state)).not.toContain("FOTOGRAFIE-ACT-2");
  // Eroare la pregătire: tot ce s-a făcut până atunci se șterge, iar a doua persoană rămâne cum era.
  const before = state;
  let tries = 0;
  const failed = await shrinkIdPhoto(camera(), async (step) => { if (++tries === 2) throw new Error("resize failed"); return { uri: copy(step.edge), base64: "x".repeat(500) }; }, remove, 100).then(() => "gata", () => "eroare");
  expect(failed).toBe("eroare");
  expect([...files]).toEqual([]);
  state = applyScan(state, f, key, { ...SCAN_2, read: false, message: "Actul nu a putut fi citit." });
  expect(state).toBe(before);
  // Renunțare la fotografie: nu s-a ales nimic, nu rămâne nimic.
  expect(await shrinkIdPhoto(null, async () => ({ uri: copy(9), base64: "x" }), remove, 100)).toBeNull();
  expect([...files]).toEqual([]);
  // Renunțare la a doua persoană cât fotografia se pregătește sau actul se citește: fișierele se șterg oricum,
  // iar citirea sosită mai târziu nu o readuce și nu atinge prima persoană.
  const pending = shrinkIdPhoto(camera(), async () => ({ uri: copy(2), base64: "FOTOGRAFIE-ACT-2" }), remove, 100);
  const dropped = dropSecond(state, "tenant");
  await pending;
  expect([...files]).toEqual([]);
  const late = applyScan(dropped, f, key, SCAN_2);
  expect(late).toBe(dropped);
  expect(hasSecond(late, "tenant")).toBe(false);
  expect(late.info[key]).toBeUndefined();
  expect(JSON.stringify(late)).not.toContain("9000303987657");
  expect(applyContact(dropped, f, key, OTHER_CONTACT, true)).toBe(dropped);
});
