/**
 * Afișarea anunțurilor de la particulari: tipul tranzacției și locația.
 * Aceleași reguli ca filtrul `transaction` din `owner_listings_page`
 * (vânzare: vanz/vânz/sale; închiriere: inch/închi/rent/lease; pe zi: „pe zi”),
 * aplicate fără diacritice și fără diferență de majuscule.
 */
export type ListingTransactionKind = "sale" | "rent" | "rent_day";

const fold = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** `null` doar pentru valoare goală; o valoare necunoscută rămâne vânzare, ca până acum. */
export function classifyListingTransaction(value: string | null | undefined): ListingTransactionKind | null {
  const v = fold(value);
  if (!v) return null;
  if (/pe zi|daily|per day/.test(v)) return "rent_day";
  if (/inch|rent|lease|chirie/.test(v)) return "rent";
  return "sale";
}

export function listingTransactionLabel(value: string | null | undefined): string | null {
  const kind = classifyListingTransaction(value);
  if (!kind) return null;
  return kind === "rent_day" ? "Închiriere pe zi" : kind === "rent" ? "Închiriere" : "Vânzare";
}

/** „de închiriat” pentru orice închiriere; altfel „de vânzare”. */
export function listingHeadlineSuffix(value: string | null | undefined): string {
  const kind = classifyListingTransaction(value);
  return kind === "rent" || kind === "rent_day" ? "de închiriat" : "de vânzare";
}

/** Sufixul prețului: „ / lună”, „ / zi” sau nimic la vânzare. */
export function listingPriceSuffix(value: string | null | undefined): string {
  const kind = classifyListingTransaction(value);
  return kind === "rent_day" ? " / zi" : kind === "rent" ? " / lună" : "";
}

/** Prețul pe mp are sens numai la vânzare. */
export function listingShowsPricePerM2(value: string | null | undefined): boolean {
  const kind = classifyListingTransaction(value);
  return kind !== "rent" && kind !== "rent_day";
}

export type ListingPlaceParts = {
  neighborhood?: string | null;
  zone?: string | null;
  city?: string | null;
  location?: string | null;
  county?: string | null;
};

/**
 * Cartier, sector, localitate, județ — de la cel mai precis la cel mai general.
 * Un nume care se repetă (ex. județul identic cu localitatea) apare o singură dată.
 */
export function formatListingPlace(p: ListingPlaceParts): string {
  const parts = [p.neighborhood, p.zone, p.city?.trim() ? p.city : p.location, p.county];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const text = (part ?? "").trim();
    const key = fold(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.join(", ");
}
