// HD1 — bara de sus a site-ului stă la `top: 0`, fără spațiu dependent de `env()`; ancorele și elementele lipite se
// opresc sub ea, iar captura platformei umple coperta. Comportamentul din browser (spațiu simulat la 0 și 59 px,
// derulare la 0, 40, 300 și 2000 px) îl verifică `scripts/hd1-sticky-head/check.py`.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
const model = readFileSync("docs/model-site.html", "utf8");
/** Toate declarațiile unui selector exact, adunate. */
const rule = (source: string, selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...source.matchAll(new RegExp(`(?:^|[}\\n;])\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1] ?? "").join(";");
};
const px = (source: string, selector: string, property: string) => Number(new RegExp(`${property}:\\s*(\\d+)px`).exec(rule(source, selector))?.[1]);
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return files(path);
  return /\.(?:tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
});

describe("bara de sus a site-ului", () => {
  const head = rule(css, ".sp-head");
  const HEAD_HEIGHT = px(css, ".sp-head__in", "height") + 1; // rândul de 72 px și linia de jos

  it("este lipită la 0 și nu folosește env()", () => {
    expect(head).toMatch(/position:\s*sticky/);
    expect(head).toMatch(/(?:^|;)\s*top:\s*0\s*(?:;|$)/);
    expect(head).not.toContain("env(");
    expect(head).not.toMatch(/padding-top|margin-top|safe-area/);
  });

  it("verificarea recunoaște forma veche", () => {
    const old = rule(".sp-head { position: sticky; top: env(safe-area-inset-top, 0); z-index: 40; }", ".sp-head");
    expect(old).toContain("env(");
    expect(old).not.toMatch(/(?:^|;)\s*top:\s*0\s*(?:;|$)/);
  });

  it("modelul are aceeași regulă", () => {
    const header = /(?:^|\})header\{([^}]*)\}/m.exec(model)?.[1] ?? "";
    expect(header).toContain("position:sticky;top:0;");
    expect(header).not.toContain("env(");
  });

  it("nicăieri pe site sau în platformă un element nu coboară cu spațiul barei de stare", () => {
    const found = [...files("src"), "docs/model-site.html"].filter((path) => /safe-area-inset-top/.test(readFileSync(path, "utf8")));
    expect(found).toEqual([]);
    expect(readFileSync("src/routes/__root.tsx", "utf8")).not.toContain("viewport-fit");
  });

  it("fundalul barei este culoarea opacă a paginii, în ambele teme", () => {
    expect(head).toMatch(/background:\s*var\(--sp-b0\)/);
    const values = [...css.matchAll(/--sp-b0:\s*([^;]+);/g)].map((m) => (m[1] ?? "").trim());
    expect(values.length).toBeGreaterThanOrEqual(2);
    for (const value of values) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("scroll-padding-top este înălțimea reală a barei", () => {
    expect(HEAD_HEIGHT).toBe(73);
    expect(rule(css, ":root")).toContain(`--sp-head-h: ${HEAD_HEIGHT}px`);
    expect(rule(css, "html:has(.sp-head)")).toMatch(/scroll-padding-top:\s*var\(--sp-head-h\)/);
  });

  it("elementele lipite ale site-ului se opresc sub bară", () => {
    for (const selector of [".sp-contact__side", ".sp-legal > nav > div", ".blog-reading-layout > .article-toc"]) expect(px(css, selector, "top"), selector).toBeGreaterThanOrEqual(HEAD_HEIGHT);
    for (const file of ["src/components/marketing/DeveloperDocs.tsx", "src/components/marketing/PartnerDeveloperDocs.tsx"]) {
      const tops = [...readFileSync(file, "utf8").matchAll(/sticky top-(?:\[(\d+)px\]|(\d+))/g)].map((m) => (m[1] ? Number(m[1]) : Number(m[2]) * 4));
      expect(tops.length, file).toBeGreaterThan(0);
      for (const top of tops) expect(top, file).toBeGreaterThanOrEqual(HEAD_HEIGHT);
    }
  });

  it("ancorele nu mai adună și distanța veche de 96 px peste scroll-padding", () => {
    for (const selector of [".mk-root .sp-page .sp-dz h2", ".sp-legal > article > section"]) expect(px(css, selector, "scroll-margin-top"), selector).toBeLessThanOrEqual(24);
  });
});

describe("captura platformei din copertă", () => {
  it("umple coperta până jos fără să fie deformată", () => {
    expect(rule(css, ".sp-shot")).toMatch(/background:[^;]*\/\s*cover\s+no-repeat/);
    expect(rule(css, ".sp-cv .sp-win")).toMatch(/min-height:\s*89%/); // începe la 13% din copertă
    expect(rule(css, ".sp-cv--duo .sp-win")).toMatch(/top:\s*9%/);
    expect(rule(css, ".sp-cv--duo .sp-win")).toMatch(/min-height:\s*93%/);
  });
});
