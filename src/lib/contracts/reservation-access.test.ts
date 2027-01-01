// RZ5 — textele cardului „Cine poate folosi contractul de rezervare” și citirea răspunsului bazei de date.
import { describe, expect, it } from "vitest";
import {
  RESERVATION_ACCESS_DEFAULT, RESERVATION_ACCESS_DENIED, RESERVATION_ACCESS_NOTE, RESERVATION_ACCESS_OPTIONS, RESERVATION_ACCESS_TITLE, readReservationAccess,
  reservationAccessChanged, reservationAccessSummary,
} from "./reservation-access";

describe("RZ5 accesul la contractul de rezervare", () => {
  it("textele aprobate de proprietar", () => {
    expect(RESERVATION_ACCESS_TITLE).toBe("Cine poate folosi contractul de rezervare");
    expect(RESERVATION_ACCESS_NOTE).toBe("Administratorii îl pot folosi mereu. Contractele deja create rămân la agenții lor.");
    expect(RESERVATION_ACCESS_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ["admins", "Doar administratorii"], ["selected", "Agenții aleși de mine"], ["all", "Toți agenții"],
    ]);
    expect(RESERVATION_ACCESS_DENIED).toBe("Administratorul agenției nu ți-a dat acces la contractul de rezervare.");
    expect(RESERVATION_ACCESS_DEFAULT).toBe("admins");
  });
  it("rezumatul: niciunul, unul, mai mulți (cu „de” unde cere limba), toți", () => {
    expect(reservationAccessSummary("admins", 5)).toBe("Niciun agent nu are acces.");
    expect(reservationAccessSummary("selected", 0)).toBe("Niciun agent nu are acces.");
    expect(reservationAccessSummary("selected", 1)).toBe("1 agent are acces.");
    expect(reservationAccessSummary("selected", 2)).toBe("2 agenți au acces.");
    expect(reservationAccessSummary("selected", 19)).toBe("19 agenți au acces.");
    expect(reservationAccessSummary("selected", 20)).toBe("20 de agenți au acces.");
    expect(reservationAccessSummary("selected", 101)).toBe("101 agenți au acces.");
    expect(reservationAccessSummary("selected", 120)).toBe("120 de agenți au acces.");
    expect(reservationAccessSummary("all", 0)).toBe("Toți agenții au acces, inclusiv cei adăugați de acum înainte.");
  });
  it("un răspuns lipsă sau neașteptat înseamnă „Doar administratorii”, fără agenți", () => {
    expect(readReservationAccess(null)).toEqual({ mode: "admins", agents: [] });
    expect(readReservationAccess({ mode: "everyone", agents: "x" })).toEqual({ mode: "admins", agents: [] });
    expect(readReservationAccess({ mode: "selected", agents: [{ id: "a", name: "Ana Exemplu", selected: true }, { id: "b", name: " ", selected: "da" }, { name: "fără id" }] })).toEqual({
      mode: "selected", agents: [{ id: "a", name: "Ana Exemplu", selected: true }, { id: "b", name: "Agent fără nume", selected: false }],
    });
  });
  it("„Salvează” se aprinde la altă opțiune sau la altă listă, și când lista se schimbă sub altă opțiune", () => {
    const saved = { mode: "selected" as const, agents: [{ id: "a", name: "A", selected: true }, { id: "b", name: "B", selected: false }] };
    expect(reservationAccessChanged(saved, "selected", new Set(["a"]))).toBe(false);
    expect(reservationAccessChanged(saved, "all", new Set(["a"]))).toBe(true);
    expect(reservationAccessChanged(saved, "selected", new Set(["a", "b"]))).toBe(true);
    expect(reservationAccessChanged(saved, "selected", new Set(["b"]))).toBe(true);
    expect(reservationAccessChanged(saved, "selected", new Set())).toBe(true);
  });
});
