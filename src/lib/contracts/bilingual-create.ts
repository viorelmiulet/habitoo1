/**
 * BI4: textul unui contract nou, doar în română sau bilingv. Modul pur.
 * Fără a doua limbă, textul este exact cel de până acum și nu se cere nicio traducere.
 * Cu a doua limbă, traducerea se face ÎNAINTE de salvare: dacă nu reușește, nu există contract.
 */
import { alignText } from "./bilingual";
import type { ContractLanguageCode } from "./languages";
import {
  renderExclusiveRepresentation, renderRentalAgreement, renderTemplate,
  type ExclusiveRepresentationValues, type InventoryItem, type RentalAgreementValues, type TemplateVars,
} from "./templates";
import { ContractTranslationError, translateContractDocument, type ContractTranslation, type TranslationDeps } from "./translation";
import {
  MarkerBook, markedExclusiveRepresentation, markedGdprNotice, markedRentalAgreement, markedTemplate,
} from "./translation-markers";

export type ContractBodySource =
  | { type: "exclusive"; values: ExclusiveRepresentationValues }
  | { type: "rental"; values: RentalAgreementValues }
  | { type: "template"; body: string; vars: TemplateVars };

/** Textul românesc al contractului, din aceleași funcții de randare ca până acum. */
export function renderContractBody(source: ContractBodySource): string {
  if (source.type === "exclusive") return renderExclusiveRepresentation(source.values);
  if (source.type === "rental") return renderRentalAgreement(source.values);
  return renderTemplate(source.body, source.vars);
}

export type NewContractText = { body: string; translation: ContractTranslation | null };

export async function newContractText(
  input: {
    source: ContractBodySource;
    language?: ContractLanguageCode | null | undefined;
    /** Nota GDPR salvată pe contract: șablonul ei, variabilele și textul deja randat. */
    gdpr?: { template: string; vars: TemplateVars; body: string } | null;
    inventory?: readonly InventoryItem[] | null;
  },
  deps: () => TranslationDeps,
): Promise<NewContractText> {
  const body = renderContractBody(input.source);
  if (!input.language) return { body, translation: null };

  const book = new MarkerBook();
  const { source } = input;
  const marked = source.type === "exclusive" ? markedExclusiveRepresentation(source.values, book)
    : source.type === "rental" ? markedRentalAgreement(source.values, book)
      : markedTemplate(source.body, source.vars, book);
  const gdprNotice = input.gdpr ? markedGdprNotice(input.gdpr.template, input.gdpr.vars, book) : null;
  if (marked.ro !== body || (gdprNotice && gdprNotice.ro !== input.gdpr?.body)) {
    throw new ContractTranslationError("internal", "Textul contractului nu a putut fi pregătit pentru traducere. Contractul nu a fost creat.");
  }
  const translation = await translateContractDocument({
    language: input.language, book, body: marked, gdprNotice,
    inventory: input.inventory ? { items: input.inventory } : null,
  }, deps());
  // Coloana `body` = textul românesc, plus clauza de prevalență (ultimul rând al traducerii).
  return { body: translation.body.ro, translation };
}

/**
 * După salvare, baza de date pune numărul contractului în text. Rândurile traducerii se
 * aliniază la textul salvat, ca pagina și corecturile să lucreze pe aceleași rânduri.
 * `null` = nu s-a putut alinia; traducerea rămâne cum era (PDF-ul aliniază și el la generare).
 */
export function translationForSavedBody(translation: ContractTranslation, savedBody: string): ContractTranslation | null {
  const rows = alignText(translation.body.paragraphs, savedBody.replace(/\r\n/g, "\n").split("\n"), translation.labels);
  if (!rows) return null;
  return {
    ...translation,
    body: { ro: rows.map((row) => row.ro).join("\n"), translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows },
  };
}
