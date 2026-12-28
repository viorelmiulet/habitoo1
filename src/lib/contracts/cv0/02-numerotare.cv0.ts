// CV0 · 2 — numerotarea: primul contract din fiecare tip, mai multe tipuri în aceeași zi, serii, contract anulat,
// număr de început mai mare, două cereri simultane, agenții diferite.
import { beforeEach, expect } from "vitest";
import { cv0, db } from "./state";
import { ADMIN_A, ADMIN_B, AGENT_A, P_B, actAs, contract, createOnSite, flat, mustCreate, pdfOf, requestFor, seed, useWorld, withSameNumber, works } from "./world";

useWorld("02-numerotare");
beforeEach(seed);
const AREA = "2 Numerotare";
const TAKEN = "Numărul contractului este deja folosit în agenția ta.";
// CR1 (D01 reparat): numărul tipărit este unic pe agenție, tip, serie și număr; indexul vechi, pe agenție și număr, a fost scos.

async function saveSeries(userId: string, kind: string, series: string, nextNumber: number): Promise<string | null> {
  actAs(userId);
  const { saveContractNumberSeries } = await import("../numbering.functions");
  try {
    await (saveContractNumberSeries as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { kind, series, nextNumber } });
    return null;
  } catch (error) { return error instanceof Error ? error.message : String(error); }
}
async function cancel(userId: string, contractId: string) {
  actAs(userId);
  const { cancelContract } = await import("@/lib/contracts.functions");
  await (cancelContract as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { id: contractId } });
}
const printed = async (contractId: string) => { const row = await contract(contractId); return { series: row.doc_series, number: row.doc_number, internal: row.number, body: row.body, data: row.data }; };
const count = async () => (await db().sql("select id from contracts")).length;

works(AREA, "Primul contract de comision al agenției primește nr. 1, fără serie", async (say) => {
  const made = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([made.series, made.number]).toEqual(["", 1]);
  expect(made.body.split("\n")[1]).toMatch(/^nr\. 1 din \d{2}\.\d{2}\.\d{4}$/);
  expect(made.internal).toMatch(/^CT-\d{4}-0001$/);
  say(`Tipărit „${made.body.split("\n")[1]}”; număr intern ${made.internal}.`);
});

for (const second of ["exclusive_representation", "viewing"] as const) {
  works(AREA, `Primul contract de ${second === "viewing" ? "vizionare" : "reprezentare exclusivă"}, după un contract de comision cu nr. 1, primește tot nr. 1`, async (say) => {
    await mustCreate(AGENT_A, await requestFor("commission"));
    const made = await printed(await mustCreate(AGENT_A, await requestFor(second)));
    expect([made.series, made.number]).toEqual(["", 1]);
    expect(await count()).toBe(2);
    expect(await db().sql("select kind, next_number from contract_number_series order by kind")).toEqual([{ kind: "commission", next_number: 2 }, { kind: second, next_number: 2 }]);
    say("Creat cu „nr. 1”; fiecare tip are numerotarea lui.");
  });
}

works(AREA, "Închirierea și comodatul nu au număr tipărit și nu se lovesc de numerele altor tipuri", async (say) => {
  await mustCreate(AGENT_A, await requestFor("commission"));
  const rent = await printed(await mustCreate(AGENT_A, await requestFor("rent_agreement")));
  const loan = await printed(await mustCreate(AGENT_A, await requestFor("loan_for_use")));
  expect([rent.number, rent.data["contractNumber"], loan.number, loan.data["contractNumber"]]).toEqual([null, "", null, ""]);
  expect([rent.internal.slice(-4), loan.internal.slice(-4)]).toEqual(["0002", "0003"]);
  say("Create; au doar numărul intern, care nu se tipărește.");
});

works(AREA, "Mai multe tipuri în aceeași zi: trei contracte de comision, apoi unul de vizionare și unul de reprezentare", async (say) => {
  for (let i = 0; i < 3; i += 1) await mustCreate(AGENT_A, await requestFor("commission"));
  const viewing = await printed(await mustCreate(AGENT_A, await requestFor("viewing")));
  const exclusive = await printed(await mustCreate(AGENT_A, await requestFor("exclusive_representation")));
  const fourth = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([viewing.number, exclusive.number, fourth.number]).toEqual([1, 1, 4]);
  say("Vizionarea și reprezentarea primesc „nr. 1”, comisionul următor „nr. 4”.");
});

works(AREA, "Număr de început mai mare pentru al doilea tip (ocolire): contractul se creează", async (say) => {
  await mustCreate(AGENT_A, await requestFor("commission"));
  expect(await saveSeries(ADMIN_A, "exclusive_representation", "", 100)).toBeNull();
  const made = await printed(await mustCreate(AGENT_A, await requestFor("exclusive_representation")));
  expect(made.number).toBe(100);
  say("Reprezentarea exclusivă primește nr. 100.");
});

works(AREA, "Două tipuri ajung la același număr mai târziu (comisionul ajunge la nr. 100, folosit de reprezentare)", async (say) => {
  expect(await saveSeries(ADMIN_A, "exclusive_representation", "", 100)).toBeNull();
  await mustCreate(AGENT_A, await requestFor("exclusive_representation"));
  expect(await saveSeries(ADMIN_A, "commission", "", 100)).toBeNull();
  const made = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(made.number).toBe(100);
  say("Ambele au „nr. 100”, fiecare în tipul lui.");
});

works(AREA, "Serie schimbată: serie nouă „MVA” la comision, după un contract de comision fără serie cu nr. 1", async (say) => {
  await mustCreate(AGENT_A, await requestFor("commission"));
  expect(await saveSeries(ADMIN_A, "commission", "MVA", 1)).toBeNull();
  const made = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([made.series, made.number]).toEqual(["MVA", 1]);
  expect(made.body.split("\n")[1]).toMatch(/^seria MVA nr\. 1 din /);
  // Înapoi la numerotarea fără serie: numărul 1 al ei rămâne ocupat.
  expect(await saveSeries(ADMIN_A, "commission", "", 1)).toBe("Numărul de început trebuie să fie mai mare decât 1 (ultimul număr folosit în această serie).");
  say("Tipărit „seria MVA nr. 1”, lângă vechiul „nr. 1” fără serie.");
});

works(AREA, "Serie „MVA” de la primul contract", async (say) => {
  expect(await saveSeries(ADMIN_A, "commission", " MVA ", 1)).toBeNull();
  const made = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([made.series, made.number]).toEqual(["MVA", 1]);
  expect(made.body.split("\n")[1]).toMatch(/^seria MVA nr\. 1 din /);
  const pdf = await pdfOf((await db().sql<{ id: string }>("select id from contracts"))[0]!.id);
  expect(flat(pdf.text)).toContain("seria MVA nr. 1 din");
  say(`Tipărit „${made.body.split("\n")[1]}”.`);
});

works(AREA, "Serie schimbată la mijloc, cu numere care nu se repetă (fără serie 1–2, MVA de la 5, înapoi fără serie de la 3)", async (say) => {
  await mustCreate(AGENT_A, await requestFor("commission"));
  await mustCreate(AGENT_A, await requestFor("commission"));
  expect(await saveSeries(ADMIN_A, "commission", "MVA", 5)).toBeNull();
  const third = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(await saveSeries(ADMIN_A, "commission", "", 2)).toBe("Numărul de început trebuie să fie mai mare decât 2 (ultimul număr folosit în această serie).");
  expect(await saveSeries(ADMIN_A, "commission", "", 3)).toBeNull();
  const fourth = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([[third.series, third.number], [fourth.series, fourth.number]]).toEqual([["MVA", 5], ["", 3]]);
  say("„seria MVA nr. 5”, apoi „nr. 3”; un număr de început deja folosit în serie este refuzat cu mesaj.");
});

works(AREA, "Contract anulat: numărul lui nu se refolosește în același tip", async (say) => {
  const first = await mustCreate(AGENT_A, await requestFor("commission"));
  await cancel(AGENT_A, first);
  const next = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect((await contract(first)).status).toBe("cancelled");
  expect(next.number).toBe(2);
  say("Următorul contract de comision primește nr. 2.");
});

works(AREA, "Contract de comision anulat cu nr. 1: primul contract de reprezentare exclusivă se creează, iar numărul anulat rămâne ocupat", async (say) => {
  await cancel(AGENT_A, await mustCreate(AGENT_A, await requestFor("commission")));
  const exclusive = await printed(await mustCreate(AGENT_A, await requestFor("exclusive_representation")));
  const commission = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  expect([exclusive.number, commission.number]).toEqual([1, 2]);
  // Nici administratorul nu poate reporni seria de la numărul contractului anulat.
  expect(await saveSeries(ADMIN_A, "commission", "", 1)).toBe("Numărul de început trebuie să fie mai mare decât 2 (ultimul număr folosit în această serie).");
  say("Reprezentarea primește „nr. 1”; comisionul următor „nr. 2”, nu numărul contractului anulat.");
});

works(AREA, "Două cereri cu același număr, în același tip și aceeași serie: a doua este refuzată cu propoziția despre număr", async (say) => {
  await withSameNumber(async () => {
    expect(await createOnSite(AGENT_A, await requestFor("commission"))).toHaveProperty("id");
    expect(await createOnSite(ADMIN_A, await requestFor("commission"))).toEqual({ refused: TAKEN });
    // Alt tip, cu același număr 1, nu este atins de regulă.
    expect(await createOnSite(AGENT_A, await requestFor("viewing"))).toHaveProperty("id");
  });
  expect((await db().sql<{ kind: string; doc_number: number }>("select kind, doc_number from contracts order by kind")))
    .toEqual([{ kind: "commission", doc_number: 1 }, { kind: "viewing", doc_number: 1 }]);
  say(TAKEN);
});

works(AREA, "Două cereri de creare pornite în același moment primesc numere diferite", async (say) => {
  const [a, b] = await Promise.all([createOnSite(AGENT_A, await requestFor("commission")), createOnSite(ADMIN_A, await requestFor("commission"))]);
  expect(a).toHaveProperty("id");
  expect(b).toHaveProperty("id");
  const numbers = (await db().sql<{ doc_number: number }>("select doc_number from contracts order by doc_number")).map((row) => row.doc_number);
  expect(numbers).toEqual([1, 2]);
  say("nr. 1 și nr. 2. (Baza de probă execută cererile pe rând; blocarea rândului agenției din migrare nu poate fi pusă aici la încercare.)");
});

works(AREA, "Aceeași cerere trimisă de două ori (apăsare dublă) dă un singur contract", async (say) => {
  const input = { ...(await requestFor("commission")), requestId: "11111111-1111-4111-8111-111111111111" };
  const [a, b] = [await createOnSite(AGENT_A, input), await createOnSite(AGENT_A, input)];
  expect(a).toEqual(b);
  expect(await count()).toBe(1);
  say("A doua cerere întoarce același contract.");
});

works(AREA, "Agenții diferite: fiecare își începe numerotarea de la 1, la toate tipurile numerotate", async (say) => {
  const mine = await printed(await mustCreate(AGENT_A, await requestFor("commission")));
  const theirs = await printed(await mustCreate(ADMIN_B, await requestFor("commission", { propertyId: P_B })));
  expect([mine.number, theirs.number]).toEqual([1, 1]);
  expect([mine.internal.slice(-4), theirs.internal.slice(-4)]).toEqual(["0001", "0001"]);
  say("Ambele agenții au „nr. 1”.");
});

works(AREA, "Numerotarea o schimbă doar administratorul agenției; agentul este refuzat", async (say) => {
  const refused = await saveSeries(AGENT_A, "commission", "MVA", 1);
  expect(refused).toBe("Doar administratorul agenției poate modifica numerotarea.");
  say(refused!);
});

works(AREA, "Numărul intern (CT-an-număr) nu apare în PDF", async (say) => {
  const made = await mustCreate(AGENT_A, await requestFor("commission"));
  const pdf = await pdfOf(made);
  expect(pdf.text).not.toMatch(/CT-\d{4}/);
  say("PDF-ul arată doar „nr. 1”.");
});

works(AREA, "Contract de comision bilingv: numărul apare și în coloana tradusă", async (say) => {
  const made = await contract(await mustCreate(AGENT_A, await requestFor("commission", { language: "en" })));
  const rows = (made.data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs;
  expect(rows[1]!.ro).toMatch(/^nr\. 1 din /);
  expect(rows[1]!.translated).toMatch(/1/);
  expect(rows.map((row) => row.translated).join("\n")).not.toContain("{{contract");
  expect(cv0.ai.calls.length).toBeGreaterThan(0);
  say(`Rândul tradus: „${rows[1]!.translated}”.`);
});
