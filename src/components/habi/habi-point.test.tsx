// @vitest-environment jsdom
// TR1 — brațul care arată, desenat pentru toate cele șase modele: stânga, sus-stânga, sus-dreapta (și în jos, lângă bara de jos).
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Habi, type HabiPoint } from "./Habi";
import { HABI_MODEL_KEYS, type HabiLook } from "@/lib/habi/habi-look";

/** `AR` din modelul aprobat: partea, traseul brațului, vârful, degetul și mișcarea. */
const model = (() => {
  const doc = readFileSync("docs/model-tur.md", "utf8");
  const start = doc.indexOf("{", doc.indexOf("const AR="));
  const end = doc.indexOf("};", start);
  return new Function(`return (${doc.slice(start, end + 1)})`)() as Record<HabiPoint, [string, string, number, number, number, number, number, number]>;
})();

function draw(look: HabiLook, point?: HabiPoint): Element {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<Habi look={look} point={point} />);
  return host.firstElementChild as Element;
}

describe("Habi arată cu mâna", () => {
  const cases = HABI_MODEL_KEYS.flatMap((m) => (["l", "ul", "ur", "d"] as const).map((point) => [m, point] as const));
  it.each(cases)("modelul %s, brațul %s: desenul din model", (m, point) => {
    const [side, d, x, y, fx, fy, px, py] = model[point];
    const svg = draw({ m, c: "tur", f: "l" }, point);
    const arm = svg.querySelector(".pk");
    expect(arm?.getAttribute("data-point")).toBe(point);
    expect(svg.querySelectorAll(".pk").length).toBe(1);
    const [limb, finger] = Array.from(arm?.querySelectorAll("path") ?? []);
    expect(limb?.getAttribute("d")).toBe(d);
    expect(limb?.getAttribute("stroke-width")).toBe("10");
    expect(finger?.getAttribute("d")).toBe(`M${x} ${y}l${fx} ${fy}`);
    expect(finger?.getAttribute("stroke-width")).toBe("7");
    const tip = arm?.querySelector("circle");
    expect([tip?.getAttribute("cx"), tip?.getAttribute("cy"), tip?.getAttribute("r")]).toEqual([String(x), String(y), "7.5"]);
    expect(arm?.getAttribute("style")).toContain(`--px:${px}px`);
    expect(arm?.getAttribute("style")).toContain(`--py:${py}px`);
    // Brațul care arată îl înlocuiește pe cel de pe aceeași parte; celălalt rămâne.
    expect(svg.querySelectorAll(".arm").length).toBe(side === "R" ? 0 : 1);
    expect(svg.querySelectorAll('path[d="M39 109q-13 3-15 17"]').length).toBe(side === "L" ? 0 : 1);
    // Ochii se uită spre ce arată.
    const gaze = svg.querySelector(".eyes > g")?.getAttribute("transform");
    expect(gaze).toBe(`translate(${point === "l" ? -5 : 0} ${point[0] === "u" ? -5 : point === "d" ? 4 : 0})`);
    expect(svg.getAttribute("class")).toContain("pt");
    expect(svg.getAttribute("data-model")).toBe(m);
  });

  it.each(HABI_MODEL_KEYS)("modelul %s fără braț care arată rămâne desenul de până acum", (m) => {
    const svg = draw({ m, c: "aur", f: "d" });
    expect(svg.querySelector(".pk")).toBeNull();
    expect(svg.querySelectorAll(".arm").length).toBe(1);
    expect(svg.querySelector(".eyes > g")).toBeNull();
    expect(svg.getAttribute("class")).not.toContain("pt");
  });
});
