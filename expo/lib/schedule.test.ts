import { expect, test } from "bun:test";

import { agoLabel, buildViewings, dialable, nextViewing, price, untilLabel } from "./schedule";

const slots = [
  { id: "a", propertyId: "p", leadId: "l", day: 0, h: 9, m: 0 },
  { id: "b", propertyId: "p", leadId: "l", day: 0, h: 15, m: 0 },
  { id: "c", propertyId: "p", leadId: "l", day: 1, h: 10, m: 0 },
];
const noon = new Date(2026, 11, 19, 12, 0);

test("earlier viewings count as done and the next one is the first still open", () => {
  const viewings = buildViewings(slots, noon, [], []);
  expect(viewings.map((v) => v.done)).toEqual([true, false, false]);
  expect(nextViewing(viewings)?.id).toBe("b");
});

test("a reopened viewing comes back, a ticked one is skipped", () => {
  expect(nextViewing(buildViewings(slots, noon, [], ["a"]))?.id).toBe("a");
  expect(nextViewing(buildViewings(slots, noon, ["b"], []))?.id).toBe("c");
});

test("time until a viewing reads in minutes, hours or as tomorrow", () => {
  expect(untilLabel(new Date(2026, 11, 19, 12, 40), noon)).toBe("peste 40 min");
  expect(untilLabel(new Date(2026, 11, 19, 15, 0), noon)).toBe("peste 3 h");
  expect(untilLabel(new Date(2026, 11, 19, 14, 10), noon)).toBe("peste 2 h 10 min");
  expect(untilLabel(new Date(2026, 11, 20, 10, 0), noon)).toBe("mâine");
});

test("prices group thousands with dots and rents say per month", () => {
  expect(price(94500, "vanzare")).toBe("94.500 €");
  expect(price(3200, "inchiriere")).toBe("3.200 € / lună");
});

test("phone numbers and ages are put in plain form", () => {
  expect(dialable("0700 000 201")).toBe("40700000201");
  expect(agoLabel(new Date(2026, 11, 19, 9, 0).toISOString(), noon)).toBe("acum 3 ore");
});
