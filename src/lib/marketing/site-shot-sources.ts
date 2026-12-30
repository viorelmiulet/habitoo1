/**
 * CP1 — din ce este făcută fiecare captură de pe site (`scripts/site-shots/shoot.py`) și amprenta acelor fișiere.
 * La fiecare rulare scriptul notează amprenta în `site-shots.manifest.json`; testul `site-shots.test.ts` o recalculează
 * și numește capturile rămase mai vechi decât interfața lor. Rulează numai în teste și scripturi (citește fișiere).
 *
 * Intră în amprentă: cadrul comun (meniu, bara de sus, robotul din colț, Habi, „2.0”), fișierul paginii și componentele
 * pe care le desenează, până la două niveluri, plus datele inventate. Nu intră: `src/styles.css` (comun cu tot site-ul),
 * componentele de bază din `ui/`, ferestrele de dialog și regulile din `src/lib` — ele nu se văd într-o captură sau
 * s-ar schimba la orice lucrare.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PHONE_SHOTS, WEB_SHOTS, type PhoneShot, type WebShot } from "./site-shots";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "../../..");

/** Fișierul paginii fotografiate, pentru fiecare captură web. */
export const WEB_SHOT_ROUTES: Record<WebShot, string> = {
  hom: "app.index", pro: "app.properties.index", lea: "app.leads", ans: "app.developments.index", cli: "app.contacts.index", cer: "app.requests",
  mat: "app.matching", act: "app.activities", cal: "app.calendar", obi: "app.goals", rap: "app.reports", con: "app.contracts.index",
  usr: "app.team.index", col: "app.collaboration", com: "app.comisioane", acp: "app.acp.index", own: "app.anunturi-particulari",
  web: "app.properties.index", ext: "app.extensie.conectare",
};

/** Cadrul platformei web, prezent în fiecare captură. */
export const WEB_FRAME = [
  "src/routes/_authenticated/app.tsx",
  "src/components/app/AppShell.tsx",
  "src/components/app/AppSidebar.tsx",
  "src/components/app/sidebar-navigation.ts",
  "src/components/app/Topbar.tsx",
  "src/components/app/PageHeader.tsx",
  "src/components/app/ai-bubble/AiAgentBubble.tsx",
  "src/components/habi/Habi.tsx",
  "src/components/VersionTag.tsx",
  "scripts/site-shots/fixtures.py",
] as const;

/** Cadrul aplicației de telefon și ecranul fiecărei capturi. */
export const PHONE_FRAME = [
  "expo/global.css",
  "expo/lib/theme.ts",
  "expo/app/(tabs)/_layout.tsx",
  "expo/components/app/TabBar.tsx",
  "expo/components/app/TopBar.tsx",
  "expo/components/app/Habi.tsx",
  "expo/components/ui/Button.tsx",
  "expo/lib/sample-data.ts",
] as const;
export const PHONE_SHOT_SCREENS: Record<PhoneShot, readonly string[]> = {
  tel: ["expo/app/(tabs)/index.tsx", "expo/components/app/HomeParts.tsx", "expo/lib/home-grid.ts"],
  "tel-azi": ["expo/app/today.tsx"],
  "tel-lea": ["expo/app/(tabs)/leads.tsx"],
  "tel-cli": ["expo/app/(tabs)/clients.tsx", "expo/app/contact/[id].tsx"],
};

const routeFile = (shot: WebShot) => `src/routes/_authenticated/${WEB_SHOT_ROUTES[shot]}.tsx`;
const SEEN_DEPTH = 2;
const skipped = (path: string) => path.includes("/components/ui/") || /Dialog\.tsx$/.test(path) || /\.test\./.test(path);

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join("src", spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base || !base.startsWith("src/components/")) return null;
  for (const tail of [".tsx", ".ts", "/index.tsx", "/index.ts"]) if (existsSync(join(ROOT, base + tail))) return base + tail;
  return null;
}

/** Componentele pe care le desenează un fișier, până la `SEEN_DEPTH` niveluri. */
function drawn(file: string, depth: number, into: Set<string>): void {
  if (depth > SEEN_DEPTH) return;
  const text = readFileSync(join(ROOT, file), "utf8");
  for (const [, spec] of text.matchAll(/from "([^"]+)"/g)) {
    const found = resolveImport(file, spec!);
    if (!found || skipped(found) || into.has(found)) continue;
    into.add(found);
    drawn(found, depth + 1, into);
  }
}

/** Fișierele din care este făcută o captură, în ordine stabilă. */
export function shotSources(shot: WebShot | PhoneShot): string[] {
  if ((PHONE_SHOTS as readonly string[]).includes(shot)) return [...PHONE_FRAME, ...PHONE_SHOT_SCREENS[shot as PhoneShot]].sort();
  const files = new Set<string>([...WEB_FRAME, routeFile(shot as WebShot)]);
  drawn(routeFile(shot as WebShot), 1, files);
  return [...files].sort();
}

/** Amprenta interfeței unei capturi: se schimbă când se schimbă oricare dintre fișierele ei. */
export function shotPrint(shot: WebShot | PhoneShot): string {
  const hash = createHash("sha256");
  for (const file of shotSources(shot)) {
    hash.update(file).update("\0");
    hash.update(existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file)) : "lipsă").update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

export const ALL_SHOTS = [...WEB_SHOTS, ...PHONE_SHOTS] as const;
export const shotPrints = () => Object.fromEntries(ALL_SHOTS.map((shot) => [shot, shotPrint(shot)])) as Record<(typeof ALL_SHOTS)[number], string>;

/** Fișierele unei capturi din `public/assets/site-shots/`: câte unul pe temă. */
export const shotFiles = (shot: WebShot | PhoneShot): string[] => [`${shot}-l.webp`, `${shot}-d.webp`];
