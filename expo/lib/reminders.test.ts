import { describe, expect, test } from "bun:test";

import type { Property } from "./data";
import { reminderAt, reminderBody, reminderRoute, REMINDER_TITLE, remindersPlate, remindersView, REMINDERS_BLOCKED, REMINDERS_WEB_ONLY, parseRemindersWanted, viewingReminders } from "./reminders";
import type { Viewing } from "./schedule";

const NOW = new Date(2026, 11, 24, 10, 0);
const at = (hour: number, minute = 0, day = 24) => new Date(2026, 11, day, hour, minute);
const property = { id: "p1", title: "Apartament 2 camere" } as Property;
const viewing = (id: string, over: Partial<Viewing> = {}): Viewing => ({ id, at: at(11, 30), title: "Vizionare Dorobanți", done: false, property: null, person: null, ...over });

test("momentul mementoului este ora vizionării minus 30 de minute", () => {
  expect(reminderAt(viewing("v"))).toEqual(at(11, 0));
  expect(viewingReminders([viewing("v")], NOW)[0].at).toEqual(at(11, 0));
  expect(reminderAt({ at: at(0, 10, 25) })).toEqual(at(23, 40));
});

test("vizionările bifate și cele cu mementoul în trecut nu primesc memento", () => {
  const list = [
    viewing("bifata", { done: true }),
    viewing("inceputa", { at: at(9, 0) }),
    viewing("prea-aproape", { at: at(10, 20) }),
    viewing("fix-acum", { at: at(10, 30) }),
    viewing("la-timp", { at: at(10, 31) }),
    viewing("maine", { at: at(9, 0, 25) }),
  ];
  expect(viewingReminders(list, NOW).map((r) => r.id)).toEqual(["la-timp", "maine"]);
});

describe("textele", () => {
  test("titlul", () => {
    expect(viewingReminders([viewing("v")], NOW)[0].title).toBe("Vizionare în 30 de minute");
    expect(REMINDER_TITLE).toBe("Vizionare în 30 de minute");
  });
  test("cu proprietate și persoană", () => {
    expect(reminderBody(viewing("v", { property, person: { name: "Ioana Marin", phone: null, leadId: "l1" } }))).toBe("11:30 · Apartament 2 camere, cu Ioana Marin");
  });
  test("doar cu proprietate", () => {
    expect(reminderBody(viewing("v", { property }))).toBe("11:30 · Apartament 2 camere");
  });
  test("fără proprietate: titlul vizionării", () => {
    expect(reminderBody(viewing("v"))).toBe("11:30 · Vizionare Dorobanți");
    expect(reminderBody(viewing("v", { person: { name: "Ioana Marin", phone: null, leadId: null } }))).toBe("11:30 · Vizionare Dorobanți, cu Ioana Marin");
  });
});

test("același memento are același identificator la fiecare calcul", () => {
  const list = [viewing("a"), viewing("b", { at: at(15) })];
  const first = viewingReminders(list, NOW);
  expect(viewingReminders(list, at(10, 5))).toEqual(first);
  expect(first.map((r) => r.id)).toEqual(["a", "b"]);
  // A moved viewing keeps its reminder's id, so the new moment replaces the old one.
  expect(viewingReminders([viewing("a", { at: at(18) })], NOW)[0].id).toBe("a");
});

test("apăsarea deschide lead-ul, altfel proprietatea, altfel calendarul", () => {
  const person = { name: "Ioana Marin", phone: null, leadId: "l1" };
  expect(reminderRoute(viewingReminders([viewing("v", { property, person })], NOW)[0].data)).toBe("/lead/l1");
  expect(reminderRoute(viewingReminders([viewing("v", { property, person: { ...person, leadId: null } })], NOW)[0].data)).toBe("/property/p1");
  expect(reminderRoute(viewingReminders([viewing("v")], NOW)[0].data)).toBe("/calendar");
});

describe("secțiunea din Cont", () => {
  const blocked = { note: REMINDERS_BLOCKED, settings: true };
  test("alegerea salvată: oprită la început", () => {
    expect(parseRemindersWanted(null)).toBe(false);
    expect(parseRemindersWanted("off")).toBe(false);
    expect(parseRemindersWanted("on")).toBe(true);
  });
  test("alegere oprită: comutator oprit, fără mesaj", () => {
    for (const permission of ["unknown", "undetermined", "granted", "denied"] as const) {
      expect(remindersView({ wanted: false, native: true, permission })).toEqual({ on: false, note: null, settings: false });
    }
  });
  test("alegere oprită, imediat după un refuz: comutator oprit, cu mesaj și buton", () => {
    expect(remindersView({ wanted: false, native: true, permission: "unknown", refused: true })).toEqual({ on: false, ...blocked });
  });
  test("alegere pornită și permisiune existentă: comutator pornit, fără mesaj", () => {
    expect(remindersView({ wanted: true, native: true, permission: "granted" })).toEqual({ on: true, note: null, settings: false });
    expect(remindersView({ wanted: true, native: true, permission: "provisional" })).toEqual({ on: true, note: null, settings: false });
    // Not read yet: no message flashes at launch.
    expect(remindersView({ wanted: true, native: true, permission: "unknown" })).toEqual({ on: true, note: null, settings: false });
  });
  test("alegere pornită și permisiune lipsă: comutator pornit, cu mesaj și buton", () => {
    expect(remindersView({ wanted: true, native: true, permission: "denied" })).toEqual({ on: true, ...blocked });
    expect(remindersView({ wanted: true, native: true, permission: "undetermined" })).toEqual({ on: true, ...blocked });
  });
  test("Quick view: textul lui, fără buton", () => {
    expect(remindersView({ wanted: true, native: false, permission: "unknown" })).toEqual({ on: true, note: REMINDERS_WEB_ONLY, settings: false });
    expect(remindersView({ wanted: false, native: false, permission: "unknown", refused: true })).toEqual({ on: false, note: REMINDERS_WEB_ONLY, settings: false });
  });
});

describe("placa din „Setări notificări” și rândul din Cont", () => {
  const plate = (input: Parameters<typeof remindersView>[0]) => remindersPlate(remindersView(input), input.native);
  test("pornite doar când mementourile chiar ajung la agent", () => {
    expect(plate({ wanted: true, native: true, permission: "granted" })).toEqual({ active: true, title: "Notificările sunt pornite", detail: "Le primești și când aplicația e închisă." });
    expect(plate({ wanted: true, native: true, permission: "unknown" }).active).toBe(true);
  });
  test("alegere oprită: oprite, cu îndemnul de mai jos", () => {
    expect(plate({ wanted: false, native: true, permission: "granted" })).toEqual({ active: false, title: "Notificările sunt oprite", detail: "Le pornești de mai jos." });
  });
  test("alegere pornită, dar telefonul nu le permite: oprite, fără contradicție cu mesajul de sub comutator", () => {
    expect(plate({ wanted: true, native: true, permission: "denied" })).toEqual({ active: false, title: "Notificările sunt oprite", detail: "Le permiți din setările telefonului." });
    expect(plate({ wanted: false, native: true, permission: "unknown", refused: true }).detail).toBe("Le permiți din setările telefonului.");
  });
  test("Quick view: oprite, oricum ar sta comutatorul", () => {
    expect(plate({ wanted: true, native: false, permission: "unknown" })).toEqual({ active: false, title: "Notificările sunt oprite", detail: "Merg doar în aplicația instalată pe telefon." });
    expect(plate({ wanted: false, native: false, permission: "unknown" }).active).toBe(false);
  });
});
