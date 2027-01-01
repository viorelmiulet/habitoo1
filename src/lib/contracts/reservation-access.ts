/**
 * RZ5: cine poate CREA contractul de rezervare. Modul pur: denumirile, textele cardului din Setări → Agenție și
 * refuzul. Regula însăși stă în baza de date (`reservation_can_create`) și este citită pe server într-un singur
 * loc, `assertReservationAccess` din `reservation.server.ts`. Accesul privește numai crearea.
 */
import { countPhrase } from "@/lib/ro-numbers";

export const RESERVATION_ACCESS_MODES = ["admins", "selected", "all"] as const;
export type ReservationAccessMode = (typeof RESERVATION_ACCESS_MODES)[number];
/** Fără nicio alegere salvată, pentru orice agenție. */
export const RESERVATION_ACCESS_DEFAULT: ReservationAccessMode = "admins";

export const RESERVATION_ACCESS_TITLE = "Cine poate folosi contractul de rezervare";
export const RESERVATION_ACCESS_NOTE = "Administratorii îl pot folosi mereu. Contractele deja create rămân la agenții lor.";
export const RESERVATION_ACCESS_OPTIONS: readonly { value: ReservationAccessMode; label: string }[] = [
  { value: "admins", label: "Doar administratorii" },
  { value: "selected", label: "Agenții aleși de mine" },
  { value: "all", label: "Toți agenții" },
];
export const RESERVATION_ACCESS_ANCHOR = "acces-rezervare";

/** Refuzul pentru agentul fără acces, același pe site și pe telefon. */
export const RESERVATION_ACCESS_DENIED = "Administratorul agenției nu ți-a dat acces la contractul de rezervare.";
/** Regula nu a putut fi citită acum: nu este un refuz al administratorului. */
export const RESERVATION_ACCESS_UNKNOWN = "Accesul la contractul de rezervare nu a putut fi verificat. Încearcă din nou.";

export type ReservationAccessAgent = { id: string; name: string; selected: boolean };
export type ReservationAccess = { mode: ReservationAccessMode; agents: ReservationAccessAgent[] };

export const isReservationAccessMode = (value: unknown): value is ReservationAccessMode =>
  typeof value === "string" && (RESERVATION_ACCESS_MODES as readonly string[]).includes(value);

/** Răspunsul bazei de date, citit cu grijă: o formă neașteptată înseamnă „Doar administratorii”, fără agenți. */
export function readReservationAccess(raw: unknown): ReservationAccess {
  const value = (raw && typeof raw === "object" ? raw : {}) as { mode?: unknown; agents?: unknown };
  const agents = Array.isArray(value.agents) ? value.agents : [];
  return {
    mode: isReservationAccessMode(value.mode) ? value.mode : RESERVATION_ACCESS_DEFAULT,
    agents: agents.flatMap((item) => {
      const agent = (item && typeof item === "object" ? item : {}) as { id?: unknown; name?: unknown; selected?: unknown };
      return typeof agent.id === "string" ? [{ id: agent.id, name: typeof agent.name === "string" && agent.name.trim() ? agent.name : "Agent fără nume", selected: agent.selected === true }] : [];
    }),
  };
}

/** Rezumatul de sub opțiuni: câți agenți au acces cu alegerea de pe ecran. */
export function reservationAccessSummary(mode: ReservationAccessMode, selected: number): string {
  if (mode === "all") return "Toți agenții au acces, inclusiv cei adăugați de acum înainte.";
  if (mode === "admins" || selected <= 0) return "Niciun agent nu are acces.";
  return selected === 1 ? "1 agent are acces." : `${countPhrase(selected, "agent", "agenți")} au acces.`;
}

/** S-a schimbat ceva față de ce este salvat? Lista aleasă contează și când opțiunea este alta. */
export function reservationAccessChanged(saved: ReservationAccess, mode: ReservationAccessMode, picked: ReadonlySet<string>): boolean {
  if (saved.mode !== mode) return true;
  const before = saved.agents.filter((agent) => agent.selected).map((agent) => agent.id);
  return before.length !== picked.size || before.some((id) => !picked.has(id));
}
