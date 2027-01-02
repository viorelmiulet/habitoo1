/**
 * RG2 — retragerea unui anunț de pe un portal dezactivat pentru agenție și dezactivarea unui portal care are anunțuri
 * publicate. Texte și reguli pure, folosite de server, de fereastra de dezactivare și de fereastra de progres.
 */

/** Retragerea chiar nu se poate face: portalul este dezactivat și conexiunea lui nu mai există sau este refuzată. */
export const PORTAL_DEACTIVATED_NO_CONNECTION =
  "Portalul este dezactivat și nu mai are date de conectare. Activează-l din nou ca să retragi anunțul.";
/** Portalul nu mai există în Habitoo: nu are cui să i se ceară retragerea. */
export const PORTAL_WITHDRAW_UNKNOWN = "Portalul nu mai este disponibil în Habitoo, deci retragerea nu i-a putut fi cerută. Verifică anunțul direct pe portal.";
/** Publicarea pe un portal care așteaptă dezactivarea. */
export const portalDeactivatingMessage = (name: string) => `${name} se dezactivează: anunțurile se retrag, deci nu se mai publică nimic pe el.`;

/** Cheia din `portal_connections.settings`: portalul se dezactivează singur după ultima retragere reușită. */
export const DEACTIVATE_AFTER_WITHDRAW_KEY = "deactivate_after_withdraw";
export type PendingDeactivation = { by: string; at: string };
export function pendingDeactivation(settings: unknown): PendingDeactivation | null {
  const value = settings && typeof settings === "object" ? (settings as Record<string, unknown>)[DEACTIVATE_AFTER_WITHDRAW_KEY] : null;
  if (!value || typeof value !== "object") return null;
  const { by, at } = value as { by?: unknown; at?: unknown };
  return typeof by === "string" && by ? { by, at: typeof at === "string" ? at : "" } : null;
}

/**
 * O retragere pe un portal dezactivat (`activated` nu mai este adevărat) se trimite cu adevărat: dezactivarea oprește
 * publicările, nu și retragerea anunțurilor rămase pe portal. Fără niciun rând de conexiune nu există date de conectare.
 */
export function deactivatedWithdrawMode(input: { action: "publish" | "update" | "withdraw"; connection: { activated?: boolean | null } | null | undefined }): "normal" | "live" | "no_connection" {
  if (input.action !== "withdraw" || input.connection?.activated === true) return "normal";
  return input.connection ? "live" : "no_connection";
}

/** Eșecul unei retrageri pe portal dezactivat care ține de conexiune: se spune motivul adevărat. */
export const isConnectionFailureCode = (code: string | null | undefined) => code === "CONFIG_ERROR" || code === "AUTH_ERROR";

/** Mesajul vechi al unei retrageri sărite în tăcere; rămâne recunoscut pentru reîncercare. */
const LEGACY_NO_RESULT = "Portalul nu a întors un rezultat.";
/** Elementele eșuate numai pentru că portalul era dezactivat: se pot reîncerca din fereastra de progres. */
export function isDeactivatedWithdrawFailure(message: string | null | undefined): boolean {
  const text = (message ?? "").trim();
  return text === LEGACY_NO_RESULT || text.includes(PORTAL_DEACTIVATED_NO_CONNECTION);
}

export const BULK_RETRY_LABEL = "Reîncearcă cele eșuate";
export const BULK_RETRY_NONE = "Nu mai este nimic de reîncercat.";
export const bulkRetryStarted = (count: number) => (count === 1 ? "Retragerea unui anunț se reîncearcă." : `Se reîncearcă ${count} retrageri.`);

/* ----------------------------- fereastra de dezactivare ----------------------------- */

export type PortalDeactivationPreview = {
  portalId: string;
  name: string;
  /** Anunțuri bifate acum pe portal. */
  published: number;
  /** Retrageri aflate deja în coadă pentru acest portal. */
  withdrawing: number;
  /** Portalul citește singur lista (feed sau Partner API): Habitoo nu îi trimite nimic la retragere. */
  readsOwnList: boolean;
  /** Portalul așteaptă deja dezactivarea de după retrageri. */
  pending: boolean;
};

const ads = (count: number) => (count === 1 ? "un anunț" : count % 100 === 0 || count % 100 >= 20 ? `${count} de anunțuri` : `${count} anunțuri`);

export const DEACTIVATION_TEXT = {
  title: (name: string) => `Dezactivezi ${name}?`,
  plain: "Agenția nu va mai putea publica pe acest portal. Nu ai anunțuri publicate pe el.",
  withdrawFirst: "Retrage anunțurile, apoi dezactivează",
  now: "Dezactivează acum",
  cancel: "Renunță",
  working: "Se pornește…",
  failed: "Numărul anunțurilor publicate nu a putut fi citit. Încearcă din nou.",
  started: (name: string) => `Anunțurile se retrag de pe ${name}. Portalul se dezactivează singur după ultima retragere reușită.`,
  deactivated: "Portalul a fost dezactivat.",
  pending: "Portalul se dezactivează singur după ultima retragere reușită. Progresul este pe pagina Proprietăți.",
} as const;

/** Ce vede administratorul înainte de dezactivare: numărul, apoi ce se întâmplă cu adevărat cu anunțurile. */
export function deactivationLines(preview: PortalDeactivationPreview): string[] {
  if (preview.published === 0 && preview.withdrawing === 0) return [DEACTIVATION_TEXT.plain];
  const lines: string[] = [];
  if (preview.published > 0) lines.push(`Ai ${ads(preview.published)} ${preview.published === 1 ? "publicat" : "publicate"} pe ${preview.name}.`);
  if (preview.withdrawing > 0) lines.push(`${preview.withdrawing === 1 ? "O retragere este" : `${preview.withdrawing} retrageri sunt`} încă în curs pe acest portal.`);
  if (preview.readsOwnList) {
    lines.push(`${preview.name} citește singur lista de anunțuri din Habitoo. „${DEACTIVATION_TEXT.withdrawFirst}” scoate anunțurile din listă și le debifează, apoi dezactivează portalul.`);
    lines.push(`„${DEACTIVATION_TEXT.now}” oprește lista pe loc: portalul nu mai primește niciun anunț al agenției și le scoate la următoarea lui citire, dar bifele rămân salvate în Habitoo.`);
  } else {
    lines.push(`„${DEACTIVATION_TEXT.withdrawFirst}” cere portalului retragerea fiecărui anunț și dezactivează portalul singur, după ultima retragere reușită.`);
    lines.push(`„${DEACTIVATION_TEXT.now}” oprește numai publicările: anunțurile pot rămâne vizibile pe portal până le retragi.`);
  }
  return lines;
}
