import { expect, test } from "bun:test";

import { greeting, HOME_SHORTCUTS } from "./home";
import { TABS } from "./tabs";

const at = (hour: number, minute: number) => new Date(2026, 11, 23, hour, minute);

test("the greeting follows the hour", () => {
  expect(greeting(at(5, 0), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(11, 59), "Andrei")).toBe("Bună dimineața, Andrei");
  expect(greeting(at(12, 0), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(17, 59), "Andrei")).toBe("Bună ziua, Andrei");
  expect(greeting(at(18, 0), "Andrei")).toBe("Bună seara, Andrei");
  expect(greeting(at(4, 59), "Andrei")).toBe("Bună seara, Andrei");
});

test("without a name the greeting has no comma and no name", () => {
  expect(greeting(at(9, 0))).toBe("Bună dimineața");
  expect(greeting(at(9, 0), null)).toBe("Bună dimineața");
  expect(greeting(at(13, 0), "")).toBe("Bună ziua");
  expect(greeting(at(20, 0), "   ")).toBe("Bună seara");
});

test("only the first name is used", () => {
  expect(greeting(at(9, 0), "Ana Maria Exemplu")).toBe("Bună dimineața, Ana");
  expect(greeting(at(13, 0), "  Ana   Exemplu ")).toBe("Bună ziua, Ana");
});

test("the shortcuts are Habi, WhatsApp, Calendar, in this order", () => {
  expect(HOME_SHORTCUTS.map((s) => s.label)).toEqual(["Habi", "WhatsApp", "Calendar"]);
  expect(HOME_SHORTCUTS.map((s) => s.pathname)).toEqual(["/habi", "/whatsapp", "/calendar"]);
  expect(HOME_SHORTCUTS[0]?.params).toEqual({ home: "1" });
  expect(HOME_SHORTCUTS.filter((s) => s.badge).map((s) => s.label)).toEqual(["WhatsApp"]);
  for (const s of HOME_SHORTCUTS) expect(s.icon.length).toBeGreaterThan(0);
});

test("the first tab is Acasă, with a house; Proprietăți has a building", () => {
  expect(TABS[0].name).toBe("index");
  expect(TABS[0].title).toBe("Acasă");
  expect(TABS[0].sf.default).toBe("house");
  expect(TABS[0].md).toBe("home");
  expect(TABS[0].web).toBe("home");
  expect(TABS[1].title).toBe("Proprietăți");
  expect(TABS[1].sf.default).toBe("building.2");
  expect(TABS[1].md).toBe("apartment");
  expect(TABS[1].web).toBe("apartment");
});
