import { expect, test } from "bun:test";

import { roomsLabel, stageLabel, statusNote } from "./data";
import { agoLabel, dayTitle, dialable, nextViewing, price, untilLabel, type Viewing } from "./schedule";

const noon = new Date(2026, 11, 19, 12, 0);
const viewing = (id: string, at: Date, done = false): Viewing => ({ id, at, done, title: "Vizionare", property: null, person: null });

test("the next viewing is the first still open that has not long passed", () => {
  const list = [viewing("a", new Date(2026, 11, 19, 9, 0)), viewing("b", new Date(2026, 11, 19, 11, 45)), viewing("c", new Date(2026, 11, 19, 15, 0))];
  expect(nextViewing(list, noon)?.id).toBe("b");
  expect(nextViewing([viewing("b", new Date(2026, 11, 19, 12, 30), true), list[2]!], noon)?.id).toBe("c");
  expect(nextViewing([list[0]!], noon)).toBeUndefined();
});

test("time until a viewing reads in minutes, hours, as tomorrow or in days", () => {
  expect(untilLabel(new Date(2026, 11, 19, 12, 40), noon)).toBe("peste 40 min");
  expect(untilLabel(new Date(2026, 11, 19, 15, 0), noon)).toBe("peste 3 h");
  expect(untilLabel(new Date(2026, 11, 19, 14, 10), noon)).toBe("peste 2 h 10 min");
  expect(untilLabel(new Date(2026, 11, 20, 10, 0), noon)).toBe("mâine");
  expect(untilLabel(new Date(2026, 11, 22, 10, 0), noon)).toBe("peste 3 zile");
  expect(dayTitle(new Date(2026, 11, 20, 10, 0), noon)).toBe("Mâine");
  expect(dayTitle(new Date(2026, 11, 21, 10, 0), noon)).toBe("Luni, 21 decembrie");
});

test("prices group thousands with dots, rents say per month, other currencies keep their sign", () => {
  expect(price(94500, "sale")).toBe("94.500 €");
  expect(price(3200, "rent")).toBe("3.200 € / lună");
  expect(price(450000, "sale", "RON")).toBe("450.000 lei");
  expect(price(null, "sale")).toBe("Preț nesetat");
});

test("phone numbers and ages are put in plain form", () => {
  expect(dialable("0700 000 201")).toBe("40700000201");
  expect(agoLabel(new Date(2026, 11, 19, 9, 0).toISOString(), noon)).toBe("acum 3 ore");
});

test("CRM values read in the agent's words", () => {
  expect(roomsLabel(1)).toBe("garsonieră");
  expect(roomsLabel(3)).toBe("3 camere");
  expect(roomsLabel(null)).toBeNull();
  expect(stageLabel("qualified")).toBe("Calificat");
  expect(stageLabel("__unknown__")).toBe("Altă etapă");
  expect(statusNote("active")).toBeNull();
  expect(statusNote("reserved")).toBe("rezervat");
});
