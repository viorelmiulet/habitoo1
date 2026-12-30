// GB1 — butoane aurii și în tema luminoasă. Numai culorile temei; nicio dată.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { contrast } from "./toast";

const root = join(import.meta.dir, "..");
const themeSource = readFileSync(join(import.meta.dir, "theme.ts"), "utf8");
const css = readFileSync(join(root, "global.css"), "utf8");

type Scheme = "light" | "dark";
/** Reads one `export const name = { … } as const;` object of lib/theme.ts (it holds only string literals). */
function themeObject<T>(name: string): T {
  const found = new RegExp(`export const ${name} = (\\{[\\s\\S]*?\\n\\}) as const;`).exec(themeSource);
  if (!found) throw new Error(`lib/theme.ts nu mai are ${name}`);
  return new Function(`return (${found[1]});`)() as T;
}
const palette = themeObject<Record<Scheme, Record<string, string>>>("palette");
const chrome = themeObject<Record<Scheme, Record<string, string>>>("chrome");

const GOLD = "#d6a85a";
const NAVY = "#0e1e2b";
const GOLD_TEXT = "#8a6324";

/** `top` drawn at `alpha` over `under`, as a `bg-primary/15` ground is. */
function over(top: string, alpha: number, under: string): string {
  const ch = (hex: string, at: number) => parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(ch(top, i) * alpha + ch(under, i) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}

const button = () => readFileSync(join(root, "components/ui/Button.tsx"), "utf8");

function sources(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

test("în tema luminoasă butoanele principale, „+”, filtrele selectate și cercul contului sunt aurii cu text bleumarin", () => {
  expect(palette.light.primary).toBe(GOLD);
  expect(palette.light.primaryForeground).toBe(NAVY);
  expect(chrome.light.accent).toBe(GOLD);
  expect(chrome.light.onAccent).toBe(NAVY);
});

test("culorile din global.css sunt aceleași cu cele din lib/theme.ts, în ambele teme", () => {
  const blocks: Record<Scheme, string> = { light: /:root \{([\s\S]*?)\}/.exec(css)![1]!, dark: /\.dark:root \{([\s\S]*?)\}/.exec(css)![1]! };
  const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  for (const scheme of ["light", "dark"] as const) {
    for (const [name, hex] of Object.entries(palette[scheme])) {
      const found = new RegExp(`--${kebab(name)}: (\\d+) (\\d+) (\\d+);`).exec(blocks[scheme]);
      expect(found, `${scheme} --${kebab(name)}`).not.toBeNull();
      const fromCss = "#" + found!.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
      expect(fromCss, `${scheme} ${name}`).toBe(hex);
    }
  }
});

test("textul de pe auriu are contrast de minimum 4,5, și apăsat sau estompat peste fundal", () => {
  for (const scheme of ["light", "dark"] as const) {
    const p = palette[scheme];
    expect(contrast(p.primaryForeground!, p.primary!), `${scheme} buton`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(chrome[scheme].onAccent!, chrome[scheme].accent!), `${scheme} „+” și cont`).toBeGreaterThanOrEqual(4.5);
    for (const ground of [p.background!, p.card!]) {
      // apăsat: active:bg-primary/80 și active:opacity-80
      expect(contrast(p.primaryForeground!, over(p.primary!, 0.8, ground)), `${scheme} apăsat pe ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("stările apăsat și dezactivat se deosebesc de cea de repaus și rămân vizibile", () => {
  const button = readFileSync(join(root, "components/ui/Button.tsx"), "utf8");
  expect(button).toContain("active:bg-primary/80");
  const p = palette.light;
  for (const ground of [p.background!, p.card!]) {
    expect(contrast(over(p.primary!, 0.8, ground), p.primary!), `apăsat pe ${ground}`).toBeGreaterThan(1.1);
    // dezactivat: tot butonul la opacitate 0,4, cea mai mică folosită; eticheta rămâne citibilă
    const dim = over(p.primary!, 0.4, ground);
    expect(dim).not.toBe(p.primary);
    expect(contrast(over(p.primaryForeground!, 0.4, dim), dim), `dezactivat pe ${ground}`).toBeGreaterThanOrEqual(2);
  }
});

test("auriul închis de text are contrast de minimum 4,5 pe fondurile deschise; pe fondul estompat auriu stă culoarea textului", () => {
  const p = palette.light;
  expect(p.brassText).toBe(GOLD_TEXT);
  for (const [name, ground] of Object.entries({ fundal: p.background!, card: p.card!, "fila aleasă din bara de jos": chrome.light.tabPill! })) {
    expect(contrast(p.brassText!, ground), name).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(chrome.light.back!, p.background!), "„Înapoi”").toBeGreaterThanOrEqual(4.5);
  expect(contrast(chrome.light.tab!, chrome.light.tabPill!), "fila aleasă").toBeGreaterThanOrEqual(4.5);
  expect(contrast(chrome.light.tab!, chrome.light.bar!), "fila aleasă pe bară").toBeGreaterThanOrEqual(4.5);

  // fondul estompat (bg-primary/15, apăsat /20): auriul închis nu ajunge la 4,5 pe fundalul paginii, deci eticheta e culoarea textului
  expect(contrast(p.brassText!, over(p.primary!, 0.15, p.background!))).toBeLessThan(4.5);
  for (const ground of [p.background!, p.card!, p.secondary!]) {
    for (const alpha of [0.15, 0.2]) expect(contrast(p.foreground!, over(p.primary!, alpha, ground)), `${alpha} pe ${ground}`).toBeGreaterThanOrEqual(4.5);
    // iconița aurie închisă de pe același fond
    expect(contrast(p.brassText!, over(p.primary!, 0.15, ground)), `iconiță pe ${ground}`).toBeGreaterThanOrEqual(3);
  }
  expect(button()).toContain('tinted: "font-mb text-foreground dark:text-brass-text"');
  // nicio etichetă aurie pe un fond estompat auriu, în același element sau în rândul următor
  const files = [...sources("app"), ...sources("components")];
  for (const file of files) {
    const lines = readFileSync(join(root, file), "utf8").split("\n");
    lines.forEach((line, at) => {
      if (!/bg-primary\/(?:15|20)/.test(line)) return;
      for (const near of [line, lines[at + 1] ?? "", lines[at + 2] ?? ""]) {
        if (!/<Text\b/.test(near) && near !== line) continue;
        expect(/(?<!dark:)text-brass-text/.test(near), `${file}:${at + 1} ${near.trim().slice(0, 120)}`).toBe(false);
      }
    });
  }
});

test("iconițele, contururile, barele de progres și comutatorul pornit au contrast de minimum 3", () => {
  const p = palette.light;
  for (const ground of [p.background!, p.card!, p.secondary!]) expect(contrast(p.brassText!, ground), ground).toBeGreaterThanOrEqual(3);
  expect(contrast("#ffffff", p.brassText!), "butonul alb al comutatorului").toBeGreaterThanOrEqual(3);
  // bifa bleumarin din cercul auriu al unei alegeri
  expect(contrast(p.primaryForeground!, p.primary!)).toBeGreaterThanOrEqual(3);
  // auriul deschis singur nu ajunge: de aceea nu e niciodată text, iconiță sau contur pe fond deschis
  expect(contrast(GOLD, p.card!)).toBeLessThan(3);
});

test("niciun text, iconiță sau contur auriu deschis pe fond deschis: `primary` rămâne numai fond", () => {
  const files = [...sources("app"), ...sources("components")];
  expect(files.length).toBeGreaterThan(150);
  const asInk = [
    /\btext-primary\b(?!-foreground)/, // text auriu
    /\bborder-primary\b/, // contur auriu
    /(?:\bcolor|tintColor|borderColor|stroke)=\{(?:colors|c|theme)\.primary\}/, // iconiță sau contur din temă
    /(?:\bcolor|borderColor): (?:colors|c|theme)\.primary\b/, // la fel, într-un stil
    /\? (?:colors|c)\.primary : chrome\.quiet/, // fila aleasă din bara de jos
  ];
  for (const file of files) {
    readFileSync(join(root, file), "utf8").split("\n").forEach((line, at) => {
      for (const rule of asInk) expect(rule.test(line), `${file}:${at + 1} ${line.trim().slice(0, 120)}`).toBe(false);
    });
  }
  // aceleași reguli prind o greșeală pusă la loc
  expect(asInk[0]!.test('<Text className="font-ms text-primary">Detalii</Text>')).toBe(true);
  expect(asInk[0]!.test('<Text className="text-primary-foreground">Sună</Text>')).toBe(false);
  expect(asInk[2]!.test("<Icon size={26} color={colors.primary} />")).toBe(true);
});

test("bulele conversațiilor, mesajele scurte, butoanele de ștergere și tema întunecată rămân cum erau", () => {
  expect(palette.light.bubble).toBe(NAVY);
  expect(palette.light.bubbleForeground).toBe("#ffffff");
  expect(palette.dark.bubble).toBe(GOLD);
  expect(palette.dark.bubbleForeground).toBe(NAVY);
  for (const scheme of ["light", "dark"] as const) expect(contrast(palette[scheme].bubbleForeground!, palette[scheme].bubble!), scheme).toBeGreaterThanOrEqual(4.5);
  for (const file of ["components/app/AdminParts.tsx", "app/collaboration/proposal/[id].tsx"]) {
    const source = readFileSync(join(root, file), "utf8");
    expect(source, file).toContain('"bg-bubble" : "bg-card"');
    expect(source, file).toContain('"text-bubble-foreground" : "text-foreground"');
  }
  expect(palette.light.plate).toBe(NAVY); // fondul mesajelor scurte
  expect(palette.light.destructive).toBe("#a12a1f");
  expect(palette.light.destructiveForeground).toBe("#ffffff");
  expect(palette.dark).toEqual({
    background: "#152432", foreground: "#e6eaee", card: "#1e3141", cardForeground: "#e6eaee", primary: GOLD, primaryForeground: NAVY,
    secondary: "#273d4f", secondaryForeground: "#e6eaee", muted: "#273d4f", mutedForeground: "#9aa7b4", destructive: "#f08a80",
    destructiveForeground: "#152432", border: "#314a5e", input: "#273d4f", plate: "#1e3141", bubble: GOLD, bubbleForeground: NAVY, brassText: GOLD,
  });
  expect(chrome.dark.accent).toBe(GOLD);
  expect(chrome.dark.onAccent).toBe(NAVY);
  expect(chrome.dark.tab).toBe(GOLD);
});
