// TH2 — tema întunecată cu o nuanță mai deschisă: contrastul perechilor text–fundal din cele trei seturi de culori
// (telefon și `.dark`, CRM-ul web, site-ul public) și oglindirea `expo/global.css` ↔ `expo/lib/theme.ts`.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const css = read("src/styles.css");
const phoneCss = read("expo/global.css");
const phoneTheme = read("expo/lib/theme.ts");

type Rgb = [number, number, number];
type Vars = Record<string, string>;

/** Declarațiile `--nume: valoare;` din primul bloc care începe cu `selector {`. */
function block(source: string, selector: string): Vars {
  const start = source.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = source.slice(start, source.indexOf("}", start));
  const vars: Vars = {};
  for (const match of body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[match[1] ?? ""] = (match[2] ?? "").trim();
  return vars;
}

function value(vars: Vars, name: string): string {
  let current = vars[name];
  for (let hop = 0; hop < 5 && current?.startsWith("var("); hop += 1) current = vars[current.slice(6, -1)];
  expect(current, name).toBeTruthy();
  return current ?? "";
}

function hex(color: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  expect(match, color).toBeTruthy();
  const digits = match?.[1] ?? "000000";
  return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16)) as Rgb;
}

/** O culoare opacă, sau una translucidă așezată peste `under`. */
function solid(color: string, under?: Rgb): Rgb {
  const rgba = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(color);
  if (!rgba) return hex(color);
  const top: Rgb = [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])];
  const alpha = rgba[4] === undefined ? 1 : Number(rgba[4]);
  if (alpha === 1) return top;
  expect(under, `${color} are nevoie de un fundal`).toBeTruthy();
  const base = under ?? [0, 0, 0];
  return top.map((channel, at) => Math.round(channel * alpha + (base[at] ?? 0) * (1 - alpha))) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const v = channel / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = 4.5;
const LARGE = 3;

/** Fiecare text pe fiecare suprafață; întoarce perechile care nu ajung la prag. */
function failing(vars: Vars, texts: string[], surfaces: string[], minimum: number): string[] {
  const failures: string[] = [];
  for (const surface of surfaces) {
    const ground = solid(value(vars, surface));
    for (const text of texts) {
      const ratio = contrast(solid(value(vars, text), ground), ground);
      if (ratio < minimum) failures.push(`${text} pe ${surface}: ${ratio.toFixed(2)}`);
    }
  }
  return failures;
}

function pairs(vars: Vars, list: Array<[text: string, surface: string]>, minimum: number, under = "card"): string[] {
  return list.flatMap(([text, surface]) => {
    const ground = solid(value(vars, surface), solid(value(vars, under)));
    const ratio = contrast(solid(value(vars, text), ground), ground);
    return ratio < minimum ? [`${text} pe ${surface}: ${ratio.toFixed(2)}`] : [];
  });
}

function steps(vars: Vars, names: string[]): number[] {
  return names.map((name) => luminance(solid(value(vars, name))));
}

const rising = (values: number[]) => values.every((v, at) => at === 0 || v > (values[at - 1] ?? 0) * 1.12);

describe("TH2 — `.dark` din site (același set ca aplicația de telefon)", () => {
  const dark = block(css, "\n.dark");

  it("are fundalul, cardul și suprafețele cerute", () => {
    expect(dark).toMatchObject({ background: "#152432", card: "#1E3141", surface: "#1E3141", secondary: "#273D4F", muted: "#273D4F" });
  });

  it("textul obișnuit și cel estompat ajung la 4,5:1 pe fiecare suprafață", () => {
    expect(failing(dark, ["foreground", "muted-foreground", "faint", "primary", "destructive", "success", "gold-dark"], ["background", "card", "secondary", "muted", "popover"], TEXT)).toEqual([]);
    expect(pairs(dark, [["primary-foreground", "primary"], ["destructive-foreground", "destructive"], ["success", "success-foreground"], ["destructive", "danger-tint"], ["info", "info-foreground"], ["neutral", "neutral-foreground"], ["warning-text", "gold-tint"], ["accent-foreground", "accent"], ["sidebar-foreground", "sidebar"], ["sidebar-accent-foreground", "sidebar-accent"], ["navy-foreground", "navy"]], TEXT)).toEqual([]);
  });

  it("contururile câmpurilor ajung la 3:1, iar treptele se văd fără contur", () => {
    expect(failing(dark, ["input", "input-error"], ["background", "card"], LARGE)).toEqual([]);
    expect(rising(steps(dark, ["sidebar", "background", "card", "popover"]))).toBe(true);
  });
});

describe("WB1 — platforma web în tema întunecată (`.dark` + `html.dark.app-deep`, paleta modelului aprobat)", () => {
  const deep = { ...block(css, "\n.dark"), ...block(css, "html.dark.app-deep") };

  it("are culorile din model: fundal, card, secundar, margine, text, text stins, meniu și auriu", () => {
    expect(deep).toMatchObject({ background: "#152432", card: "#1E3141", surface: "#1E3141", secondary: "#273D4F", border: "#38526A", foreground: "#E6EAEE", "muted-foreground": "#AEBAC5", menu: "#101D29", gold: "#D6A85A" });
    // Regulile de lângă tokenuri nu mai scriu direct fundalurile vechi și nici fonturile temei vechi.
    expect(css).not.toMatch(/html\.app-deep[^\n]*(?:background(?:-color)?: #05080F|rgba\(5, 8, 15|rgba\(11, 18, 32|#101827|#182235)/i);
    expect(css).not.toMatch(/html\.app-deep[^\n]*font-family: "(?:Inter|Space Grotesk)"/);
  });

  it("textul obișnuit și cel stins ajung la 4,5:1 pe fiecare suprafață, inclusiv pe meniu", () => {
    expect(failing(deep, ["foreground", "muted-foreground", "faint", "primary", "destructive", "success", "ring", "gold-dark"], ["background", "card", "secondary", "muted", "popover", "menu"], TEXT)).toEqual([]);
    expect(pairs(deep, [["primary-foreground", "primary"], ["destructive-foreground", "destructive"], ["success", "success-foreground"], ["destructive", "danger-tint"], ["info", "info-foreground"], ["neutral", "neutral-foreground"], ["warning-text", "gold-tint"], ["accent-foreground", "accent"], ["sidebar-foreground", "sidebar"], ["sidebar-accent-foreground", "sidebar-accent"], ["gold-foreground", "gold"], ["ai-foreground", "ai"], ["plate-foreground", "plate"]], TEXT)).toEqual([]);
  });

  it("contururile câmpurilor ajung la 3:1, iar meniul rămâne cu o treaptă sub pagină", () => {
    expect(failing(deep, ["input", "input-error"], ["background", "card", "secondary", "popover"], LARGE)).toEqual([]);
    expect(rising(steps(deep, ["menu", "background", "card", "popover"]))).toBe(true);
  });
});

describe("WB1 — platforma web în tema luminoasă (`:root` + `html.app-ui:not(.dark)`, valorile `.lite` din model)", () => {
  const start = css.indexOf("\n:root {");
  const root: Vars = {};
  for (const match of css.slice(start, css.indexOf("\n.dark {", start)).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) root[match[1] ?? ""] = (match[2] ?? "").trim();
  const lite = { ...root, ...block(css, "html.app-ui:not(.dark)") };

  it("are culorile din model, iar site-ul public își păstrează valorile", () => {
    expect(lite).toMatchObject({ background: "#F2F4F6", card: "#FFFFFF", secondary: "#E6EAEE", border: "#D6DCE2", foreground: "#0E1E2B", "muted-foreground": "#56616D", menu: "#FFFFFF", gold: "#D6A85A" });
    expect(root).toMatchObject({ secondary: "#FFFFFF", border: "#E2E6EA" });
    // Culorile platformei stau pe o clasă pusă numai de cadrul aplicației.
    expect(read("src/hooks/use-theme.ts")).toMatch(/root\.classList\.add\(APP_UI_CLASS\)[\s\S]*root\.classList\.remove\(APP_UI_CLASS\)/);
    expect(read("src/hooks/theme-bootstrap.ts")).not.toContain("app-ui");
  });

  it("textul obișnuit și cel stins ajung la 4,5:1 pe fiecare suprafață, inclusiv pe meniu", () => {
    expect(failing(lite, ["foreground", "muted-foreground", "gold-dark"], ["background", "card", "secondary", "menu"], TEXT)).toEqual([]);
    expect(pairs(lite, [["gold-foreground", "gold"], ["secondary-foreground", "secondary"]], TEXT)).toEqual([]);
  });
});

describe("TH2 — site-ul public în tema întunecată (`.mk-root`)", () => {
  const site = { ...block(css, "\n.mk-root"), prose: "#CBD6EE" };

  it("are fundalul, cardul și suprafețele cerute, iar culoarea barei browserului îl urmează", () => {
    expect(site).toMatchObject({ "ds-bg": "#101827", card: "#182235", secondary: "#202C44", muted: "#1C273C" });
    expect(read("src/components/marketing/public-head.ts")).toContain('{ name: "theme-color", content: "#101827" }');
  });

  it("textul obișnuit și cel estompat ajung la 4,5:1 pe fiecare suprafață", () => {
    expect(failing(site, ["ds-text", "ds-text-2", "ds-text-3", "ds-gold", "ds-cyan", "success", "destructive", "prose"], ["ds-bg", "card", "secondary", "muted", "popover", "surface", "ds-field", "ds-code-bg", "ds-cover-fallback-bg"], TEXT)).toEqual([]);
    expect(pairs(site, [["ds-gold-ink", "ds-gold"], ["ds-cyan-ink", "ds-cyan"], ["ds-text", "ds-wash"], ["ds-text", "ds-bubble"], ["ds-text-2", "ds-bubble"]], TEXT)).toEqual([]);
  });

  it("contururile câmpurilor ajung la 3:1, iar treptele se văd fără contur", () => {
    expect(failing(site, ["input"], ["ds-bg", "card", "ds-field"], LARGE)).toEqual([]);
    expect(rising(steps(site, ["ds-bg", "card", "popover"]))).toBe(true);
    for (const stop of value(site, "ds-card").match(/#[0-9a-f]{6}/gi) ?? []) expect(luminance(hex(stop))).toBeGreaterThanOrEqual(luminance(hex("#182235")));
  });

  it("secțiunile închise și în tema luminoasă rămân cum erau", () => {
    const light = block(css, "html:not(.public-dark) .mk-root");
    expect(light).toMatchObject({ "ds-bg": "#F2F4F6", "ds-code-bg": "#0B1220", "ds-cover-fallback-bg": "#0E1628", card: "#FFFFFF" });
  });
});

describe("TH2 — aplicația de telefon", () => {
  const channels = (selector: string): Vars => Object.fromEntries(Object.entries(block(phoneCss, selector)).map(([name, rgb]) => [name, `#${rgb.split(" ").map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`]));
  const paletteOf = (scheme: "light" | "dark"): Vars => {
    const start = phoneTheme.indexOf(`  ${scheme}: {\n    background`);
    const body = phoneTheme.slice(start, phoneTheme.indexOf("\n  },", start));
    return Object.fromEntries([...body.matchAll(/(\w+): "(#[0-9a-f]{6})"/g)].map((m) => [(m[1] ?? "").replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), m[2] ?? ""]));
  };
  const dark = channels(".dark:root");

  it("`global.css` și `theme.ts` au aceleași culori, în ambele teme", () => {
    expect(paletteOf("dark")).toEqual(dark);
    expect(paletteOf("light")).toEqual(channels(":root"));
    expect(Object.keys(dark)).toHaveLength(16);
  });

  it("are fundalul, cardul și suprafețele cerute; tema luminoasă este neschimbată", () => {
    expect(dark).toMatchObject({ background: "#152432", card: "#1e3141", secondary: "#273d4f", muted: "#273d4f", input: "#273d4f", plate: "#1e3141" });
    expect(channels(":root")).toMatchObject({ background: "#f2f4f6", card: "#ffffff", secondary: "#e4e8ec", muted: "#e4e8ec", border: "#dde2e7", foreground: "#0e1e2b" });
  });

  it("textul obișnuit și cel estompat ajung la 4,5:1 pe fiecare suprafață", () => {
    expect(failing(dark, ["foreground", "muted-foreground", "primary", "destructive", "brass-text"], ["background", "card", "secondary", "muted", "input", "plate"], TEXT)).toEqual([]);
    expect(pairs(dark, [["primary-foreground", "primary"], ["destructive-foreground", "destructive"]], TEXT)).toEqual([]);
  });

  it("culorile de lângă tokenuri (bara de jos, etichete, cercuri) se citesc pe fundalul nou", () => {
    const chrome = /dark: \{ bar: "(#[0-9a-f]{6})", tabPill: "(#[0-9a-f]{6})"[^}]*raised: "(#[0-9a-f]{6})", placeholder: "(#[0-9a-f]{6})"/.exec(phoneTheme);
    expect(chrome).toBeTruthy();
    const [bar, tabPill, raised, placeholder] = [chrome?.[1], chrome?.[2], chrome?.[3], chrome?.[4]].map((c) => hex(c ?? ""));
    const ground = hex(value(dark, "background"));
    // Bara de jos urmează fundalul: o treaptă peste el, sub card.
    expect(luminance(bar as Rgb)).toBeGreaterThan(luminance(ground));
    expect(luminance(bar as Rgb)).toBeLessThan(luminance(hex(value(dark, "card"))));
    expect(contrast(hex(value(dark, "muted-foreground")), bar as Rgb)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(value(dark, "primary")), tabPill as Rgb)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(value(dark, "foreground")), raised as Rgb)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(placeholder as Rgb, hex(value(dark, "input")))).toBeGreaterThanOrEqual(TEXT);
    const tones = /dark: \{ green: \{ background: "(#[0-9a-f]{6})", text: "(#[0-9a-f]{6})" \}, copper: \{ background: "(#[0-9a-f]{6})", text: "(#[0-9a-f]{6})" \} \}/.exec(phoneTheme);
    expect(tones).toBeTruthy();
    expect(contrast(hex(tones?.[2] ?? ""), hex(tones?.[1] ?? ""))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(tones?.[4] ?? ""), hex(tones?.[3] ?? ""))).toBeGreaterThanOrEqual(TEXT);
    // Cercurile colorate nu se pierd în card.
    for (const circle of [tones?.[1], tones?.[3]]) expect(contrast(hex(circle ?? ""), hex(value(dark, "card")))).toBeGreaterThan(1.1);
  });
});
