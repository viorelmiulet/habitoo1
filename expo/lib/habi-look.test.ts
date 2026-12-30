// HB3 — Habi ales de fiecare utilizator, pe telefon. Numai date inventate; fără rețea și fără apeluri către AI.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as web from "../../src/lib/habi/habi-look";
import {
  HABI_COLORS, HABI_FACES, HABI_MODELS, HABI_MOTION, HABI_STANDARD, HABI_UNKNOWN, habiAfterSave, habiLookOr, habiMoves, habiPastel, keepServerHabi, mustChooseHabi,
  type MyHabi, parseHabiLook, randomHabiLook, readHabi, thinkLift, writeHabi,
} from "./habi-look";

const ANA = "00000000-0000-4000-8000-000000000011";
const BOGDAN = "00000000-0000-4000-8000-000000000012";
const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");

/** Ce ține telefonul după ce serverul a răspuns cu profilul. */
const afterProfile = (raw: string | null, userId: string, habi: unknown) => keepServerHabi(raw, userId, habi as never);
const onHome = (habi: MyHabi, over: Partial<Parameters<typeof mustChooseHabi>[0]> = {}) =>
  mustChooseHabi({ habi, workspace: "agency", hasAgency: true, assistantOn: true, openedFromNotification: false, launchChecked: true, pathname: "/", ...over });

describe("aceeași listă ca pe web", () => {
  test("modelele, culorile, fețele și Habi standard sunt cele de pe site", () => {
    expect(HABI_MODELS).toEqual(web.HABI_MODELS);
    expect(HABI_COLORS).toEqual(web.HABI_COLORS);
    expect(HABI_FACES).toEqual(web.HABI_FACES);
    expect(HABI_STANDARD).toEqual(web.HABI_STANDARD);
    expect(Object.keys(HABI_MODELS)).toHaveLength(6);
    expect(Object.keys(HABI_COLORS)).toHaveLength(8);
    expect(Object.keys(HABI_FACES)).toHaveLength(2);
  });

  test("traseele desenului de pe telefon sunt cele din modelul aprobat", () => {
    const model = readFileSync(join(import.meta.dir, "..", "..", "docs", "model-habi.html"), "utf8");
    const phone = read("components/app/Habi.tsx");
    const paths = [...phone.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1] as string);
    expect(paths.length).toBeGreaterThan(15);
    for (const d of paths) expect(model).toContain(d);
    expect(phone).toContain("M65 0c1.800 8 4.600 10.800 12.600 12.600");
    expect(phone).toContain("react-native-svg");
  });

  test("părțile pastel: nuanța deschisă în tema întunecată, amestecul de 25% în cea luminoasă", () => {
    expect(habiPastel("aur", true)).toBe("#fff1cf");
    expect(habiPastel("aur", false)).toBe("#ffdf9b");
  });
});

describe("ales pe web, apoi deschis pe telefon și invers", () => {
  test("alegerea făcută pe site apare pe telefon și nu mai e cerută", () => {
    const raw = afterProfile(null, ANA, { m: "pis", c: "vio", f: "l", asked: true });
    const habi = readHabi(raw, ANA);
    expect(habi).toEqual({ look: { m: "pis", c: "vio", f: "l" }, name: "Habi", named: false, asked: true, known: true });
    expect(onHome(habi)).toBe(false);
  });

  test("cine nu a răspuns nicăieri primește ecranul o singură dată", () => {
    const raw = afterProfile(null, ANA, { m: "cls", c: "aur", f: "d", asked: false });
    expect(onHome(readHabi(raw, ANA))).toBe(true);
    const chosen = habiAfterSave({ kind: "look", look: { m: "ast", c: "tur", f: "d" }, first: true }, readHabi(raw, ANA));
    expect(chosen.look).toEqual({ m: "ast", c: "tur", f: "d" });
    expect(onHome(chosen)).toBe(false);
    // Ce a salvat telefonul se întoarce de la server la următoarea deschidere, la fel ca pe site.
    const next = afterProfile(writeHabi(ANA, chosen.look, true), ANA, { m: "ast", c: "tur", f: "d", asked: true });
    expect(readHabi(next, ANA).look).toEqual({ m: "ast", c: "tur", f: "d" });
  });

  test("o schimbare făcută între timp pe site înlocuiește ce ținea telefonul", () => {
    const before = writeHabi(ANA, { m: "ast", c: "tur", f: "d" }, true);
    expect(readHabi(afterProfile(before, ANA, { m: "rot", c: "roz", f: "l", asked: true }), ANA).look).toEqual({ m: "rot", c: "roz", f: "l" });
  });

  test("„Îl aleg mai târziu” păstrează standardul și nu mai întreabă", () => {
    const later = habiAfterSave({ kind: "later" }, readHabi(afterProfile(null, ANA, { m: "cls", c: "aur", f: "d", asked: false }), ANA));
    expect(later).toEqual({ look: HABI_STANDARD, name: "Habi", named: false, asked: true, known: true });
    expect(habiAfterSave({ kind: "standard" }, { look: { m: "pis", c: "vio", f: "l" }, asked: true, known: true }).look).toEqual(HABI_STANDARD);
  });
});

describe("server vechi și valori necunoscute", () => {
  test("un server fără câmp: Habi standard, fără ecran de alegere, nimic scris pe telefon", () => {
    expect(afterProfile(null, ANA, undefined)).toBeNull();
    const habi = readHabi(null, ANA);
    expect(habi).toEqual(HABI_UNKNOWN);
    expect(habi.look).toEqual(HABI_STANDARD);
    expect(onHome(habi)).toBe(false);
  });

  test("un server fără câmp nu șterge ce știa telefonul", () => {
    const before = writeHabi(ANA, { m: "blc", c: "alb", f: "d" }, true);
    expect(afterProfile(before, ANA, undefined)).toBe(before);
  });

  test("o valoare necunoscută înseamnă Habi standard", () => {
    expect(parseHabiLook({ m: "dragon", c: "aur", f: "d" })).toBeNull();
    expect(habiLookOr({ m: "cls", c: "curcubeu", f: "d" })).toEqual(HABI_STANDARD);
    expect(habiLookOr({ m: "cls", c: "aur", f: "__unknown__" })).toEqual(HABI_STANDARD);
    expect(habiLookOr(null)).toEqual(HABI_STANDARD);
    expect(readHabi(afterProfile(null, ANA, { m: "dragon", c: "aur", f: "d", asked: true }), ANA)).toEqual({ look: HABI_STANDARD, name: "Habi", named: false, asked: true, known: true });
    expect(readHabi("{stricat", ANA)).toEqual(HABI_UNKNOWN);
    expect(readHabi(JSON.stringify({ u: ANA, m: 7, c: null }), ANA).look).toEqual(HABI_STANDARD);
  });

  test("„Surprinde-mă” alege numai din listă", () => {
    for (const r of [0, 0.2, 0.49, 0.5, 0.999, 1]) expect(parseHabiLook(randomHabiLook(() => r))).not.toBeNull();
  });
});

describe("fără internet", () => {
  test("fără răspuns despre asistent, ecranul nu apare și aplicația merge mai departe", () => {
    const habi = readHabi(afterProfile(null, ANA, { m: "cls", c: "aur", f: "d", asked: false }), ANA);
    expect(onHome(habi, { assistantOn: null })).toBe(false);
    expect(onHome(habi, { assistantOn: false })).toBe(false);
  });

  test("un răspuns care nu a ajuns la server e ținut minte pe telefon și nu se mai întreabă", () => {
    const unanswered = afterProfile(null, ANA, { m: "cls", c: "aur", f: "d", asked: false });
    const here = writeHabi(ANA, habiAfterSave({ kind: "later" }, readHabi(unanswered, ANA)).look, true, true);
    expect(readHabi(here, ANA).asked).toBe(true);
    // Serverul încă spune „nu a răspuns”: telefonul nu întreabă din nou.
    const next = afterProfile(here, ANA, { m: "cls", c: "aur", f: "d", asked: false });
    expect(onHome(readHabi(next, ANA))).toBe(false);
    // După ce a răspuns pe site, rămâne ce spune serverul.
    expect(readHabi(afterProfile(next, ANA, { m: "pis", c: "vio", f: "l", asked: true }), ANA).look).toEqual({ m: "pis", c: "vio", f: "l" });
  });

  test("salvarea se face în store, care pune înapoi ce era când serverul nu răspunde", () => {
    const store = read("lib/store.tsx");
    expect(store).toContain("restoreHabi(before);");
    expect(store).toContain('if (first) rememberHabiSave(habiUser, { kind: "later" }, true);');
    // Ecranul de alegere se închide înainte de răspunsul serverului: nu blochează aplicația.
    const choose = read("components/app/ChooseHabi.tsx");
    expect(choose.indexOf("onDone();")).toBeLessThan(choose.indexOf("saveHabi({ kind: \"later\" }, true)"));
  });
});

describe("deconectare și alt cont pe același telefon", () => {
  test("alegerea unui cont nu se vede la alt cont", () => {
    const ana = writeHabi(ANA, { m: "pis", c: "vio", f: "l" }, true);
    expect(readHabi(ana, BOGDAN)).toEqual(HABI_UNKNOWN);
    expect(readHabi(ana, null)).toEqual(HABI_UNKNOWN);
    const bogdan = afterProfile(ana, BOGDAN, { m: "cls", c: "aur", f: "d", asked: false });
    expect(readHabi(bogdan, BOGDAN)).toEqual({ look: HABI_STANDARD, name: "Habi", named: false, asked: false, known: true });
    expect(readHabi(bogdan, ANA)).toEqual(HABI_UNKNOWN);
  });

  test("la ieșirea din cont alegerea se șterge de pe telefon", () => {
    const store = read("lib/store.tsx");
    expect(store).toMatch(/if \(!userId\) \{[^}]*forgetHabi\(\);/);
    expect(read("lib/habi-look-store.ts")).toContain("AsyncStorage.removeItem(KEY)");
  });

  test("ecranul de pornire așteaptă alegerea ținută pe telefon", () => {
    expect(read("app/_layout.tsx")).toMatch(/!habiReady/);
  });
});

describe("când apare „Alege-ți asistentul”", () => {
  const fresh = readHabi(afterProfile(null, ANA, { m: "cls", c: "aur", f: "d", asked: false }), ANA);

  test("deschisă dintr-o notificare, aplicația așteaptă următoarea deschidere", () => {
    expect(onHome(fresh, { openedFromNotification: true })).toBe(false);
    expect(onHome(fresh, { launchChecked: false })).toBe(false);
    expect(onHome(fresh)).toBe(true);
    const live = read("components/app/ViewingRemindersLive.tsx");
    expect(live.indexOf("markOpenedFromNotification();")).toBeLessThan(live.indexOf("router.push(reminderRoute"));
  });

  test("numai pe Acasă, nu peste un ecran deschis direct", () => {
    expect(onHome(fresh, { pathname: "/lead/abc" })).toBe(false);
    expect(onHome(fresh, { pathname: "/habi" })).toBe(false);
    expect(onHome(fresh, { pathname: "" })).toBe(true);
  });

  test("administratorul de platformă fără agenție nu vede ecranul", () => {
    expect(onHome(fresh, { workspace: "platform", hasAgency: false })).toBe(false);
    expect(onHome(fresh, { workspace: "platform", hasAgency: true })).toBe(false);
    expect(onHome(fresh, { hasAgency: false })).toBe(false);
  });
});

describe("mișcarea", () => {
  test("cu „Reducere mișcare” și în lista de opțiuni stă nemișcat", () => {
    expect(habiMoves(true, false)).toBe(false);
    expect(habiMoves(false, true)).toBe(false);
    expect(habiMoves(false, false)).toBe(true);
    const phone = read("components/app/Habi.tsx");
    expect(phone).toContain("habiMoves(useReduceMotion(), still)");
    expect(phone).toContain("if (!moves) {");
  });

  test("duratele sunt cele din model", () => {
    expect(HABI_MOTION.bob).toMatchObject({ ms: 3400, rise: 4 });
    expect(HABI_MOTION.blink).toMatchObject({ ms: 5000, closed: 0.1 });
    expect(HABI_MOTION.wave).toMatchObject({ ms: 450, swings: 6, turn: -28 });
    expect(HABI_MOTION.jump).toMatchObject({ ms: 600, times: 2, rise: 16 });
  });

  test("cele trei puncte sar pe rând", () => {
    expect(thinkLift(0, 0)).toBe(0);
    expect(thinkLift(0.3, 0)).toBeCloseTo(1);
    expect(thinkLift(0.3, 1)).toBeLessThan(1);
    expect(thinkLift(0.46, 1)).toBeCloseTo(1);
    expect(thinkLift(0.62, 2)).toBeCloseTo(1);
    expect(thinkLift(0.8, 0)).toBe(0);
  });
});

describe("un singur robot în aplicație", () => {
  test("Acasă, antetul și conversația îl arată pe cel ales", () => {
    expect(read("components/app/HomeParts.tsx")).toContain('iconKey === "habi" ? <HabiTile />');
    expect(read("components/app/TopBar.tsx")).toContain('icon === "habi" ? <HabiTile />');
    const chat = read("app/habi.tsx");
    expect(chat).toContain('<MyHabi state="think"');
    expect(chat).toContain("celebrateHabi()");
  });

  test("telefonul citește și scrie alegerea numai prin operațiile serverului", () => {
    const store = read("lib/store.tsx");
    expect(store).toContain("rememberServerHabi(me.userId, me.habi);");
    expect(store).toContain("saveMobileHabiLook(");
    for (const file of ["lib/habi-look-store.ts", "components/app/Habi.tsx", "components/app/ChooseHabi.tsx", "app/my-habi.tsx"]) expect(read(file)).not.toMatch(/supabase|fetch\(/);
  });
});
