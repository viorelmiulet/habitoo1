/**
 * Regulile pure ale tranzacției unei proprietăți (vânzare, închiriere sau ambele),
 * folosite de formularele de pe site și de operațiile aplicației de telefon.
 */
export type TransactionValue = {
  for_sale: boolean;
  for_rent: boolean;
  sale_price: number | null;
  sale_currency: string | null;
  rent_price: number | null;
  rent_currency: string | null;
};

export const emptyTransaction: TransactionValue = {
  for_sale: true,
  for_rent: false,
  sale_price: null,
  sale_currency: "EUR",
  rent_price: null,
  rent_currency: "EUR",
};

/**
 * Câmpurile trimise la salvare. `transaction_kind`, `price` și `currency` rămân
 * sincronizate cu tranzacția principală, ca filtrele și matching-ul existente
 * să funcționeze neschimbat.
 */
/** True dacă utilizatorul a bifat cel puțin una dintre variantele de tranzacție. */
export function hasTransactionSelection(v: TransactionValue) {
  return v.for_sale || v.for_rent;
}

export function transactionPayload(v: TransactionValue) {
  const forSale = v.for_sale || !v.for_rent; // niciuna bifată → tratăm ca vânzare
  const primaryIsSale = forSale;
  return {
    for_sale: forSale,
    for_rent: v.for_rent,
    sale_price: forSale ? v.sale_price : null,
    sale_currency: forSale ? (v.sale_currency ?? "EUR") : null,
    rent_price: v.for_rent ? v.rent_price : null,
    rent_currency: v.for_rent ? (v.rent_currency ?? "EUR") : null,
    transaction_kind: (primaryIsSale ? "sale" : "rent") as "sale" | "rent",
    price: primaryIsSale ? v.sale_price : v.rent_price,
    currency: (primaryIsSale ? (v.sale_currency ?? "EUR") : (v.rent_currency ?? "EUR")) as string,
  };
}
