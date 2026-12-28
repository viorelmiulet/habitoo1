// CV0 · 6 — PDF-ul fiecărui tip: simplu și bilingv, cu unul și cu doi semnatari pe parte, cu nota GDPR și cu
// inventar, semnat de toate părțile. Fișierele se păstrează (CV0_OUT) ca să fie privite ca imagini.
import { beforeEach, expect } from "vitest";
import { reviewTranslation, send, sign } from "./life";
import { db } from "./state";
import { AGENT_A, contract, flat, keepPdf, mustCreate, partiesOf, pdfPages, pdfText, requestFor, seed, useWorld, works } from "./world";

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
  for (const persons of [1, 2] as const) {
    works(AREA, `${label}, bilingv (${language}), ${persons === 1 ? "o persoană" : "două persoane"} pe parte, semnat de toți`, async (say) => {
      const { text, parties } = await signedPdf(kind, persons, language);
      const all = flat(text);
      for (const party of parties) if (!(kind === "exclusive_representation" && party.role === "agent")) expect(all, party.full_name).toContain(party.full_name);
      expect(all).toMatch(/SEMNĂTURI \/ \S+/); // un singur titlu, în ambele limbi
      expect(all.match(/SEMNĂTURI \//g)).toHaveLength(1);
      expect(all).toContain(`Română ${LANGUAGE_NAME[language]}`);
      expect(all).not.toMatch(/undefined|\bnull\b|NaN|\{\{|\[\[/);
      if (kind === "rent_agreement") expect(all).toContain("ANEXA 1");
      say(`${pdfPages(text)} pagini, două coloane, un singur bloc de semnături.`);
    });
  }
}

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

/* ---------------- văzute în imaginile PDF-urilor; reparate în CR3 ---------------- */

for (const [kind, label] of [["commission", "Comision"], ["viewing", "Vizionare"], ["exclusive_representation", "Reprezentare exclusivă"]] as const) {
  works(AREA, `${label}: semnătura de pe nota GDPR stă pe pagina notei, sub textul ei (D17 reparat)`, async (say) => {
    const { text } = await signedPdf(kind, 1);
    const pages = text.split("\f").filter((page) => page.trim() !== "");
    const last = pages.at(-1)!;
    // Ultima pagină este pagina notei: textul ei, confirmarea de primire și, sub ea, semnătura clientului.
    expect(last).toContain("NOTĂ DE INFORMARE");
    expect(last).toContain("8. Furnizarea datelor");
    const [above, under] = last.split("Am primit un exemplar al acestei note");
    expect(flat(above!).length).toBeGreaterThan(1500);
    expect(under).toMatch(/CLIENT|VÂNZĂTOR \/ PROPRIETAR/);
    expect(under).toContain("Semnat electronic olograf");
    // Nicio pagină făcută doar pentru semnături.
    for (const page of pages) expect(flat(page).length, "pagină aproape goală").toBeGreaterThan(600);
    say(`${pages.length} pagini; semnătura de primire este pe pagina notei.`);
  });
}

works(AREA, "Nota GDPR: ghilimelele românești („Agenția”, „GDPR”) se văd în PDF (D16 reparat)", async (say) => {
  const { text, row } = await signedPdf("commission", 1);
  expect((row.data["gdprNotice"] as { body: string }).body).toContain("(„Agenția”)");
  const all = flat(text);
  expect(all).toContain("(„Agenția”)");
  expect(all).toContain("(„GDPR”)");
  expect(all).not.toContain("( Agenția”)");
  say("În PDF: „(„Agenția”)” și „(„GDPR”)”.");
});
