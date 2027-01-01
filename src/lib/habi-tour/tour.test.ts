import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agencyNav, agencyNavFor, agentNav } from "@/components/app/AppSidebar";
import { filterAiNavigation } from "@/components/app/sidebar-navigation";
import { emptyAiFeatureMap } from "@/lib/ai/features/keys";
import {
  TOUR_CHAPTERS,
  TOUR_ID,
  TOUR_NAMES,
  TOUR_PROFILE_TEXT,
  TOUR_ROW_ID,
  TOUR_TEXTS,
  boxesOverlap,
  buildTour,
  isTourRequest,
  menuEntriesWithoutTour,
  optionsLabel,
  placeTour,
  placeTourBreak,
  tourCopy,
  tourOffer,
  tourPartProgressId,
  tourPartsDone,
  tourQuestion,
  tourStepCount,
  type TourBox,
} from "./tour";

/** Un obiect literal din codul modelului salvat în `docs/model-tur.md`. */
function fromModel(name: string): unknown {
  const doc = readFileSync(resolve(process.cwd(), "docs/model-tur.md"), "utf8");
  const start = doc.indexOf("{", doc.indexOf(`const ${name}=`));
  let depth = 0;
  let end = start;
  for (; end < doc.length; end += 1) {
    if (doc[end] === "{") depth += 1;
    if (doc[end] === "}" && --depth === 0) break;
  }
  return new Function(`return (${doc.slice(start, end + 1)})`)();
}

const allOn = Object.fromEntries(Object.keys(emptyAiFeatureMap()).map((key) => [key, true])) as ReturnType<typeof emptyAiFeatureMap>;
const adminMenu = filterAiNavigation(agencyNavFor(true), allOn);
const agentMenu = filterAiNavigation(agencyNavFor(false), allOn);

describe("textele turului sunt cele din modelul aprobat", () => {
  it("titlurile și replicile opțiunilor de pe web sunt cuvânt cu cuvânt cele din model", () => {
    const names = fromModel("N") as Record<string, string>;
    const texts = fromModel("T") as Record<string, string>;
    for (const key of Object.keys(TOUR_NAMES) as (keyof typeof TOUR_NAMES)[]) {
      expect(TOUR_NAMES[key], key).toBe(names[key]);
      expect(TOUR_TEXTS[key], key).toBe(texts[key]);
    }
  });

  it("părțile și ordinea sunt `CH.web` din model, fără „Habi”, care nu mai are rând în meniu (HM1)", () => {
    const model = (fromModel("CH") as { web: [string, string, string[]][] }).web;
    expect(model[0]?.[2]).toContain("habi");
    const web = model.map(([title, icon, keys]) => [title, icon, keys.filter((key) => key !== "habi")]);
    expect(TOUR_CHAPTERS.flatMap((chapter) => chapter.keys as readonly string[])).not.toContain("habi");
    expect(TOUR_CHAPTERS.map((chapter) => [chapter.title, chapter.icon, [...chapter.keys]])).toEqual(web);
  });

  it("rândurile din meniu poartă în tur numele lor din meniu", () => {
    for (const item of agencyNav.flatMap((group) => group.items)) expect(TOUR_NAMES[item.icon as keyof typeof TOUR_NAMES]).toBe(item.label);
  });
});

describe("lista se face din meniul real al utilizatorului", () => {
  it("administratorul vede cele cinci părți, cu 24 de opțiuni", () => {
    const parts = buildTour({ menu: adminMenu });
    expect(parts.map((part) => [part.title, part.steps.length])).toEqual([["Pornire", 6], ["Vânzări", 6], ["Organizare", 2], ["Piață și marketing", 5], ["Cont", 6]]);
    expect(tourStepCount(parts)).toBe(24);
    expect(tourCopy.intro(24)).toBe("Îți arăt pe rând cele 24 de opțiuni. Te oprești când vrei, iar eu țin minte unde am rămas.");
    expect(parts[0]?.steps.map((step) => step.key)).toEqual(["hom", "wha", "q", "add", "bell"]);
    expect(parts[4]?.steps.at(-1)).toMatchObject({ key: "set", title: "Setări agenție", text: "Datele agenției, logo-ul, portalurile și abonamentul." });
  });

  it("agentul nu vede „Agenți”, iar „Setări agenție” devine „Profilul meu”, cu textul lui", () => {
    const parts = buildTour({ menu: agentMenu });
    const keys = parts.flatMap((part) => part.steps.map((step) => step.key));
    expect(keys).not.toContain("usr");
    expect(tourStepCount(parts)).toBe(23);
    const cont = parts.find((part) => part.id === "cont");
    expect(cont?.steps.length).toBe(5);
    expect(cont?.steps.at(-1)).toMatchObject({ key: "set", title: "Profilul meu", text: "Datele tale, notificările și asistentul Habi." });
    expect(TOUR_PROFILE_TEXT).toBe("Datele tale, notificările și asistentul Habi.");
    expect(optionsLabel(cont?.steps.length ?? 0)).toBe("5 opțiuni");
  });

  it("o funcție oprită pentru agenție nu apare, iar numerele urmează lista rămasă", () => {
    const off = filterAiNavigation(agencyNavFor(true), emptyAiFeatureMap());
    const shown = new Set(off.flatMap((group) => group.items).map((item) => item.icon));
    const hidden = adminMenu.flatMap((group) => group.items).filter((item) => !shown.has(item.icon));
    // Datele inventate ale testului trebuie să ascundă măcar o intrare, altfel testul nu dovedește nimic.
    expect(hidden.length).toBeGreaterThan(0);
    const parts = buildTour({ menu: off });
    const keys = parts.flatMap((part) => part.steps.map((step) => step.key));
    for (const item of hidden) expect(keys).not.toContain(item.icon);
    expect(keys).not.toContain("habi");
    expect(tourStepCount(parts)).toBe(24 - hidden.length);
    expect(parts[0]?.steps.length).toBe(5);
  });

  it("o parte rămasă fără opțiuni dispare, iar iconița unei părți e a unei opțiuni pe care utilizatorul o are", () => {
    const menu = [{ items: [{ label: "Lead-uri", to: "/app/leads", icon: "lea" }] }];
    const parts = buildTour({ menu, top: [] });
    expect(parts.map((part) => part.id)).toEqual(["vanzari"]);
    expect(parts[0]?.icon).toBe("lea");
    expect(tourCopy.intro(1)).toBe("Îți arăt o opțiune. Te oprești când vrei, iar eu țin minte unde am rămas.");
  });

  it("o intrare nouă în meniu fără text de tur este semnalată", () => {
    // Meniurile reale: dacă apare o intrare fără text sau fără loc într-o parte, testul pică aici.
    expect(menuEntriesWithoutTour(agencyNav)).toEqual([]);
    expect(menuEntriesWithoutTour(agentNav)).toEqual([]);
    const withNew = [...agencyNav, { title: "Nou", items: [{ label: "Facturi", to: "/app/facturi", icon: "fac" }] }];
    expect(menuEntriesWithoutTour(withNew)).toEqual(["Facturi"]);
    // Și la rulare: intrarea necunoscută nu strică turul, doar lipsește din el.
    expect(tourStepCount(buildTour({ menu: withNew }))).toBe(24);
  });
});

describe("acordul numeralelor", () => {
  it.each([
    [1, "o opțiune"], [2, "2 opțiuni"], [6, "6 opțiuni"], [19, "19 opțiuni"], [20, "20 de opțiuni"], [24, "24 de opțiuni"], [25, "25 de opțiuni"],
    [100, "100 de opțiuni"], [101, "101 opțiuni"], [119, "119 opțiuni"], [120, "120 de opțiuni"],
  ])("%i → %s", (n, text) => expect(optionsLabel(n)).toBe(text));

  it("pauza și progresul folosesc aceleași forme", () => {
    expect(tourCopy.partNext("Vânzări", 6)).toBe("Mergem la „Vânzări”? Sunt 6 opțiuni.");
    expect(tourCopy.partNext("Organizare", 1)).toBe("Mergem la „Organizare”? Este o opțiune.");
    expect(tourCopy.partNext("Tot", 22)).toBe("Mergem la „Tot”? Sunt 22 de opțiuni.");
    expect(tourCopy.partDone("Pornire")).toBe("Pornire: gata");
    expect(tourCopy.partCount(1, 5)).toBe("1 din 5 părți");
    expect(tourCopy.stepCount(2, 6)).toBe("2 din 6");
  });
});

describe("când pornește turul", () => {
  const base = { pathname: "/app", eligible: true, hasSteps: true };
  const row = (guide_id: string, status = "seen") => ({ guide_id, status });

  it("utilizator nou: pornește singur, pe Acasă", () => {
    expect(tourOffer({ ...base, state: { autoStart: true, progress: [] } })).toBe("auto");
    expect(tourOffer({ ...base, pathname: "/app/", state: { autoStart: true, progress: [] } })).toBe("auto");
  });
  it("utilizator vechi, care a văzut turul vechi și alte ghiduri: pornește o dată, fiind versiunea 2.0", () => {
    expect(tourOffer({ ...base, state: { autoStart: true, progress: [row("first-steps", "completed"), row("properties-list", "skipped")] } })).toBe("auto");
  });
  it("după ce a pornit o dată sau după „Mai târziu” nu mai pornește singur", () => {
    expect(tourOffer({ ...base, state: { autoStart: true, progress: [row(TOUR_ID)] } })).toBe("none");
    expect(tourOffer({ ...base, state: { autoStart: true, progress: [row(TOUR_ID, "skipped")] } })).toBe("none");
    expect(tourOffer({ ...base, state: { autoStart: true, progress: [row(TOUR_ID, "completed")] } })).toBe("none");
  });
  it("cine a oprit ghidurile automate vede numai rândul, până îl închide sau pornește turul", () => {
    expect(tourOffer({ ...base, state: { autoStart: false, progress: [row("first-steps")] } })).toBe("row");
    expect(tourOffer({ ...base, state: { autoStart: false, progress: [row(TOUR_ROW_ID, "skipped")] } })).toBe("none");
    expect(tourOffer({ ...base, state: { autoStart: false, progress: [row(TOUR_ID, "skipped")] } })).toBe("none");
  });
  it("niciodată pe altă pagină, înainte de răspunsul serverului sau în contul altcuiva", () => {
    expect(tourOffer({ ...base, pathname: "/app/properties", state: { autoStart: true, progress: [] } })).toBe("none");
    expect(tourOffer({ ...base, state: null })).toBe("none");
    expect(tourOffer({ ...base, eligible: false, state: { autoStart: true, progress: [] } })).toBe("none");
    expect(tourOffer({ ...base, hasSteps: false, state: { autoStart: true, progress: [] } })).toBe("none");
  });
  it("progresul se ține pe părți", () => {
    const done = tourPartsDone([row(tourPartProgressId("pornire"), "completed"), row(tourPartProgressId("vanzari"), "skipped"), row("first-steps", "completed")]);
    expect([...done]).toEqual(["pornire"]);
  });
});

describe("„fă-mi un tur” scris lui Habi", () => {
  it.each(["fă-mi un tur", "Fa-mi un tur!", "fa mi un tur te rog", "Habi, fă-mi turul aplicației", "arată-mi turul", "vreau un tur", "Reia turul cu Habi"])("%s pornește turul", (text) => {
    expect(isTourRequest(text)).toBe(true);
  });
  it.each(["", "fă-mi un tur virtual pentru apartamentul din Florești", "programează un tur de vizionare mâine", "ce este un tur?", "tur", "fă-mi o descriere"])("„%s” rămâne întrebare pentru Habi", (text) => {
    expect(isTourRequest(text)).toBe(false);
  });
  it("întrebarea din tur pleacă împreună cu opțiunea la care e turul", () => {
    expect(tourQuestion("Proprietăți", "  Cum arhivez un anunț? ")).toBe("Sunt în turul aplicației, la opțiunea „Proprietăți”. Cum arhivez un anunț?");
  });
});

describe("replica și robotul nu acoperă opțiunea și nu ies din ecran", () => {
  const SCREENS = [[1440, 900], [1280, 800], [900, 700], [390, 844], [360, 640]] as const;
  const fits = (box: TourBox, W: number, H: number) => box.x >= 0 && box.y >= 0 && box.x + box.w <= W && box.y + box.h <= H;

  /** Unde stă fiecare opțiune pe ecran, la o lățime dată: meniu lat, restrâns sau mobil, apoi bara de sus. */
  function targets(W: number, H: number, keys: string[]): { key: string; box: TourBox; inMenu: boolean }[] {
    const out: { key: string; box: TourBox; inMenu: boolean }[] = [];
    const mobile = W < 768;
    const mini = W >= 768 && W <= 1020;
    const rows = keys.filter((key) => !["q", "add", "bell"].includes(key));
    rows.forEach((key, index) => {
      // Meniul se derulează singur: primele rânduri stau sus, celelalte la mijlocul ecranului, ultimele jos pe ecranele late.
      const natural = 74 + index * 46;
      const y = mobile ? Math.min(natural, H / 2 - 23) : Math.min(natural, index > rows.length - 4 ? H - 110 - (rows.length - 1 - index) * 46 : Math.max(H / 2 - 23, 74));
      out.push({ key, inMenu: true, box: mini ? { x: 12, y, w: 52, h: 46 } : mobile ? { x: 10, y, w: Math.min(W * 0.85, 300) - 20, h: 46 } : { x: 10, y, w: 243, h: 46 } });
    });
    if (mobile) {
      out.push({ key: "q", inMenu: false, box: { x: W - 166, y: 10, w: 46, h: 46 } });
      out.push({ key: "add", inMenu: false, box: { x: W / 2 - 26, y: H - 64, w: 52, h: 52 } });
      out.push({ key: "bell", inMenu: false, box: { x: W - 112, y: 10, w: 46, h: 46 } });
    } else {
      const left = mini ? 76 : 264;
      out.push({ key: "q", inMenu: false, box: { x: left + 26, y: 14, w: Math.min(415, W - left - 330), h: 46 } });
      out.push({ key: "add", inMenu: false, box: { x: W - 245, y: 14, w: 103, h: 46 } });
      out.push({ key: "bell", inMenu: false, box: { x: W - 128, y: 14, w: 46, h: 46 } });
    }
    return out;
  }

  const keys = buildTour({ menu: adminMenu }).flatMap((part) => part.steps.map((step) => step.key as string));

  it.each(SCREENS)("la %i × %i, pentru fiecare opțiune", (W, H) => {
    const say = { w: Math.min(352, W - 24), h: W < 760 ? 250 : 275 };
    const list = targets(W, H, keys);
    expect(list.length).toBe(24);
    for (const { key, box, inMenu } of list) {
      const layout = placeTour({ W, H, target: box, inMenu, say });
      const sayBox = { ...layout.say, ...say };
      const where = `${key} la ${W}`;
      expect(fits(sayBox, W, H), `replica în ecran: ${where}`).toBe(true);
      expect(fits(layout.robot, W, H), `robotul în ecran: ${where}`).toBe(true);
      expect(boxesOverlap(sayBox, box), `replica peste opțiune: ${where}`).toBe(false);
      expect(boxesOverlap(layout.robot, box), `robotul peste opțiune: ${where}`).toBe(false);
      // Zona evidențiată cuprinde opțiunea, cu marginea din model.
      expect(layout.spot.y).toBe(box.y - 5);
      expect(layout.spot.h).toBe(box.h + 10);
    }
  });

  it("robotul arată spre stânga lângă meniu, în sus sub bara de sus și în jos numai lângă bara de jos de pe telefon", () => {
    const say = { w: 352, h: 275 };
    expect(placeTour({ W: 1440, H: 900, target: { x: 10, y: 300, w: 243, h: 46 }, inMenu: true, say }).robot.p).toBe("l");
    expect(placeTour({ W: 1440, H: 900, target: { x: 1195, y: 14, w: 103, h: 46 }, inMenu: false, say }).robot.p).toBe("ur");
    expect(placeTour({ W: 900, H: 700, target: { x: 102, y: 14, w: 420, h: 46 }, inMenu: false, say }).robot.p).toBe("ul");
    expect(placeTour({ W: 390, H: 844, target: { x: 10, y: 399, w: 280, h: 46 }, inMenu: true, say: { w: 366, h: 250 } }).robot.p).toBe("ul");
    expect(placeTour({ W: 390, H: 844, target: { x: 10, y: 790, w: 280, h: 46 }, inMenu: true, say: { w: 366, h: 250 } }).robot.p).toBe("d");
  });

  it("mărimile din model: robotul de 122 px, sub 760 px de 88 px", () => {
    expect(placeTour({ W: 1280, H: 800, target: { x: 10, y: 300, w: 243, h: 46 }, inMenu: true, say: { w: 352, h: 260 } }).robot.w).toBe(122);
    expect(placeTour({ W: 390, H: 844, target: { x: 10, y: 300, w: 280, h: 46 }, inMenu: true, say: { w: 366, h: 260 } }).robot.w).toBe(88);
  });

  it.each(SCREENS)("pauza dintre părți rămâne în ecran la %i × %i, cu replica lângă robot", (W, H) => {
    const say = { w: Math.min(352, W - 24), h: 190 };
    for (const y of [6, H / 2 - 60, H - 160]) {
      for (const x of [6, W / 2 - 60, W - 130]) {
        const robot = { x, y, w: W < 760 ? 88 : 122, h: W < 760 ? 108.3 : 150.2 };
        const result = placeTourBreak({ W, H, robot, say });
        const sayBox = { ...result.say, ...say };
        const robotBox = { ...robot, ...result.robot };
        expect(fits(sayBox, W, H), `replica: ${W} ${x} ${y}`).toBe(true);
        expect(fits(robotBox, W, H), `robotul: ${W} ${x} ${y}`).toBe(true);
        expect(boxesOverlap(sayBox, robotBox), `replica peste robot: ${W} ${x} ${y}`).toBe(false);
      }
    }
  });
});
