// INV1: reguli pure pentru inventarul contractului. „Locație” nu se mai cere și
// nu se mai salvează; inventarele vechi care o au completată rămân valide și o
// arată în continuare, ca documentul să nu se schimbe între semnături.
import { z } from "zod";
import { DEFAULT_INVENTORY_ITEMS, INVENTORY_CONDITIONS, type InventoryItem } from "./templates";

const itemFields = {
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().positive().max(999),
  condition: z.enum(INVENTORY_CONDITIONS),
  // Acceptată pentru datele vechi și pentru o pagină rămasă deschisă.
  location: z.string().trim().max(120).nullish(),
  notes: z.string().trim().max(500),
};

/** La salvare (contract nou sau ciornă editată): locația se elimină. */
export const inventoryItemInput = z.object(itemFields).transform(
  ({ name, quantity, condition, notes }): InventoryItem => ({ name, quantity, condition, notes }),
);

/** La citirea datelor salvate: locația completată se păstrează. */
const storedInventoryItem = z.object(itemFields).transform(
  ({ name, quantity, condition, location, notes }): InventoryItem =>
    location ? { name, quantity, condition, location, notes } : { name, quantity, condition, notes },
);

/** Inventarul salvat; lista standard doar dacă datele nu sunt un inventar valid. */
export function storedInventoryItems(value: unknown): InventoryItem[] {
  const parsed = z.array(storedInventoryItem).max(100).safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_INVENTORY_ITEMS;
}

/** Coloana „Locație” apare doar la inventarele vechi cu cel puțin o locație completată. */
export function inventoryHasLocations(items: readonly { location?: string | null | undefined }[]): boolean {
  return items.some((item) => typeof item.location === "string" && item.location.trim() !== "");
}

export function withoutInventoryLocations(items: readonly InventoryItem[]): InventoryItem[] {
  return items.map(({ name, quantity, condition, notes }) => ({ name, quantity, condition, notes }));
}

export const INVENTORY_PDF_LABELS = ["Denumire", "Cant.", "Stare", "Locatie", "Observatii"] as const;

/**
 * Coloanele tabelului din PDF. Fără locații, lățimea coloanei „Locatie” (85)
 * se împarte egal între „Denumire” și „Observatii”.
 */
export function inventoryPdfColumns(contentWidth: number, withLocation: boolean): { label: string; width: number }[] {
  const widths = [180, 38, 72, 85, contentWidth - 375];
  const all = INVENTORY_PDF_LABELS.map((label, index) => ({ label, width: widths[index] ?? 0 }));
  if (withLocation) return all;
  return all
    .filter((column) => column.label !== "Locatie")
    .map((column) => (column.label === "Denumire" || column.label === "Observatii" ? { ...column, width: column.width + 42.5 } : column));
}

export function inventoryPdfRow(item: InventoryItem, withLocation: boolean): string[] {
  return withLocation
    ? [item.name, String(item.quantity), item.condition, item.location ?? "", item.notes]
    : [item.name, String(item.quantity), item.condition, item.notes];
}
