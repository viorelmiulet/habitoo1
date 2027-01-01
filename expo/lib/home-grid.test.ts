import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { HOME_ICON_OF } from "./home-icons";
import * as grid from "./home-grid";
import { GRID_GAP, GRID_GROUPS, GRID_WORD_WIDTH, gridCellWidth, gridColumns, gridItemShown, homeGrid } from "./home-grid";

const labels = (rights: Parameters<typeof homeGrid>[0]) => homeGrid(rights).map((group) => [group.title, group.items.map((item) => item.label)]);
const AI_ON = { studioEnabled: true, floorPlannerEnabled: true };
const AI_OFF = { studioEnabled: false, floorPlannerEnabled: false };

describe("grila de pe Acasă", () => {
  test("HM2: Habi nu mai este în grilă, nici ca prim rând, nici într-un grup; prima secțiune urcă sub cifre", () => {
    expect("GRID_LEAD" in grid).toBe(false);
    const all = GRID_GROUPS.flatMap((g) => g.items);
    expect(all.some((item) => item.key === "habi" || item.pathname === "/habi" || /habi/i.test(`${item.label} ${item.name}`))).toBe(false);
    expect(homeGrid({ isAdmin: true, ai: AI_ON })[0]?.title).toBe("Proprietăți");
    const home = readFileSync(new URL("../app/(tabs)/index.tsx", import.meta.url), "utf8");
    expect(home).not.toContain("GRID_LEAD");
    // Fără rând gol: numai secțiunile de după prima au spațiu deasupra titlului.
    expect(home).toContain('i > 0 && "mt-[18px]"');
    expect(readFileSync(new URL("../components/app/HomeParts.tsx", import.meta.url), "utf8")).not.toContain("HabiTile");
  });

  test("grupurile și ordinea, pentru administrator cu AI pornit", () => {
    expect(labels({ isAdmin: true, ai: AI_ON })).toEqual([
      ["Proprietăți", ["Ansambluri", "Clipurile mele"]],
      ["Organizare", ["Calendar", "Contracte"]],
      ["Piață și marketing", ["Colaborare", "Anunțuri particulari", "ACP", "Studio AI", "Floor Planner"]],
      ["Cont", ["Comisioane", "Rapoarte", "Obiective", "Setări agenție", "Agenți", "Tichetele mele", "Setări notificări"]],
    ]);
  });

  test("agentul nu vede „Agenți” și „Setări agenție”", () => {
    expect(labels({ isAdmin: false, ai: AI_ON })[3]).toEqual(["Cont", ["Comisioane", "Rapoarte", "Obiective", "Tichetele mele", "Setări notificări"]]);
    expect(labels({ isAdmin: null, ai: AI_ON })[3]).toEqual(labels({ isAdmin: false, ai: AI_ON })[3]);
    expect(labels({ isAdmin: undefined, ai: null })[3]).toEqual(labels({ isAdmin: false, ai: AI_ON })[3]);
    // Restul grupurilor sunt aceleași pentru agent și administrator.
    expect(labels({ isAdmin: false, ai: AI_ON }).slice(0, 3)).toEqual(labels({ isAdmin: true, ai: AI_ON }).slice(0, 3));
  });

  test("Studio AI și Floor Planner dispar doar când sunt oprite", () => {
    expect(labels({ isAdmin: true, ai: AI_OFF })[2]).toEqual(["Piață și marketing", ["Colaborare", "Anunțuri particulari", "ACP"]]);
    expect(labels({ isAdmin: false, ai: { studioEnabled: false, floorPlannerEnabled: true } })[2]?.[1]).toEqual(["Colaborare", "Anunțuri particulari", "ACP", "Floor Planner"]);
    expect(labels({ isAdmin: false, ai: { studioEnabled: true, floorPlannerEnabled: false } })[2]?.[1]).toEqual(["Colaborare", "Anunțuri particulari", "ACP", "Studio AI"]);
    // Până răspunde CRM-ul, și cu un server mai vechi care nu trimite câmpurile, pictogramele rămân.
    expect(labels({ isAdmin: false, ai: null })[2]).toEqual(labels({ isAdmin: false, ai: AI_ON })[2]);
    expect(labels({ isAdmin: false, ai: {} })[2]).toEqual(labels({ isAdmin: false, ai: AI_ON })[2]);
    expect(gridItemShown("clips", { isAdmin: false, ai: AI_OFF })).toBe(true);
  });

  test("WhatsApp, „Mai mult”, Notificările și Contul nu sunt în grilă; „Setări notificări” rămâne la Cont", () => {
    const all = GRID_GROUPS.flatMap((g) => g.items);
    const paths: string[] = all.map((item) => item.pathname);
    for (const gone of ["/whatsapp", "/more", "/notifications", "/account"]) expect(paths).not.toContain(gone);
    expect(all.some((item) => /whatsapp/i.test(`${item.key} ${item.label} ${item.name}`))).toBe(false);
    expect(GRID_GROUPS[3]?.items.at(-1)).toMatchObject({ key: "notification-settings", label: "Setări notificări", pathname: "/notification-settings" });
    expect(new Set(all.map((item) => item.key)).size).toBe(all.length);
    // Fiecare funcție are desenul ei: două pictograme nu arată la fel (lib/home-icons.test.ts le compară pe toate).
    expect(new Set(all.map((item) => HOME_ICON_OF[item.key])).size).toBe(all.length);
  });

  test("numele scurt are cel mult două cuvinte, deci cel mult două rânduri", () => {
    for (const item of GRID_GROUPS.flatMap((g) => g.items)) {
      const words = item.label.split(" ");
      expect(words.length).toBeLessThanOrEqual(2);
      for (const word of words) expect(word.length).toBeLessThanOrEqual(11);
      expect(item.name.length).toBeGreaterThanOrEqual(item.label.length);
    }
  });
});

describe("câte pictograme stau pe un rând", () => {
  const inner = (screen: number) => screen - 40;

  test("patru pe rând la 360, 390 și 430 px, cu textul nemărit", () => {
    for (const screen of [360, 390, 430]) expect(gridColumns(inner(screen), 1)).toBe(4);
    expect(gridColumns(inner(390), undefined)).toBe(4);
    expect(gridColumns(inner(390), Number.NaN)).toBe(4);
  });

  test("la text mărit trece la 3, apoi la 2, apoi la una", () => {
    expect([1, 1.15, 1.3, 1.5, 1.8, 2, 3.1].map((scale) => gridColumns(inner(390), scale))).toEqual([4, 4, 3, 3, 2, 2, 1]);
    expect([1, 1.15, 1.3, 1.5, 2].map((scale) => gridColumns(inner(360), scale))).toEqual([4, 3, 3, 2, 2]);
  });

  test("oricare ar fi mărimea, cel mai lung cuvânt încape sub pictogramă", () => {
    for (const screen of [320, 360, 390, 430, 680]) {
      for (const scale of [0.85, 1, 1.15, 1.3, 1.5, 1.8, 2, 2.5, 3.1]) {
        const columns = gridColumns(inner(screen), scale);
        expect(columns).toBeGreaterThanOrEqual(1);
        expect(columns).toBeLessThanOrEqual(4);
        const cell = gridCellWidth(inner(screen), columns);
        if (columns > 1) expect(cell).toBeGreaterThanOrEqual(GRID_WORD_WIDTH * scale);
        // Rândul plin nu depășește lățimea ecranului.
        expect(cell * columns + GRID_GAP * (columns - 1)).toBeLessThanOrEqual(inner(screen));
      }
    }
  });
});
