import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage } from "pdf-lib";
import { buildOwnerReportPdf } from "./pdf.server";
import { ownerEmailBody } from "./run.server";
import { ownerReportText, reportLines, shortReportText, templateNarrative, type OwnerReportData } from "./report";
import { estimatePrice, type PriceComparable, type PriceSubject } from "./price";

const link = "https://www.habitoo.ro/oferta/apartament-militari-hb-1528";
const subject: PriceSubject = { id: "p", type: "apartment", transaction: "sale", city: "București", area: 60, rooms: 2, currency: "EUR" };
const prices = [80000, 90000, 100000, 110000, 120000];
const comparables: PriceComparable[] = prices.map((price, i) => ({ ...subject, id: `c${i}`, price, title: `Apartament ${i} în Militari`, source: i === 0 ? "Habitoo" : "Habitoo · ofertele accesibile ale agenției", url: i === 1 ? link : null }));
const data: OwnerReportData = {
  week: { start: "2026-11-02", end: "2026-11-08" },
  property: { title: "Apartament cu 2 camere în Militari", reference: "HB-1528", price: 180000, currency: "EUR", city: "București" },
  views: { total: 1234, bySource: [{ label: "Site", views: 1234 }] }, portals: ["Imobiliare.ro"],
  leads: { total: 3, bySource: [{ source: "Site", count: 3 }] }, messages: 4,
  viewings: { planned: 2, done: 1, feedback: 1 }, acp: null,
  estimate: estimatePrice(subject, comparables), recommendation: "keep",
  agent: { name: "Agent Test", phone: null, email: null }, agency: { name: "Agenția Test", accent: null },
};

afterEach(() => vi.restoreAllMocks());

function checkOwnerText(text: string) {
  expect(text.replace(/https?:\/\/\S+/g, "")).not.toMatch(/habitoo/i);
  expect(text.match(/ofertele agenției/g)).toHaveLength(5);
  expect(text).toContain(link);
  for (const price of ["80.000 EUR", "90.000 EUR", "100.000 EUR", "110.000 EUR", "120.000 EUR"]) expect(text).toContain(price);
  for (const comparable of comparables) expect(text).toContain(comparable.title);
  const original = reportLines(data);
  for (const line of original.filter((line) => !line.label.startsWith("Comparabile"))) expect(text).toContain(line.value);
  expect(comparables[0]?.source).toBe("Habitoo");
  expect(reportLines(data)).toEqual(original);
}

describe("raportul adresat proprietarului", () => {
  it("WhatsApp folosește eticheta emailului, cu aceleași prețuri, cifre și adrese", () => {
    const text = shortReportText(data, "https://www.habitoo.ro/raport/test.pdf", { link });
    checkOwnerText(text);
    expect(text).toContain("https://www.habitoo.ro/raport/test.pdf");
    const email = ownerEmailBody(data, templateNarrative(data), null).text;
    for (const comparable of comparables) {
      const line = `${comparable.title} · ${new Intl.NumberFormat("ro-RO").format(comparable.price)} EUR · ofertele agenției`;
      expect(text).toContain(line);
      expect(email).toContain(line);
    }
  });

  it("PDF-ul randat folosește eticheta emailului, fără schimbarea prețurilor sau linkurilor", async () => {
    const drawn = vi.spyOn(PDFPage.prototype, "drawText");
    const bytes = await buildOwnerReportPdf(data, templateNarrative(data), null);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    const text = drawn.mock.calls.map(([text]) => text).join("\n");
    checkOwnerText(text);
  });

  it("formatterul comun păstrează URL-urile și sursele care nu sunt Habitoo", () => {
    expect(ownerReportText(`Habitoo · ofertele accesibile ale agenției · ${link}`)).toBe(`ofertele agenției · ${link}`);
    expect(ownerReportText("Habitoo")).toBe("ofertele agenției");
    expect(ownerReportText("Imobiliare.ro · Strada Exemplu 12 · 180.000 EUR")).toBe("Imobiliare.ro · Strada Exemplu 12 · 180.000 EUR");
  });
});