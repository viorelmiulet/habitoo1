// CV0 · 7 — datele agenției în contract: reprezentant legal, funcție, sediu, CUI și număr de înregistrare, la fiecare
// tip: ce se tipărește când lipsesc și dacă agentul este avertizat.
import { beforeEach, expect } from "vitest";
import { db } from "./state";
import { AGENT_A, ORG_A, actAs, contract, createOnSite, defect, flat, mustCreate, pdfOf, requestFor, seed, useWorld, works } from "./world";

useWorld("07-agentie");
beforeEach(seed);
const AREA = "7 Datele agenției";
const AGENCY_KINDS = [["commission", "Comision"], ["viewing", "Vizionare"], ["exclusive_representation", "Reprezentare exclusivă"]] as const;
const agencyLine = (body: string) => body.split("\n").find((row) => /cu sediul [iî]n/.test(row)) ?? "";
const without = (field: string) => db().pg.query(`update organizations set ${field} = null where id = $1`, [ORG_A]);
async function preSignMessages(contractId: string) {
  actAs(AGENT_A);
  const { checkContractBeforeSigning } = await import("../check.functions");
  const result = await (checkContractBeforeSigning as unknown as (input: { data: unknown }) => Promise<{ issues: { message: string }[] } | null>)({ data: { id: contractId } });
  return (result?.issues ?? []).map((issue) => issue.message);
}

for (const [kind, label] of AGENCY_KINDS) {
  defect(
    { area: AREA, scenario: `${label}: „cu sediul în” pentru agenție`, verdict: "merge greșit", code: "D08", file: "src/lib/contracts/create.server.ts, src/lib/contracts/template-vars.ts, src/lib/contracts/gdpr-notice.ts",
      reason: "ca sediu se tipărește adresa biroului (material_address), fără localitate și județ, nu sediul social înregistrat (registered_address)" },
    async (say) => {
      const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
      const line = agencyLine(row.body);
      expect(line).toMatch(/cu sediul [iî]n Bd\. Inventat nr\. 3, et\. 2, birou 5,/);
      expect(row.body).not.toContain("Str. Sediului");
      const pdf = flat((await pdfOf(row.id)).text);
      expect(pdf).toContain("cu sediul în Bd. Inventat nr. 3, et. 2, birou 5, e-mail"); // și în nota GDPR
      say("„…cu sediul în Bd. Inventat nr. 3, et. 2, birou 5…” (sediul social este „Sector 3, Str. Sediului, nr. 10, Bl. A1”, București)");
      return line;
    },
    (line) => { expect(line).toContain("Str. Sediului"); expect(line).toContain("București"); },
  );
}

works(AREA, "Comodat și închiriere: agenția nu este parte; datele ei apar doar în antetul paginii", async (say) => {
  for (const kind of ["loan_for_use", "rent_agreement"] as const) {
    await seed();
    const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
    expect(row.body, kind).not.toMatch(/AGENTIA FICTIVA|cu sediul/);
    const pdf = flat((await pdfOf(row.id)).text);
    expect(pdf, kind).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL CUI RO99000174 · J40/9999/2020 Bd. Inventat nr. 3, et. 2, birou 5");
  }
  say("Antet: denumirea legală, CUI, nr. de înregistrare, adresa biroului, telefon și email.");
});

const MISSING: [string, string, Record<string, RegExp | null>][] = [
  ["legal_representative", "Reprezentant legal lipsă", { commission: /reprezentată de __________, în calitate de intermediar/, viewing: null, exclusive_representation: /reprezentata prin __________ in calitate de administrator/ }],
  ["legal_representative_title", "Funcția reprezentantului lipsă", { commission: null, viewing: null, exclusive_representation: /reprezentata prin Maria Inventată in calitate de __________/ }],
  ["material_address", "Adresa biroului (tipărită ca sediu) lipsă", { commission: /cu sediul în __________,/, viewing: /cu sediul în __________,/, exclusive_representation: /cu sediul in __________,/ }],
  ["cui", "CUI lipsă", { commission: /CUI __________,/, viewing: /CUI __________,/, exclusive_representation: /C\.U\.I\. __________,/ }],
  ["trade_registry_number", "Număr de înregistrare lipsă", { commission: /sub nr\. __________,/, viewing: null, exclusive_representation: /sub nr\. __________,/ }],
  ["legal_name", "Denumirea legală lipsă", { commission: /^1\.1\. __________, cu sediul/, viewing: /^1\.1\. __________, cu sediul/, exclusive_representation: /^__________, cu sediul/ }],
];
for (const [field, label, expected] of MISSING) {
  for (const [kind, kindLabel] of AGENCY_KINDS) {
    const pattern = expected[kind];
    if (!pattern) {
      works(AREA, `${label} — ${kindLabel}: câmpul nu se tipărește la acest tip`, async (say) => {
        await without(field);
        const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
        expect(agencyLine(row.body)).not.toContain("__________");
        say("Nu apare în textul contractului.");
      });
      continue;
    }
    defect(
      { area: AREA, scenario: `${label} — ${kindLabel}`, verdict: "merge greșit", code: "D18", file: "src/lib/contracts/create.server.ts",
        reason: "contractul se creează cu spațiu gol în datele agenției și fără niciun avertisment; agentul află doar dacă rulează verificarea dinaintea semnării, care numește numai CUI-ul" },
      async (say) => {
        await without(field);
        const made = await createOnSite(AGENT_A, await requestFor(kind));
        expect(made).toMatchObject({ warning: null });
        const row = await contract((made as { id: string }).id);
        const line = agencyLine(row.body);
        expect(line).toMatch(pattern);
        const messages = await preSignMessages(row.id);
        expect(messages).toContain("Textul documentului conține spații necompletate.");
        // Verificarea numește doar CUI-ul; pentru celelalte date ale agenției nu spune ce lipsește.
        const named = messages.filter((message) => /agenți/i.test(message));
        expect(named).toEqual(field === "cui" ? ["CUI agenție: câmp gol în contract."] : []);
        say(`Creat fără avertisment, cu „__________” în datele agenției. La verificarea dinaintea semnării: „Textul documentului conține spații necompletate.”${field === "cui" ? " · „CUI agenție: câmp gol în contract.”" : ""}`);
        return made;
      },
      (made) => { expect(JSON.stringify(made)).toMatch(/agenți/i); },
    );
  }
}

works(AREA, "Antetul PDF-ului când lipsesc CUI-ul și numărul de înregistrare: rândul lor dispare, fără spații goale", async (say) => {
  await without("cui"); await without("trade_registry_number");
  const pdf = flat((await pdfOf(await mustCreate(AGENT_A, await requestFor("rent_agreement")))).text);
  expect(pdf).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL Bd. Inventat nr. 3, et. 2, birou 5");
  say("Antetul rămâne curat.");
});

defect(
  { area: AREA, scenario: "Datele agenției se schimbă după creare, iar PDF-ul contractului existent se regenerează", verdict: "merge greșit", code: "D19", file: "src/lib/contracts.functions.ts (renderAndStorePdf)",
    reason: "textul contractului rămâne cel de la creare, dar antetul și subsolul PDF-ului iau datele de azi ale agenției: același document arată două denumiri și două adrese" },
  async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("commission"));
    await db().pg.query("update organizations set legal_name = 'ALT NUME FICTIV IMOBILIARE SRL', material_address = 'Str. Mutată nr. 99', name = 'Alt Nume Fictiv' where id = $1", [ORG_A]);
    const pdf = flat((await pdfOf(id)).text);
    expect(pdf).toContain("1.1. AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul în Bd. Inventat nr. 3");
    expect(pdf.slice(0, 120)).toContain("ALT NUME FICTIV IMOBILIARE SRL");
    expect(pdf).toContain("Str. Mutată nr. 99");
    say("Antet: „ALT NUME FICTIV IMOBILIARE SRL … Str. Mutată nr. 99”; în text: „AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul în Bd. Inventat nr. 3…”");
    return pdf;
  },
  (pdf) => { expect(pdf.slice(0, 120)).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL"); },
);
