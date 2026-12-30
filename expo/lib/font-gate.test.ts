import { expect, test } from "bun:test";

import { FONT_WAIT_MS, fontsSettled } from "./font-gate";

test("ecranul de pornire așteaptă fontul cât se încarcă", () => {
  expect(fontsSettled(false, null, false)).toBe(false);
  expect(fontsSettled(false, undefined, false)).toBe(false);
});

test("cu fontul încărcat aplicația pornește", () => {
  expect(fontsSettled(true, null, false)).toBe(true);
});

test("dacă fontul nu se încarcă, aplicația pornește cu fontul sistemului", () => {
  expect(fontsSettled(false, new Error("fișier lipsă"), false)).toBe(true);
});

test("dacă încărcarea nu mai răspunde, așteptarea se termină singură", () => {
  expect(fontsSettled(false, null, true)).toBe(true);
  expect(FONT_WAIT_MS).toBeGreaterThanOrEqual(1000);
  expect(FONT_WAIT_MS).toBeLessThanOrEqual(5000);
});
