// CV0 · 3 — sursa datelor: proprietate sau adresă scrisă de mână, client legat de contact sau nu, date de act
// lipsă, comision scris în mai multe feluri, durată și dată lipsă, preț cu zecimale, RON și EUR.
import { beforeEach, expect } from "vitest";
import { encryptPii } from "../crypto.server";
import { propertyPrefill, NEW_CONTRACT_PROPERTY_COLUMNS, type NewContractProperty } from "../new-contract";
import { cv0, db } from "./state";
import {
  ADMIN_A, AGENT_A, ANA, C_ANA, C_COLLEAGUE, ION, P1, P2, P3_RON, P_B, P_COLLEAGUE, actAs, contract, createOnSite, defect, flat, mustCreate,
  partiesOf, pdfOf, requestFor, seed, useWorld, works,
} from "./world";

useWorld("03-surse");
beforeEach(seed);
const AREA = "3 Sursa datelor";
const line = (body: string, pattern: RegExp) => body.split("\n").find((row) => pattern.test(row)) ?? "";
const NO_ID = { cnp: undefined, idSeries: undefined, idNumber: undefined, idIssuer: undefined, idIssuedOn: undefined };

async function storedIdentity(contactId: string, p = ANA) {
  const { error } = await db().admin.from("contact_identities").insert({
    contact_id: contactId, doc_type: "ci", full_name: p.fullName, birth_date: "1990-01-01", citizenship: "română", id_issuer: p.idIssuer, id_issued_on: "2021-03-11",
    address: p.address, address_source: "act", extracted_at: "2026-12-01T10:00:00Z", confirmed_by: AGENT_A,
    cnp_enc: encryptPii(p.cnp), id_series_enc: encryptPii(p.idSeries), id_number_enc: encryptPii(p.idNumber),
  });
  if (error) throw new Error(error.message);
}
async function checkBeforeSigning(userId: string, contractId: string) {
  actAs(userId);
  const { checkContractBeforeSigning } = await import("../check.functions");
  return (await (checkContractBeforeSigning as unknown as (input: { data: unknown }) => Promise<{ issues: { field: string; kind: string; message: string }[]; checked: number } | null>)({ data: { id: contractId } }))!;
}

/* ---------------- proprietate sau adresă scrisă de mână ---------------- */

works(AREA, "Închiriere cu proprietate din CRM: adresa completă, camerele și titlul vin din proprietate", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement")));
  expect(row.title).toBe("Contract de închiriere — Apartament de probă 2 camere");
  expect(row.body).toContain("imobilul format din 2 camera/camere situat in Str. Nicăieri nr. 11, Orașul Test, Județul Demo");
  say(row.title);
});

works(AREA, "Închiriere fără proprietate, cu adresă scrisă de mână: aceeași adresă în contract, inventar și titlu", async (say) => {
  const address = "Str. Scrisă de Mână nr. 4, ap. 12, Orașul Test";
  const row = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement", { propertyId: null, manual: { address, rooms: "3" } })));
  expect(row.title).toBe(`Contract de închiriere — ${address}`);
  expect(row.body).toContain(`imobilul format din 3 camera/camere situat in ${address}`);
  expect((row.data["inventory"] as { propertyAddress: string }).propertyAddress).toBe(address);
  const pdf = await pdfOf(row.id);
  expect(flat(pdf.text)).toContain(`Inventar al bunurilor aflate in imobilul situat in ${address}`);
  say(row.title);
});

works(AREA, "Închiriere fără proprietate și fără adresă: refuz cu mesaj", async (say) => {
  const made = await createOnSite(AGENT_A, await requestFor("rent_agreement", { propertyId: null }));
  expect(made).toEqual({ refused: "Completează adresa imobilului." });
  say("Completează adresa imobilului.");
});

works(AREA, "Închiriere cu adresă scrisă de mână și fără număr de camere: rămâne loc de completat", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement", { propertyId: null, manual: { address: "Str. Scrisă de Mână nr. 4" } })));
  expect(row.body).toContain("imobilul format din __________ camera/camere situat in Str. Scrisă de Mână nr. 4");
  say("„imobilul format din __________ camera/camere”; creat fără avertisment.");
});

works(AREA, "Comision cu proprietate din CRM: adresa imobilului are localitatea și județul", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(line(row.body, /^2\.1\./)).toContain("privind imobilul Apartament situat în Str. Nicăieri nr. 11, Orașul Test, Județul Demo (referința HB-TEST-77)");
  say("„…imobilul Apartament situat în Str. Nicăieri nr. 11, Orașul Test, Județul Demo (referința HB-TEST-77)…”");
});

works(AREA, "Comision bilingv cu proprietate din CRM: aceeași adresă completă în ambele coloane", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission", { language: "en" })));
  expect(line(row.body, /^2\.1\./)).toContain("situat în Str. Nicăieri nr. 11, Orașul Test, Județul Demo (referința HB-TEST-77)");
  // Adresa este o valoare a contractului: apare la fel în rândul românesc și în cel tradus.
  expect(JSON.stringify(row.data["translation"]).match(/Str\. Nicăieri nr\. 11, Orașul Test, Județul Demo \(/g)!.length).toBeGreaterThanOrEqual(2);
  expect((await pdfOf(row.id)).text).toContain("Județul Demo");
  say("Adresa completă apare în română și în engleză.");
});

works(AREA, "Proprietate a cărei adresă spune deja localitatea: nu se repetă", async (say) => {
  await db().pg.query("update properties set address = 'Str. Nicăieri nr. 11, Orașul Test' where id = $1", [P1]);
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(line(row.body, /^2\.1\./)).toContain("situat în Str. Nicăieri nr. 11, Orașul Test, Județul Demo (referința");
  say("„Str. Nicăieri nr. 11, Orașul Test, Județul Demo”");
});

works(AREA, "Comision fără proprietate: imobilul rămâne de completat de mână", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission", { propertyId: null })));
  expect(line(row.body, /^2\.1\./)).toContain("privind imobilul __________ situat în __________ (referința __________)");
  say("„imobilul __________ situat în __________ (referința __________)”; creat fără avertisment.");
});

works(AREA, "Comodat: adresa completă scrisă în formular, cartea funciară și numărul cadastral", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("loan_for_use")));
  expect(row.body).toContain("Str. Nicăieri nr. 11, Orașul Test, Județul Demo");
  expect(row.body).toContain("123456");
  expect(row.body).not.toContain("__________");
  say("Fără spații necompletate.");
});

works(AREA, "Contract cerut cu identificatorul unei proprietăți din altă agenție: crearea este oprită", async (say) => {
  const MISSING = "Proprietatea nu a fost găsită în agenția ta.";
  for (const kind of ["commission", "rent_agreement", "exclusive_representation", "loan_for_use"] as const) {
    expect(await createOnSite(AGENT_A, await requestFor(kind, { propertyId: P_B })), kind).toEqual({ refused: MISSING });
  }
  // La fel pentru un identificator care nu există și pentru contractul bilingv: nu se cere nicio traducere.
  expect(await createOnSite(AGENT_A, await requestFor("commission", { propertyId: "00000000-0000-4000-8000-000000009999", language: "en" }))).toEqual({ refused: MISSING });
  expect(cv0.ai.calls).toHaveLength(0);
  expect(await db().sql("select id from contracts")).toEqual([]);
  expect(await db().sql("select id from documents where entity_id = $1", [P_B])).toEqual([]);
  say(MISSING);
});

works(AREA, "Agentul creează contract de comision pe proprietatea unui coleg, pe care nu o vede în listă", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission", { propertyId: P_COLLEAGUE })));
  expect(line(row.body, /^2\.1\./)).toContain("Str. Colegei nr. 1, Orașul Test, Județul Demo (referința HB-TEST-80)");
  say("Contract creat cu datele proprietății colegei (proprietatea se citește cu clientul de server).");
});

works(AREA, "Vizionare: proprietatea unui coleg nu poate fi aleasă de agent", async (say) => {
  const made = await createOnSite(AGENT_A, await requestFor("viewing", { c5: { viewingPropertyIds: [P1, P_COLLEAGUE] } }));
  expect(made).toEqual({ refused: "Imobilele alese pentru vizionare nu au putut fi citite." });
  say("Imobilele alese pentru vizionare nu au putut fi citite.");
});

/* ---------------- client legat de contact sau nu ---------------- */

works(AREA, "Client legat de contact, cu act salvat pe fișă: câmpurile goale se completează din fișă, cele scrise rămân", async (say) => {
  await storedIdentity(C_ANA);
  const input = await requestFor("commission", { first: { ...NO_ID, contactId: C_ANA, address: "Adresă scrisă în fereastră nr. 1" } });
  const row = await contract(await mustCreate(AGENT_A, { ...input, contactId: C_ANA }));
  const text = line(row.body, /^1\.2\./);
  expect(text).toContain(`CNP ${ANA.cnp}`);
  expect(text).toContain(`seria ${ANA.idSeries} nr. ${ANA.idNumber}`);
  expect(text).toContain("domiciliat în Adresă scrisă în fereastră nr. 1");
  const client = (await partiesOf(row.id)).find((p) => p.role === "client")!;
  expect(client.contact_id).toBe(C_ANA);
  expect(client.cnp_enc).toMatch(/^v1\./);
  expect((row.data["gdprNotice"] as { attached: boolean }).attached).toBe(true);
  say("CNP-ul, seria și numărul vin din fișa clientului; adresa scrisă în fereastră rămâne.");
});

works(AREA, "Client nelegat de contact: contractul are doar ce s-a scris", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect((await partiesOf(row.id)).find((p) => p.role === "client")!.contact_id).toBeNull();
  expect(line(row.body, /^1\.2\./)).toContain(`CNP ${ANA.cnp}`);
  say("Creat cu datele scrise.");
});

works(AREA, "Client legat de contactul unui coleg: actul nu se citește", async (say) => {
  await storedIdentity(C_COLLEAGUE);
  const made = await createOnSite(AGENT_A, await requestFor("commission", { first: { ...NO_ID, contactId: C_COLLEAGUE } }));
  expect(made).toEqual({ refused: "Nu ai acces la datele de identitate ale acestui client." });
  say("Nu ai acces la datele de identitate ale acestui client.");
});

works(AREA, "Date de act lipsă: contractul se creează cu spații de completat și fără nota GDPR", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission", { first: NO_ID })));
  expect(line(row.body, /^1\.2\./)).toContain("CNP __________, domiciliat în Str. Fictivă nr. 1, Orașul Test, identificat cu CI seria __________ nr. __________, eliberat de __________ la __________");
  expect((row.data["gdprNotice"] as { attached: boolean }).attached).toBe(false);
  const pdf = await pdfOf(row.id);
  expect(pdf.text).not.toContain("NOTĂ DE INFORMARE");
  say("Creat fără avertisment; în text rămân „__________”.");
});

/* ---------------- comisionul ---------------- */

// CR2: „3”, „3%” și „3 %” se tipăresc „3%”; câmpul gol ia comisionul proprietății („3”), tot ca „3%”.
const COMMISSION_FORMS: [string, string][] = [["3", "3%."], ["3%", "3%."], ["3 %", "3%."], ["3% + TVA", "3% + TVA."], ["3 % + TVA", "3% + TVA."], ["2.000 EUR", "2.000 EUR."], ["", "3%."]];
for (const [typed, printed] of COMMISSION_FORMS) {
  for (const language of [undefined, "en"] as const) {
    works(AREA, `Comision scris „${typed || "(gol)"}” la contractul de comision${language ? ", bilingv" : ""}`, async (say) => {
      const row = await contract(await mustCreate(AGENT_A, await requestFor("commission", { commission: typed, ...(language ? { language } : {}) })));
      expect(line(row.body, /^4\.1\./)).toBe(`4.1. Pentru serviciile prestate, clientul plătește intermediarului un comision de ${printed}`);
      expect(row.commission).toBe(printed.slice(0, -1));
      say(`„…un comision de ${printed}”`);
    });
  }
}

works(AREA, "Vizionare cu comisionul scris „3”: se tipărește „3%”", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("viewing", { commission: "3" })));
  expect(line(row.body, /^3\.1\./)).toMatch(/un comision de 3%\.$/);
  say("„…un comision de 3%.”");
});

const EXCLUSIVE_FORMS: [string, string][] = [
  ["3", "este de 3% din valoarea imobilului, fiind datorat"], ["3%", "este de 3% din valoarea imobilului, fiind datorat"], ["3 %", "este de 3% din valoarea imobilului, fiind datorat"],
  ["3% + TVA", "este de 3% + TVA din valoarea imobilului, fiind datorat"], ["2000 EUR", "este de 2000 EUR, fiind datorat"], ["", "este de __________% din valoarea imobilului, fiind datorat"],
];
for (const [typed, sentence] of EXCLUSIVE_FORMS) {
  for (const language of [undefined, "en"] as const) {
    works(AREA, `Comision scris „${typed || "(gol)"}” la reprezentarea exclusivă${language ? ", bilingv" : ""}`, async (say) => {
      const row = await contract(await mustCreate(AGENT_A, await requestFor("exclusive_representation", { commission: typed, ...(language ? { language } : {}) })));
      const text = line(row.body, /^1\. Comisionul perceput/);
      expect(text).toContain(sentence);
      expect(text).not.toMatch(/%%|TVA%|EUR%/);
      const pdf = flat((await pdfOf(row.id)).text);
      if (!language) expect(pdf).toContain(sentence); // în PDF-ul bilingv propoziția se rupe pe coloane
      expect(pdf).not.toMatch(/%%|TVA%|EUR%/);
      say(`„…${sentence}…”`);
    });
  }
}

works(AREA, "Reprezentare exclusivă completată din proprietate, când proprietatea are comisionul „3% + TVA”", async (say) => {
  actAs(AGENT_A);
  const { data } = await db().as(AGENT_A).from("properties").select(NEW_CONTRACT_PROPERTY_COLUMNS).eq("id", P2).maybeSingle();
  const prefill = propertyPrefill(data as unknown as NewContractProperty);
  expect(prefill.classic.commission).toBe("3% + TVA");
  const row = await contract(await mustCreate(AGENT_A, await requestFor("exclusive_representation", { propertyId: P2, commission: prefill.classic.commission })));
  expect(line(row.body, /^1\. Comisionul perceput/)).toContain("este de 3% + TVA din valoarea imobilului, fiind datorat");
  say("„…este de 3% + TVA din valoarea imobilului…”");
});

/* ---------------- durată, dată, preț, monedă ---------------- */

works(AREA, "Închiriere fără durată și fără dată de început: rămân spații de completat", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement", { overrides: { durationMonths: undefined, startDate: undefined } })));
  expect(row.body).toContain("pentru o perioada de __________ luni, incepand cu data de __________.");
  say("„…pentru o perioada de __________ luni, incepand cu data de __________.”; creat fără avertisment.");
});

works(AREA, "Reprezentare exclusivă fără durată: rămâne spațiu de completat", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("exclusive_representation", { overrides: { durationMonths: undefined } })));
  expect(row.body).toContain("este valabil pe o durata de __________ luni.");
  say("„…valabil pe o durata de __________ luni.”; creat fără avertisment.");
});

for (const language of [undefined, "en"] as const) {
  works(AREA, `Sume cu zecimale (chirie 450,50 EUR; garanție 900 EUR; preț de vânzare 98.765,50 EUR)${language ? ", bilingv" : ""}`, async (say) => {
    const options = language ? { language } : {};
    const rent = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement", options)));
    const exclusive = await contract(await mustCreate(AGENT_A, await requestFor("exclusive_representation", options)));
    expect(rent.body).toContain("este de 450,50 EUR/luna.");
    expect(rent.body).toContain("Garantia in valoare de 900 EUR s-a achitat");
    expect(exclusive.body).toContain("Pretul de vanzare propus: 98.765,50 EUR");
    expect(rent.price).toBe(450.5); // suma păstrată pe contract rămâne număr
    for (const row of [rent, exclusive]) expect((await pdfOf(row.id)).text).not.toMatch(/450\.5|98765\.5/);
    say("„450,50 EUR/luna”, „900 EUR”, „98.765,50 EUR”");
  });
}

works(AREA, "Aceeași sumă se scrie la fel în text și în tabelul de vizionare", async (say) => {
  const viewing = await contract(await mustCreate(AGENT_A, await requestFor("viewing")));
  const exclusive = await contract(await mustCreate(AGENT_A, await requestFor("exclusive_representation")));
  expect(viewing.body).toContain("| 98.765,50 EUR |");
  expect(viewing.body).toContain("| 87.000 EUR |");
  expect(exclusive.body).toContain("98.765,50 EUR");
  say("„98.765,50 EUR” în tabel și în text; „87.000 EUR”.");
});

works(AREA, "Verificarea dinaintea semnării găsește în text prețul scris românește și comisionul cu „%”", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("exclusive_representation"));
  const messages = (await checkBeforeSigning(AGENT_A, id))!.issues.map((issue) => issue.message);
  expect(messages).not.toContain("Preț: valoarea din datele contractului nu apare în textul documentului.");
  expect(messages).not.toContain("Comision: valoarea din datele contractului nu apare în textul documentului.");
  expect(messages).not.toContain("Comision: nu corespunde cu proprietatea asociată.");
  say("Fără alarme noi pentru preț și comision.");
});

works(AREA, "Închiriere pe o proprietate în RON, fără monedă aleasă: moneda vine din proprietate", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("rent_agreement", { propertyId: P3_RON, overrides: { currency: undefined, price: undefined } })));
  expect(row.body).toContain("este de 450.000 RON/luna.");
  expect(row.currency).toBe("RON");
  say("„450.000 RON/luna” (prețul și moneda proprietății).");
});

works(AREA, "Vizionare cu două imobile: tabelul are referința, adresa și prețul fiecăruia", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("viewing")));
  const rows = row.body.split("\n").filter((text) => text.startsWith("| HB-"));
  expect(rows).toHaveLength(2);
  expect(rows[0]).toBe("| HB-TEST-77 | Str. Nicăieri nr. 11, Orașul Test, Județul Demo | 98.765,50 EUR |");
  say(rows[0]!);
});

/* ---------------- verificarea dinaintea semnării ---------------- */

works(AREA, "Verificarea dinaintea semnării, pe un contract cu spații necompletate: agentul este avertizat", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission", { propertyId: null, first: NO_ID }));
  const result = await checkBeforeSigning(AGENT_A, id);
  expect(result.issues.map((issue) => issue.message)).toContain("Textul documentului conține spații necompletate.");
  say("Textul documentului conține spații necompletate.");
});

defect(
  { area: AREA, scenario: "Verificarea dinaintea semnării, pe un contract de comision completat în întregime din CRM (proprietate, client legat, act salvat)", verdict: "merge greșit", code: "D11", file: "src/lib/contracts/check.server.ts",
    reason: "verificarea semnalează ca nepotriviri valori pe care aplicația le-a completat chiar ea (comisionul cu „% + TVA din prețul de vânzare”, adresa proprietății)" },
  async (say) => {
    await storedIdentity(C_ANA);
    const input = await requestFor("commission", { first: { contactId: C_ANA } });
    const id = await mustCreate(AGENT_A, { ...input, contactId: C_ANA });
    const result = await checkBeforeSigning(AGENT_A, id);
    const messages = result.issues.map((issue) => issue.message);
    expect(messages).toEqual(expect.arrayContaining(["Comision: nu corespunde cu proprietatea asociată.", "Adresă proprietate: câmp gol în contract."]));
    say(messages.join(" · "));
    return messages;
  },
  (messages) => { expect(messages.filter((message) => /Comision|Adresă proprietate/.test(message))).toEqual([]); },
);

works(AREA, "Verificarea dinaintea semnării nu este disponibilă altui agent", async (say) => {
  const id = await mustCreate(ADMIN_A, await requestFor("commission"));
  actAs(AGENT_A);
  const { checkContractBeforeSigning } = await import("../check.functions");
  await expect((checkContractBeforeSigning as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { id } })).rejects.toThrow("Contractul nu este accesibil.");
  say("Contractul nu este accesibil.");
  void ION;
});
