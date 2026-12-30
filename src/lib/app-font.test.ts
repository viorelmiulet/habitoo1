import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fontCodepoints } from "@/test/font-cmap";
import { Route } from "@/routes/__root";

/** FN1 — Onest peste tot: platforma web, site-ul public și aplicația de telefon. */
const OLD_FONTS = /Manrope|Space Grotesk|\bInter\b(?=["',;)])|@fontsource\/inter|fonts\.googleapis\.com\/css2\?family=(?!Fraunces)/;
/** Materialele deja făcute (postere, clipuri, emailuri, PDF-uri) își păstrează fonturile; nu sunt interfață. */
const MATERIALS = [
  "src/lib/social-poster.ts", "src/lib/property-video-render.ts", "src/lib/email-templates", "src/lib/materials.ts", "src/lib/property-sheet-templates.ts",
  "src/lib/contracts", "src/lib/acp/report", "src/lib/owner-reports", "src/lib/commissions-pdf.ts", "src/lib/portals/feed-docs-pdf.server.ts",
  "src/lib/announcements", "src/lib/outreach-message.ts", "src/components/app/app-head.ts", "src/integrations",
];
const SKIP = /\.test\.|\/node_modules\/|\.gen\.ts$|AGENTS\.md$|\.asset\.json$|\/-[^/]*\.test\./;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.test(path) || MATERIALS.some((m) => path === m || path.startsWith(`${m}/`))) continue;
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(tsx?|css|json)$/.test(name)) out.push(path);
  }
  return out;
}

const css = readFileSync("src/styles.css", "utf8");
const materialsBlock = css.slice(css.indexOf("/* materials-font:start"), css.indexOf("/* materials-font:end */"));
const interfaceCss = css.replace(materialsBlock, "");
const NEEDED = "ăâîșțĂÂÎȘȚ€„”–0123456789";

describe("FN1 — fontul interfeței", () => {
  it("nicio referință la Manrope, Inter sau Space Grotesk în interfața web și publică", () => {
    expect(materialsBlock).toContain('font-family: "Manrope"');
    expect(interfaceCss).not.toMatch(OLD_FONTS);
    const hits = files("src").filter((path) => path !== "src/styles.css" && OLD_FONTS.test(readFileSync(path, "utf8")));
    expect(hits).toEqual([]);
    const pkg = readFileSync("package.json", "utf8");
    expect(pkg).not.toMatch(/@fontsource\/(inter|space-grotesk|manrope)/);
  });

  it("nicio referință la fonturile vechi în aplicația de telefon", () => {
    const hits = ["expo/app", "expo/components", "expo/lib"].flatMap((dir) => files(dir)).filter((path) => !/\/lovable-/.test(path) && OLD_FONTS.test(readFileSync(path, "utf8")));
    expect(hits).toEqual([]);
    for (const file of ["expo/tailwind.config.ts", "expo/package.json", "expo/app/_layout.tsx", "expo/lib/theme.ts"]) expect(readFileSync(file, "utf8"), file).not.toMatch(/[Mm]anrope/);
  });

  it("Onest vine din proiect, într-un singur fișier cu grosimile 400–600, și se preîncarcă pe orice pagină", () => {
    const faces = [...interfaceCss.matchAll(/@font-face \{ font-family: "Onest";[^}]*\}/g)].map((m) => m[0]);
    expect(faces).toHaveLength(1);
    expect(faces[0]).toContain('src: url("./assets/fonts/onest.woff2") format("woff2")');
    expect(faces[0]).toContain("font-weight: 400 600");
    expect(faces[0]).toContain("font-display: swap");
    // Fontul de rezervă are aceleași lățimi și înălțimi, ca textul să nu sară când sosește fișierul.
    expect(interfaceCss).toMatch(/@font-face \{ font-family: "Onest Fallback";[^}]*size-adjust: [\d.]+%;[^}]*ascent-override/);
    expect([...interfaceCss.matchAll(/--font-sans: ([^;]+);/g)].map((m) => m[1])).toSatisfy((all: string[]) => all.length >= 2 && all.every((value) => value.startsWith('"Onest", "Onest Fallback"')));
    expect(statSync("src/assets/fonts/onest.woff2").size).toBeLessThan(40_000);
    for (const path of ["/", "/preturi", "/blog/un-articol", "/app", "/superadmin/agencies", "/auth", "/semnare/abc", "/o/abc", "/nu-exista"]) {
      const head = (Route.options.head as (ctx: unknown) => { links: { rel: string; href?: string; as?: string }[] })({ matches: [{ pathname: "/" }, { pathname: path }] });
      const fonts = head.links.filter((link) => link.rel === "preload" && link.as === "font");
      expect(fonts.map((link) => link.href), path).toEqual([expect.stringMatching(/onest.*\.woff2/)]);
      expect(head.links.some((link) => /fonts\.(googleapis|gstatic)\.com/.test(link.href ?? "")), path).toBe(false);
    }
  });

  it("diacriticele românești, ghilimelele, linia și € există în fișierele livrate", () => {
    for (const file of ["src/assets/fonts/onest.woff2", "expo/assets/fonts/Onest-Regular.ttf", "expo/assets/fonts/Onest-Medium.ttf", "expo/assets/fonts/Onest-SemiBold.ttf"]) {
      const have = fontCodepoints(readFileSync(file));
      const missing = [...NEEDED].filter((char) => !have.has(char.codePointAt(0) ?? 0));
      expect(missing, file).toEqual([]);
    }
  });

  it("grosimile 700 și 800 nu mai apar în foaia comună și în componentele comune", () => {
    expect(interfaceCss).not.toMatch(/font-weight:\s*(?:[789]00|bold)\b/);
    expect(interfaceCss).not.toMatch(/font:\s*(?:[789]00|bold)\s/);
    expect(interfaceCss).toMatch(/--fw-title: 600; --fw-ui: 500; --fw-text: 450;/);
    // Clasele Tailwind duc la aceleași trei grosimi.
    for (const [name, value] of [["normal", 450], ["medium", 500], ["semibold", 500], ["bold", 600], ["extrabold", 600], ["black", 600]] as const) {
      expect(interfaceCss).toContain(`--font-weight-${name}: ${value};`);
    }
    for (const name of readdirSync("src/components/ui")) {
      if (/\.test\./.test(name)) continue;
      expect(readFileSync(join("src/components/ui", name), "utf8"), name).not.toMatch(/\bfont-(?:bold|extrabold|black)\b|fontWeight/);
    }
  });

  it("mărimile cerute: titlul paginii 38, cifrele din cardurile de sus 34, rândurile meniului 16", () => {
    expect(interfaceCss).toMatch(/\.hb-h1 \{ font-size: 38px; font-weight: var\(--fw-title\);[^}]*letter-spacing: -0\.025em/);
    expect(interfaceCss).toMatch(/\.hb-kpi b \{[^}]*font-size: 34px; font-weight: var\(--fw-title\)/);
    expect(interfaceCss).toMatch(/\.hb-menu \{[^}]*font: var\(--fw-ui\) 16px\/1\.45 var\(--font-sans\)/);
  });

  it("titlurile sub 20 px nu au spațiere negativă", () => {
    for (const rule of interfaceCss.matchAll(/\{[^{}]*letter-spacing: -[^;]+;[^{}]*\}/g)) {
      const size = /font-size: (\d+)px/.exec(rule[0]);
      if (size) expect(Number(size[1]), rule[0].slice(0, 90)).toBeGreaterThanOrEqual(20);
    }
  });

  it("cifrele din tabele, ore, telefoane și prețuri au lățime egală", () => {
    const rule = /\ntable, time, a\[href\^="tel:"\][^{]*\{ font-variant-numeric: tabular-nums; \}/.exec(interfaceCss)?.[0] ?? "";
    for (const part of ["table", "time", 'a[href^="tel:"]', '[type="number"]', ".hb-p-r strong", ".sp-pr strong"]) expect(rule).toContain(part);
  });

  it("telefonul: trei fișiere, trei grosimi, nimic peste 600", () => {
    const theme = readFileSync("expo/lib/theme.ts", "utf8");
    expect(theme).toContain('export const font = { text: "Onest-Regular", ui: "Onest-Medium", title: "Onest-SemiBold" } as const;');
    const config = readFileSync("expo/tailwind.config.ts", "utf8");
    expect(config).toContain('fontFamily: { m: ["Onest-Regular"], ms: ["Onest-Medium"], mb: ["Onest-Medium"], mx: ["Onest-SemiBold"] }');
    expect(readdirSync("expo/assets/fonts").filter((name) => name.endsWith(".ttf")).sort()).toEqual(["Onest-Medium.ttf", "Onest-Regular.ttf", "Onest-SemiBold.ttf"]);
    const heavy = ["expo/app", "expo/components", "expo/lib"].flatMap((dir) => files(dir)).filter((path) => !/\/lovable-/.test(path) && /fontWeight:\s*["'](?:[789]00|bold)["']|"[789]00"/.test(readFileSync(path, "utf8")));
    expect(heavy).toEqual([]);
    // Fără modul nativ nou: fontul se încarcă cu expo-font, deja în aplicație.
    const pkg = readFileSync("expo/package.json", "utf8");
    expect(pkg).toContain('"expo-font"');
    expect(pkg).not.toMatch(/expo-google-fonts\/(?!material-symbols)/);
  });
});
