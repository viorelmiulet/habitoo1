// GR1 — pe telefon, grila de funcții de pe Acasă are 4 pe rând, fără descriere vizibilă.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
const block = (query: string) => {
  const start = css.indexOf(`@media (max-width: ${query}) {\n  .sp-hero`);
  return css.slice(start, css.indexOf("\n}\n", start));
};
const rule = (source: string, selector: string) =>
  source.split("\n").find((line) => line.trim().startsWith(`${selector} {`)) ?? "";

describe("GR1 — grila de funcții pe telefon", () => {
  const phone = block("640px");

  it("patru coloane, cu distanța din model", () => {
    const grid = rule(phone, ".sp-fg");
    expect(grid).toContain("grid-template-columns: repeat(4, minmax(0, 1fr))");
    expect(grid).toContain("gap: 18px 4px");
    expect(rule(phone, ".sp-fg li")).toContain("min-width: 0");
  });

  it("iconița sus, numele dedesubt, centrat, fără cuvinte rupte", () => {
    const link = rule(phone, ".sp-fg a");
    for (const part of ["flex-direction: column", "align-items: center", "justify-content: flex-start", "gap: 8px", "padding: 4px 0"]) expect(link).toContain(part);
    const name = rule(phone, ".sp-fg a > span");
    for (const part of ["font-size: 12.5px", "line-height: 1.25", "text-align: center", "word-break: normal", "hyphens: none"]) expect(name).toContain(part);
  });

  it("descrierea rămâne în pagină, ascunsă doar vizual", () => {
    const small = rule(phone, ".sp-fg small");
    expect(small).toContain("position: absolute");
    expect(small).toContain("clip-path: inset(50%)");
    expect(small).not.toMatch(/display:\s*none|visibility:\s*hidden/);
  });

  it("la lățimile mai mari regulile au rămas cele dinainte", () => {
    expect(css).toContain(".sp-fg { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 18px; margin: 0; padding: 0; list-style: none; }");
    expect(css).toContain(".sp-fg a { display: flex; height: 100%; align-items: center; gap: 15px; padding: 13px 12px; border-radius: 20px; color: var(--sp-t); font-weight: var(--fw-ui); transition: background .15s; }");
    expect(css).toContain(".sp-fg small { display: block; color: var(--sp-m); font-size: 14px; font-weight: var(--fw-text); line-height: 1.35; }");
    expect(rule(block("980px"), ".sp-fg")).toContain("repeat(2, minmax(0, 1fr))");
  });
});
