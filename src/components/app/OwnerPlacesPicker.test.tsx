// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerPlacesPicker } from "./OwnerPlacesPicker";
import { buildOwnerPlaceTree, parseOwnerPlaces } from "@/lib/owner-places";

const tree = buildOwnerPlaceTree([
  ["bucuresti", "", "", "București", null, null, 1],
  ["bucuresti", "sector 3", "", "București", null, null, 1],
  ["bucuresti", "sector 3", "titan", "București", null, "Titan", 2],
  ["bucuresti", "sector 6", "", "București", null, null, 2],
  ["cluj", "cluj napoca", "marasti", "Cluj", "Cluj-Napoca", "Mărăști", 1],
]);

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
let host: HTMLElement | null = null;

async function mount(value: string, onApply = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<OwnerPlacesPicker tree={tree} value={value} onApply={onApply} />));
  return onApply;
}
const byLabel = (label: string) => document.body.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const need = (label: string) => {
  const el = byLabel(label);
  if (!el) throw new Error(`Lipsește: ${label}`);
  return el;
};
const click = (label: string) => act(async () => need(label).click());
const button = (text: string) => {
  const el = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!el) throw new Error(`Lipsește butonul: ${text}`);
  return el;
};

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

describe("OwnerPlacesPicker", () => {
  it("desfășoară nivelurile, arată numerele și aplică alegeri de pe niveluri diferite", async () => {
    const onApply = await mount("");
    await click("Localități și zone");
    expect(byLabel("Sector 3")).toBeNull();
    await click("Desfășoară București");
    await click("Desfășoară Sector 3");
    expect(need("Sector 6").closest("div")?.textContent).toContain("2");
    await click("Titan");
    await click("Sector 6");
    await click("Cluj");
    await act(async () => button("Aplică (3)").click());
    expect(parseOwnerPlaces(onApply.mock.calls[0]?.[0])).toEqual([
      { kind: "neighborhood", county: "bucuresti", city: "bucuresti", zone: "sector 3", neighborhood: "titan" },
      { kind: "zone", county: "bucuresti", city: "bucuresti", zone: "sector 6" },
      { kind: "county", county: "cluj", city: "", zone: "" },
    ]);
  });

  it("un nivel bifat îl include pe cel de sub el", async () => {
    await mount("");
    await click("Localități și zone");
    await click("București");
    await click("Desfășoară București");
    const sector = need("Sector 3");
    expect(sector.getAttribute("aria-checked")).toBe("true");
    expect(sector.hasAttribute("disabled")).toBe(true);
  });

  it("un link vechi cu zona titan apare convertit, cu calea completă", async () => {
    await mount('[{"kind":"zone","county":"","city":"","zone":"titan"}]');
    expect(need("Localități și zone selectate").textContent).toContain("Titan — Sector 3 — București");
  });
});
