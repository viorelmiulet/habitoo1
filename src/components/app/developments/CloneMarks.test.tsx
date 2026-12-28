// @vitest-environment jsdom
// AN1: „Copiat în N ansambluri” pe un singur rând extensibil. Date fictive.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, params, children, ...rest }: { to: string; params: { id: string }; children: React.ReactNode }) => <a href={to.replace("$id", params.id)} {...rest}>{children}</a> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { CloneMarks, copiedInLabel, type CopiedIn } from "./CloneMarks";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copies = (count: number): CopiedIn[] => Array.from({ length: count }, (_unused, index) => ({
  copyId: `copie-${index + 1}`, developmentId: `ansamblu-${index + 1}`, developmentName: `Ansamblul Fictiv ${index + 1} cu un nume lung de probă`,
}));

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const opened = { property: vi.fn(), selected: vi.fn() };
async function render(count: number, copyOf: { id: string; reference: string | null } | null = null) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  // Ca în listă: rândul din jur deschide proprietatea sau bifează la apăsare.
  await act(async () => root!.render(
    <div data-row onClick={opened.property} onKeyDown={opened.selected}><CloneMarks copyOf={copyOf} copiedIn={copies(count)} /></div>,
  ));
}
const button = () => host!.querySelector<HTMLButtonElement>("button");
const links = () => [...host!.querySelectorAll<HTMLAnchorElement>("ul a")];
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null; host?.remove(); host = null;
  opened.property.mockReset(); opened.selected.mockReset();
});

describe("AN1 — ansamblurile în care e copiat anunțul", () => {
  it("textul respectă acordul: unu, 2–19 fără „de”, de la 20 cu „de”", () => {
    expect(copiedInLabel(1)).toBe("Copiat într-un ansamblu");
    expect(copiedInLabel(2)).toBe("Copiat în 2 ansambluri");
    expect(copiedInLabel(10)).toBe("Copiat în 10 ansambluri");
    expect(copiedInLabel(19)).toBe("Copiat în 19 ansambluri");
    expect(copiedInLabel(20)).toBe("Copiat în 20 de ansambluri");
    expect(copiedInLabel(101)).toBe("Copiat în 101 ansambluri");
    expect(copiedInLabel(120)).toBe("Copiat în 120 de ansambluri");
  });

  it("fără copii nu apare nimic", async () => {
    await render(0);
    expect(host!.querySelector('[data-testid="clone-marks"]')).toBeNull();
    expect(button()).toBeNull();
  });

  it.each([
    [1, "Copiat într-un ansamblu"], [2, "Copiat în 2 ansambluri"], [10, "Copiat în 10 ansambluri"], [20, "Copiat în 20 de ansambluri"],
  ])("%i copii: un singur buton cu textul corect, lista ascunsă implicit", async (count, text) => {
    await render(count);
    expect(host!.querySelectorAll("button")).toHaveLength(1);
    expect(button()!.textContent).toBe(text);
    expect(button()!.getAttribute("aria-expanded")).toBe("false");
    expect(button()!.type).toBe("button");
    expect(host!.querySelector("ul")).toBeNull();
    expect(host!.querySelectorAll("a")).toHaveLength(0);
    expect(host!.textContent).not.toContain("Ansamblul Fictiv");
    // Zona de atingere: 44 px pe telefon.
    expect(button()!.className).toContain("min-h-11");
  });

  it("se extinde și se restrânge; fiecare ansamblu duce la copia lui; proprietatea nu se deschide", async () => {
    await render(10);
    await act(async () => button()!.click());
    expect(button()!.getAttribute("aria-expanded")).toBe("true");
    expect(host!.querySelector("ul")!.id).toBe(button()!.getAttribute("aria-controls"));
    expect(links()).toHaveLength(10);
    expect(links().map((link) => link.getAttribute("href"))).toEqual(copies(10).map((copy) => `/app/properties/${copy.copyId}`));
    expect(links().map((link) => link.textContent)).toEqual(copies(10).map((copy) => copy.developmentName));
    expect(links()[0]!.className).toContain("min-h-11");
    await act(async () => button()!.click());
    expect(button()!.getAttribute("aria-expanded")).toBe("false");
    expect(host!.querySelector("ul")).toBeNull();
    expect(opened.property).not.toHaveBeenCalled();
  });

  it("apăsarea nu ajunge la rând, nu este anulată ca legătură și merge de la tastatură", async () => {
    await render(2);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => { button()!.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
    expect(opened.property).not.toHaveBeenCalled();
    await act(async () => { button()!.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); });
    expect(opened.selected).not.toHaveBeenCalled();
    expect(button()!.tabIndex).toBe(0);
    // Un clic pe un ansamblu din listă nu bifează și nu deschide rândul din jur.
    await act(async () => { links()[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    expect(opened.property).not.toHaveBeenCalled();
  });

  it("peste 8 ansambluri lista derulează în interior; până la 8 nu are limită", async () => {
    await render(8);
    await act(async () => button()!.click());
    expect(host!.querySelector("ul")!.className).not.toContain("overflow-y-auto");
    await act(async () => root!.unmount());
    host!.remove();
    await render(9);
    await act(async () => button()!.click());
    expect(host!.querySelector("ul")!.className).toContain("overflow-y-auto");
    expect(host!.querySelector("ul")!.className).toContain("max-h-[352px]");
  });

  it("„Copie a {referință}” rămâne neschimbat", async () => {
    await render(0, { id: "original-1", reference: "HB-TEST-1" });
    expect(host!.textContent).toBe("Copie a HB-TEST-1");
    expect(host!.querySelector("a")!.getAttribute("href")).toBe("/app/properties/original-1");
    expect(button()).toBeNull();
  });
});
