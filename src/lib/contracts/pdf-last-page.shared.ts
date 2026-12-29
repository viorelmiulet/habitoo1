// CR3: generează un PDF de probă și, la cerere (CR3_OUT), îl păstrează ca să fie privit ca imagine.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { expect } from "vitest";
import { fullLayout } from "./cr3-checks";
import { cr3Input, type Cr3Options } from "./cr3-fixture";
import { buildContractPdfWithLayout } from "./pdf.server";

const OUT = process.env["CR3_OUT"];
export async function built(options: Cr3Options, keep?: string) {
  const input = await cr3Input(options);
  const result = await buildContractPdfWithLayout(input);
  const { bytes } = result;
  const layout = fullLayout(result);
  if (keep && OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${keep}.pdf`, bytes); }
  return { input, layout, bytes };
}
export async function pageCountOf(bytes: Uint8Array) {
  return (await PDFDocument.load(bytes)).getPageCount();
}
export const SWEEP = 240_000;
/**
 * CR7: numărul de pagini al acelorași contracte fictive, nesemnate, măsurat înaintea regulilor CR7 (la 29.12.2026):
 * `text` pe model, persoane și limbă, cu 0–47 de rânduri adăugate; `inventory` cu 1–60 de obiecte; `notice` cu 0–52 de rânduri.
 */
export const PAGES_BEFORE = JSON.parse(readFileSync(new URL("./cr7-pages-before.json", import.meta.url), "utf8")) as Record<"text" | "inventory" | "notice", Record<string, number[]>>;
/** Numărul de rânduri adăugate treptat: mai mult de o pagină întreagă, în ambele așezări. */
export const EXTRA_LINES = 47;
export const both = async (options: Omit<Cr3Options, "signed">) => {
  const unsigned = await built({ ...options, signed: false });
  const signed = await built({ ...options, signed: true });
  expect(signed.layout.pageCount).toBe(unsigned.layout.pageCount);
  return { unsigned, signed };
};
