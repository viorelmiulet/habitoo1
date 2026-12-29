import { describe, expect, test } from "bun:test";

import { cubicBezier, ENTER, enterDelay, ICON_MOTION_END, ICON_MOTIONS, type IconMotion, iconPose, mayMove, PRESS_MS, PRESS_SCALE, ROW_RISE, rowDelay } from "./icon-motion";

const REST = { tx: 0, ty: 0, rotate: 0, scaleX: 1, scaleY: 1, hidden: 0 };
const kinds = Object.keys(ICON_MOTIONS) as IconMotion[];

describe("mișcarea din model", () => {
  test("duratele sunt cele din model", () => {
    expect(Object.fromEntries(kinds.map((kind) => [kind, ICON_MOTIONS[kind].duration]))).toEqual({ pop: 550, ring: 600, spin: 600, up: 550, l: 550, r: 550, grow: 600, clap: 500, draw: 700 });
    expect(ICON_MOTION_END).toBe(Math.max(...kinds.map((kind) => ICON_MOTIONS[kind].duration)));
    expect([PRESS_SCALE, PRESS_MS]).toEqual([0.86, 180]);
    expect(ENTER).toMatchObject({ duration: 500, step: 38, rise: 16, scale: 0.6, curve: [0.2, 1.5, 0.4, 1] });
    expect(ROW_RISE).toMatchObject({ duration: 450, step: 60, wait: 120, rise: 22 });
  });

  test("fiecare mișcare se termină în repaus și rămâne acolo", () => {
    for (const kind of kinds) {
      expect(iconPose(kind, ICON_MOTIONS[kind].duration)).toEqual(REST);
      expect(iconPose(kind, ICON_MOTION_END)).toEqual(REST);
      expect(iconPose(kind, 99_999)).toEqual(REST);
    }
  });

  test("vârfurile sunt cele din cadrele modelului", () => {
    expect(iconPose("pop", 550 * 0.4)).toMatchObject({ scaleX: 1.35, scaleY: 1.35, rotate: 12 });
    expect(iconPose("ring", 150).rotate).toBeCloseTo(17, 9);
    expect(iconPose("ring", 300).rotate).toBeCloseTo(-14, 9);
    expect(iconPose("ring", 450).rotate).toBeCloseTo(8, 9);
    expect(iconPose("up", 220).ty).toBeCloseTo(-4, 9);
    expect(iconPose("l", 247.5).tx).toBeCloseTo(-3.5, 9);
    expect(iconPose("r", 247.5).tx).toBeCloseTo(3.5, 9);
    expect(iconPose("clap", 200).rotate).toBeCloseTo(-24, 9);
    expect(iconPose("grow", 0)).toMatchObject({ scaleX: 1, scaleY: 0.15 });
    expect(iconPose("grow", 420).scaleY).toBeCloseTo(1.12, 9);
    expect(iconPose("draw", 0).hidden).toBe(1);
    expect(iconPose("spin", 0).rotate).toBe(0);
    expect(iconPose("spin", 599.999).rotate).toBeGreaterThan(359);
    // La jumătatea drumului: `ease` a trecut de jumătate, iar rotirea cu `ease-out` și mai mult.
    expect(iconPose("draw", 350).hidden).toBeLessThan(0.3);
    expect(iconPose("spin", 300).rotate).toBeGreaterThan(180);
  });

  test("curba CSS: capetele, `ease` la jumătate și depășirea de la intrare", () => {
    expect(cubicBezier(0.25, 0.1, 0.25, 1, 0)).toBe(0);
    expect(cubicBezier(0.25, 0.1, 0.25, 1, 1)).toBe(1);
    expect(cubicBezier(0.25, 0.1, 0.25, 1, 0.5)).toBeCloseTo(0.8024, 3);
    expect(cubicBezier(0, 0, 1, 1, 0.37)).toBeCloseTo(0.37, 4);
    expect(Math.max(...[0.3, 0.4, 0.5, 0.6].map((x) => cubicBezier(0.2, 1.5, 0.4, 1, x)))).toBeGreaterThan(1);
  });

  test("iconițele intră pe rând, la 38 ms una de alta; rândurile la 60 ms, după 120 ms", () => {
    expect([0, 1, 2, 16].map(enterDelay)).toEqual([0, 38, 76, 608]);
    expect([0, 1, 4].map(rowDelay)).toEqual([120, 180, 360]);
    // Rândurile de mai jos vin odată cu ultimul dintre primele, nu tot mai târziu.
    expect(rowDelay(40)).toBe(rowDelay(ROW_RISE.rows - 1));
  });

  test("cu „Reducere mișcare” nu se mișcă nimic; altfel numai prima dată", () => {
    expect(mayMove(true)).toBe(false);
    expect(mayMove(true, true)).toBe(false);
    expect(mayMove(true, false)).toBe(false);
    expect(mayMove(false)).toBe(true);
    expect(mayMove(false, true)).toBe(true);
    expect(mayMove(false, false)).toBe(false);
  });
});
