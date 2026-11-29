/**
 * @vitest-environment jsdom
 *
 * Terenuri: „Tip teren”, „Front stradal (m)” și „Amenajare stradă” sunt
 * vizibile doar la teren, iar erorile apar lângă câmp.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PropertyDetailsFields } from "@/components/app/PropertyDetailsFields";
import { LAND_REQUIRED_MESSAGES, landRequiredErrors } from "@/lib/property-land-required";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
async function mount(value: Record<string, unknown>, showErrors = false) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<PropertyDetailsFields idPrefix="t" value={value} onChange={() => {}} errors={showErrors ? landRequiredErrors(value) : undefined} />);
  });
  return container;
}
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

const labelOf = (c: HTMLElement, id: string) => c.querySelector(`label[for="${id}"]`)?.textContent ?? null;

describe("câmpurile de teren în formular", () => {
  it("la teren apar cele trei câmpuri, marcate obligatorii", async () => {
    const c = await mount({ property_type: "land" });
    expect(labelOf(c, "t-destination")).toContain("Tip teren");
    expect(labelOf(c, "t-street_frontage")).toContain("Front stradal (m)");
    expect(labelOf(c, "t-street_surface")).toContain("Amenajare stradă");
    expect(c.querySelector("#t-street_frontage")).not.toBeNull();
    expect(c.querySelectorAll('[role="alert"]')).toHaveLength(0);
  });

  it("la apartament rămâne „Destinație”, fără front stradal și amenajare", async () => {
    const c = await mount({ property_type: "apartment" });
    expect(labelOf(c, "t-destination")).toContain("Destinație");
    expect(c.querySelector("#t-street_frontage")).toBeNull();
    expect(c.querySelector("#t-street_surface")).toBeNull();
  });

  it("după o salvare respinsă, mesajele apar lângă fiecare câmp", async () => {
    const c = await mount({ property_type: "land", street_arrangement: [] }, true);
    expect(c.querySelector("#t-destination-error")?.textContent).toBe(LAND_REQUIRED_MESSAGES.destination);
    expect(c.querySelector("#t-street_frontage-error")?.textContent).toBe(LAND_REQUIRED_MESSAGES.street_frontage);
    expect(c.querySelector("#t-street_surface-error")?.textContent).toBe(LAND_REQUIRED_MESSAGES.street_arrangement);
    expect(c.querySelector("#t-street_frontage")?.getAttribute("aria-invalid")).toBe("true");
  });

  it("terenul completat nu arată erori", async () => {
    const c = await mount({ property_type: "land", destination: "Agricol", street_frontage: 15, street_arrangement: ["Betonate"] }, true);
    expect(c.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect((c.querySelector("#t-street_frontage") as HTMLInputElement).value).toBe("15");
  });
});
