// WB1 — iconițele platformei web sunt cele din modelul aprobat, neschimbate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HB_GLYPHS } from "./hb-glyphs";

const model = readFileSync(resolve(process.cwd(), "docs/model-web.html"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

/** Obiectul `G` din model: cheia, cele două culori și traseele, rând cu rând. */
const modelGlyphs = Object.fromEntries(
  (/const G=\{([\s\S]*?)\n\};/.exec(model)?.[1] ?? "")
    .split("\n")
    .map((line) => /^(\w+):\['(#\w+)','(#\w+)','(.*)'\],?$/.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => [match[1] ?? "", [match[2] ?? "", match[3] ?? "", match[4] ?? ""]]),
);

/** Același text CSS, fără spații, fără ultimul `;` din bloc și fără prefixul claselor noastre. */
const squeeze = (text: string) => text.replace(/\s+/g, "").replace(/;\}/g, "}").replace(/hb-/g, "").replace(/0\./g, ".");

describe("WB1 — desenele iconițelor", () => {
  it("toate desenele din model există, cu aceleași culori și aceleași trasee", () => {
    expect(Object.keys(modelGlyphs)).toHaveLength(43);
    // SP1: modelul site-ului public adaugă patru desene, după cele ale platformei.
    expect(Object.keys(HB_GLYPHS)).toEqual([...Object.keys(modelGlyphs), "cer", "act", "tel", "ext"]);
    const site = readFileSync(resolve(process.cwd(), "docs/model-site.html"), "utf8");
    const siteLines = (/const G=\{([\s\S]*?)\n?\};/.exec(site)?.[1] ?? "").split("\n").map((line) => /^(\w+):\['(#\w+)','(#\w+)','(.*)'\],?$/.exec(line)).filter((match): match is RegExpExecArray => match !== null);
    expect(siteLines).toHaveLength(47);
    for (const [, key, top, bottom, paths] of siteLines) expect(HB_GLYPHS[key as keyof typeof HB_GLYPHS], key).toEqual([top, bottom, paths]);
    for (const [key, [top, bottom, paths]] of Object.entries(modelGlyphs)) {
      const ours = HB_GLYPHS[key as keyof typeof HB_GLYPHS];
      expect([key, ours[0], ours[1]]).toEqual([key, top, bottom]);
      expect(ours[2], key).toBe(paths);
    }
  });

  it("niciun desen nu are aceeași pereche de culori și aceleași trasee ca altul", () => {
    const drawings = Object.values(HB_GLYPHS).map(([, , paths]) => paths);
    expect(new Set(drawings).size).toBe(drawings.length);
  });

  it("cele trei mărimi (60, 46, 32), colțurile, gradientul și umbra sunt cele din model", () => {
    const ours = squeeze(css);
    expect(ours).toContain(squeeze(".ic{width:60px;height:60px;border-radius:20px;display:grid;place-items:center;flex:none;transition:transform .18s;--a:#fff;--b:#ffffff94;background:linear-gradient(155deg,var(--c1),var(--c2));box-shadow:0 7px 14px -7px var(--c2),inset 0 1px 0 #ffffff4d}"));
    expect(ours).toContain(squeeze(".ic svg{width:35px;height:35px;overflow:visible}"));
    expect(ours).toContain(squeeze(".ic.ic-s{width:32px;height:32px;border-radius:10px;box-shadow:inset 0 1px 0 #ffffff4d}"));
    expect(ours).toContain(squeeze(".ic.ic-s svg{width:20px;height:20px}"));
    expect(ours).toContain(squeeze(".ic.ic-m{width:46px;height:46px;border-radius:15px}"));
    expect(ours).toContain(squeeze(".ic.ic-m svg{width:27px;height:27px}"));
  });

  it("mișcarea fiecărui desen (clasele `m-*`) are duratele și cadrele din model", () => {
    const ours = squeeze(css);
    const frames = model.match(/@keyframes (?:pop|ring|spin|up|lft|rgt|grow|clap|draw)\{.*?\}\}/g) ?? [];
    expect(frames).toHaveLength(9);
    for (const frame of frames) expect(ours, frame).toContain(squeeze(frame));
    const moves = model.match(/:is\(\.go,\.h:hover\) \.m-\w+\{[^}]*\}/g) ?? [];
    expect(moves).toHaveLength(9);
    for (const move of moves) expect(ours, move).toContain(squeeze(move));
  });

  it("cu „reducere mișcare” nu se mișcă nimic: iconițele, meniul și apariția paginii", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g)].map((m) => m[1] ?? "").join("\n");
    expect(reduced).toMatch(/\.hb-ic, \.hb-ic \*,[^{]*\{ animation: none !important; transition: none !important; \}/);
    expect(reduced).toMatch(/\[data-page-transition\]\.page-in > \*, \[data-page-transition\]\.page-in > :only-child > \* \{ animation: none !important; \}/);
    for (const part of [".hb-aside", ".hb-main", ".hb-n", ".hb-gb"]) expect(reduced).toContain(part);
  });

  it("apariția paginii și a cardurilor are durata, curba și treptele din model", () => {
    expect(css).toContain("@keyframes hb-in { from { opacity: 0; transform: translateY(18px); } }");
    expect(css).toMatch(/animation: hb-in \.5s cubic-bezier\(\.2, 1\.1, \.4, 1\) backwards; animation-delay: calc\(var\(--hb-i, 0\) \* 55ms\);/);
    expect(model).toContain("animation:in .5s cubic-bezier(.2,1.1,.4,1) both;animation-delay:calc(var(--i,0)*55ms)");
  });
});
