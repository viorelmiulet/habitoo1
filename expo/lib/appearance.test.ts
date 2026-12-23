import { expect, test } from "bun:test";

import { APPEARANCE_HINT, APPEARANCE_OPTIONS, appearanceColorScheme, DEFAULT_APPEARANCE, parseAppearance } from "./appearance";

const byLabel = (label: string) => {
  const option = APPEARANCE_OPTIONS.find((o) => o.label === label);
  if (!option) throw new Error(`missing option ${label}`);
  return option.value;
};

test("the three options are Luminos, Întunecat, Automat, in this order", () => {
  expect(APPEARANCE_OPTIONS.map((o) => o.label)).toEqual(["Luminos", "Întunecat", "Automat"]);
  expect(new Set(APPEARANCE_OPTIONS.map((o) => o.value)).size).toBe(3);
  expect(APPEARANCE_HINT).toBe("„Automat” urmează setarea telefonului.");
});

test("a missing or unknown saved value means Automat", () => {
  const auto = byLabel("Automat");
  expect(DEFAULT_APPEARANCE).toBe(auto);
  for (const saved of [null, undefined, "", "system", "Dark", "sepia", 1, {}]) expect(parseAppearance(saved)).toBe(auto);
});

test("a saved known value is kept", () => {
  for (const option of APPEARANCE_OPTIONS) expect(parseAppearance(option.value)).toBe(option.value);
});

test("Luminos gives light, Întunecat gives dark, Automat gives system", () => {
  expect(appearanceColorScheme(byLabel("Luminos"))).toBe("light");
  expect(appearanceColorScheme(byLabel("Întunecat"))).toBe("dark");
  expect(appearanceColorScheme(byLabel("Automat"))).toBe("system");
});
