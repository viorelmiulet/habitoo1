import { describe, expect, test } from "bun:test";

import { GRID_GROUPS, GRID_LEAD } from "./home-grid";
import { HOME_ICON_OF, HOME_ICONS, type HomeIconArt, homeIcon, ICON_GRADIENT, ICON_TILE } from "./home-icons";
import { ICON_MOTIONS } from "./icon-motion";

const items = [GRID_LEAD, ...GRID_GROUPS.flatMap((group) => group.items)];
const drawing = (art: HomeIconArt) => JSON.stringify(art.layers.map((layer) => layer.shapes));

describe("iconițele de pe Acasă", () => {
  test("cele 17 funcții au fiecare desenul din model, în corespondența aprobată", () => {
    expect(items).toHaveLength(17);
    expect(Object.fromEntries(items.map((item) => [item.key, HOME_ICON_OF[item.key]]))).toEqual({
      habi: "habi", developments: "ans", clips: "clip", calendar: "cal", contracts: "con", collaboration: "col", "owner-listings": "own", acp: "acp", studio: "stu",
      "floor-planner": "pln", commissions: "com", reports: "rap", goals: "obi", "agency-settings": "age", team: "usr", tickets: "tic", "notification-settings": "bel",
    });
    for (const item of items) expect(homeIcon(item.key)?.layers.length).toBeGreaterThan(0);
    expect(homeIcon("nu-exista")).toBeNull();
  });

  test("două funcții nu au același desen și nici aceeași pereche de culori", () => {
    const arts = items.map((item) => homeIcon(item.key) as HomeIconArt);
    expect(new Set(arts.map(drawing)).size).toBe(17);
    expect(new Set(arts.map((art) => `${art.c1} ${art.c2}`)).size).toBe(17);
    expect(new Set(arts.map((art) => art.c1)).size).toBe(17);
    expect(new Set(arts.map((art) => art.c2)).size).toBe(17);
    for (const art of arts) {
      expect(art.c1).toMatch(/^#[0-9a-f]{6}$/);
      expect(art.c2).toMatch(/^#[0-9a-f]{6}$/);
      expect(art.c1).not.toBe(art.c2);
    }
  });

  test("culorile și traseele sunt cele din model", () => {
    expect([HOME_ICONS.habi.c1, HOME_ICONS.habi.c2]).toEqual(["#a78bfa", "#6d3fe0"]);
    expect([HOME_ICONS.ans.c1, HOME_ICONS.ans.c2]).toEqual(["#5ea9ff", "#1f66d6"]);
    expect([HOME_ICONS.con.c1, HOME_ICONS.con.c2]).toEqual(["#4fd1a5", "#0d8a62"]);
    expect([HOME_ICONS.bel.c1, HOME_ICONS.bel.c2]).toEqual(["#f3e45c", "#a99400"]);
    expect(HOME_ICONS.col.layers.map((layer) => [layer.motion, layer.shapes[0]?.d])).toEqual([
      ["r", "M3 6h11V2.500L21.500 8 14 13.500V10H3z"],
      ["l", "M21 14H10v-3.500L2.500 16l7.500 5.500V18h11z"],
    ]);
    expect(HOME_ICONS.rap.layers.map((layer) => [layer.motion, layer.shapes[0]?.paint, layer.shapes[0]?.x])).toEqual([["grow", "b", 2.5], ["grow", "a", 9.5], ["grow", "b", 16.5]]);
  });

  test("fiecare parte care se mișcă are o mișcare din model și punctul în jurul căruia se mișcă", () => {
    for (const art of Object.values(HOME_ICONS) as HomeIconArt[]) {
      for (const layer of art.layers) {
        expect(layer.shapes.length).toBeGreaterThan(0);
        if (layer.motion === null) continue;
        expect(Object.keys(ICON_MOTIONS)).toContain(layer.motion);
        expect(layer.origin.every((n) => n >= 0 && n <= ICON_TILE.grid)).toBe(true);
        if (layer.motion === "draw") expect(layer.dash).toBeGreaterThan(0);
      }
    }
    // Barele raportului cresc de jos, clopoțelul se leagănă de sus, clacheta se ridică din colțul din stânga jos.
    expect(HOME_ICONS.rap.layers[0]).toMatchObject({ motion: "grow", origin: [5, 21.5] });
    expect(HOME_ICONS.bel.layers[0]).toMatchObject({ motion: "ring", origin: [12, 2] });
    expect(HOME_ICONS.clip.layers[0]).toMatchObject({ motion: "clap", origin: [2.5, 9] });
  });

  test("pătratul: 60 pe 60, colț 20, desen de 35, gradient la 155°", () => {
    expect(ICON_TILE).toEqual({ size: 60, radius: 20, art: 35, grid: 24 });
    const { start, end } = ICON_GRADIENT;
    const angle = (Math.atan2(end.x - start.x, -(end.y - start.y)) * 180) / Math.PI;
    expect(angle).toBeCloseTo(155, 6);
    // Linia trece prin mijlocul pătratului și are lungimea din CSS.
    expect((start.x + end.x) / 2).toBeCloseTo(0.5, 9);
    expect((start.y + end.y) / 2).toBeCloseTo(0.5, 9);
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(Math.sin((155 * Math.PI) / 180) + Math.abs(Math.cos((155 * Math.PI) / 180)), 9);
  });
});
