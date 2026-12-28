// CV0 · 6 — PDF-ul fiecărui tip: simplu și bilingv, cu unul și cu doi semnatari pe parte, cu nota GDPR și cu
// inventar, semnat de toate părțile. Fișierele se păstrează (CV0_OUT) ca să fie privite ca imagini.
import { beforeEach, expect } from "vitest";
import { reviewTranslation, send, sign } from "./life";
import { db } from "./state";
import { AGENT_A, contract, defect, flat, keepPdf, mustCreate, partiesOf, pdfPages, pdfText, requestFor, seed, useWorld, works } from "./world";

useWorld("06-pdf");
beforeEach(seed);
const AREA = "6 PDF";
const KINDS = [["commission", "Comision"], ["viewing", "Vizionare"], ["loan_for_use", "Comodat"], ["rent_agreement", "Închiriere"], ["exclusive_representation", "Reprezentare exclusivă"]] as const;
const LANGUAGE: Record<string, string> = { commission: "en", viewing: "uk", loan_for_use: "fr", rent_agreement: "hu", exclusive_representation: "bg" };
const LANGUAGE_NAME: Record<string, string> = { en: "English", uk: "Українська", fr: "Français", hu: "Magyar", bg: "Български" };

async function signedPdf(kind: (typeof KINDS)[number][0], persons: 1 | 2, language?: string) {
  const id = await mustCreate(AGENT_A, await requestFor(kind, { persons, language }));
  if (language) await reviewTranslation(id);
  const links = await send(id);
  for (const [index, link] of links.entries()) await sign(link.token, index + 1);
  const row = await contract(id);
  expect(row.status).toBe("signed");
  const bytes = db().storage.files.get(`contract-documents/${row.signed_document_path}`)!;
  const text = pdfText(bytes);
  keepPdf(`06-${kind}-${persons}p-${language ?? "ro"}`, bytes);
  return { id, row, text, parties: await partiesOf(id) };
}

for (const [kind, label] of KINDS) {
  for (const persons of [1, 2] as const) {
    works(AREA, `${label}, doar română, ${persons === 1 ? "o persoană" : "două persoane"} pe parte, semnat de toți`, async (say) => {
      const { text, parties, row } = await signedPdf(kind, persons);
      const all = flat(text);
      // La reprezentarea exclusivă, partea agenției semnează sub denumirea firmei, nu sub numele agentului.
      for (const party of parties) if (!(kind === "exclusive_representation" && party.role === "agent")) expect(all, party.full_name).toContain(party.full_name);
      const notice = (row.data["gdprNotice"] as { attached?: boolean } | undefined)?.attached === true;
      // Nota GDPR are propriile semnături ale clienților, pe lângă cele din contract.
      const clients = parties.filter((party) => party.role !== "agent").length;
      expect(all.match(/Semnat electronic olograf/g)).toHaveLength(parties.length + (notice ? clients : 0));
      expect(all).not.toMatch(/undefined|\bnull\b|NaN|\{\{|\[\[/);
      // Blocul de semnături nu stă singur pe pagină: pe pagina lui mai este text de contract.
      const page = text.split("\f").find((part) => part.includes("SEMNĂTURI"))!;
      expect(flat(page.split("SEMNĂTURI")[0]!).trim().length).toBeGreaterThan(40);
      if (kind === "rent_agreement") expect(all).toContain("ANEXA 1 - INVENTAR IMOBIL");
      if (notice) expect(all).toContain("NOTĂ DE INFORMARE");
      say(`${pdfPages(text)} pagini, ${parties.length} semnături${notice ? ", cu nota GDPR" : ""}${kind === "rent_agreement" ? ", cu inventar" : ""}.`);
    });
  }
}

for (const [kind, label] of KINDS) {
  const language = LANGUAGE[kind]!;
  if (kind === "exclusive_representation") continue; // refuzat la creare în orice limbă (D02) — vezi 01-tipuri
  for (const persons of [1, 2] as const) {
    works(AREA, `${label}, bilingv (${language}), ${persons === 1 ? "o persoană" : "două persoane"} pe parte, semnat de toți`, async (say) => {
      const { text, parties } = await signedPdf(kind, persons, language);
      const all = flat(text);
      for (const party of parties) expect(all, party.full_name).toContain(party.full_name);
      expect(all).toMatch(/SEMNĂTURI \/ \S+/); // un singur titlu, în ambele limbi
      expect(all.match(/SEMNĂTURI \//g)).toHaveLength(1);
      expect(all).toContain(`Română ${LANGUAGE_NAME[language]}`);
      expect(all).not.toMatch(/undefined|\bnull\b|NaN|\{\{|\[\[/);
      if (kind === "rent_agreement") expect(all).toContain("ANEXA 1");
      say(`${pdfPages(text)} pagini, două coloane, un singur bloc de semnături.`);
    });
  }
}

defect(
  { area: AREA, scenario: "Reprezentare exclusivă, bilingv: PDF", verdict: "nu merge", code: "D02", file: "src/lib/contracts/translation.ts (referencesOf)",
    reason: "contractul bilingv de reprezentare nu se poate crea, deci nu există PDF bilingv pentru acest tip" },
  async (say) => {
    const { createOnSite } = await import("./world");
    const made = await createOnSite(AGENT_A, await requestFor("exclusive_representation", { language: "bg" }));
    expect(made).toHaveProperty("refused");
    say((made as { refused: string }).refused);
    return made;
  },
  (made) => { expect(made).toHaveProperty("id"); },
);

works(AREA, "Semnarea nu mută textul pe alte pagini: același număr de pagini înainte și după semnături", async (say) => {
  for (const [kind] of KINDS) {
    await seed();
    const id = await mustCreate(AGENT_A, await requestFor(kind, { persons: 2 }));
    const links = await send(id);
    const before = pdfPages(pdfText(db().storage.files.get(`contract-documents/${(await contract(id)).document_path}`)!));
    for (const [index, link] of links.entries()) await sign(link.token, index + 1);
    const after = pdfPages(pdfText(db().storage.files.get(`contract-documents/${(await contract(id)).signed_document_path}`)!));
    expect(after, kind).toBe(before);
  }
  say("Paginile rămân aceleași la toate tipurile.");
});

/* ---------------- văzute în imaginile PDF-urilor ---------------- */

for (const [kind, label] of [["commission", "Comision"], ["viewing", "Vizionare"], ["exclusive_representation", "Reprezentare exclusivă"]] as const) {
  defect(
    { area: AREA, scenario: `${label}: semnătura de pe nota GDPR`, verdict: "merge greșit", code: "D17", file: "src/lib/contracts/pdf.server.ts",
      reason: "semnătura notei GDPR ajunge singură pe o pagină nouă, deși pe pagina notei este loc, iar titlul ei („CLIENT”) este desenat peste linia de sus a paginii" },
    async (say) => {
      const { text } = await signedPdf(kind, 1);
      const pages = text.split("\f").filter((page) => page.trim() !== "");
      const noticePage = pages.find((page) => page.includes("Am primit un exemplar al acestei note"))!;
      const last = flat(pages.at(-1)!);
      expect(noticePage).not.toContain("Semnat electronic olograf");
      expect(last).toContain("Semnat electronic olograf");
      expect(last.length).toBeLessThan(330); // doar rolul, numele, dovada semnării și subsolul
      expect(noticePage.split("\n").filter((line) => line.trim() !== "").length).toBeLessThan(45); // pagina notei este pe jumătate goală
      say("Ultima pagină are doar „CLIENT”, numele și semnătura, cu titlul tăiat de linia de sus.");
      return noticePage;
    },
    (noticePage) => { expect(noticePage).toContain("Semnat electronic olograf"); },
  );
}

defect(
  { area: AREA, scenario: "Nota GDPR: ghilimelele românești („Agenția”, „GDPR”)", verdict: "merge greșit", code: "D16", file: "src/lib/contracts/pdf.server.ts, src/lib/contracts/fonts.ts",
    reason: "ghilimelele de deschidere „ nu se tipăresc în PDF-ul doar în română: rămâne un spațiu gol — „(   Agenția”)”" },
  async (say) => {
    const { text, row } = await signedPdf("commission", 1);
    expect((row.data["gdprNotice"] as { body: string }).body).toContain("(„Agenția”)");
    const all = flat(text);
    expect(all).toContain("( Agenția”)");
    expect(all).not.toContain("„Agenția”");
    say("În PDF: „0700 000 900 (   Agenția”).” și „(   GDPR”)”");
    return all;
  },
  (all) => { expect(all).toContain("(„Agenția”)"); },
);
