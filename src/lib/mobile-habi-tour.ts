/**
 * TR3 — progresul turului cu Habi din aplicația de telefon. Reguli pure: fără importuri de server.
 * Progresul stă lângă cel al turului de pe site (aceleași tabele, rândurile proprii ale utilizatorului),
 * dar sub identificatori separați: turul văzut pe site nu îl bifează pe cel de pe telefon și invers.
 */

/** Părțile turului de pe telefon (`CH.tel` din `docs/model-tur.md`), în ordine. */
export const MOBILE_TOUR_PARTS = ["pornire", "proprietati", "organizare", "piata", "cont"] as const;
export type MobileTourPart = (typeof MOBILE_TOUR_PARTS)[number];

/** Turul de pe telefon are identificatorul lui, altul decât `tur-web`. */
export const MOBILE_TOUR_ID = "tur-telefon";
export function mobileTourPartId(part: MobileTourPart): string {
  return `${MOBILE_TOUR_ID}:${part}`;
}

export type MobileTourRow = { guide_id: string; status: string };
export type MobileTourState = {
  /** Turul pornește singur: nu a mai pornit pe telefon, iar utilizatorul nu a oprit ghidurile automate. */
  offer: boolean;
  /** Părțile văzute până la capăt, pe orice telefon. */
  done: MobileTourPart[];
};

export function mobileTourState(autoStart: boolean, rows: readonly MobileTourRow[]): MobileTourState {
  const started = rows.some((row) => row.guide_id === MOBILE_TOUR_ID);
  return {
    offer: autoStart && !started,
    done: MOBILE_TOUR_PARTS.filter((part) => rows.some((row) => row.guide_id === mobileTourPartId(part) && row.status === "completed")),
  };
}

export type MobileTourMark = { mark: "started" } | { mark: "later" } | { mark: "part"; part: MobileTourPart };

/** Ce scrie un semn: identificatorul rândului și dacă e „văzut până la capăt”; `started` doar revendică pornirea. */
export function mobileTourWrite(input: { mark: "started" | "later" | "part"; part?: MobileTourPart | undefined }): { claim: true } | { id: string; completed: boolean } | null {
  if (input.mark === "started") return { claim: true };
  if (input.mark === "later") return { id: MOBILE_TOUR_ID, completed: false };
  return input.part ? { id: mobileTourPartId(input.part), completed: true } : null;
}
