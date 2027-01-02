import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const screen = readFileSync(join(import.meta.dir, "..", "app", "sign-in.tsx"), "utf8");
const card = screen.slice(screen.indexOf("bg-plate"), screen.indexOf('className="mt-group gap-item"'));

describe("SI1: cardul de sus al ecranului de intrare", () => {
  it("nu mai are textul „Intră cu contul de pe site”, pe nicio platformă și fără alt text în loc", () => {
    expect(screen).not.toMatch(/contul de pe site/i);
    // Un singur text în card, numele; nimic ales după platformă.
    expect(card.match(/<Text\b/g)).toHaveLength(1);
    expect(card).not.toMatch(/Platform\./);
  });
  it("păstrează sigla, „Habitoo” și eticheta „2.0”, centrate pe verticală", () => {
    expect(card).toContain("habitoo-mark.png");
    expect(card).toMatch(/>\s*Habitoo\s*<\/Text>/);
    expect(card).toContain("<VersionTag />");
    expect(card.startsWith("bg-plate")).toBe(true);
    expect(screen).toContain('className="flex-row items-center gap-inset bg-plate p-inset"');
  });
});
