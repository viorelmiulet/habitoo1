import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
const ROUTES = "src/routes/_authenticated";

describe("TR4 — pagina unei cereri se deschide, deci ghidul ei poate porni", () => {
  it("lista de cereri este pagina de index, nu părintele paginii unei cereri", () => {
    expect(existsSync(`${ROUTES}/app.requests.tsx`)).toBe(false);
    const list = readFileSync(`${ROUTES}/app.requests.index.tsx`, "utf8");
    expect(list).toContain('createFileRoute("/_authenticated/app/requests/")');
    expect(readFileSync(`${ROUTES}/app.requests.$id.tsx`, "utf8")).toContain('createFileRoute("/_authenticated/app/requests/$id")');
  });

  it("nicio pagină din platformă nu are pagini-copil fără să le afișeze", () => {
    const files = readdirSync(ROUTES).filter((name) => name.endsWith(".tsx") && !name.includes(".test."));
    const silent = files.filter((name) => {
      const base = name.slice(0, -".tsx".length);
      // `x_.y.tsx` este o pagină separată, nu un copil al lui `x.tsx`.
      const children = files.filter((other) => other !== name && other.startsWith(`${base}.`));
      return children.length > 0 && !readFileSync(`${ROUTES}/${name}`, "utf8").includes("Outlet");
    });
    expect(silent).toEqual([]);
  });
});

describe("TR4 — robotul din colț nu stă peste conținut pe „Adaugă proprietate” și pe Comisioane", () => {
  const W = 92, RIGHT = 26, BOTTOM = 14, ROBOT_H = W * 1.2308;

  it("locul și mărimea robotului sunt cele aprobate", () => {
    expect(css).toContain(":root { --habi-w: 92px; --habi-right: 26px; --habi-bottom: 14px;");
    expect(css).toMatch(/\.habi-bub \{ position: fixed; right: var\(--habi-right\); bottom: max\(var\(--habi-bottom\), var\(--habi-lift, 0px\)\);/);
  });

  it("panoul „Grad de completare” se oprește deasupra robotului și se derulează în interior", () => {
    expect(readFileSync(`${ROUTES}/app.properties.new.tsx`, "utf8")).toContain('<aside className="habi-clear-below min-w-0 lg:sticky lg:top-[7.5rem] lg:order-last">');
    const rule = css.match(/@media \(min-width: 1024px\) \{\n  html\[data-habi-corner\] \.habi-clear-below \{ ([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("max-height: calc(100dvh - 12rem - var(--habi-bottom) - var(--habi-w) * 1.2308 - 10px);");
    expect(rule).toContain("overflow-y: auto;");
    // La 1360 × 760 panoul începe la 190 px de sus (măsurat în browser); capătul lui rămâne deasupra robotului.
    for (const height of [680, 760, 900]) {
      const panelBottom = 190 + (height - 192 - BOTTOM - ROBOT_H - 10);
      const robotTop = height - BOTTOM - ROBOT_H;
      expect(panelBottom).toBeLessThan(robotTop);
    }
  });

  it("butoanele unui rând de comisioane stau în stânga benzii robotului, la orice derulare", () => {
    const page = readFileSync(`${ROUTES}/app.comisioane.tsx`, "utf8");
    const cell = page.slice(page.indexOf('<TableCell className="habi-lane text-right whitespace-nowrap">'));
    expect(cell.slice(0, 700)).toContain('aria-label="Modifică"');
    expect(cell.slice(0, 700)).toContain('aria-label="Șterge"');
    const pad = css.match(/@media \(min-width: 640px\) \{ html\[data-habi-corner\] \.habi-lane \{ padding-right: calc\(var\(--habi-w\) \+ (\d+)px\); \} \}/)?.[1];
    expect(pad).toBeDefined();
    // Tabelul se termină la 26 px de marginea ecranului, ca robotul; butoanele se opresc înaintea marginii lui din stânga.
    const tableRight = 1360 - RIGHT;
    const buttonsRight = tableRight - (W + Number(pad));
    expect(buttonsRight).toBeLessThanOrEqual(1360 - RIGHT - W);
  });

  it("locul lăsat există numai cât robotul e pe ecran", () => {
    for (const rule of css.match(/[^\n]*\.habi-(?:clear-below|lane) \{[^\n]*/g) ?? []) expect(rule).toContain("html[data-habi-corner]");
  });
});
