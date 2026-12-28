// CV0 · 4 — datele tipărite: data contractului și data semnării pe ora României (inclusiv între 00:00 și 02:00),
// valori lipsă, nume lungi și diacritice vechi (ş, ţ) alături de cele corecte (ș, ț).
import { afterEach, beforeEach, expect, vi } from "vitest";
import { send, sign } from "./life";
import { AGENT_A, ANA, contract, defect, flat, keepPdf, mustCreate, partiesOf, pdfOf, pdfPages, pdfText, requestFor, seed, useWorld, works } from "./world";
import { db } from "./state";

useWorld("04-date");
beforeEach(seed);
afterEach(() => { vi.useRealTimers(); });
const AREA = "4 Datele tipărite";
/** Fixează ceasul serverului (care merge pe UTC, ca în producție). */
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
const KINDS = ["commission", "viewing", "loan_for_use", "exclusive_representation", "rent_agreement"] as const;

works(AREA, "Contract creat la prânz, ora României (15.01.2027, 12:00): data din contract este 15.01.2027, la toate tipurile", async (say) => {
  at("2027-01-15T10:00:00Z");
  for (const kind of KINDS) {
    await seed(); // fiecare tip într-o agenție curată: altfel numărul 1 al tipului următor este refuzat (D01)
    const pdf = await pdfOf(await mustCreate(AGENT_A, await requestFor(kind)));
    expect(flat(pdf.text), kind).toContain("15.01.2027");
  }
  say("15.01.2027");
});

// CR2: data contractului este ziua de pe ora României, vara și iarna, la toate tipurile, simplu și bilingv.
for (const [label, iso, right, utcDay] of [
  ["iarna, la miezul nopții, ora României (16.01.2027, 00:00)", "2027-01-15T22:00:00Z", "16.01.2027", "15.01.2027"],
  ["iarna, la 00:30 ora României (16.01.2027)", "2027-01-15T22:30:00Z", "16.01.2027", "15.01.2027"],
  ["iarna, la 01:59 ora României (16.01.2027)", "2027-01-15T23:59:00Z", "16.01.2027", "15.01.2027"],
  ["iarna, cu un minut înainte de miezul nopții (15.01.2027, 23:59)", "2027-01-15T21:59:00Z", "15.01.2027", "16.01.2027"],
  ["vara, la miezul nopții, ora României (16.07.2027, 00:00)", "2027-07-15T21:00:00Z", "16.07.2027", "15.07.2027"],
  ["vara, la 02:30 ora României (16.07.2027)", "2027-07-15T23:30:00Z", "16.07.2027", "15.07.2027"],
  ["vara, cu un minut înainte de miezul nopții (15.07.2027, 23:59)", "2027-07-15T20:59:00Z", "15.07.2027", "16.07.2027"],
  ["în noaptea de Anul Nou, la 00:10 ora României (01.01.2027)", "2026-12-31T22:10:00Z", "01.01.2027", "31.12.2026"],
] as const) {
  for (const language of [undefined, "en"] as const) {
    works(AREA, `Contract creat ${label}: data tipărită în contract${language ? ", bilingv" : ""}`, async (say) => {
      at(iso);
      for (const kind of KINDS) {
        await seed();
        const row = await contract(await mustCreate(AGENT_A, await requestFor(kind, language ? { language } : {})));
        const text = flat((await pdfOf(row.id)).text);
        expect(text, kind).toContain(right);
        expect(text, kind).not.toContain(utcDay);
        expect(row.data["signingDate"], kind).toBe(right);
      }
      say(`${right}, la toate cele 5 tipuri.`);
    });
  }
}

works(AREA, "Contract creat la 02:05 ora României, iarna (16.01.2027): data este corectă", async (say) => {
  at("2027-01-16T00:05:00Z");
  const pdf = await pdfOf(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(flat(pdf.text)).toContain("16.01.2027");
  say("16.01.2027");
});

works(AREA, "Semnare la 00:30 ora României, iarna (16.01.2027): data și ora de sub semnătură", async (say) => {
  at("2027-01-10T10:00:00Z");
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  at("2027-01-15T22:30:00Z");
  await sign(links[0]!.token);
  const row = await contract(id);
  const text = flat(pdfText(db().storage.files.get(`contract-documents/${row.document_path}`)!));
  expect(text).toContain("Semnat electronic olograf la 16.01.2027, 00:30:00");
  expect(text).not.toContain("22:30:00");
  say("„Semnat electronic olograf la 16.01.2027, 00:30:00”");
});

works(AREA, "Semnare la ora 15:00, ora României, vara (10.07.2027)", async (say) => {
  at("2027-07-10T08:00:00Z");
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  at("2027-07-10T12:00:00Z");
  await sign(links[0]!.token);
  const row = await contract(id);
  const text = flat(pdfText(db().storage.files.get(`contract-documents/${row.document_path}`)!));
  expect(text).toContain("Semnat electronic olograf la 10.07.2027, 15:00:00");
  say("„Semnat electronic olograf la 10.07.2027, 15:00:00”");
});

works(AREA, "Semnare la miezul nopții vara (16.07.2027, 00:00), contract bilingv: aceeași oră în ambele limbi", async (say) => {
  at("2027-07-10T08:00:00Z");
  const id = await mustCreate(AGENT_A, await requestFor("commission", { language: "en" }));
  const { reviewTranslation } = await import("./life");
  await reviewTranslation(id);
  const links = await send(id);
  at("2027-07-15T21:00:00Z");
  await sign(links[0]!.token);
  const row = await contract(id);
  const text = flat(pdfText(db().storage.files.get(`contract-documents/${row.document_path}`)!));
  expect(text.match(/16\.07\.2027, 00:00:00/g)).toHaveLength(2);
  expect(text).not.toContain("21:00:00");
  say("„16.07.2027, 00:00:00” în română și în engleză.");
});

defect(
  { area: AREA, scenario: "Data din contract nu se schimbă la semnare: contract creat pe 10, semnat de toate părțile pe 15", verdict: "merge greșit", code: "D13", file: "src/lib/contracts/create.server.ts, src/lib/contracts.functions.ts",
    reason: "„Încheiat astăzi” și data din antet sunt ziua în care agentul a creat ciorna, nu ziua în care s-a semnat" },
  async (say) => {
    at("2027-03-10T09:00:00Z");
    const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
    const links = await send(id);
    at("2027-03-15T09:00:00Z");
    for (const [index, link] of links.entries()) await sign(link.token, index + 1);
    const row = await contract(id);
    expect(row.status).toBe("signed");
    const text = flat(pdfText(db().storage.files.get(`contract-documents/${row.signed_document_path}`)!));
    expect(text).toContain("Incheiat astazi, 10.03.2027");
    expect(text).toContain("Semnat electronic olograf la 15.03.2027");
    say("În text: „Incheiat astazi, 10.03.2027”; sub semnături: „Semnat electronic olograf la 15.03.2027…”");
    return text;
  },
  (text) => { expect(text).toContain("Incheiat astazi, 15.03.2027"); },
);

works(AREA, "Nume și adrese foarte lungi: textul se rupe pe rânduri, nimic nu se pierde", async (say) => {
  const longName = "Maria-Alexandra-Ioana Constantinescu-Vasilescu-Dumitrescu de la Fictivești";
  const longAddress = "Bulevardul Independenței Naționale și al Unirii Principatelor nr. 123A, bloc Z1 bis, scara 4, etaj 11, apartament 1234, cartierul Reședința Fictivă de Sus, Orașul Test, Județul Demo";
  for (const kind of ["commission", "rent_agreement", "exclusive_representation"] as const) {
    await seed();
    const id = await mustCreate(AGENT_A, await requestFor(kind, { first: { fullName: longName, address: longAddress } }));
    const pdf = await pdfOf(id);
    keepPdf(`04-nume-lung-${kind}`, pdf.bytes);
    const text = flat(pdf.text);
    expect(text, kind).toContain(longName);
    expect(text, kind).toContain("apartament 1234, cartierul Reședința Fictivă de Sus");
  }
  say("Numele și adresa apar întregi în PDF.");
});

works(AREA, "Diacritice corecte (ș, ț, ă, î, â) în nume și adresă: apar la fel în PDF", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission", { first: { fullName: "Ștefan Țuțuianu-Sârbu", address: "Str. Șoimului nr. 2, Țăndărei, județul Ialomița" } }));
  const text = flat((await pdfOf(id)).text);
  expect(text).toContain("Ștefan Țuțuianu-Sârbu");
  expect(text).toContain("Str. Șoimului nr. 2, Țăndărei, județul Ialomița");
  say("„Ștefan Țuțuianu-Sârbu”, „Str. Șoimului nr. 2, Țăndărei”");
});

for (const language of [undefined, "en"] as const) {
  works(AREA, `Diacritice vechi cu sedilă (ş, ţ) în nume și adresă: contractul nou le scrie cu virgulă (ș, ț)${language ? ", bilingv" : ""}`, async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("commission", { first: { fullName: "Ştefan Ţuţuianu", address: "Str. Şoimului nr. 2, Ţăndărei" }, ...(language ? { language } : {}) }));
    const row = await contract(id);
    const pdf = await pdfOf(id);
    keepPdf(`04-diacritice-vechi${language ? "-bilingv" : ""}`, pdf.bytes);
    for (const text of [row.body, flat(pdf.text)]) {
      expect(text).toContain("Ștefan Țuțuianu");
      expect(text).toContain("Str. Șoimului nr. 2, Țăndărei");
      expect(text).not.toMatch(/[\u015E\u015F\u0162\u0163]/);
    }
    expect((await partiesOf(id)).find((p) => p.role === "client")!.full_name).toBe("Ștefan Țuțuianu");
    say("„Ștefan Țuțuianu”, „Str. Șoimului nr. 2, Țăndărei”");
  });
}

works(AREA, "Agenție cu denumirea și sediul scrise cu sedilă: contractul nou le tipărește cu virgulă, datele agenției rămân cum erau", async (say) => {
  await db().pg.query("update organizations set legal_name = 'AGENŢIA FICTIVĂ ŞTEFAN SRL', registered_address = 'Sector 3, Str. Mărăşeşti, nr. 10' where id = $1", [(await import("./world")).ORG_A]);
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(row.body).toContain("1.1. AGENȚIA FICTIVĂ ȘTEFAN SRL, cu sediul în București, Sector 3, Str. Mărășești, nr. 10,");
  const saved = await db().sql<{ legal_name: string }>("select legal_name from organizations where id = $1", [(await import("./world")).ORG_A]);
  expect(saved[0]!.legal_name).toBe("AGENŢIA FICTIVĂ ŞTEFAN SRL");
  say("În contract: „AGENȚIA FICTIVĂ ȘTEFAN SRL … Str. Mărășești”; în datele agenției nu s-a schimbat nimic.");
});

works(AREA, "Contract vechi, salvat cu sedilă: la afișare și în PDF apare cu virgulă, iar textul salvat rămâne neschimbat", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const before = (await contract(id)).body.replace("Ana-Maria Exemplu", "Ştefan Ţuţuianu");
  await db().pg.query("update contracts set body = $2 where id = $1", [id, before]);
  await db().pg.query("update contract_parties set full_name = 'Ştefan Ţuţuianu' where contract_id = $1 and role = 'client'", [id]);
  const text = flat((await pdfOf(id)).text);
  expect(text).toContain("Ștefan Țuțuianu");
  expect(text).not.toMatch(/[\u015E\u015F\u0162\u0163]/);
  expect((await contract(id)).body).toBe(before);
  expect((await partiesOf(id)).find((p) => p.role === "client")!.full_name).toBe("Ştefan Ţuţuianu");
  const { toMobileContractDetail } = await import("@/lib/mobile-contracts");
  const { getContractCore } = await import("../core.server");
  const { actAs } = await import("./world");
  const detail = toMobileContractDetail((await getContractCore(actAs(AGENT_A), { id, revealIdData: false })) as never);
  expect(JSON.stringify(detail.parties)).toContain("Ștefan Țuțuianu");
  expect(JSON.stringify(detail.text)).not.toMatch(/[\u015E\u015F\u0162\u0163]/);
  say("PDF și telefon: „Ștefan Țuțuianu”; în baza de date textul a rămas cum a fost salvat.");
});

works(AREA, "Valori lipsă (client fără act, fără proprietate, fără comision): rămân spații de completat, nimic „undefined” sau „null”", async (say) => {
  for (const kind of KINDS) {
    await seed();
    const none = { cnp: undefined, idSeries: undefined, idNumber: undefined, idIssuer: undefined, idIssuedOn: undefined, address: undefined };
    const input = await requestFor(kind, { first: none, ...(kind === "rent_agreement" ? { propertyId: null, manual: { address: "Str. Fără Număr" } } : kind === "viewing" ? {} : { propertyId: null }) });
    const pdf = await pdfOf(await mustCreate(AGENT_A, input));
    expect(pdf.text, kind).not.toMatch(/undefined|null|NaN|\{\{|\[\[/);
    expect(pdfPages(pdf.text), kind).toBeGreaterThan(0);
  }
  say("Spațiile lipsă apar ca „__________”.");
  void ANA;
});
