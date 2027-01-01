/**
 * TVA FINAL — regula butonului „+ TVA” de lângă preț, aceeași peste tot:
 *  - apăsat (`price_plus_vat = true`)  → `vat_included: false`: la preț se adaugă TVA;
 *  - neapăsat (implicit)               → `vat_included: true`: prețul afișat este cel final.
 * Coloana veche `properties.vat_included` nu mai este citită ca alegere a agentului: `false` era valoarea pusă
 * implicit. Ea rămâne numai ca „ce a primit deja portalul” în trecerea treptată de mai jos.
 * Modul pur, fără importuri: îl folosesc formularul, afișările, feedul, Partner API și portalurile.
 */
export const PLUS_VAT_LABEL = "+ TVA";

/** Orice rând sau obiect care poate purta `price_plus_vat` (rândul proprietății, un rând parțial, datele unui formular). */
type PlusVatRow = object | null | undefined;

/** Butonul „+ TVA” este apăsat. */
export function pricePlusVat(row: PlusVatRow): boolean {
  return (row as { price_plus_vat?: unknown } | null | undefined)?.price_plus_vat === true;
}

/** Valoarea trimisă portalurilor: `true` = preț final, `false` = la preț se adaugă TVA. Niciodată `null`. */
export function vatIncluded(row: PlusVatRow): boolean {
  return !pricePlusVat(row);
}

/** Prețul deja formatat, cu „+ TVA” numai când butonul este apăsat; altfel textul neschimbat. */
export function withPlusVat(price: string, row: PlusVatRow): string {
  return pricePlusVat(row) ? `${price} ${PLUS_VAT_LABEL}` : price;
}

/* ── Trecerea treptată `false` → `true` către portalurile cu Partner API ─────────────────────────────────── */

/** Cheia din `platform_settings` cu momentul de pornire, scris o singură dată la prima sincronizare de după publicare. */
export const VAT_ROLLOUT_SETTING = "vat_included_rollout";
/** Portalul care primește primul valorile noi. */
export const VAT_ROLLOUT_FIRST_PORTAL = "imox";
/** Primul portal: toate anunțurile lui în primele 10 minute. */
export const VAT_ROLLOUT_FIRST_MS = 10 * 60_000;
/** Celelalte portaluri încep la 15 minute de la pornire… */
export const VAT_ROLLOUT_REST_DELAY_MS = 15 * 60_000;
/** …și își primesc anunțurile uniform, în 120 de minute. */
export const VAT_ROLLOUT_REST_MS = 120 * 60_000;
/** Momentul după care trecerea este încheiată pentru toate portalurile. */
export const VAT_ROLLOUT_TOTAL_MS = VAT_ROLLOUT_REST_DELAY_MS + VAT_ROLLOUT_REST_MS;

/** Locul stabil al anunțului în fereastra portalului, între 0 și 1, din identificatorul lui. */
export function vatRolloutShare(id: string): number {
  const head = Number.parseInt(id.replace(/-/g, "").slice(0, 8), 16);
  return Number.isFinite(head) ? head / 0x1_0000_0000 : 0;
}

/** Momentul de la care portalul primește valoarea nouă pentru acest anunț. */
export function vatRolloutReleaseAt(portal: string, id: string, startedAt: string): number {
  const start = Date.parse(startedAt);
  const share = vatRolloutShare(id);
  return portal === VAT_ROLLOUT_FIRST_PORTAL ? start + share * VAT_ROLLOUT_FIRST_MS : start + VAT_ROLLOUT_REST_DELAY_MS + share * VAT_ROLLOUT_REST_MS;
}

export type VatRolloutRow = { id: string; created_at?: string | null; price_plus_vat?: boolean | null; vat_included?: boolean | null };

/**
 * `vat_included` pentru un portal cu Partner API, la momentul `nowMs`.
 * Numai trecerea în masă `false` → `true` a anunțurilor dinaintea pornirii este eșalonată; „+ TVA” apăsat, anunțurile
 * noi și cele care trimiteau deja `true` pleacă imediat. `startedAt = null` (pornirea încă nefixată) păstrează ce are portalul.
 * `undefined` = fără eșalonare (teste, mediul demonstrativ).
 */
export function partnerVatIncluded(row: VatRolloutRow, portal: string, startedAt: string | null | undefined, nowMs: number): boolean {
  if (pricePlusVat(row)) return false;
  // Numai ce a primit portalul ca `false` (coloana veche) trece eșalonat; restul avea deja `true`.
  if (startedAt === undefined || row.vat_included !== false) return true;
  if (startedAt === null) return false;
  if (row.created_at && Date.parse(row.created_at) >= Date.parse(startedAt)) return true;
  return nowMs >= vatRolloutReleaseAt(portal, row.id, startedAt);
}
