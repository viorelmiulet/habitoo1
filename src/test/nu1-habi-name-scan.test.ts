/**
 * NU1 — o căutare care pică dacă „Habi” este scris direct într-un ecran al platformei. Numele asistentului vine
 * dintr-un singur loc (`useHabiName` / `useHabiCopy` / `useHabiNamed`), iar textele cu el stau în
 * `src/lib/habi/habi-texts.ts`. Rămân „Habi” numai ecranele pe care proprietarul le-a lăsat așa.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Ecranele platformei: tot ce vede un utilizator conectat în /app. */
const ROOTS = ["src/components/app", "src/components/habi"];
const ROUTES = "src/routes/_authenticated";

/** Rămân „Habi”: setările agenției pentru funcțiile AI și cardul din SuperAdmin. */
const KEPT = new Set(["src/components/app/ai/AiSettingsCard.tsx", "src/components/app/ai/HabiSpeedCard.tsx"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Rândurile în care „Habi” apare ca text, nu ca nume de componentă sau în comentarii. */
function writtenHabi(source: string): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
  return code.split("\n").filter((line) => {
    if (/^\s*import\b/.test(line)) return false;
    const rest = line
      .replace(/<\/?Habi\b/g, "")
      .replace(/\b(function|typeof|keyof) Habi\b/g, "")
      .replace(/[{,]\s*Habi\s*(?=[,}])/g, "");
    return /(?<![\p{L}\p{N}_$.])Habi(?![\p{L}\p{N}_$(])/u.test(rest);
  });
}

describe("„Habi” nu este scris direct într-un ecran al platformei", () => {
  it("căutarea prinde un text scris direct și lasă în pace componenta și comentariile", () => {
    expect(writtenHabi('<p>Salut, sunt Habi.</p>')).toHaveLength(1);
    expect(writtenHabi('aria-label="Deschide Habi – asistentul AI"')).toHaveLength(1);
    expect(writtenHabi("const label = `Întreabă-l pe Habi`;")).toHaveLength(1);
    expect(writtenHabi("            Habi scrie")).toHaveLength(1);
    expect(writtenHabi('import { Habi } from "./Habi";\n// Habi salută\n/** Habi */\n<Habi look={look} />\nexport function Habi({ look }) {}\n<MyHabi />\nconst x = useHabiCopy();')).toEqual([]);
  });

  it("niciun ecran din /app nu scrie numele", () => {
    const screens = [...ROOTS.flatMap(files), ...files(ROUTES).filter((path) => /\/app[^/]*\.tsx$/.test(path))];
    expect(screens.length).toBeGreaterThan(200);
    const found = screens.filter((path) => !KEPT.has(path)).flatMap((path) => writtenHabi(readFileSync(path, "utf8")).map((line) => `${path}: ${line.trim()}`));
    expect(found).toEqual([]);
  });

  it("ecranele lăsate cu „Habi” chiar îl mai au, ca lista să nu rămână în urmă", () => {
    for (const path of KEPT) expect(writtenHabi(readFileSync(path, "utf8")).length, path).toBeGreaterThan(0);
  });

  it("numele vine dintr-un singur loc", () => {
    const context = readFileSync("src/components/habi/habi-look-context.tsx", "utf8");
    expect(context).toContain("export function useHabiName(): string");
    const shell = readFileSync("src/routes/_authenticated/app.tsx", "utf8");
    expect(shell).toContain("<HabiLookProvider look={user.habi.look} name={user.habi.name}>");
    // Nimeni altcineva nu citește coloana pentru ecran.
    const readers = [...ROOTS.flatMap(files), ...files("src/hooks")].filter((path) => /user_habi_looks/.test(readFileSync(path, "utf8")));
    expect(readers).toEqual(["src/hooks/use-session.ts"]);
  });

  it("numele nu ajunge la clienți, colegi, site-ul public, emailuri sau API-ul pentru parteneri", () => {
    const outside = [...files("src/components/marketing"), ...files("src/lib/marketing"), ...files("src/lib/email-templates"), ...files("src/lib/gmail"), ...files("src/lib/partner-api"), ...files("src/routes/api/public").filter((path) => !path.includes("/mobile/"))].filter((path) => /user_habi_looks|useHabiName|habi-texts|readHabiName/.test(readFileSync(path, "utf8")));
    expect(outside).toEqual([]);
    const users = files("src").filter((path) => /readHabiName\(/.test(readFileSync(path, "utf8")));
    expect(users.sort()).toEqual(["src/lib/ai/gateway/gateway.server.ts", "src/lib/habi/habi-look.server.ts"]);
  });
});
