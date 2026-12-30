// SA3 — mesajele scurte din aplicația de telefon. Numai date inventate.
import { beforeEach, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  claimToastHost,
  contrast,
  readToasts,
  resetToasts,
  toast,
  TOAST_ACTION_MIN_MS,
  TOAST_GAP,
  TOAST_MAX_MS,
  TOAST_MIN_HOLD_MS,
  TOAST_MIN_MS,
  toastBottom,
  toastColors,
  toastDuration,
  toastGone,
  toastSpoken,
  topToastHost,
} from "./toast";

// Tema reală a aplicației, fără telefon: modulele native sunt înlocuite cu unele goale.
mock.module("react-native", () => ({ StyleSheet: { hairlineWidth: 1 }, Platform: { OS: "android" }, DynamicColorIOS: () => "" }));
mock.module("expo-router", () => ({ DarkTheme: { colors: {} }, DefaultTheme: { colors: {} } }));
mock.module("nativewind", () => ({ colorScheme: { get: () => "light" }, useColorScheme: () => ({ colorScheme: "light" }) }));
const fontFile = /require\("\.\.\/assets\/fonts\/[\w-]+\.ttf"\)/g;
const themeSource = readFileSync(join(import.meta.dir, "theme.ts"), "utf8").replace(fontFile, '""');
const themePath = join(import.meta.dir, "theme.sa3-copy.test-data.ts");
await Bun.write(themePath, themeSource);
const theme = (await import(themePath)) as typeof import("./theme");
await Bun.file(themePath).delete();

const LONG = "Cererea agenției „Exemplu Imobiliare Test” a fost aprobată. Agenția a fost creată, iar solicitantul a primit emailul de bun venit cu pașii următori.";
const component = readFileSync(join(import.meta.dir, "../components/ui/Toast.tsx"), "utf8");
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}
const root = join(import.meta.dir, "..");
const screens = [...sources(join(root, "app")), ...sources(join(root, "components"))];

beforeEach(() => resetToasts());

test("un mesaj lung, pe trei rânduri, rămâne mai mult decât unul scurt, în limite", () => {
  expect(toastDuration({ message: "Contact salvat" })).toBe(TOAST_MIN_MS);
  const long = toastDuration({ message: LONG })!;
  expect(LONG.length).toBeGreaterThan(120);
  expect(long).toBeGreaterThan(9000);
  expect(long).toBeLessThanOrEqual(TOAST_MAX_MS);
  expect(toastDuration({ message: "x".repeat(900) })).toBe(TOAST_MAX_MS);
  expect(toastDuration({ message: "Lead adăugat", action: { label: "Anulează", onPress: () => undefined } })).toBe(TOAST_ACTION_MIN_MS);
  expect(toastDuration({ message: "Lead adăugat", duration: 2500 })).toBe(2500);
});

test("o eroare nu dispare singură: nu are durată și rămâne până la închidere", () => {
  expect(toastDuration({ message: "Cererea nu a putut fi rezolvată. Încearcă din nou.", kind: "error" })).toBeNull();
  expect(toastDuration({ message: "Scurt", kind: "error", duration: 1000 })).toBeNull();
  const id = toast.error("Cererea nu a putut fi rezolvată. Încearcă din nou.");
  expect(readToasts().item).toMatchObject({ id, kind: "error", duration: null });
  // Componentul pornește numărătoarea doar pentru o durată; fără durată nu pleacă.
  expect(component).toContain("if (D <= 0 || gone.value");
  toast.dismiss();
  expect(readToasts().leaving).toBe(true);
  toastGone(id);
  expect(readToasts().item).toBeNull();
});

test("eroarea pleacă la următoarea acțiune: alt mesaj sau alt ecran, nu la pasul care a produs-o", () => {
  const start = 1_000_000;
  const realNow = Date.now;
  Date.now = () => start;
  try {
    const id = toast.error("Agenția nu a putut fi schimbată. Încearcă din nou.");
    toast.acted(start + 200);
    expect(readToasts().leaving).toBe(false);
    toast.acted(start + TOAST_MIN_HOLD_MS);
    expect(readToasts().leaving).toBe(true);
    toastGone(id);
    const again = toast.error("Agenția nu a putut fi schimbată. Încearcă din nou.");
    const next = toast.show({ message: "Agenția a fost reactivată." });
    // Mesajul următor așteaptă la rând, iar componentul îi face loc celui de pe ecran.
    expect(readToasts()).toMatchObject({ item: { id: again }, waiting: 1 });
    expect(component).toContain("superseded={waiting > 0}");
    toastGone(again);
    expect(readToasts()).toMatchObject({ item: { id: next, kind: "info" }, waiting: 0 });
    // O confirmare nu pleacă la schimbarea ecranului: salvarea închide adesea formularul.
    toast.acted(start + 60_000);
    expect(readToasts().leaving).toBe(false);
  } finally {
    Date.now = realNow;
  }
});

test("același mesaj nu se adună la rând de două ori", () => {
  const first = toast.error("Lista nu a putut fi reîmprospătată.");
  expect(toast.error("Lista nu a putut fi reîmprospătată.")).toBe(first);
  toast.show({ message: "Contact salvat" });
  toast.show({ message: "Contact salvat" });
  expect(readToasts().waiting).toBe(1);
});

test("stă deasupra barei de jos, a butoanelor fixe și a tastaturii", () => {
  const inset = 34;
  // Fără nimic fix: deasupra marginii sigure.
  expect(toastBottom({ inset, clearance: 0, keyboard: 0 })).toBe(inset + TOAST_GAP);
  // Butoane fixe înalte de 86 (cu tot cu marginea sigură): bara a cerut 86 − 34.
  const bar = 86;
  expect(toastBottom({ inset, clearance: bar - inset, keyboard: 0 })).toBe(bar + TOAST_GAP);
  // Tastatura deschisă împinge și butoanele fixe: mesajul stă deasupra amândurora.
  const keyboard = 300;
  expect(toastBottom({ inset, clearance: bar - inset, keyboard })).toBe(keyboard + bar + TOAST_GAP);
  expect(toastBottom({ inset, clearance: 0, keyboard })).toBeGreaterThanOrEqual(keyboard + TOAST_GAP);
  expect(toastBottom({ inset: 0, clearance: 0, keyboard: 0 })).toBe(TOAST_GAP);
});

test("fiecare bară fixă de butoane își spune înălțimea, iar bara de jos la fel", () => {
  const bar = /^[ \t]*<View className="[^"]*border-t border-border[^"]*" style=\{\{ paddingBottom: [^}]*insets\.bottom[^}]*\}\}>$/;
  let bars = 0;
  for (const file of screens) {
    if (file.endsWith("TabBar.tsx")) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, at) => {
      if (!bar.test(line)) return;
      bars += 1;
      expect(lines[at + 1]?.trim(), `${file}:${at + 1}`).toBe("<ToastLift />");
    });
  }
  expect(bars).toBeGreaterThan(30);
  expect(readFileSync(join(root, "components/app/TabBar.tsx"), "utf8")).toContain("useToastClearance(");
  for (const file of ["app/habi.tsx", "app/property-text.tsx", "app/lead/[id].tsx"]) expect(readFileSync(join(root, file), "utf8"), file).toContain("<ToastLift />");
});

test("fundal opac din culorile temei și contrast de minimum 4,5, în ambele teme", () => {
  for (const scheme of ["light", "dark"] as const) {
    const c = toastColors(scheme, theme.palette, theme.brand, theme.chrome);
    expect(c.surface, scheme).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(c.text, c.surface), `${scheme} text`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.accent, c.surface), `${scheme} buton`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.danger, c.surface), `${scheme} semn de eroare`).toBeGreaterThanOrEqual(4.5);
    // Se desparte de ecranul de sub el.
    expect(c.surface).not.toBe(theme.palette[scheme].background);
    expect(c.surface).not.toBe(theme.palette[scheme].card);
  }
  expect(toastColors("light", theme.palette, theme.brand, theme.chrome).surface).toBe(theme.palette.light.plate);
  expect(toastColors("dark", theme.palette, theme.brand, theme.chrome).surface).toBe(theme.palette.dark.secondary);
  expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
});

test("textul întreg, cu fontul aplicației, la orice mărime de text", () => {
  expect(component).not.toContain("numberOfLines");
  expect(component).not.toContain("allowFontScaling");
  expect(component).not.toContain("maxFontSizeMultiplier");
  expect(component).not.toContain("GlassSurface");
  const plate = component.slice(component.indexOf("  plate: {"), component.indexOf("  mark:"));
  expect(plate).toContain("minHeight");
  expect(plate).not.toMatch(/\bheight:/);
  expect(plate).toContain('flexWrap: "wrap"');
  expect(component).toMatch(/message: \{[^}]*fontFamily: font\.ui/);
  expect(component).toMatch(/actionLabel: \{[^}]*fontFamily: font\.title/);
  expect(component).toContain("backgroundColor: c.surface");
});

test("cititorul de ecran anunță mesajul, iar eroarea este spusă ca eroare", () => {
  expect(toastSpoken({ message: "Contact salvat", kind: "info" })).toBe("Contact salvat");
  expect(toastSpoken({ message: "Lista nu a putut fi reîmprospătată.", kind: "error" })).toBe("Eroare. Lista nu a putut fi reîmprospătată.");
  expect(toastSpoken({ message: "Lead adăugat", kind: "info", action: { label: "Anulează", onPress: () => undefined } })).toBe("Lead adăugat Buton: Anulează.");
  expect(component).toContain("announceForAccessibility");
  expect(component).toContain('accessibilityLiveRegion={error ? "assertive" : "polite"}');
  expect(component).toContain('role={error ? "alert" : "status"}');
  expect(component).toContain("accessibilityLabel={TOAST_CLOSE}");
});

test("un singur component: fără variante paralele, iar eșecurile sunt trimise ca erori", () => {
  const ui = readdirSync(join(root, "components/ui"));
  expect(ui.filter((name) => /^Toast\./.test(name))).toEqual(["Toast.tsx"]);
  const failure = /toast\.show\(\{ message: [^}]*(problemText\(|ownerActionProblem\(|adminActionProblem\(|PLATFORM_LINK_FAILED|WHATSAPP_NOT_OPENED|nu a putut|nu au putut|Nu am putut)/;
  for (const file of screens) {
    const source = readFileSync(file, "utf8");
    expect(source, file).not.toMatch(/ToastAndroid|Alert\.alert\(/);
    for (const line of source.split("\n")) expect(failure.test(line), `${file}: ${line.trim().slice(0, 90)}`).toBe(false);
    // Cozile proprii de mesaje nu au ce căuta în ecrane.
    if (!file.endsWith("components/ui/Toast.tsx")) expect(source, file).not.toMatch(/announceForAccessibility\(/);
  }
  expect(screens.filter((file) => readFileSync(file, "utf8").includes("toast.error(")).length).toBeGreaterThan(40);
});

test("o fereastră deschisă peste aplicație desenează ea mesajul, o singură dată", () => {
  const rootHost = {};
  const windowHost = {};
  const leaveRoot = claimToastHost(rootHost);
  expect(topToastHost()).toBe(rootHost);
  const leaveWindow = claimToastHost(windowHost);
  expect(topToastHost()).toBe(windowHost);
  leaveWindow();
  expect(topToastHost()).toBe(rootHost);
  leaveRoot();
  expect(topToastHost()).toBeNull();
  for (const file of ["components/app/PlatformParts.tsx", "components/app/PlatformAdminParts.tsx", "components/app/DevelopmentParts.tsx", "components/app/ContractParts.tsx", "app/property-portals.tsx"]) {
    expect(readFileSync(join(root, file), "utf8"), file).toContain('<ToastHost edge="top"');
  }
  expect(readFileSync(join(root, "app/_layout.tsx"), "utf8")).toContain("<ToastHost />");
});
