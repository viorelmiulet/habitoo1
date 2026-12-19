/** Reguli pure pentru funcțiile AI din aplicația de telefon (testate fără bază de date). */
import { DESCRIPTION_KEYS, descriptionFieldOptions, type DescriptionInput } from "@/lib/ai/description/schema";
import { propertyFormValues } from "@/lib/mobile-property";

/** Pozele trimise modelului de pe telefon: serverul le citește și le micșorează, deci mai puține decât pe site. */
export const MOBILE_DESCRIPTION_PHOTOS = 10;

/**
 * Valorile anunțului salvat, cu aceleași chei ca formularul de pe site. Descrierea existentă,
 * notițele interne și proprietarul nu ajung niciodată la model.
 */
export function descriptionValuesFromRow(row: Record<string, unknown>): Record<string, unknown> {
  const form = propertyFormValues(row);
  const values: Record<string, unknown> = {};
  for (const key of DESCRIPTION_KEYS) if (row[key] != null) values[key] = row[key];
  delete values["description"];
  return {
    ...values,
    title: form.title,
    transaction_kind: form.forSale && form.forRent ? "sale_and_rent" : form.forSale ? "sale" : form.forRent ? "rent" : "",
    sale_price: form.forSale ? form.salePrice : null,
    sale_currency: form.saleCurrency,
    rent_price: form.forRent ? form.rentPrice : null,
    rent_currency: form.rentCurrency,
  };
}

/** Câmpurile bifate implicit pe site; prețul și adresa exactă intră doar la cererea agentului. */
export function descriptionSelection(values: Record<string, unknown>, choice: { withPrice: boolean; withAddress: boolean }): Pick<DescriptionInput, "fields" | "selected"> {
  const options = descriptionFieldOptions(values).filter(
    (option) => option.checked || (choice.withAddress && option.key === "address") || (choice.withPrice && (option.key === "sale_price" || option.key === "rent_price")),
  );
  const fields = Object.fromEntries(options.map((option) => [option.key, option.value])) as DescriptionInput["fields"];
  for (const [price, currency] of [["sale_price", "sale_currency"], ["rent_price", "rent_currency"]] as const) {
    if (price in fields && typeof values[currency] === "string") fields[currency] = values[currency];
  }
  return { fields, selected: options.map((option) => option.key) };
}

/** Titlul și descrierea salvate din telefon: titlul rămâne obligatoriu, ca în formular. */
export function textSaveProblem(title: string): string | null {
  return title.trim() ? null : "Titlul este obligatoriu.";
}
