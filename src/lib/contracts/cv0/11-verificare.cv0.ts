// CV0 · 11 — CR4: verificarea dinaintea semnării. Pe un contract completat în întregime din CRM nu semnalează nimic,
// la toate cele cinci modele, simplu și bilingv; greșelile puse intenționat sunt găsite.
import { beforeEach, expect } from "vitest";
import { encryptPii } from "../crypto.server";
import type { ContractKind } from "../templates";
import { editBody } from "./life";
import { db } from "./state";
import { AGENT_A, ANA, C_ANA, C_ION, ION, ORG_A, P1, actAs, contract, mustCreate, partiesOf, requestFor, seed, templateId, useWorld, works, type Person, type RequestOptions } from "./world";

useWorld("11-verificare");
beforeEach(seed);
const AREA = "11 Verificarea dinaintea semnării";
const KINDS: [ContractKind, string][] = [["rent_agreement", "Închiriere"], ["viewing", "Vizionare"], ["commission", "Comision"], ["loan_for_use", "Comodat"], ["exclusive_representation", "Reprezentare exclusivă"]];

async function storedIdentity(contactId: string, p: Person) {
  const { error } = await db().admin.from("contact_identities").insert({
    contact_id: contactId, doc_type: "ci", full_name: p.fullName, birth_date: "1990-01-01", citizenship: "română", id_issuer: p.idIssuer, id_issued_on: "2021-03-11",
    address: p.address, address_source: "act", extracted_at: "2026-12-01T10:00:00Z", confirmed_by: AGENT_A,
    cnp_enc: encryptPii(p.cnp), id_series_enc: encryptPii(p.idSeries), id_number_enc: encryptPii(p.idNumber),
  });
  if (error) throw new Error(error.message);
}
type Issue = { field: string; kind: string; message: string };
async function check(contractId: string): Promise<Issue[]> {
  actAs(AGENT_A);
  const { checkContractBeforeSigning } = await import("../check.functions");
  return (await (checkContractBeforeSigning as unknown as (input: { data: unknown }) => Promise<{ issues: Issue[]; checked: number }>)({ data: { id: contractId } })).issues;
}
const messages = async (contractId: string) => (await check(contractId)).map((issue) => issue.message);

/** Un contract completat în întregime din CRM: proprietate, părți legate de contacte, acte confirmate, prețul proprietății. */
async function fromCrm(kind: ContractKind, options: RequestOptions = {}) {
  await storedIdentity(C_ANA, ANA);
  await storedIdentity(C_ION, ION);
  const input = (await requestFor(kind, { ...options, overrides: { ...(kind === "rent_agreement" ? { price: 98765.5 } : {}), ...options.overrides } })) as { parties: { fullName: string; contactId?: string }[] };
  for (const party of input.parties) {
    if (party.fullName === ANA.fullName) party.contactId = C_ANA;
    if (party.fullName === ION.fullName) party.contactId = C_ION;
  }
  return mustCreate(AGENT_A, { ...input, contactId: kind === "viewing" ? C_ION : C_ANA });
}

/* ---------------- nicio semnalare falsă ---------------- */

for (const [kind, name] of KINDS) for (const language of [undefined, "en"]) {
  works(AREA, `${name}, ${language ? "română + engleză" : "doar română"}, completat în întregime din CRM: nicio semnalare`, async (say) => {
    const id = await fromCrm(kind, language ? { language } : {});
    expect(await check(id)).toEqual([]);
    // La fel după ce contractul pleacă la semnat și primește numărul tipărit.
    const row = await contract(id);
    expect(row.body).not.toMatch(/\{\{|_{3,}/);
    say("Nicio semnalare.");
  });
}

works(AREA, "Comisionul proprietății scris „3”, „3%” sau cu „+ TVA din prețul de vânzare”, cum îl completează fereastra „Document nou”: nicio semnalare", async (say) => {
  for (const commission of ["3%", "3% + TVA din prețul de vânzare", "3% + TVA din prețul de închiriere"]) {
    await seed();
    expect(await check(await fromCrm("commission", { commission }))).toEqual([]);
  }
  say("Nicio semnalare.");
});

works(AREA, "Șablonul agenției cu linii de completat de mână scrise în el: liniile nu sunt semnalate, dar o valoare lipsă este", async (say) => {
  const platform = await db().sql<{ body: string }>("select body from contract_templates where id = $1", [await templateId("commission")]);
  const own = await db().admin.from("contract_templates")
    .insert({ organization_id: ORG_A, kind: "commission", name: "Comision propriu", body: `${platform[0]!.body}\n\nObservații scrise de mână: ______________________________\nPredat chei: ________`, is_active: true })
    .select("id").single();
  expect(own.error).toBeNull();
  const templateOwn = (own.data as { id: string }).id;
  const full = await fromCrm("commission", { overrides: { templateId: templateOwn } });
  expect((await contract(full)).body).toContain("Observații scrise de mână: ______________________________");
  expect(await check(full)).toEqual([]);
  await seed();
  const own2 = await db().admin.from("contract_templates")
    .insert({ organization_id: ORG_A, kind: "commission", name: "Comision propriu", body: `${platform[0]!.body}\n\nObservații scrise de mână: ______________________________`, is_active: true })
    .select("id").single();
  const missing = await mustCreate(AGENT_A, await requestFor("commission", { overrides: { templateId: (own2.data as { id: string }).id }, first: { cnp: undefined, idIssuer: undefined, idIssuedOn: undefined, idSeries: undefined, idNumber: undefined } }));
  expect(await messages(missing)).toContain("Textul documentului conține spații necompletate.");
  say("Liniile din șablon trec; valoarea lipsă: „Textul documentului conține spații necompletate.”");
});

/* ---------------- greșelile reale rămân semnalate ---------------- */

works(AREA, "Prețul proprietății s-a schimbat după creare: semnalat, la toate modelele care au proprietate", async (say) => {
  for (const [kind] of KINDS.filter(([kind]) => kind !== "viewing")) {
    await seed();
    const id = await fromCrm(kind);
    await db().pg.query("update properties set price = 91000 where id = $1", [P1]);
    expect(await messages(id), kind).toEqual(["Preț: nu corespunde cu proprietatea asociată."]);
  }
  say("Preț: nu corespunde cu proprietatea asociată.");
});

works(AREA, "Comisionul din contract diferă de cel al proprietății: semnalat", async (say) => {
  const id = await fromCrm("commission", { commission: "5% + TVA din prețul de vânzare" });
  expect(await messages(id)).toEqual(["Comision: nu corespunde cu proprietatea asociată."]);
  await seed();
  const exclusive = await fromCrm("exclusive_representation", { commission: "4" });
  expect(await messages(exclusive)).toEqual(["Comision: nu corespunde cu proprietatea asociată."]);
  say("Comision: nu corespunde cu proprietatea asociată.");
});

works(AREA, "Adresa din contract diferă de a proprietății (comodat, închiriere) sau proprietatea și-a schimbat adresa (comision): semnalat", async (say) => {
  const loan = await fromCrm("loan_for_use", { c5: { propertyAddress: "Str. Cu Totul Alta nr. 1, Orașul Test" } });
  expect(await messages(loan)).toEqual(["Adresă proprietate: nu corespunde cu proprietatea asociată."]);
  await seed();
  const rent = await fromCrm("rent_agreement");
  await db().pg.query("update properties set address = 'Str. Schimbată nr. 7' where id = $1", [P1]);
  expect(await messages(rent)).toEqual(["Adresă proprietate: nu corespunde cu proprietatea asociată."]);
  await seed();
  const commission = await fromCrm("commission");
  await db().pg.query("update properties set address = 'Str. Schimbată nr. 7' where id = $1", [P1]);
  expect(await messages(commission)).toEqual(["Adresă proprietate: valoarea din datele contractului nu apare în textul documentului."]);
  say("Adresă proprietate: nu corespunde cu proprietatea asociată.");
});

works(AREA, "Numele, adresa sau CNP-ul unei părți diferă de contact și de actul confirmat: semnalate, fără valori în mesaj", async (say) => {
  for (const [kind] of KINDS) {
    await seed();
    const first = kind === "viewing" ? C_ION : C_ANA;
    const id = await fromCrm(kind);
    await db().pg.query("update contacts set last_name = 'Altnume' where id = $1", [first]);
    await db().pg.query("update contact_identities set address = 'Altă adresă nr. 1', cnp_enc = $2 where contact_id = $1", [first, encryptPii("1900101123457")]);
    const issues = await check(id);
    expect(issues.map((issue) => issue.message).sort(), kind).toEqual([
      "Adresă semnatar: nu corespunde cu identitatea confirmată din act.", "CNP/CUI semnatar: nu corespunde cu identitatea confirmată din act.", "Nume semnatar: nu corespunde cu contactul asociat.",
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/1900101123457|29\d{11}|Altnume|Altă adresă/);
  }
  say("Nume, adresă și CNP semnalate, fără valorile lor.");
});

works(AREA, "O parte nelegată de un contact și o parte fără act confirmat: semnalate; agentul agenției nu este semnalat niciodată", async (say) => {
  await storedIdentity(C_ION, ION);
  const input = (await requestFor("loan_for_use")) as { parties: { fullName: string; contactId?: string }[] };
  for (const party of input.parties) if (party.fullName === ION.fullName) party.contactId = C_ION;
  const loan = await mustCreate(AGENT_A, input);
  expect(await messages(loan)).toEqual(["Partea contractului nu are un contact asociat."]);
  await seed();
  const input2 = (await requestFor("commission", { first: { contactId: C_ANA } })) as Record<string, unknown>;
  const commission = await mustCreate(AGENT_A, { ...input2, contactId: C_ANA });
  expect((await partiesOf(commission)).map((party) => party.role)).toContain("agent");
  const found = await messages(commission);
  expect(found).toContain("Nu există un act scanat confirmat pentru această parte.");
  expect(found.filter((message) => message === "Partea contractului nu are un contact asociat.")).toEqual([]);
  say("Partea contractului nu are un contact asociat. · Nu există un act scanat confirmat pentru această parte.");
});

works(AREA, "Textul editat de agent pierde numele părții sau prețul: semnalat", async (say) => {
  const id = await fromCrm("exclusive_representation");
  const row = await contract(id);
  await editBody(id, row.body.split(ANA.fullName).join("Persoană Greșită").split("98.765,50").join("90.000"), row.title);
  expect((await messages(id)).sort()).toEqual([
    "Nume semnatar: valoarea din datele contractului nu apare în textul documentului.", "Preț: valoarea din datele contractului nu apare în textul documentului.",
  ]);
  say("Nume semnatar și preț: valoarea din datele contractului nu apare în textul documentului.");
});

works(AREA, "Textul are un câmp de șablon rămas necompletat sau o linie de completat: semnalat", async (say) => {
  const id = await fromCrm("commission");
  const row = await contract(id);
  await editBody(id, `${row.body}\n\n10.1. Predarea se face la {{client.adresa}}, în data de __________.`, row.title);
  expect((await messages(id)).sort()).toEqual(["Documentul conține câmpuri de șablon necompletate.", "Textul documentului conține spații necompletate."]);
  say("Documentul conține câmpuri de șablon necompletate. · Textul documentului conține spații necompletate.");
});

works(AREA, "Fără proprietate (în afara fișei de vizionare) și CUI-ul agenției schimbat după creare: semnalate", async (say) => {
  await storedIdentity(C_ANA, ANA);
  await storedIdentity(C_ION, ION);
  const input = (await requestFor("loan_for_use", { propertyId: null })) as { parties: { fullName: string; contactId?: string }[] };
  for (const party of input.parties) party.contactId = party.fullName === ANA.fullName ? C_ANA : C_ION;
  const id = await mustCreate(AGENT_A, input);
  // Fără proprietate, textul comodatului rămâne și cu datele ei de completat.
  expect(await messages(id)).toEqual(["Contractul nu are o proprietate asociată.", "Textul documentului conține spații necompletate."]);
  await seed();
  const commission = await fromCrm("commission");
  await db().pg.query("update organizations set cui = 'RO11111111' where id = $1", [ORG_A]);
  expect(await messages(commission)).toEqual(["CUI agenție: nu corespunde cu datele agenției."]);
  say("Contractul nu are o proprietate asociată. · CUI agenție: nu corespunde cu datele agenției.");
});
