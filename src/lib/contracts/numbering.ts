export const NUMBERED_CONTRACT_KINDS = ["commission", "viewing", "exclusive_representation"] as const;
export type NumberedContractKind = (typeof NUMBERED_CONTRACT_KINDS)[number];
/**
 * RZ2A: tipurile cu serie proprie în Setări → Numerotare contracte. Contractul de rezervare este numerotat, dar
 * nu face încă parte din lista de mai sus, pe care o primesc formularul și aplicația de telefon.
 */
export const SERIES_CONTRACT_KINDS = [...NUMBERED_CONTRACT_KINDS, "reservation"] as const;
export type SeriesContractKind = (typeof SERIES_CONTRACT_KINDS)[number];
/** Forma scurtă a numărului, cum o tipărește contractul de rezervare: „RZ 12” sau „12”. */
export const shortContractNumber = (series: string | null | undefined, number: number | null | undefined): string =>
  number == null ? "" : `${series?.trim() ? `${series.trim()} ` : ""}${number}`;

export function printedContractNumber(series: string | null | undefined, number: number | null | undefined): string {
  return number == null ? "" : `${series?.trim() ? `seria ${series.trim()} ` : ""}nr. ${number}`;
}

export function contractNumberVariables(kind: string) {
  const numbered = SERIES_CONTRACT_KINDS.some((value) => value === kind);
  return {
    "contract.serie": numbered ? "{{contract.serie}}" : "",
    "contract.numar": numbered ? "{{contract.numar}}" : "",
    "contract.serie_numar": numbered ? "{{contract.serie_numar}}" : "",
    "contract.numar_intern": "{{contract.numar_intern}}",
  };
}

/** Internal identifiers are never part of the exported document. */
export function documentText(value: string, internalNumber: string | null | undefined): string {
  return internalNumber ? value.split(internalNumber).join("") : value;
}