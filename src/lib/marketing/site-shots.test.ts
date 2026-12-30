// CP1 — capturile de pe site sunt la zi cu interfața lor. Numai fișiere din proiect; nicio dată.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "./site-shots.manifest.json";
import { ALL_SHOTS, PHONE_FRAME, PHONE_SHOT_SCREENS, WEB_FRAME, WEB_SHOT_ROUTES, shotFiles, shotPrint, shotSources } from "./site-shot-sources";
import { PHONE_SHOTS, SITE_SHOT_VERSION, WEB_SHOTS, phoneShotUrl, phoneShotVars, webShotUrl } from "./site-shots";

const DIR = "public/assets/site-shots";
const noted = manifest as Record<string, { print: string; bytes: number }>;
const css = readFileSync("src/styles.css", "utf8");
const shoot = readFileSync("scripts/site-shots/shoot.py", "utf8");
const fixtures = readFileSync("scripts/site-shots/fixtures.py", "utf8");

/** Capturile al căror ecran s-a schimbat de când au fost făcute, cu numele fișierelor lor. */
function olderThanInterface(prints: (shot: (typeof ALL_SHOTS)[number]) => string = shotPrint): string[] {
  return ALL_SHOTS.flatMap((shot) => shotFiles(shot).filter((file) => noted[file.replace(".webp", "")]?.print !== prints(shot)));
}

describe("capturile de pe site (CP1)", () => {
  it("nicio captură nu a rămas mai veche decât interfața ei", () => {
    // Dacă pică: rulează `python3 scripts/site-shots/shoot.py <cheile numite>`, schimbă SITE_SHOT_VERSION și refă imaginile de distribuire.
    expect(olderThanInterface(), "capturi mai vechi decât interfața lor").toEqual([]);
  });

  it("o schimbare în ecranul unei capturi o numește pe ea, în ambele teme, și numai pe ea", () => {
    const changed = olderThanInterface((shot) => (shot === "cal" ? "alt-ecran" : shotPrint(shot)));
    expect(changed).toEqual(["cal-l.webp", "cal-d.webp"]);
    const phone = olderThanInterface((shot) => (shot === "tel-lea" ? "alt-ecran" : shotPrint(shot)));
    expect(phone).toEqual(["tel-lea-l.webp", "tel-lea-d.webp"]);
  });

  it("amprenta urmărește cadrul comun, pagina capturii și componentele ei", () => {
    for (const shot of WEB_SHOTS) {
      const files = shotSources(shot);
      expect(files, shot).toContain(`src/routes/_authenticated/${WEB_SHOT_ROUTES[shot]}.tsx`);
      for (const frame of WEB_FRAME) expect(files, `${shot} ${frame}`).toContain(frame);
    }
    // Ce s-a schimbat de la capturile vechi: robotul din colț, „2.0” lângă siglă, Habi pe Acasă.
    expect(WEB_FRAME).toContain("src/components/app/ai-bubble/AiAgentBubble.tsx");
    expect(WEB_FRAME).toContain("src/components/VersionTag.tsx");
    expect(shotSources("hom").some((file) => file.startsWith("src/components/app/home/"))).toBe(true);
    // … și butoanele din telefon, care vin din culorile temei.
    for (const shot of PHONE_SHOTS) {
      const files = shotSources(shot);
      for (const frame of PHONE_FRAME) expect(files, `${shot} ${frame}`).toContain(frame);
      for (const screen of PHONE_SHOT_SCREENS[shot]) expect(files, `${shot} ${screen}`).toContain(screen);
    }
    expect(PHONE_FRAME).toContain("expo/lib/theme.ts");
    for (const shot of ALL_SHOTS) for (const file of shotSources(shot)) expect(existsSync(file), `${shot}: ${file}`).toBe(true);
    // Două ecrane diferite nu au aceeași amprentă (afară de cele două capturi ale aceleiași pagini).
    expect(shotPrint("cal")).not.toBe(shotPrint("obi"));
    expect(shotPrint("pro")).toBe(shotPrint("web"));
  });

  it("fiecare captură există în ambele teme, cu greutatea notată, și nu a rămas niciun fișier vechi", () => {
    const expected = ALL_SHOTS.flatMap((shot) => shotFiles(shot)).sort();
    expect(readdirSync(DIR).sort()).toEqual(expected);
    expect(Object.keys(noted).sort()).toEqual(expected.map((file) => file.replace(".webp", "")).sort());
    for (const file of expected) expect(statSync(`${DIR}/${file}`).size, file).toBe(noted[file.replace(".webp", "")]!.bytes);
  });

  it("adresele poartă versiunea nouă, iar tema alege o singură variantă, și la telefon", () => {
    expect(Number(SITE_SHOT_VERSION)).toBeGreaterThanOrEqual(3);
    expect(webShotUrl("hom", "dark")).toBe(`/assets/site-shots/hom-d.webp?v=${SITE_SHOT_VERSION}`);
    expect(phoneShotUrl("tel", "light")).toBe(`/assets/site-shots/tel-l.webp?v=${SITE_SHOT_VERSION}`);
    expect(phoneShotVars("tel-azi")).toEqual({ "--shot-l": `url("/assets/site-shots/tel-azi-l.webp?v=${SITE_SHOT_VERSION}")`, "--shot-d": `url("/assets/site-shots/tel-azi-d.webp?v=${SITE_SHOT_VERSION}")` });
    expect(css).toMatch(/\.sp-phshot \{[^}]*background: var\(--shot-l\)/);
    expect(css).toContain("html.public-dark .mk-root .sp-phshot { background-image: var(--shot-d); }");
  });

  it("telefonul din imaginea principală este opac din primul moment, numai prin CSS", () => {
    const rule = /\.sp-ph \{[^}]*\}/.exec(css)![0];
    expect(rule).toContain("animation: sp-rise-solid");
    expect(rule).not.toMatch(/opacity/);
    const frames = /@keyframes sp-rise-solid \{[^}]*\{[^}]*\}\s*\}/.exec(css)![0];
    expect(frames).toContain("transform: translateY(34px)");
    expect(frames).not.toMatch(/opacity/);
    // Nicio regulă nu îl estompează, iar fără animație (mișcare redusă) rămâne tot opac.
    for (const [found] of css.matchAll(/[^{}]*\.sp-ph\b[^{}]*\{[^}]*\}/g)) expect(found, found).not.toMatch(/opacity\s*:/);
    expect(readFileSync("src/components/marketing/Cover.tsx", "utf8")).not.toMatch(/useEffect|useState/);
  });

  it("scriptul nu salvează o captură cu turul, „Alege-ți asistentul”, o eroare, „Reîncearcă” sau un ecran încă în mișcare", () => {
    for (const text of ["Reîncearcă", "Alege-ți asistentul", "Vrei un tur?", "Prima dată aici?", "nu s-a încărcat", "Sesiunea a expirat"]) expect(shoot, text).toContain(`"${text}"`);
    for (const mark of ["aria-busy", "data-slot='skeleton'", ".tr-layer"]) expect(shoot, mark).toContain(mark);
    expect(shoot).toMatch(/if png and await clean\(page, name\): save\(/);
    expect(shoot).toContain('reduced_motion="reduce"');
    expect(shoot).toMatch(/same >= 2: return shot/);
    // Utilizatorul din capturi are Habi standard auriu, a văzut turul și are ghidurile automate oprite.
    expect(fixtures).toContain('"user_habi_looks": [{"model": None, "color": None, "face": None,');
    expect(fixtures).toContain('{"guide_id": "tur-web", "status": "completed"}');
    expect(fixtures).toContain('{"guide_id": "tur-web:rand", "status": "completed"}');
    expect(fixtures).toMatch(/"getGuideProgress": \{"autoStart": False/);
    // Ambele teme, la web și la telefon, și o captură nu se salvează mai grea decât cea veche.
    expect(shoot.match(/for theme, suffix in \(\("light", "l"\), \("dark", "d"\)\)/g)).toHaveLength(2);
    expect(shoot).toContain("def budget(name):");
  });
});
