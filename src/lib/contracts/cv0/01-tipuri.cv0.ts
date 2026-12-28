// CV0 · 1 — toate tipurile × o persoană sau două pe parte × doar română sau bilingv (engleză, ucraineană,
// franceză, maghiară, bulgară), prin funcția de creare a site-ului, până la PDF.
import { describe, expect, it } from "vitest";
import { markedExclusiveRepresentation, markedGdprNotice, markedRentalAgreement, MarkerBook } from "../translation-markers";
import { GDPR_NOTICE_STANDARD_BODY } from "../gdpr-notice";
import { CONTRACT_KINDS, contractKindLabels, type ContractKind } from "../templates";
import { segmentDeviation } from "../translation";
import { cv0 } from "./state";
import { CV0_LANGUAGES, REAL_LINES, fillRealLine, withoutValues, type Cv0Language } from "./translator";
import { ADMIN_A, AGENT_A, ANA, DAN, ION, MARA, actAs, contract, createOnSite, flat, keepPdf, partiesOf, pdfOf, pdfPages, requestFor, seed, useWorld, works } from "./world";

useWorld("01-tipuri");
const AREA = "1 Tipuri × persoane × limbi";
const LANGUAGE_NAME: Record<Cv0Language, string> = { en: "engleză", uk: "ucraineană", fr: "franceză", hu: "maghiară", bg: "bulgară" };
/** Un cuvânt pe care traducătorul simulat îl scrie sigur în fiecare limbă. */
const SAMPLE: Record<Cv0Language, RegExp> = { en: /\b(contract|parties|commission|agreement)\b/i, uk: /(догов|сторон|коміс|угод)/i, fr: /(contrat|parties|commission|accord)/i, hu: /(szerződés|felek|jutalék|megállapodás)/i, bg: /(договор|страни|комисион|споразумение)/i };
const names = (kind: ContractKind, persons: 1 | 2) => {
  const first = kind === "viewing" ? [ION, DAN] : [ANA, MARA];
  const other = kind === "rent_agreement" || kind === "loan_for_use" ? [ION, DAN] : [];
  return [...first.slice(0, persons), ...other.slice(0, persons)].map((p) => p.fullName);
};
const partyCount = (kind: ContractKind, persons: 1 | 2) => (kind === "rent_agreement" || kind === "loan_for_use" ? 2 * persons : 1 + persons);

/** Creează, verifică rândurile salvate, bifează traducerea și generează PDF-ul. */
async function fullRun(kind: ContractKind, persons: 1 | 2, language: Cv0Language | null) {
  await seed();
  const made = await createOnSite(AGENT_A, await requestFor(kind, { persons, ...(language ? { language } : {}) }));
  if ("refused" in made) return { refused: made.refused };
  const row = await contract(made.id);
  const parties = await partiesOf(made.id);
  expect(parties).toHaveLength(partyCount(kind, persons));
  for (const name of names(kind, persons)) expect(row.body).toContain(name);
  expect(row.status).toBe("draft");
  expect(row.body).not.toMatch(/\{\{[^}]+\}\}/);
  if (language) {
    const translation = row.data["translation"] as { language: string; body: { paragraphs: { ro: string; translated: string }[] } };
    expect(row.data["secondLanguage"]).toBe(language);
    expect(translation.language).toBe(language);
    expect(translation.body.paragraphs.map((p) => p.ro).join("\n").trimEnd()).toBe(row.body.trimEnd());
    // Traducerea nu este o copie a textului românesc.
    const worded = translation.body.paragraphs.filter((p) => /\p{L}{4,}/u.test(p.ro) && !p.ro.trim().startsWith("|"));
    expect(worded.filter((p) => p.ro === p.translated)).toEqual([]);
    expect(translation.body.paragraphs.map((p) => p.translated).join(" ")).toMatch(SAMPLE[language]);
    const { setContractTranslationReview } = await import("@/lib/contracts.functions");
    actAs(AGENT_A);
    await (setContractTranslationReview as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { id: made.id, verified: true } });
  }
  const pdf = await pdfOf(made.id);
  keepPdf(`${kind}-${persons}p-${language ?? "ro"}`, pdf.bytes);
  expect(pdfPages(pdf.text)).toBeGreaterThan(0);
  const text = flat(pdf.text);
  for (const name of names(kind, persons)) expect(text).toContain(name);
  if (language) expect(text).toMatch(SAMPLE[language]);
  return { id: made.id, pages: pdfPages(pdf.text), title: row.title };
}

describe("crearea și PDF-ul, pe toate combinațiile", () => {
  for (const kind of CONTRACT_KINDS) {
    for (const persons of [1, 2] as const) {
      const who = persons === 1 ? "o persoană pe parte" : "două persoane pe parte";
      works(AREA, `${contractKindLabels[kind]} · ${who} · doar română`, async (say) => {
        const run = await fullRun(kind, persons, null);
        expect(run).not.toHaveProperty("refused");
        expect(cv0.ai.calls).toHaveLength(0);
        say(`Contract creat; PDF de ${(run as { pages: number }).pages} pagini.`);
      });
      for (const language of CV0_LANGUAGES) {
        const scenario = `${contractKindLabels[kind]} · ${who} · română + ${LANGUAGE_NAME[language]}`;
        works(AREA, scenario, async (say) => {
          const run = await fullRun(kind, persons, language);
          expect(run).not.toHaveProperty("refused");
          // Nicio valoare din contract nu a plecat spre traducător.
          const sent = cv0.ai.calls.map((call) => call.user).join("\n");
          for (const p of [ANA, ION, MARA, DAN]) for (const secret of [p.fullName, p.cnp, p.idNumber, p.address, p.email]) expect(sent).not.toContain(secret);
          say(`Contract bilingv creat; PDF de ${(run as { pages: number }).pages} pagini.`);
        });
      }
    }
  }

  works(AREA, "Reprezentare exclusivă bilingvă, dacă traducătorul păstrează „(a)” cuvânt cu cuvânt (toate cele 5 limbi, 1 și 2 persoane)", async (say) => {
    const pages: number[] = [];
    for (const persons of [1, 2] as const) {
      for (const language of CV0_LANGUAGES) {
        await seed();
        cv0.ai.mode = "literal";
        const made = await createOnSite(AGENT_A, await requestFor("exclusive_representation", { persons, language }));
        expect(made).not.toHaveProperty("refused");
        const { setContractTranslationReview } = await import("@/lib/contracts.functions");
        actAs(AGENT_A);
        await (setContractTranslationReview as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { id: (made as { id: string }).id, verified: true } });
        const pdf = await pdfOf((made as { id: string }).id);
        keepPdf(`exclusive_representation-${persons}p-${language}-literal`, pdf.bytes);
        expect(flat(pdf.text)).toMatch(SAMPLE[language]);
        pages.push(pdfPages(pdf.text));
      }
    }
    say(`Restul contractului trece verificarea; PDF-uri de ${Math.min(...pages)}–${Math.max(...pages)} pagini.`);
  });
});

describe("traducătorul indisponibil sau cu răspuns greșit", () => {
  works(AREA, "Serviciul de traducere nu este disponibil: contractul nu se creează", async (say) => {
    await seed();
    cv0.ai.mode = "down";
    const made = await createOnSite(AGENT_A, await requestFor("commission", { language: "en" }));
    expect(made).toEqual({ refused: "Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou." });
    expect(await (await import("./state")).db().sql("select id from contracts")).toHaveLength(0);
    say((made as { refused: string }).refused);
  });
  works(AREA, "Răspuns care nu este o traducere: refuz după o reluare, fără contract", async (say) => {
    await seed();
    cv0.ai.mode = "garbage";
    const made = await createOnSite(AGENT_A, await requestFor("rent_agreement", { language: "fr" }));
    expect((made as { refused: string }).refused).toBe("Traducerea în limba franceză nu a trecut verificarea: numărul sau ordinea paragrafelor diferă. Contractul nu a fost tradus; încearcă din nou sau creează contractul doar în română.");
    expect(await (await import("./state")).db().sql("select id from contracts")).toHaveLength(0);
    say((made as { refused: string }).refused);
  });
  const lostLetter = (answer: Record<string, string>) => Object.fromEntries(Object.entries(answer).map(([key, text]) => [key, text.startsWith("• a) ") ? text.replace("• a) ", "• ") : text]));
  const corrections = () => cv0.ai.calls.filter((call) => call.system.includes("Correction round"));
  const REFERENCE_REASON = "an enumeration letter such as a) or a Roman numeral such as III was missing, changed or written in another alphabet";

  works(AREA, "Paragrafe respinse, apoi corectate: reluarea cere doar acele paragrafe, cu motivul, și păstrează restul", async (say) => {
    await seed();
    cv0.ai.spoil = (answer, _call, system) => (system.includes("Correction round") ? answer : lostLetter(answer));
    const made = await createOnSite(AGENT_A, await requestFor("exclusive_representation", { language: "en" }));
    expect(made).toHaveProperty("id");
    const again = corrections();
    expect(again).toHaveLength(1);
    const asked = JSON.parse(again[0]!.user) as Record<string, string>;
    // Textul are două paragrafe „• a)”; restul de peste 50 nu se mai cer.
    expect(Object.values(asked)).toHaveLength(2);
    for (const [key, text] of Object.entries(asked)) {
      expect(text).toMatch(/^• a\) /);
      expect(again[0]!.system).toContain(`${key}: ${REFERENCE_REASON}`);
    }
    // Motivul nu poartă nimic din contract.
    for (const p of [ANA, ION, MARA, DAN]) for (const secret of [p.fullName, p.cnp, p.idNumber, p.address, p.email]) expect(again[0]!.system + again[0]!.user).not.toContain(secret);
    const rows = ((await contract((made as { id: string }).id)).data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs;
    const fixed = rows.filter((row) => row.ro.startsWith("• a) "));
    expect(fixed).toHaveLength(2);
    for (const row of fixed) expect(row.translated).toMatch(/^• a\) \p{L}/u);
    expect(rows.filter((row) => /\p{L}/u.test(row.ro) && !/\p{L}/u.test(row.translated))).toEqual([]);
    say("Contract bilingv creat; a doua cerere a cuprins doar cele două paragrafe respinse.");
  });

  works(AREA, "O trimitere pierdută cu adevărat și la reluare: contractul nu se creează", async (say) => {
    await seed();
    cv0.ai.spoil = lostLetter;
    const made = await createOnSite(AGENT_A, await requestFor("exclusive_representation", { language: "en" }));
    expect((made as { refused: string }).refused).toMatch(/^Traducerea în limba engleză nu a trecut verificarea: o trimitere la un articol, punct sau capitol diferă \(paragraful \d+\)\. Contractul nu a fost tradus; încearcă din nou sau creează contractul doar în română\.$/);
    expect(corrections()).toHaveLength(1);
    expect(Object.keys(JSON.parse(corrections()[0]!.user) as object)).toHaveLength(2);
    expect(await (await import("./state")).db().sql("select id from contracts")).toHaveLength(0);
    say((made as { refused: string }).refused);
  });

  works(AREA, "A doua creare în aceeași limbă refolosește traducerea păstrată a textelor fixe", async (say) => {
    await seed();
    await createOnSite(AGENT_A, await requestFor("loan_for_use", { language: "hu" }));
    const first = cv0.ai.calls.length;
    await createOnSite(ADMIN_A, await requestFor("loan_for_use", { language: "hu", persons: 1 }));
    const second = cv0.ai.calls.length - first;
    expect(first).toBeGreaterThan(second);
    say(`${first} cereri de traducere la primul contract, ${second} la al doilea.`);
  });
});

/* ------------------------------------------------------------------ */
/* Verificarea paragraf cu paragraf, pe rânduri reale traduse de mână */
/* ------------------------------------------------------------------ */

describe("verificarea traducerii pe rânduri reale", () => {
  const book = new MarkerBook();
  const exclusive = markedExclusiveRepresentation({
    contractNumber: "{{contract.numar}}", signingDate: "28.12.2026", agencyLegalName: "AGENTIA FICTIVA NORD IMOBILIARE SRL", agencyAddress: "Bd. Inventat nr. 3",
    tradeRegistryNumber: "J40/9999/2020", agencyCui: "RO99000174", legalRepresentative: "Maria Inventată", legalRepresentativeTitle: "administrator",
    beneficiary: ANA, locality: "Orașul Test", street: "Nicăieri", streetNumber: "11", county: "Județul Demo", rooms: "2", layout: "decomandat", floor: "3",
    comfort: "1", bathrooms: "1", balconies: "1", usableSurface: "54", price: "98765.5", currency: "EUR", negotiable: "DA", commission: "3", durationMonths: 6,
  }, book).marked;
  const rental = markedRentalAgreement({ signingDate: "28.12.2026", landlord: ANA, tenant: ION, rooms: 2, propertyAddress: "Str. Nicăieri nr. 11", destination: "locuinta", durationMonths: 12, startDate: "01.02.2027", rent: 450, currency: "EUR", deposit: 900 }, book).marked;
  const gdpr = markedGdprNotice(GDPR_NOTICE_STANDARD_BODY, { "contract.data": "28.12.2026", "agentie.denumire_legala": "AGENTIA FICTIVA NORD IMOBILIARE SRL" }, book).marked;
  const source = (line: (typeof REAL_LINES)[number]) => {
    const text = line.from === "exclusive_representation" ? exclusive : line.from === "rent_agreement" ? rental : gdpr;
    return text.split("\n").find((row) => withoutValues(row) === line.ro);
  };

  it("fiecare rând de probă este un rând real din contracte", () => {
    for (const line of REAL_LINES) expect(source(line), line.id).toBeDefined();
  });

  for (const line of REAL_LINES) {
    for (const language of CV0_LANGUAGES) {
      for (const form of ["strict", "natural"] as const) {
        const template = form === "strict" ? line.strict[language] : line.natural?.[language];
        if (!template) continue;
        const scenario = `Rândul ${line.id} · ${LANGUAGE_NAME[language]} · traducere ${form === "strict" ? "după instrucțiune" : "în forma firească a limbii"}`;
        const check = () => {
          const marked = source(line)!;
          return segmentDeviation(marked, fillRealLine(marked, template), language);
        };
        const verdict = expectedDeviation(line.id, language, form);
        if (verdict === null) {
          works(AREA, scenario, async (say) => { expect(check()).toBeNull(); say("Traducerea este acceptată."); });
        } else {
          works(AREA, `${scenario} (refuz după regulă)`, async (say) => { expect(check()).toBe(verdict.deviation); say(`Refuzată, cum cere instrucțiunea: ${verdict.says}.`); });
        }
      }
    }
  }
});

type Expected = { deviation: string; says: string; reason: string } | null;
function expectedDeviation(lineId: string, language: Cv0Language, form: "strict" | "natural"): Expected {
  const references = "o trimitere la un articol, punct sau capitol diferă";
  // CR1 (D02, D09 reparate): litera din paranteza lipită de un cuvânt — „Domnul(a)”, „tenant(s)”, „bérlő(k)” — nu este trimitere.
  if (form === "strict") return null;
  if (lineId === "B-litera-a)") return language === "en" ? null : { deviation: "references", says: references, reason: "litera de punct scrisă cu alfabet chirilic" };
  if (lineId === "D-punctul-VI") return { deviation: "numbers", says: "un număr diferă față de textul românesc", reason: "numeralul roman a fost scris cu cifre" };
  if (lineId === "E-procent") return null;
  if (lineId === "F-5-zile") return { deviation: "numbers", says: "un număr diferă față de textul românesc", reason: "numărul a fost scris în litere" };
  if (lineId === "H-lit-b)-GDPR") return language === "en" ? null : { deviation: "references", says: references, reason: "litera de punct scrisă cu alfabet chirilic sau între ghilimele" };
  return null;
}
