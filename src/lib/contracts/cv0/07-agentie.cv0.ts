// CV0 · 7 — datele agenției în contract: reprezentant legal, funcție, sediu, CUI și număr de înregistrare, la fiecare
// tip: ce se tipărește când lipsesc și dacă agentul este avertizat.
import { beforeEach, expect } from "vitest";
import { db } from "./state";
import { ADMIN_A, AGENT_A, ORG_A, actAs, contract, createOnSite, defect, flat, mustCreate, pdfOf, requestFor, seed, templateId, useWorld, works } from "./world";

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

const SEAT = "București, Sector 3, Str. Sediului, nr. 10, Bl. A1";
// CR2: „cu sediul în” = sediul social, cu localitatea și județul, la toate tipurile care îl tipăresc, simplu și bilingv.
for (const [kind, label] of AGENCY_KINDS) {
  for (const language of [undefined, "en"] as const) {
    works(AREA, `${label}: „cu sediul în” este sediul social, cu localitatea${language ? ", bilingv" : ""}`, async (say) => {
      const row = await contract(await mustCreate(AGENT_A, await requestFor(kind, language ? { language } : {})));
      expect(agencyLine(row.body)).toMatch(new RegExp(`cu sediul [iî]n ${SEAT},`));
      expect(row.body).not.toContain("Bd. Inventat");
      expect((row.data["agency"] as { address: string }).address).toBe(SEAT); // și în datele păstrate pe contract
      const pdf = flat((await pdfOf(row.id)).text);
      expect((row.data["gdprNotice"] as { body: string }).body).toContain(`cu sediul în ${SEAT}, e-mail`); // și în nota GDPR
      if (!language) expect(pdf).toContain(`cu sediul în ${SEAT}, e-mail`); // în PDF-ul bilingv propoziția se rupe pe coloane
      expect(pdf.slice(0, 200)).toContain(SEAT); // și în antet
      expect(pdf).not.toContain("Bd. Inventat");
      say(`„…cu sediul în ${SEAT}…”`);
    });
  }
}

const SEATS: [string, Record<string, string | null>, string][] = [
  ["în București", { registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", city: "București", county: "București" }, "București, Sector 3, Str. Sediului, nr. 10, Bl. A1"],
  ["într-un oraș", { registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" }, "Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj"],
  ["într-un sat", { registered_address: "Str. Rezervelor, nr. 56", city: "Dudu", county: "Ilfov" }, "Str. Rezervelor, nr. 56, Dudu, jud. Ilfov"],
  ["într-un sat, cu localitatea și județul scrise deja în sediu", { registered_address: "Sat Dudu, Com. Chiajna, Str. Rezervelor, nr. 56, Jud. Ilfov", city: "Dudu", county: "Ilfov" }, "Sat Dudu, Com. Chiajna, Str. Rezervelor, nr. 56, Jud. Ilfov"],
  ["fără sediu social, doar cu adresa biroului", { registered_address: null, city: "Cluj-Napoca", county: "Cluj" }, "Bd. Inventat nr. 3, et. 2, birou 5, Cluj-Napoca, jud. Cluj"],
];
for (const [label, fields, seat] of SEATS) {
  works(AREA, `Agenție cu sediul ${label}: „cu sediul în” la toate tipurile care îl tipăresc`, async (say) => {
    for (const [kind] of AGENCY_KINDS) {
      await seed();
      await db().pg.query("update organizations set registered_address = $2, city = $3, county = $4 where id = $1", [ORG_A, fields["registered_address"], fields["city"], fields["county"]]);
      const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
      expect(agencyLine(row.body), kind).toMatch(new RegExp(`cu sediul [iî]n ${seat.replace(/[.]/g, "\\.")},`));
      expect(flat((await pdfOf(row.id)).text), kind).toContain(`cu sediul în ${seat}, e-mail`);
    }
    say(`„…cu sediul în ${seat}…”`);
  });
}

works(AREA, "Comodat și închiriere: agenția nu este parte; datele ei apar doar în antetul paginii", async (say) => {
  for (const kind of ["loan_for_use", "rent_agreement"] as const) {
    await seed();
    const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
    expect(row.body, kind).not.toMatch(/AGENTIA FICTIVA|cu sediul/);
    const pdf = flat((await pdfOf(row.id)).text);
    expect(pdf, kind).toContain(`AGENTIA FICTIVA NORD IMOBILIARE SRL CUI RO99000174 · J40/9999/2020 ${SEAT}`);
  }
  say("Antet: denumirea legală, CUI, nr. de înregistrare, sediul social, telefon și email.");
});

// CR2: datele agenției pe care tipul le tipărește (în text sau în nota GDPR anexată) trebuie să existe; altfel
// contractul nu se creează, iar mesajul numește ce lipsește. `null` = tipul nu tipărește acel câmp.
const MISSING: [string[], string, Record<string, string | null>][] = [
  [["legal_representative"], "Reprezentant legal lipsă", { commission: "lipsește reprezentantul legal", viewing: null, exclusive_representation: "lipsește reprezentantul legal" }],
  [["legal_representative_title"], "Funcția reprezentantului lipsă", { commission: null, viewing: null, exclusive_representation: "lipsește funcția reprezentantului legal" }],
  [["registered_address", "material_address"], "Sediul social și adresa biroului lipsă", { commission: "lipsește sediul", viewing: "lipsește sediul", exclusive_representation: "lipsește sediul" }],
  [["material_address"], "Doar adresa biroului lipsă", { commission: null, viewing: null, exclusive_representation: null }],
  [["cui"], "CUI lipsă", { commission: "lipsește CUI-ul", viewing: "lipsește CUI-ul", exclusive_representation: "lipsește CUI-ul" }],
  [["trade_registry_number"], "Număr de înregistrare lipsă", { commission: "lipsește numărul de la Registrul Comerțului", viewing: "lipsește numărul de la Registrul Comerțului", exclusive_representation: "lipsește numărul de la Registrul Comerțului" }],
  [["legal_name"], "Denumirea legală lipsă", { commission: "lipsește denumirea legală", viewing: "lipsește denumirea legală", exclusive_representation: "lipsește denumirea legală" }],
  [["legal_representative", "cui"], "CUI și reprezentant legal lipsă", { commission: "lipsesc CUI-ul, reprezentantul legal", viewing: "lipsește CUI-ul", exclusive_representation: "lipsesc CUI-ul, reprezentantul legal" }],
];
const readiness = async (userId: string) => {
  actAs(userId);
  const { getContractReadiness } = await import("@/lib/contracts.functions");
  return (getContractReadiness as unknown as () => Promise<{ blocked: string | null; warning: string | null; templates: Record<string, string> }>)();
};
for (const [fields, label, expected] of MISSING) {
  for (const [kind, kindLabel] of AGENCY_KINDS) {
    const gap = expected[kind];
    if (!gap) {
      works(AREA, `${label} — ${kindLabel}: câmpul nu se tipărește la acest tip, contractul se creează`, async (say) => {
        for (const field of fields) await without(field);
        const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
        expect(agencyLine(row.body)).not.toContain("__________");
        expect((await pdfOf(row.id)).text).not.toMatch(/sediul în _{3,}|Comerțului _{3,}/);
        expect((await readiness(AGENT_A)).templates[await templateId(kind)]).toBeUndefined();
        say("Contract creat, fără spații goale în datele agenției.");
      });
      continue;
    }
    for (const [userId, who, hint] of [[AGENT_A, "agent", "Cere administratorului să completeze în Setări → Agenție."], [ADMIN_A, "administrator", "Completează în Setări → Agenție."]] as const) {
      works(AREA, `${label} — ${kindLabel}, văzut de ${who}`, async (say) => {
        for (const field of fields) await without(field);
        const message = `Contractul nu poate fi creat: din datele agenției ${gap}. ${hint}`;
        // De la deschiderea ferestrei „Document nou”…
        expect((await readiness(userId)).templates[await templateId(kind)]).toBe(message);
        // …și la creare, simplu și bilingv, fără ca vreun contract să rămână în urmă.
        expect(await createOnSite(userId, await requestFor(kind))).toEqual({ refused: message });
        expect(await createOnSite(userId, await requestFor(kind, { language: "en" }))).toEqual({ refused: message });
        expect(await db().sql("select id from contracts")).toEqual([]);
        say(message);
      });
    }
  }
}

works(AREA, "Date ale agenției lipsă: comodatul și închirierea, care nu le tipăresc, nu sunt oprite", async (say) => {
  for (const field of ["legal_representative", "legal_representative_title", "cui", "trade_registry_number", "legal_name"]) await without(field);
  for (const kind of ["loan_for_use", "rent_agreement"] as const) {
    expect((await readiness(AGENT_A)).templates[await templateId(kind)], kind).toBeUndefined();
    const row = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
    expect(row.body, kind).not.toMatch(/AGENTIA FICTIVA|cu sediul/);
  }
  say("Create fără mesaj.");
});

works(AREA, "Agenție cu toate datele: fereastra „Document nou” nu arată niciun mesaj", async (say) => {
  expect(await readiness(AGENT_A)).toEqual({ blocked: null, warning: null, templates: {} });
  say("Niciun mesaj.");
});

works(AREA, "Șablon propriu al agenției care nu tipărește reprezentantul legal: nu este oprit, cel standard da", async (say) => {
  await without("legal_representative");
  const { error, data } = await db().admin.from("contract_templates")
    .insert({ organization_id: ORG_A, kind: "loan_for_use", name: "Comodat propriu", body: "CONTRACT\n{{agentie.denumire_legala}}, cu sediul în {{agentie.adresa}}, și {{comodant.nume}}.", is_active: true }).select("id").single();
  expect(error).toBeNull();
  const seen = await readiness(AGENT_A);
  expect(seen.templates[(data as { id: string }).id]).toBeUndefined();
  expect(seen.templates[await templateId("commission")]).toContain("lipsește reprezentantul legal");
  say("Mesajul apare doar la tipul care tipărește câmpul lipsă.");
});

works(AREA, "Antetul PDF-ului când lipsesc CUI-ul și numărul de înregistrare: rândul lor dispare, fără spații goale", async (say) => {
  await without("cui"); await without("trade_registry_number");
  const pdf = flat((await pdfOf(await mustCreate(AGENT_A, await requestFor("rent_agreement")))).text);
  expect(pdf).toContain(`AGENTIA FICTIVA NORD IMOBILIARE SRL ${SEAT}`);
  say("Antetul rămâne curat.");
});

defect(
  { area: AREA, scenario: "Datele agenției se schimbă după creare, iar PDF-ul contractului existent se regenerează", verdict: "merge greșit", code: "D19", file: "src/lib/contracts.functions.ts (renderAndStorePdf)",
    reason: "textul contractului rămâne cel de la creare, dar antetul și subsolul PDF-ului iau datele de azi ale agenției: același document arată două denumiri și două adrese" },
  async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("commission"));
    await db().pg.query("update organizations set legal_name = 'ALT NUME FICTIV IMOBILIARE SRL', registered_address = 'Sector 2, Str. Mutată nr. 99', name = 'Alt Nume Fictiv' where id = $1", [ORG_A]);
    const pdf = flat((await pdfOf(id)).text);
    expect(pdf).toContain("1.1. AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul în București, Sector 3, Str. Sediului");
    expect(pdf.slice(0, 120)).toContain("ALT NUME FICTIV IMOBILIARE SRL");
    expect(pdf).toContain("Str. Mutată nr. 99");
    say("Antet: „ALT NUME FICTIV IMOBILIARE SRL … Str. Mutată nr. 99”; în text: „AGENTIA FICTIVA NORD IMOBILIARE SRL, cu sediul în București, Sector 3, Str. Sediului…”");
    return pdf;
  },
  (pdf) => { expect(pdf.slice(0, 120)).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL"); },
);
