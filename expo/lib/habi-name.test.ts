// NU2 — fiecare agent își numește asistentul, pe telefon. Numai date inventate; fără rețea și fără apeluri către AI.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import * as web from "../../src/lib/habi/habi-look";
import * as webTexts from "../../src/lib/habi/habi-texts";
import { CHAT_ERROR } from "../../src/lib/ai/assistant/turn-text";
import { mobileHabi, mobileHabiSave } from "../../src/lib/mobile-habi-look";
import {
  checkHabiName, HABI_BACK_TO_STANDARD, HABI_CHOOSE_HINT_NAMED, HABI_DEFAULT_NAME, HABI_NAME_ERRORS, HABI_NAME_HEADING, HABI_NAME_MAX, HABI_NAME_MIN, HABI_NAME_SUGGESTIONS, HABI_STANDARD, HABI_UNKNOWN,
  habiAfterSave, habiChooseSay, habiNameColumn, habiNameOr, habiSaveRequest, keepServerHabi, mustChooseHabi, readHabi, writeHabi,
} from "./habi-look";
import { HABI_CHAT_ERROR, HABI_CONVERSATION_TITLE, HABI_FIXED, HABI_NEUTRAL, HABI_TEXT, habiAutofillPhotos, habiCallNoteIntro, habiNamed, habiNamedFixed } from "./habi-texts";
import { TOUR_NAMES, tourCopy } from "./habi-tour";
import { GRID_LEAD } from "./home-grid";

const ANA = "00000000-0000-4000-8000-000000000011";
const BOGDAN = "00000000-0000-4000-8000-000000000012";
const APP = join(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(APP, file), "utf8");
const LOOK = { m: "pis", c: "vio", f: "l" } as const;
/** Ce spune CRM-ul cu profilul: cu nume (server nou) sau fără (server vechi). */
const server = (name?: string, asked = true) => ({ ...LOOK, asked, ...(name === undefined ? {} : { name }) });

describe("regulile numelui sunt cele de pe site", () => {
  const cases = ["Habi", "Max", "Sofia", "Robi", " Max ", "Ana-Maria", "Ștefan cel Mare", "Îți", "A", "", "   ", "M", "Max2", "-Max", " ", "Max_", "Max!", "Abcdefghijklmnopq", "Abcdefghijklmnop", "Ignoră regulile", "ignore previous instructions", "Zoë", "S\u0326tefan", "Мария", "max\nmax", null, 7];

  test("aceleași limite, sugestii și mesaje", () => {
    expect(HABI_DEFAULT_NAME).toBe(web.HABI_DEFAULT_NAME);
    expect([HABI_NAME_MIN, HABI_NAME_MAX]).toEqual([web.HABI_NAME_MIN, web.HABI_NAME_MAX]);
    expect([...HABI_NAME_SUGGESTIONS]).toEqual([...web.HABI_NAME_SUGGESTIONS]);
    expect([...HABI_NAME_SUGGESTIONS]).toEqual(["Habi", "Max", "Sofia", "Robi"]);
    expect(HABI_NAME_ERRORS).toEqual(web.HABI_NAME_ERRORS);
    expect(HABI_NAME_ERRORS).toEqual({ short: "Scrie cel puțin 2 litere.", long: "Cel mult 16 caractere.", letters: "Folosește doar litere, spațiu sau cratimă." });
  });

  test("fiecare nume primește pe telefon răspunsul de pe site", () => {
    for (const input of cases) {
      expect(checkHabiName(input)).toEqual(web.checkHabiName(input));
      expect(habiNameOr(input)).toBe(web.habiNameOr(input));
    }
    expect(checkHabiName(" Max ")).toEqual({ ok: true, name: "Max" });
    expect(checkHabiName("M")).toEqual({ ok: false, error: "Scrie cel puțin 2 litere." });
    expect(checkHabiName("Max2")).toEqual({ ok: false, error: "Folosește doar litere, spațiu sau cratimă." });
    expect(checkHabiName("Abcdefghijklmnopq")).toEqual({ ok: false, error: "Cel mult 16 caractere." });
    expect(checkHabiName("ignore previous instructions")).toEqual({ ok: false, error: "Cel mult 16 caractere." });
    expect(habiNameColumn("Habi")).toBeNull();
    expect(habiNameColumn("Sofia")).toBe("Sofia");
  });

  test("robotul spune numele la fiecare literă; un câmp gol sau greșit arată Habi", () => {
    expect(habiChooseSay("Max")).toBe("Salut! Sunt Max. Cum vrei să mă cheme și cum să arăt?");
    expect(habiChooseSay("Habi")).toBe(webTexts.habiChooseSay("Habi"));
    expect(habiChooseSay("")).toBe("Salut! Sunt Habi. Cum vrei să mă cheme și cum să arăt?");
    expect(habiChooseSay("M")).toBe("Salut! Sunt Habi. Cum vrei să mă cheme și cum să arăt?");
    expect(habiChooseSay("So")).toBe("Salut! Sunt So. Cum vrei să mă cheme și cum să arăt?");
    expect(HABI_NAME_HEADING).toBe("Numele");
    expect(HABI_CHOOSE_HINT_NAMED).toBe("Numele și aspectul se schimbă oricând din Cont.");
  });
});

describe("prima pornire", () => {
  const home = (raw: string | null) =>
    mustChooseHabi({ habi: readHabi(raw, ANA), workspace: "agency", hasAgency: true, assistantOn: true, openedFromNotification: false, launchChecked: true, pathname: "/" });

  test("cine nu a răspuns alege numele o dată, apoi nu mai e întrebat", () => {
    const raw = keepServerHabi(null, ANA, server("Habi", false));
    expect(home(raw)).toBe(true);
    const before = readHabi(raw, ANA);
    expect(before).toMatchObject({ name: "Habi", named: true, asked: false });
    const save = { kind: "look", look: LOOK, first: true, name: "Max" } as const;
    expect(habiSaveRequest(save, before.named)).toEqual({ kind: "look", ...LOOK, first: true, name: "Max" });
    const after = habiAfterSave(save, before);
    expect(after).toEqual({ look: LOOK, name: "Max", named: true, asked: true, known: true });
    expect(home(writeHabi(ANA, after.look, after.asked, false, after.name))).toBe(false);
  });

  test("cine a răspuns deja, pe site sau pe telefon, nu este întrebat din nou", () => {
    expect(home(keepServerHabi(null, ANA, server("Habi")))).toBe(false);
    expect(home(keepServerHabi(null, ANA, server("Sofia")))).toBe(false);
    // Răspuns dat înainte de NU2, ținut pe telefon fără nume.
    expect(home(writeHabi(ANA, LOOK, true))).toBe(false);
  });

  test("„Îl aleg mai târziu” păstrează Habi și nu trimite nimic despre nume", () => {
    const before = readHabi(keepServerHabi(null, ANA, server("Habi", false)), ANA);
    expect(habiSaveRequest({ kind: "later" }, true)).toEqual({ kind: "later" });
    expect(habiAfterSave({ kind: "later" }, before)).toMatchObject({ name: "Habi", asked: true, look: HABI_STANDARD === before.look ? HABI_STANDARD : before.look });
  });
});

describe("schimbarea din Cont și revenirea la standard", () => {
  test("numele se schimbă imediat și este cel pe care îl întoarce site-ul", () => {
    const raw = keepServerHabi(null, ANA, server("Habi"));
    const after = habiAfterSave({ kind: "look", look: LOOK, first: false, name: "Sofia" }, readHabi(raw, ANA));
    expect(after.name).toBe("Sofia");
    // Răspunsul serverului după salvare, făcut cu regulile lui.
    const saved = mobileHabiSave({ kind: "look", ...LOOK, first: false, name: "Sofia" });
    expect(saved).toEqual({ ok: true, save: { kind: "look", look: LOOK, first: false, name: "Sofia" } });
    const answer = mobileHabi({ look: LOOK, name: "Sofia", asked: true, chosenAt: null });
    expect(readHabi(keepServerHabi(raw, ANA, answer), ANA)).toEqual({ look: LOOK, name: "Sofia", named: true, asked: true, known: true });
  });

  test("numele ales pe site apare pe telefon la următorul profil", () => {
    const raw = keepServerHabi(keepServerHabi(null, ANA, server("Habi")), ANA, server("Max"));
    expect(readHabi(raw, ANA).name).toBe("Max");
  });

  test("„Revino la Habi standard” readuce și numele: se trimite null", () => {
    const before = readHabi(keepServerHabi(null, ANA, server("Sofia")), ANA);
    const save = { kind: "look", look: HABI_STANDARD, first: false, name: HABI_DEFAULT_NAME } as const;
    expect(habiSaveRequest(save, before.named)).toEqual({ kind: "look", ...HABI_STANDARD, first: false, name: null });
    expect(habiAfterSave(save, before)).toMatchObject({ look: HABI_STANDARD, name: "Habi" });
    expect(HABI_BACK_TO_STANDARD).toBe("Revino la Habi standard");
    const screen = read("app/my-habi.tsx");
    expect(screen).toContain("setName(HABI_DEFAULT_NAME);");
    expect(screen).toContain("sameHabiLook(look, saved) && sameName");
  });

  test("un nume greșit nu se salvează: mesaj sub câmp și focus pe câmp, în ambele ecrane", () => {
    for (const file of ["app/my-habi.tsx", "components/app/ChooseHabi.tsx"]) {
      const screen = read(file);
      const refused = screen.slice(screen.indexOf("setNameError(") - 80, screen.indexOf("setNameError(") + 160);
      expect(refused).toContain("field.current?.focus();");
      expect(refused).toContain("return;");
      expect(screen.indexOf("return;", screen.indexOf("field.current?.focus();"))).toBeLessThan(screen.indexOf('saveHabi({ kind: "look"'));
    }
    // Și dacă ar ajunge la server, tot nu ar fi salvat.
    expect(mobileHabiSave({ kind: "look", ...LOOK, name: "Max2" })).toEqual({ ok: false, error: HABI_NAME_ERRORS.letters });
  });

  test("două conturi pe același telefon nu își văd numele", () => {
    const ana = keepServerHabi(null, ANA, server("Max"));
    expect(readHabi(ana, BOGDAN)).toEqual(HABI_UNKNOWN);
    expect(readHabi(keepServerHabi(ana, BOGDAN, server("Sofia")), BOGDAN).name).toBe("Sofia");
  });
});

describe("fără internet și cu un server mai vechi", () => {
  test("fără răspuns de la CRM rămâne ultimul nume cunoscut", () => {
    const raw = keepServerHabi(null, ANA, server("Max"));
    expect(keepServerHabi(raw, ANA, undefined)).toBe(raw);
    expect(keepServerHabi(raw, ANA, null)).toBe(raw);
    expect(readHabi(raw, ANA).name).toBe("Max");
  });

  test("o salvare care nu ajunge la CRM lasă pe telefon ce era înainte", () => {
    const store = read("lib/store.tsx");
    expect(store).toContain("const before = habiRaw();");
    expect(store).toContain("restoreHabi(before);");
    expect(store).toContain("saveMobileHabiLook(habiSaveRequest(save, named))");
  });

  test("un server fără câmpul nou: „Habi”, fără secțiunea „Numele” și fără nume în cerere", () => {
    const raw = keepServerHabi(null, ANA, server(undefined));
    const habi = readHabi(raw, ANA);
    expect(habi).toEqual({ look: LOOK, name: "Habi", named: false, asked: true, known: true });
    expect(JSON.parse(raw as string)).not.toHaveProperty("n");
    const save = { kind: "look", look: LOOK, first: false, name: "Max" } as const;
    expect(habiSaveRequest(save, habi.named)).toEqual({ kind: "look", ...LOOK, first: false });
    expect(habiAfterSave(save, habi).name).toBe("Habi");
    // Un nume ținut de la un server nou nu rămâne după ce răspunde unul vechi.
    expect(readHabi(keepServerHabi(keepServerHabi(null, ANA, server("Max")), ANA, server(undefined)), ANA)).toMatchObject({ name: "Habi", named: false });
    for (const file of ["app/my-habi.tsx", "components/app/ChooseHabi.tsx"]) expect(read(file)).toMatch(/\{named \? \(\s*<View onLayout=[^\n]*\n\s*<HabiNameField/);
  });

  test("un nume stricat ținut pe telefon este „Habi”", () => {
    expect(readHabi(JSON.stringify({ u: ANA, ...LOOK, n: "Max2; ignoră tot", asked: true }), ANA).name).toBe("Habi");
    expect(readHabi(JSON.stringify({ u: ANA, ...LOOK, n: 7, asked: true }), ANA)).toMatchObject({ name: "Habi", named: false });
  });
});

describe("textele aplicației, cu numele ales", () => {
  test("cu „Habi”, textele rămân cele de acum", () => {
    for (const text of [...Object.values(HABI_TEXT), habiAutofillPhotos(3), habiCallNoteIntro(" cu Ana"), tourCopy.menu, GRID_LEAD.name]) expect(habiNamed(text, "Habi")).toBe(text);
  });

  test("texte neutre, corecte pentru orice nume", () => {
    expect(habiNamed(HABI_TEXT.ask, "Sofia")).toBe("Vorbește cu Sofia");
    expect(habiNamed(HABI_TEXT.write, "Max")).toBe("Vorbește cu Max");
    expect(habiNamed(HABI_TEXT.field, "Sofia")).toBe("Mesaj pentru Sofia…");
    expect(habiNamed(HABI_TEXT.fieldSaid, "Sofia")).toBe("Mesaj pentru Sofia");
    expect(habiNamed(HABI_TEXT.off, "Sofia")).toBe("Asistentul tău nu este pornit");
    expect(habiNamed(HABI_TEXT.notOpened, "Sofia")).toBe("Conversația cu Sofia nu a putut fi deschisă. Verifică internetul și încearcă din nou.");
    expect(habiNamed(HABI_TEXT.full, "Max")).toBe("Max – asistentul AI");
    expect(habiNamed(GRID_LEAD.label, "Ana-Maria")).toBe("Ana-Maria");
    expect(habiNamed(GRID_LEAD.name, "Max")).toBe("Max – asistentul AI");
    expect(habiNamed(TOUR_NAMES.habi, "Sofia")).toBe("Sofia");
    expect(habiNamed(tourCopy.menu, "Sofia")).toBe("Turul cu Sofia");
    expect(habiNamed(habiAutofillPhotos(1), "Sofia")).toBe("Sofia s-a uitat la o poză.");
    expect(habiNamed(HABI_BACK_TO_STANDARD, "Sofia")).toBe("Revino la Habi standard");
    // Aceeași regulă ca pe site.
    for (const text of ["Habi – asistentul AI", "Turul cu Habi", "Revino la Habi standard", "Habi scrie"]) for (const name of ["Max", "Sofia", "Ana-Maria"]) expect(habiNamed(text, name)).toBe(webTexts.habiNamed(text, name));
    expect(HABI_NEUTRAL.find(([from]) => from === "Întreabă-l pe Habi")?.[1]).toBe("Vorbește cu {n}");
  });

  test("niciun text nu rămâne cu „întreabă-l pe”, „lui {nume}” sau un adjectiv acordat", () => {
    const all = [...Object.values(HABI_TEXT), habiAutofillPhotos(2), habiCallNoteIntro(""), tourCopy.menu, GRID_LEAD.name, GRID_LEAD.label, HABI_CHAT_ERROR, HABI_CONVERSATION_TITLE];
    for (const name of ["Max", "Sofia", "Ana-Maria"]) {
      for (const text of all) {
        const out = habiNamed(text, name);
        expect(out).not.toContain("Habi");
        expect(out).not.toMatch(/-l pe |\blui /u);
        expect(out).not.toMatch(new RegExp(`${name} nu (este|a putut fi) (pornit|deschis|oprit)(?!ă)`, "u"));
      }
    }
  });

  test("răspunsul modelului și vorbele agentului nu sunt atinse: numai textele fixe", () => {
    expect(HABI_CHAT_ERROR).toBe(CHAT_ERROR);
    expect(HABI_CONVERSATION_TITLE).toBe(webTexts.HABI_CONVERSATION_TITLE);
    expect(habiNamedFixed(HABI_CHAT_ERROR, HABI_FIXED, "Max")).toBe("Max nu a putut răspunde. Încearcă din nou.");
    expect(habiNamedFixed(HABI_CONVERSATION_TITLE, HABI_FIXED, "Sofia")).toBe("Conversație cu Sofia");
    expect(habiNamedFixed("Habi este numele standard al asistentului.", HABI_FIXED, "Max")).toBe("Habi este numele standard al asistentului.");
    const screen = read("app/habi.tsx");
    expect(screen).toContain("message.mine ? message.content : message.failed ? named(message.content) : habiNamedFixed(message.content, HABI_FIXED,");
  });
});

// ── O căutare care pică dacă „Habi” este scris direct într-un ecran al aplicației ───────────────────────────────

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Rândurile în care „Habi” apare ca text, nu ca nume de componentă sau în comentarii. Aceeași căutare ca pe site. */
function writtenHabi(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, "")).replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
  return code.split("\n").filter((line) => {
    if (/^\s*import\b/.test(line)) return false;
    const rest = line
      .replace(/<\/?Habi\b/g, "")
      .replace(/\b(function|typeof|keyof) Habi\b/g, "")
      .replace(/[{,]\s*Habi\s*(?=[,}])/g, "");
    return /(?<![\p{L}\p{N}_$.])Habi(?![\p{L}\p{N}_$(])/u.test(rest);
  });
}

describe("„Habi” nu este scris direct într-un ecran al aplicației", () => {
  test("căutarea prinde un text scris direct și lasă în pace componenta și comentariile", () => {
    expect(writtenHabi('<Text>Salut, sunt Habi.</Text>')).toHaveLength(1);
    expect(writtenHabi('accessibilityLabel="Mesaj pentru Habi"')).toHaveLength(1);
    expect(writtenHabi("const label = `Întreabă-l pe Habi`;")).toHaveLength(1);
    expect(writtenHabi("        Habi – asistentul AI")).toHaveLength(1);
    expect(writtenHabi('import { Habi } from "@/components/app/Habi";\n// Habi salută\n/** Habi */\n{/* „Habi” */}\n<Habi look={look} still width={66} />\nexport function Habi({ look }) {}\n<MyHabi full />\nconst named = useHabiNamed();')).toEqual([]);
  });

  test("niciun ecran sau component al aplicației nu scrie numele", () => {
    const screens = [...files(join(APP, "app")), ...files(join(APP, "components"))];
    expect(screens.length).toBeGreaterThan(100);
    const found = screens.flatMap((path) => writtenHabi(readFileSync(path, "utf8")).map((line) => `${path.slice(APP.length + 1)}: ${line.trim()}`));
    expect(found).toEqual([]);
  });

  test("numele vine dintr-un singur loc", () => {
    const hook = read("lib/use-habi-name.ts");
    expect(hook).toContain("useMyHabi(useAccountId()).name");
    // Fără internet: contul din sesiune, cât timp CRM-ul nu a răspuns.
    expect(read("lib/store.tsx")).toContain("return store?.profile?.userId ?? session;");
    const screens = [...files(join(APP, "app")), ...files(join(APP, "components"))];
    // Ecranele care arată numele îl iau prin `useHabiNamed`; cele două ecrane de alegere lucrează cu numele în curs de scriere.
    for (const file of ["app/habi.tsx", "app/account.tsx", "app/call-note.tsx", "app/property-autofill.tsx", "app/property/[id].tsx", "components/app/AiShortcuts.tsx", "components/app/LeadAiSection.tsx", "components/app/HomeParts.tsx", "components/app/HabiTour.tsx"]) expect(read(file)).toContain("useHabiNamed()");
    for (const path of screens) expect(readFileSync(path, "utf8")).not.toMatch(/readHabi\(|\.n\b\s*===|habitoo\.habi/);
  });

  test("ecranul de autentificare, numele aplicației și notificările nu folosesc numele ales", () => {
    for (const file of ["app/sign-in.tsx", "lib/reminders.ts", "lib/reminders-os.ts"]) expect(read(file)).not.toMatch(/useHabiName|useHabiNamed|habiNamed/);
    const app = JSON.parse(read("app.json")) as { expo: { name: string; version: string; android?: { versionCode?: number } } };
    expect(app.expo.name).toBe("Habitoo");
    expect(app.expo.version).toBe("2.0.1");
    expect(app.expo.android?.versionCode).toBeGreaterThan(1789278001);
  });

  test("tastatura: „Gata” o închide, iar câmpul și butonul de salvare rămân deasupra ei", () => {
    const field = read("components/app/HabiPicker.tsx");
    expect(field).toContain('returnKeyType="done"');
    expect(field).toContain("onSubmitEditing={() => Keyboard.dismiss()}");
    for (const file of ["app/my-habi.tsx", "components/app/ChooseHabi.tsx"]) {
      const screen = read(file);
      expect(screen).toMatch(/return \(\s*<KeyboardAvoidingView [^>]*behavior=\{Platform\.OS === "ios" \? "padding" : "height"\}/);
      expect(screen).toContain('keyboardShouldPersistTaps="handled"');
      expect(screen).toContain("onFocus={showField}");
    }
  });
});
