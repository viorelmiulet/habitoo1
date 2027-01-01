// TR3 — „Turul cu Habi” pe telefon. Numai date inventate; fără rețea și fără apeluri către AI.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as web from "../../src/lib/habi-tour/tour";
import { bubbleBottom, bubbleSize } from "./habi-bubble";
import { MOBILE_TOUR_PARTS } from "../../src/lib/mobile-habi-tour";
import {
  boxesOverlap, buildPhoneTour, itemsWithoutTour, onTourHome, optionsLabel, placePhoneBreak, placePhoneTour, TOUR_ARMS, TOUR_CHAPTERS, TOUR_NAMES, TOUR_OF_BAR, TOUR_OF_GRID, TOUR_ROBOT, TOUR_TEXTS,
  tourCopy, tourFirstName, tourForAccount, tourGaze, tourPartsDone, tourQuestion, tourSaid, tourSayMaxHeight, tourSayWidth, tourScrollOffset, type TourBox, type TourKey, type TourSource, tourStartPart,
  tourStartsItself, tourStepAt, tourStepCount,
} from "./habi-tour";
import { GRID_GAP, GRID_GROUPS, gridCellWidth, gridColumns, homeGrid } from "./home-grid";
import { BAR_ITEMS, TABS } from "./tabs";

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");
const model = readFileSync(join(import.meta.dir, "..", "..", "docs", "model-tur.md"), "utf8");

const AI_ON = { studioEnabled: true, floorPlannerEnabled: true };
const source = (rights: Parameters<typeof homeGrid>[0]): TourSource => ({ corner: true, groups: homeGrid(rights), bar: BAR_ITEMS });
const ADMIN = buildPhoneTour(source({ isAdmin: true, ai: AI_ON }));
const AGENT = buildPhoneTour(source({ isAdmin: false, ai: AI_ON }));
const keys = (parts: typeof ADMIN) => parts.map((part) => [part.title, part.steps.map((step) => step.key)]);

describe("textele și părțile sunt cele din modelul aprobat", () => {
  test("fiecare titlu și fiecare replică apar cuvânt cu cuvânt în model", () => {
    for (const key of Object.keys(TOUR_NAMES) as TourKey[]) {
      expect(model).toContain(`${key}:'${TOUR_NAMES[key]}'`);
      expect(model).toContain(`${key}:'${TOUR_TEXTS[key]}'`);
    }
  });

  test("aceleași texte ca pe site, acolo unde opțiunea există și pe site", () => {
    for (const key of Object.keys(TOUR_NAMES) as TourKey[]) {
      if (!(key in web.TOUR_NAMES)) continue;
      expect(TOUR_NAMES[key]).toBe(web.TOUR_NAMES[key as web.TourKey]);
      expect(TOUR_TEXTS[key]).toBe(web.TOUR_TEXTS[key as web.TourKey]);
    }
    expect(tourCopy.hello("Ana")).toBe(web.tourCopy.hello("Ana"));
    expect(tourCopy.intro(21)).toBe(web.tourCopy.intro(21));
    expect(tourCopy.partNext("Cont", 7)).toBe(web.tourCopy.partNext("Cont", 7));
    expect(tourCopy.partDone("Pornire")).toBe(web.tourCopy.partDone("Pornire"));
    expect(tourCopy.outro).toBe(web.tourCopy.outro);
    expect(tourCopy.done).toBe(web.tourCopy.done);
    expect(tourCopy.menu).toBe(web.tourCopy.menu);
    expect(tourQuestion("Calendar", " Cum adaug o vizionare? ")).toBe(web.tourQuestion("Calendar", " Cum adaug o vizionare? "));
  });

  test("părțile și ordinea sunt `CH.tel`", () => {
    expect(model).toContain("tel:[['Pornire','hom',['habi','pro','add','lea','cli']],['Proprietăți','ans',['ans','clip']],['Organizare','cal',['cal','con']],['Piață și marketing','own',['col','own','acp','stu','pln']],['Cont','set',['com','rap','obi','set','usr','tic','bel']]]");
    expect(TOUR_CHAPTERS.map((chapter) => [chapter.title, [...chapter.keys]])).toEqual([
      ["Pornire", ["habi", "pro", "add", "lea", "cli"]],
      ["Proprietăți", ["ans", "clip"]],
      ["Organizare", ["cal", "con"]],
      ["Piață și marketing", ["col", "own", "acp", "stu", "pln"]],
      ["Cont", ["com", "rap", "obi", "set", "usr", "tic", "bel"]],
    ]);
    expect(TOUR_CHAPTERS.map((chapter) => chapter.id)).toEqual([...MOBILE_TOUR_PARTS]);
  });

  test("brațul care arată este cel din model", () => {
    expect(model).toContain("ul:['L','M39 111q-43 0-37-88',2,21,0,-14,0,-5]");
    expect(model).toContain("ur:['R','M91 111q43 0 37-88',128,21,0,-14,0,-5]");
    expect(model).toContain("d:['L','M39 111q-20 1-22 31',17,143,0,14,0,5]");
    expect(TOUR_ARMS.ul).toEqual(["L", "M39 111q-43 0-37-88", 2, 21, 0, -14, 0, -5]);
    expect(TOUR_ARMS.ur).toEqual(["R", "M91 111q43 0 37-88", 128, 21, 0, -14, 0, -5]);
    expect(TOUR_ARMS.d).toEqual(["L", "M39 111q-20 1-22 31", 17, 143, 0, 14, 0, 5]);
    expect(tourGaze("ul")).toEqual({ x: 0, y: -5 });
    expect(tourGaze("d")).toEqual({ x: 0, y: 4 });
    const habi = read("components/app/Habi.tsx");
    expect(habi).toContain("TOUR_ARMS[point]");
    // Brațul e desenat o singură dată, pentru toate cele șase modele: nu ține de `headOf`.
    expect(habi.indexOf("const pointer")).toBeGreaterThan(habi.indexOf("function headOf"));
  });
});

describe("lista vine din grila reală și din bara de jos", () => {
  test("administratorul cu toate funcțiile pornite vede cele 21 de opțiuni din model", () => {
    expect(keys(ADMIN)).toEqual(TOUR_CHAPTERS.map((chapter) => [chapter.title, [...chapter.keys]]));
    expect(tourStepCount(ADMIN)).toBe(21);
    expect(tourCopy.intro(tourStepCount(ADMIN))).toBe("Îți arăt pe rând cele 21 de opțiuni. Te oprești când vrei, iar eu țin minte unde am rămas.");
  });

  test("agentul nu vede „Agenți” și „Setări agenție”", () => {
    expect(keys(AGENT)[4]).toEqual(["Cont", ["com", "rap", "obi", "tic", "bel"]]);
    expect(tourStepCount(AGENT)).toBe(19);
    expect(tourCopy.intro(19)).toContain("cele 19 opțiuni");
    // Partea „Cont” își ia iconița de la prima ei opțiune când „Setări agenție” lipsește.
    expect(AGENT[4]?.icon.key).toBe("com");
    expect(ADMIN[4]?.icon.key).toBe("set");
  });

  test("o funcție oprită pentru agenție nu apare", () => {
    const off = buildPhoneTour(source({ isAdmin: true, ai: { studioEnabled: false, floorPlannerEnabled: false } }));
    expect(keys(off)[3]).toEqual(["Piață și marketing", ["col", "own", "acp"]]);
    expect(tourStepCount(off)).toBe(19);
    const oneOff = buildPhoneTour(source({ isAdmin: false, ai: { studioEnabled: true, floorPlannerEnabled: false } }));
    expect(keys(oneOff)[3]).toEqual(["Piață și marketing", ["col", "own", "acp", "stu"]]);
    // Un server vechi nu spune nimic despre funcții: nimic nu se ascunde.
    expect(tourStepCount(buildPhoneTour(source({ isAdmin: true, ai: null })))).toBe(21);
  });

  test("fiecare pas știe unde stă: în grilă sau pe bara de jos", () => {
    const steps = ADMIN.flatMap((part) => part.steps);
    expect(steps.filter((step) => step.place === "bar").map((step) => [step.key, step.target])).toEqual([["pro", "properties"], ["add", "plus"], ["lea", "leads"], ["cli", "clients"]]);
    // HM2: „Habi” arată bula din colț, nu o iconiță din grilă; fără asistent pornit nu are bulă, deci nici pas.
    expect(steps.find((step) => step.key === "habi")).toMatchObject({ place: "corner", target: "habi", title: "Habi" });
    expect(steps[0]?.key).toBe("habi");
    const off = buildPhoneTour({ corner: false, groups: homeGrid({ isAdmin: true, ai: AI_ON }), bar: BAR_ITEMS });
    expect(off.flatMap((part) => part.steps).some((step) => step.key === "habi")).toBe(false);
    expect([off[0]?.id, off[0]?.steps.map((step) => step.key), tourStepCount(off)]).toEqual(["pornire", ["pro", "add", "lea", "cli"], 20]);
    expect(steps.find((step) => step.key === "bel")).toMatchObject({ place: "grid", target: "notification-settings", title: "Setări notificări", text: "Alegi ce alerte primești pe telefon." });
  });

  test("niciun element din grilă sau de pe bară nu e fără text de tur", () => {
    expect(itemsWithoutTour({ corner: true, groups: GRID_GROUPS, bar: BAR_ITEMS })).toEqual([]);
    // Bara de jos din test e cea reală: filele aplicației și „+”.
    expect(BAR_ITEMS.filter((name) => name !== "plus")).toEqual(TABS.map((tab) => tab.name));
    for (const key of Object.values(TOUR_OF_GRID)) expect(TOUR_TEXTS[key].length).toBeGreaterThan(10);
    for (const key of Object.values(TOUR_OF_BAR)) expect(TOUR_TEXTS[key].length).toBeGreaterThan(10);
  });

  test("un element nou fără text de tur pică", () => {
    const withNew = { corner: true, groups: [...GRID_GROUPS, { items: [{ key: "pontaj" }] }], bar: [...BAR_ITEMS, "harta"] };
    expect(itemsWithoutTour(withNew)).toEqual(["pontaj", "harta"]);
    // Un element nou nu apare în tur din greșeală, cu textul altuia.
    expect(tourStepCount(buildPhoneTour({ ...withNew, groups: homeGrid({ isAdmin: true, ai: AI_ON }).concat([{ title: "Nou", items: [{ key: "pontaj", label: "Pontaj", name: "Pontaj", pathname: "/habi" }] }]) }))).toBe(21);
  });

  test("ecranele marchează ce poate arăta turul", () => {
    expect(read("components/app/HomeParts.tsx")).toContain('tourRef("grid", iconKey)');
    expect(read("app/(tabs)/index.tsx")).toContain("<GridCell tour ");
    const bar = read("components/app/TabBar.tsx");
    expect(bar).toContain('tourRef("bar", name)');
    expect(bar).toContain('tourRef("bar", BAR_PLUS)');
    // Bara administratorului de platformă nu are nimic de arătat.
    expect(bar.slice(bar.indexOf("function PlatformTabBar"), bar.indexOf("function AgencyTabBar"))).not.toContain("tourRef");
  });
});

describe("numerele, cu acord corect", () => {
  test("„o opțiune”, „2 opțiuni”, „20 de opțiuni”", () => {
    expect(optionsLabel(1)).toBe("o opțiune");
    expect(optionsLabel(2)).toBe("2 opțiuni");
    expect(optionsLabel(19)).toBe("19 opțiuni");
    expect(optionsLabel(20)).toBe("20 de opțiuni");
    expect(optionsLabel(21)).toBe("21 de opțiuni");
    expect(optionsLabel(101)).toBe("101 opțiuni");
    expect(tourCopy.partNext("Organizare", 2)).toBe("Mergem la „Organizare”? Sunt 2 opțiuni.");
    expect(tourCopy.partNext("Proprietăți", 1)).toBe("Mergem la „Proprietăți”? Este o opțiune.");
    expect(tourCopy.partCount(1, 5)).toBe("1 din 5 părți");
    expect(tourCopy.stepCount(2, 5)).toBe("2 din 5");
    expect(tourCopy.intro(1)).toStartWith("Îți arăt o opțiune.");
  });

  test("salutul folosește prenumele", () => {
    expect(tourFirstName("  Andrei   Popescu ")).toBe("Andrei");
    expect(tourCopy.hello(tourFirstName("Andrei Popescu"))).toBe("Bună, Andrei! Facem un tur?");
    expect(tourCopy.hello(tourFirstName(null))).toBe("Bună! Facem un tur?");
  });

  test("cititorul de ecran aude titlul și textul", () => {
    expect(tourSaid("Calendar", TOUR_TEXTS.cal)).toBe("Calendar. Vizionările, apelurile și întâlnirile tale, pe zile și pe săptămâni.");
  });
});

describe("pornirea", () => {
  const base = { server: { offer: true, done: [] }, workspace: "agency" as const, platformAdmin: false, hasAgency: true, habiAnswered: true, openedFromNotification: false, sample: false, pathname: "/", hasSteps: true, shown: false };

  test("o singură dată, pe Acasă, după „Alege-ți asistentul”", () => {
    expect(tourStartsItself(base)).toBe(true);
    expect(tourStartsItself({ ...base, habiAnswered: false })).toBe(false);
    expect(tourStartsItself({ ...base, pathname: "/leads" })).toBe(false);
    expect(tourStartsItself({ ...base, pathname: "/account" })).toBe(false);
    expect(tourStartsItself({ ...base, shown: true })).toBe(false);
    expect(tourStartsItself({ ...base, server: { offer: false, done: [] } })).toBe(false);
    expect(onTourHome("/")).toBe(true);
    expect(onTourHome("")).toBe(true);
    expect(onTourHome("/habi")).toBe(false);
  });

  test("cu un server vechi turul nu pornește singur", () => {
    expect(tourStartsItself({ ...base, server: null })).toBe(false);
    // Un răspuns fără câmpul așteptat nu e un „da”.
    expect(tourStartsItself({ ...base, server: {} as never })).toBe(false);
  });

  test("administratorul de platformă nu vede turul", () => {
    expect(tourStartsItself({ ...base, workspace: "platform" })).toBe(false);
    expect(tourStartsItself({ ...base, hasAgency: false })).toBe(false);
    // Nici când are și o agenție și a trecut în interfața ei.
    expect(tourStartsItself({ ...base, platformAdmin: true })).toBe(false);
    expect(tourForAccount("platform", true)).toBe(false);
    expect(tourForAccount("agency", true)).toBe(false);
    expect(tourForAccount("agency", false)).toBe(true);
    expect(tourForAccount("agency", undefined)).toBe(true);
    expect(read("app/account.tsx")).toContain("tourForAccount(workspace, profile.isPlatformAdmin)");
    expect(read("components/app/HabiTour.tsx")).toContain("tourForAccount(workspace, profile?.isPlatformAdmin)");
  });

  test("nici peste datele inventate ale capturilor, nici la deschiderea dintr-o notificare, nici fără nimic de arătat", () => {
    expect(tourStartsItself({ ...base, sample: true })).toBe(false);
    expect(tourStartsItself({ ...base, openedFromNotification: true })).toBe(false);
    expect(tourStartsItself({ ...base, hasSteps: false })).toBe(false);
  });
});

describe("reluarea", () => {
  test("începe de la prima parte nevăzută", () => {
    expect(tourStartPart(ADMIN, tourPartsDone(ADMIN, []))).toBe(0);
    expect(tourStartPart(ADMIN, tourPartsDone(ADMIN, ["pornire", "proprietati"]))).toBe(2);
    expect(tourStartPart(ADMIN, tourPartsDone(ADMIN, ["proprietati"]))).toBe(0);
    expect(tourStartPart(ADMIN, tourPartsDone(ADMIN, [...MOBILE_TOUR_PARTS]))).toBe(0);
  });

  test("o parte pe care aplicația nu o cunoaște este ignorată, iar progresul de pe site nu contează", () => {
    expect([...tourPartsDone(ADMIN, ["cont", "ceva-nou", "vanzari", "tur-web:cont"])]).toEqual(["cont"]);
  });

  test("progresul stă la CRM, nu pe telefon", () => {
    const store = read("lib/habi-tour-store.ts");
    expect(store).not.toContain("AsyncStorage");
    expect(store).not.toContain("SecureStore");
    const layer = read("components/app/HabiTour.tsx");
    expect(layer).toContain('mark({ mark: "part", part })');
    expect(layer).toContain('mark({ mark: "started" })');
    expect(layer).toContain('mark({ mark: "later" })');
  });

  test("turul nu salvează, nu trimite, nu publică și nu șterge: singura scriere e progresul lui", () => {
    const layer = read("components/app/HabiTour.tsx");
    const used = [...layer.matchAll(/\bstore\.(\w+)|const \{([^}]+)\} = store;/g)].flatMap((m) => (m[1] ? [m[1]] : (m[2] ?? "").split(",").map((name) => name.trim())));
    expect(used.sort()).toEqual(["fetchAiOverview", "fetchHabiTour", "markHabiTour", "profile"]);
    expect(layer).not.toContain("api.gen");
  });
});

/* ---------- poziții ---------- */

type Screen = { name: string; W: number; H: number; top: number; bottom: number };
const SCREENS: Screen[] = [
  { name: "320×640", W: 320, H: 640, top: 24, bottom: 0 },
  { name: "384×770", W: 384, H: 770, top: 28, bottom: 0 },
  { name: "ecran înalt 430×932", W: 430, H: 932, top: 59, bottom: 34 },
  { name: "ecran înalt 412×915", W: 412, H: 915, top: 40, bottom: 24 },
];
const barHeight = (bottom: number) => 60 + Math.max(bottom - 12, 22);

/** Unde stă pe ecran ținta unui pas, după ce Acasă a fost derulată ca în aplicație. */
function targets(screen: Screen, fontScale: number): { key: string; place: "grid" | "bar" | "corner"; box: TourBox }[] {
  const out: { key: string; place: "grid" | "bar" | "corner"; box: TourBox }[] = [];
  const side = 18;
  const inner = screen.W - 2 * side;
  const columns = gridColumns(inner, fontScale);
  const cell = gridCellWidth(inner, columns);
  const frameH = screen.H - barHeight(screen.bottom);
  const offset = tourScrollOffset(frameH);
  const cellH = (lines: number) => 60 + 7 + lines * 14.39 * fontScale;
  // HM2: Habi stă în bulă, în colțul din dreapta jos, deasupra barei (lib/habi-bubble.ts).
  const bubble = bubbleSize(screen.W);
  const bubbleTop = screen.H - bubbleBottom({ inset: screen.bottom, clearance: barHeight(screen.bottom) - screen.bottom }) - bubble.height;
  out.push({ key: "habi", place: "corner", box: { x: screen.W - bubble.right - bubble.width, y: bubbleTop, w: bubble.width, h: bubble.height } });
  for (const group of homeGrid({ isAdmin: true, ai: AI_ON })) {
    group.items.forEach((item, index) => {
      const column = index % columns;
      out.push({ key: item.key, place: "grid", box: { x: side + column * (cell + GRID_GAP), y: offset, w: cell, h: cellH(item.label.includes(" ") ? 2 : 1) } });
    });
  }
  const barTop = screen.H - barHeight(screen.bottom);
  const slot = (screen.W - 12) / 5;
  BAR_ITEMS.forEach((name, index) => {
    if (name === "index") return;
    const plus = name === "plus";
    out.push({ key: name, place: "bar", box: plus ? { x: 6 + index * slot + (slot - 52) / 2, y: barTop + 5, w: 52, h: 52 } : { x: 6 + index * slot, y: barTop + 9, w: slot, h: 48 } });
  });
  return out;
}

describe("Habi și replica nu acoperă ținta și nu ies din ecran", () => {
  for (const screen of SCREENS) {
    test(`${screen.name}: fiecare opțiune, la mărimea obișnuită a textului`, () => {
      const sw = tourSayWidth(screen.W);
      expect(sw).toBeLessThanOrEqual(screen.W - 24);
      const all = targets(screen, 1);
      expect(all).toHaveLength(21);
      // Replica cea mai înaltă la mărimea obișnuită: titlu, trei rânduri de text și butoanele pe două rânduri.
      for (const sh of [190, 236, 270]) {
        for (const { key, place, box } of all) {
          const layout = placePhoneTour({ W: screen.W, H: screen.H, top: screen.top, bottom: screen.bottom, target: box, inBar: place !== "grid", say: { w: sw, h: sh } });
          const say = { ...layout.say, w: sw, h: sh };
          const where = `${key} (${sh})`;
          // În ecran, sub bara de stare și deasupra indicatorului de jos.
          expect([where, layout.robot.x >= 0 && layout.robot.x + layout.robot.w <= screen.W]).toEqual([where, true]);
          expect([where, layout.robot.y >= screen.top && layout.robot.y + layout.robot.h <= screen.H - screen.bottom]).toEqual([where, true]);
          expect([where, say.x >= 12 && say.x + say.w <= screen.W - 12 + 0.01]).toEqual([where, true]);
          expect([where, say.y >= screen.top + 12 - 0.01 && say.y + say.h <= screen.H - screen.bottom - 12 + 0.01]).toEqual([where, true]);
          // Ținta rămâne la vedere.
          expect([where, boxesOverlap(say, layout.spot)]).toEqual([where, false]);
          expect([where, boxesOverlap(layout.robot, layout.spot)]).toEqual([where, false]);
          // Replica nu stă peste Habi.
          expect([where, boxesOverlap(say, layout.robot)]).toEqual([where, false]);
          // Habi stă sub iconiță și arată în sus, sau deasupra barei și arată în jos.
          if (place !== "grid") {
            expect([where, layout.robot.p, layout.robot.y + layout.robot.h <= layout.spot.y]).toEqual([where, "d", true]);
          } else {
            expect([where, layout.robot.p === "ul" || layout.robot.p === "ur", layout.robot.y >= layout.spot.y + layout.spot.h]).toEqual([where, true, true]);
          }
          // Evidențierea cuprinde ținta și nu iese din ecran.
          expect([where, layout.spot.x >= 3 && layout.spot.x + layout.spot.w <= screen.W - 3 + 0.01]).toEqual([where, true]);
        }
      }
    });

    test(`${screen.name}: cu text mărit replica rămâne în ecran și se poate derula`, () => {
      const sw = tourSayWidth(screen.W);
      const max = tourSayMaxHeight(screen.H, screen.top, screen.bottom);
      expect(max).toBeLessThanOrEqual(screen.H - screen.top - screen.bottom - 24);
      for (const fontScale of [1.5, 2]) {
        // La text mărit replica ar fi mai înaltă decât ecranul: e tăiată la înălțimea maximă, iar textul se derulează.
        for (const wanted of [420, 700, 1100]) {
          const sh = Math.min(wanted, max);
          for (const { key, place, box } of targets(screen, fontScale)) {
            const layout = placePhoneTour({ W: screen.W, H: screen.H, top: screen.top, bottom: screen.bottom, target: box, inBar: place !== "grid", say: { w: sw, h: sh } });
            const where = `${key} (${fontScale}, ${wanted})`;
            expect([where, layout.say.y >= screen.top + 12 - 0.01 && layout.say.y + sh <= screen.H - screen.bottom - 12 + 0.01]).toEqual([where, true]);
            expect([where, layout.robot.y >= screen.top && layout.robot.y + layout.robot.h <= screen.H - screen.bottom]).toEqual([where, true]);
            // Cât timp replica încape deasupra sau dedesubtul țintei, ținta nu e acoperită.
            const roomAbove = layout.spot.y - (screen.top + 12) - 10;
            const roomBelow = screen.H - screen.bottom - 12 - (layout.spot.y + layout.spot.h);
            if (sh <= Math.max(roomAbove, roomBelow)) expect([where, boxesOverlap({ ...layout.say, w: sw, h: sh }, layout.spot)]).toEqual([where, false]);
          }
        }
      }
      expect(read("components/app/HabiTour.tsx")).toContain("maxHeight: sayMax");
    });
  }

  test("iconița e adusă în același loc ca în model", () => {
    expect(tourScrollOffset(558)).toBe(104);
    expect(tourScrollOffset(300)).toBe(40);
    expect(tourScrollOffset(850)).toBe(250);
  });

  test("Habi are mărimea din model, iar replica cel mult 352", () => {
    expect(TOUR_ROBOT.w).toBe(88);
    expect(TOUR_ROBOT.h).toBeCloseTo(108.31, 2);
    expect(tourSayWidth(320)).toBe(296);
    expect(tourSayWidth(430)).toBe(352);
  });

  test("în pauză replica nu stă peste Habi", () => {
    for (const screen of SCREENS) {
      const sw = tourSayWidth(screen.W);
      for (const { place, box } of targets(screen, 1)) {
        const step = placePhoneTour({ W: screen.W, H: screen.H, top: screen.top, bottom: screen.bottom, target: box, inBar: place !== "grid", say: { w: sw, h: 230 } });
        const pause = placePhoneBreak({ W: screen.W, H: screen.H, top: screen.top, bottom: screen.bottom, robot: step.robot, say: { w: sw, h: 200 } });
        const robot = { ...step.robot, ...pause.robot };
        expect(boxesOverlap({ ...pause.say, w: sw, h: 200 }, robot)).toBe(false);
        expect(robot.y >= screen.top && robot.y + robot.h <= screen.H - screen.bottom).toBe(true);
        expect(pause.say.y >= screen.top + 12 && pause.say.y + 200 <= screen.H - screen.bottom - 12 + 0.01).toBe(true);
      }
    }
  });
});

describe("apăsarea pe o opțiune în timpul turului", () => {
  test("duce turul la ea", () => {
    const boxes = new Map<string, TourBox>([
      ["grid:calendar", { x: 18, y: 300, w: 80, h: 90 }],
      ["bar:leads", { x: 200, y: 700, w: 60, h: 48 }],
    ]);
    expect(tourStepAt(ADMIN, boxes, { x: 40, y: 320 })).toEqual({ part: 2, step: 0 });
    expect(tourStepAt(ADMIN, boxes, { x: 220, y: 720 })).toEqual({ part: 0, step: 3 });
    expect(tourStepAt(ADMIN, boxes, { x: 150, y: 150 })).toBeNull();
  });
});

describe("accesibilitate, Înapoi și „Reducere mișcare”", () => {
  const layer = read("components/app/HabiTour.tsx");
  test("titlul și textul sunt anunțate, iar stratul ține cititorul de ecran în tur", () => {
    expect(layer).toContain("AccessibilityInfo.announceForAccessibility(said)");
    expect(layer).toContain("accessibilityViewIsModal");
    expect(layer).toContain("accessibilityLabel={tourCopy.stop}");
  });
  test("butonul Înapoi de pe Android închide turul", () => {
    expect(layer).toMatch(/BackHandler\.addEventListener\("hardwareBackPress", \(\) => \{\s*closeTour\(\);\s*return true;/);
  });
  test("cu „Reducere mișcare” nimic nu alunecă", () => {
    expect(layer).toContain("reduceMotion || first ? to : withTiming");
    expect(layer).toContain("reduceMotion ? to : withTiming");
    expect(layer).toContain("scroll.scrollTo(0, !reduceMotion)");
    // Habi desenat fără mișcare vine din regula comună (`habiMoves`).
    expect(read("components/app/Habi.tsx")).toContain("habiMoves(useReduceMotion(), still)");
  });
});

describe("„Am o întrebare”", () => {
  test("deschide conversația cu Habi, cu opțiunea ca subiect, și nu apare când asistentul e oprit", () => {
    const layer = read("components/app/HabiTour.tsx");
    expect(layer).toContain('router.push({ pathname: "/habi", params: { home: "1", tour: named(shownStep.title) } })');
    expect(layer).toContain("canAsk={overview?.assistantEnabled === true}");
    const habi = read("app/habi.tsx");
    expect(habi).toContain("run(about ? tourQuestion(about, body) : body)");
    expect(tourQuestion("Contracte", "Cum trimit la semnat?")).toBe("Sunt în turul aplicației, la opțiunea „Contracte”. Cum trimit la semnat?");
    expect(tourCopy.about("Contracte")).toContain("„Contracte”");
  });

  test("turul rămâne deschis cât ești în conversație și continuă la întoarcere", () => {
    const layer = read("components/app/HabiTour.tsx");
    // Stratul se ascunde în afara ecranului Acasă fără să închidă turul.
    expect(layer).toContain("if (!tour.open || !candidate || !home || parts.length === 0) return null;");
    expect(layer).not.toMatch(/if \(!home\) closeTour/);
  });
});
