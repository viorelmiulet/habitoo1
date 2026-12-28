// SM1: semnăturile stau pe ultima pagină a contractului, împreună, imediat după
// ultimul conținut. Toate datele sunt fictive. Regula completă (CR3) este verificată în pdf-last-page.*.test.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildContractPdfWithLayout, type ContractPdfInput, type ContractPdfParty } from "./pdf.server";
import { renderRentalAgreement } from "./templates";

// PNG 1×1, transparent — ține locul unei semnături desenate.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PAGE_TOP = 841.89 - 56;
const OUT = process.env["SM1_OUT"];

const party = (role: string, roleLabel: string, fullName: string, signed = false): ContractPdfParty => ({
  role, roleLabel, fullName, details: [],
  signature: signed ? { pngBase64: PNG, signedAt: "2026-01-15T10:00:00.000Z", ip: "192.0.2.10", userAgent: "test" } : null,
});
const twoParties = (signed = false) => [
  party("landlord", "Proprietar", "Ana Exemplu", signed),
  party("tenant", "Chiriaș", "Ion Fictiv", signed),
];
const agency = { name: "Agenție demonstrativă", phone: "0700 000 000", email: "contact@exemplu.test" };
const rentalBody = renderRentalAgreement({
  signingDate: "15.01.2026", landlord: { fullName: "Ana Exemplu" }, tenant: { fullName: "Ion Fictiv" },
  rooms: 2, propertyAddress: "Str. Exemplu nr. 1", destination: "locuinta", durationMonths: 12,
  startDate: "01.02.2026", rent: 500, deposit: 500, currency: "EUR",
} as never);
const lines = (count: number) => Array.from({ length: count }, (_, i) => `Paragraf fictiv numarul ${i + 1}.`).join("\n");

async function build(name: string, input: ContractPdfInput) {
  const result = await buildContractPdfWithLayout(input);
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}.pdf`, result.bytes); }
  const loaded = await PDFDocument.load(result.bytes);
  expect(loaded.getPageCount()).toBe(result.layout.pageCount);
  return result.layout;
}

function expectKeptTogether(layout: Awaited<ReturnType<typeof build>>) {
  expect(layout.tail).not.toBeNull();
  // Semnăturile încep exact unde se termină ultimul conținut, pe aceeași pagină.
  expect(layout.signatures.page).toBe(layout.tail!.page);
  expect(layout.signatures.top).toBeCloseTo(layout.tail!.bottom, 5);
  expect(layout.signatures.bottom).toBeGreaterThanOrEqual(layout.floor);
  for (const slot of layout.slots) {
    expect(slot.page).toBe(layout.signatures.page);
    expect(slot.top).toBeLessThan(layout.signatures.top);
    expect(slot.bottom).toBeGreaterThanOrEqual(layout.floor);
  }
}

describe("SM1: semnăturile pe ultima pagină a contractului", () => {
  it("contract scurt, fără inventar: semnăturile sunt pe pagina ultimului text", async () => {
    const layout = await build("1-scurt", {
      title: "Contract de vizionare", body: lines(8), agency, parties: [party("agent", "Agent", "Maria Test"), party("client", "Client", "Dan Fictiv")],
    });
    expect(layout.pageCount).toBe(1);
    expect(layout.signatures.page).toBe(0);
    expectKeptTogether(layout);
  });

  it("inventar cu 13 articole: semnăturile sunt sub inventar, fără pagină în plus", async () => {
    const items = Array.from({ length: 13 }, (_, i) => ({ name: `Obiect fictiv ${i + 1}`, quantity: 1, condition: "Buna" as const, location: "Camera", notes: "" }));
    const input: ContractPdfInput = {
      title: "", body: rentalBody, agency, parties: twoParties(), rentalAgreement: true,
      inventory: { propertyAddress: "Str. Exemplu nr. 1", handoverDate: "01.02.2026", items },
    };
    const layout = await build("2-inventar-13", input);
    // Două pagini de text, apoi inventarul pe pagina lui; semnăturile nu mai adaugă una.
    expect(layout.pageCount).toBe(3);
    expect(layout.signatures.page).toBe(layout.pageCount - 1);
    expectKeptTogether(layout);
  });

  it("conținut care umple pagina: semnăturile trec mai departe împreună cu cel puțin 8 rânduri de text", async () => {
    const make = (count: number) => ({ title: "Contract de vizionare", body: lines(count), agency, parties: twoParties() });
    let count = 10;
    let previous = await build("3-inainte", make(count));
    let layout = previous;
    while (layout.pageCount === 1 && count < 80) {
      previous = layout;
      count += 1;
      layout = await build("3-pagina-plina", make(count));
    }
    await build("3-inainte", make(count - 1));
    expect(layout.pageCount).toBe(2);
    // CR3: înainte de a trece pe pagina a doua, semnăturile au rămas pe prima, strânse.
    expect(previous.signatures.top - previous.signatures.bottom).toBeLessThan(207.5);
    expect(previous.signatures.bottom).toBeGreaterThanOrEqual(previous.floor);
    // CR3: pe pagina a doua nu ajunge doar ultimul paragraf, ci ultimele 8 rânduri ale textului.
    expect(layout.tail!.page).toBe(1);
    expect(PAGE_TOP - layout.tail!.bottom).toBeGreaterThanOrEqual(8 * 10.5 * 1.5);
    expect(PAGE_TOP - layout.tail!.bottom).toBeLessThan(12 * 10.5 * 1.5);
    expectKeptTogether(layout);
  });

  it("patru părți: toate pe aceeași pagină, fără suprapuneri", async () => {
    const parties = [
      party("seller", "Vânzător", "Ana Exemplu", true), party("seller", "Vânzător", "Radu Exemplu"),
      party("buyer", "Cumpărător", "Ion Fictiv", true), party("agent", "Agent", "Maria Test"),
    ];
    const layout = await build("4-patru-parti", { title: "Contract de intermediere", body: lines(30), agency, parties });
    expect(layout.slots).toHaveLength(4);
    expectKeptTogether(layout);
    for (const [i, a] of layout.slots.entries()) {
      for (const b of layout.slots.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.bottom >= b.top || b.bottom >= a.top;
        expect(apart).toBe(true);
      }
    }
  });

  it("același număr de pagini și aceeași așezare înainte și după semnare", async () => {
    for (const count of [8, 30, 34, 38, 60]) {
      const base = { title: "Contract de vizionare", body: lines(count), agency };
      const unsigned = await build(`5-nesemnat-${count}`, { ...base, parties: twoParties(false) });
      const signed = await build(`5-semnat-${count}`, { ...base, parties: twoParties(true) });
      expect(signed).toEqual(unsigned);
    }
  });

  it("nota GDPR rămâne pe pagina ei, după semnături", async () => {
    const base = { title: "Contract de vizionare", body: lines(8), agency, parties: twoParties() };
    const plain = await build("6-fara-nota", base);
    const withNotice = await build("6-cu-nota", {
      ...base, gdprNotice: { body: "NOTA DE INFORMARE\nText fictiv al notei.\nAm primit un exemplar al acestei note.", signers: [party("tenant", "Chiriaș", "Ion Fictiv")] },
    });
    expect(withNotice.pageCount).toBe(plain.pageCount + 1);
    expect(withNotice.signatures).toEqual(plain.signatures);
  });
});
