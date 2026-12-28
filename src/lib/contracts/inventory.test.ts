// INV1: inventarul fără „Locație”, cu starea „Nou”. Toate datele sunt fictive.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  inventoryHasLocations, inventoryItemInput, inventoryPdfColumns, inventoryPdfRow, storedInventoryItems, withoutInventoryLocations,
} from "./inventory";
import { buildContractPdfWithLayout, type ContractPdfInput } from "./pdf.server";
import { DEFAULT_INVENTORY_ITEMS, INVENTORY_CONDITIONS, type InventoryItem } from "./templates";

const OUT = process.env["INV1_OUT"];
const CONTENT_WIDTH = 595.28 - 56 * 2;
const fresh = [
  { name: "Frigider fictiv", quantity: 1, condition: "Nou", notes: "Sigilat" },
  { name: "Scaun fictiv", quantity: 4, condition: "Buna", notes: "" },
];
const legacy = [
  { name: "Frigider fictiv", quantity: 1, condition: "Buna", location: "Bucatarie", notes: "" },
  { name: "Centrala fictiva", quantity: 1, condition: "Uzata", location: "", notes: "Revizie facuta" },
];
const legacyEmpty = legacy.map((item) => ({ ...item, location: "" }));

async function pdf(name: string, items: InventoryItem[]) {
  const input: ContractPdfInput = {
    title: "", body: "Text fictiv al contractului.", agency: { name: "Agenție demonstrativă" }, rentalAgreement: true,
    parties: [
      { role: "landlord", roleLabel: "Proprietar", fullName: "Ana Exemplu", details: [] },
      { role: "tenant", roleLabel: "Chiriaș", fullName: "Ion Fictiv", details: [] },
    ],
    inventory: { propertyAddress: "Str. Exemplu nr. 1", handoverDate: "01.02.2026", items },
  };
  const result = await buildContractPdfWithLayout(input);
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}.pdf`, result.bytes); }
  return result.layout;
}

describe("INV1: inventarul contractului", () => {
  it("starea „Nou” este prima, înaintea „Foarte buna”, iar implicita rămâne „Buna”", () => {
    expect(INVENTORY_CONDITIONS).toEqual(["Nou", "Foarte buna", "Buna", "Uzata", "Defecta"]);
    const editor = readFileSync(new URL("../../components/app/contracts/InventoryEditor.tsx", import.meta.url), "utf8");
    expect(editor).toContain('{ name: "", quantity: 1, condition: "Buna", notes: "" }');
    expect(editor).not.toMatch(/Locație|location/);
  });

  it("lista standard nu mai conține locații", () => {
    expect(DEFAULT_INVENTORY_ITEMS).toHaveLength(14);
    for (const item of DEFAULT_INVENTORY_ITEMS) {
      expect(item).not.toHaveProperty("location");
      expect(item.condition).toBe("Buna");
    }
    expect(DEFAULT_INVENTORY_ITEMS[0]?.name).toBe("Frigider");
  });

  it("inventar nou: valid fără locație, cu „Nou” acceptat și afișat, fără coloana „Locatie”", () => {
    const items = storedInventoryItems(fresh);
    expect(items).toEqual(fresh);
    expect(inventoryHasLocations(items)).toBe(false);
    const columns = inventoryPdfColumns(CONTENT_WIDTH, false);
    expect(columns.map((c) => c.label)).toEqual(["Denumire", "Cant.", "Stare", "Observatii"]);
    expect(inventoryPdfRow(items[0]!, false)).toEqual(["Frigider fictiv", "1", "Nou", "Sigilat"]);
  });

  it("lățimea coloanei eliminate se împarte între „Denumire” și „Observatii”", () => {
    const before = inventoryPdfColumns(CONTENT_WIDTH, true);
    const after = inventoryPdfColumns(CONTENT_WIDTH, false);
    const width = (list: typeof before, label: string) => list.find((c) => c.label === label)!.width;
    expect(width(before, "Locatie")).toBe(85);
    expect(width(after, "Denumire")).toBeCloseTo(width(before, "Denumire") + 42.5, 5);
    expect(width(after, "Observatii")).toBeCloseTo(width(before, "Observatii") + 42.5, 5);
    expect(width(after, "Cant.")).toBe(width(before, "Cant."));
    expect(width(after, "Stare")).toBe(width(before, "Stare"));
    for (const list of [before, after]) expect(list.reduce((sum, c) => sum + c.width, 0)).toBeCloseTo(CONTENT_WIDTH, 5);
  });

  it("inventar vechi cu locații: citit corect, coloana rămâne, lista standard nu îl înlocuiește", () => {
    const items = storedInventoryItems(legacy);
    expect(items).not.toBe(DEFAULT_INVENTORY_ITEMS);
    expect(items).toEqual([
      { name: "Frigider fictiv", quantity: 1, condition: "Buna", location: "Bucatarie", notes: "" },
      { name: "Centrala fictiva", quantity: 1, condition: "Uzata", notes: "Revizie facuta" },
    ]);
    expect(inventoryHasLocations(items)).toBe(true);
    expect(inventoryPdfColumns(CONTENT_WIDTH, true).map((c) => [c.label, c.width])).toEqual([
      ["Denumire", 180], ["Cant.", 38], ["Stare", 72], ["Locatie", 85], ["Observatii", CONTENT_WIDTH - 375],
    ]);
    expect(inventoryPdfRow(items[0]!, true)).toEqual(["Frigider fictiv", "1", "Buna", "Bucatarie", ""]);
    expect(inventoryPdfRow(items[1]!, true)).toEqual(["Centrala fictiva", "1", "Uzata", "", "Revizie facuta"]);
  });

  it("inventar vechi cu toate locațiile goale: valid, fără coloană", () => {
    const items = storedInventoryItems(legacyEmpty);
    expect(items.map((item) => item.name)).toEqual(["Frigider fictiv", "Centrala fictiva"]);
    expect(inventoryHasLocations(items)).toBe(false);
    expect(inventoryHasLocations(legacyEmpty)).toBe(false);
  });

  it("doar datele care nu sunt un inventar valid primesc lista standard", () => {
    expect(storedInventoryItems([{ name: "", quantity: 0 }])).toBe(DEFAULT_INVENTORY_ITEMS);
    expect(storedInventoryItems(undefined)).toBe(DEFAULT_INVENTORY_ITEMS);
  });

  it("salvarea unei ciorne elimină locațiile, iar celelalte câmpuri rămân", () => {
    const saved = z.array(inventoryItemInput).max(100).parse(legacy);
    expect(saved).toEqual([
      { name: "Frigider fictiv", quantity: 1, condition: "Buna", notes: "" },
      { name: "Centrala fictiva", quantity: 1, condition: "Uzata", notes: "Revizie facuta" },
    ]);
    expect(withoutInventoryLocations(storedInventoryItems(legacy))).toEqual(saved);
    expect(z.array(inventoryItemInput).parse(fresh)).toEqual(fresh);
    // Editarea și crearea folosesc aceeași validare, iar PDF-ul citește datele salvate.
    const source = readFileSync(new URL("../contracts.functions.ts", import.meta.url), "utf8");
    // MB4: schema creării și a editării s-a mutat în `create-input.ts`, folosită de site și de aplicația de telefon.
    const input = readFileSync(new URL("./create-input.ts", import.meta.url), "utf8");
    expect(input.match(/z\.array\(inventoryItemInput\)/g)).toHaveLength(2);
    expect(source).toContain("createContractInput.parse(data)");
    expect(source).toContain("updateContractInventoryInput.parse(data)");
    // CR4: generarea PDF-ului s-a mutat în `pdf-store.server.ts`.
    const pdfStore = readFileSync(new URL("./pdf-store.server.ts", import.meta.url), "utf8");
    expect(pdfStore).toContain("storedInventoryItems as inventoryItems");
    expect(pdfStore).toContain("items: inventoryItems(record[\"items\"]),");
  });

  it("pagina contractului arată locația doar la inventarele vechi care o au", () => {
    const page = readFileSync(new URL("../../routes/_authenticated/app.contracts.$id.tsx", import.meta.url), "utf8");
    expect(page).toContain("const inventoryLocations = inventoryHasLocations(inventoryItems);");
    // BI4: tabelul inventarului s-a mutat în componenta lui; pagina îi dă aceeași regulă.
    const view = readFileSync(new URL("../../components/app/contracts/ContractInventoryView.tsx", import.meta.url), "utf8");
    expect(page).toContain("showLocations={inventoryLocations}");
    expect(view).toContain("{showLocations ? <TableHead>Locație</TableHead> : null}");
    expect(view).toContain("{showLocations ? <TableCell>{item.location || \"—\"}</TableCell> : null}");
    expect(page).toContain("setInventoryDraft(withoutInventoryLocations(inventoryItems));");
  });

  it("semnăturile rămân pe pagina inventarului, cu și fără locații", async () => {
    const thirteen = (location?: string) => Array.from({ length: 13 }, (_, i): InventoryItem => ({
      name: `Obiect fictiv ${i + 1}`, quantity: 1, condition: i === 0 ? "Nou" : "Buna", notes: i === 0 ? "Observatie fictiva mai lunga, ca sa se vada latimea coloanei" : "",
      ...(location ? { location } : {}),
    }));
    for (const [name, items] of [["nou", thirteen()], ["vechi-cu-locatii", thirteen("Camera")]] as const) {
      const layout = await pdf(name, items);
      expect(layout.pageCount).toBe(2);
      expect(layout.signatures.page).toBe(1);
      expect(layout.tail?.page).toBe(1);
      expect(layout.signatures.bottom).toBeGreaterThanOrEqual(layout.floor);
    }
  });
});
