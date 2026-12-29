// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: { children: ReactNode; to: string; params?: { id: string } }) => <a href={to.replace("$id", params?.id ?? "")} {...rest}>{children}</a>,
}));
vi.mock("@/components/app/properties/PortalLogoLinks", () => ({
  PortalLogoLinks: ({ cells }: { cells: { portalId: string }[] }) => <span data-portals>{cells.map((c) => c.portalId).join(",")}</span>,
}));
vi.mock("@/components/app/developments/DevelopmentBadge", () => ({ DevelopmentBadge: ({ name }: { name?: string | null }) => <span data-development>{name}</span> }));
vi.mock("@/components/app/properties/ClonePropertyMenuItem", () => ({ ClonePropertyMenuItem: ({ onRequest }: { onRequest: () => void }) => <div role="menuitem" onClick={onRequest}>Clonează anunțul</div> }));

import type { PropertyPortalCell } from "@/lib/portals.functions";
import { PropertyCard, type PropertyCardRow } from "./PropertyCard";
import { PropertyRowActions } from "./properties/PropertyRowActions";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Date inventate.
const base: PropertyCardRow & { organization_id: string; publish_status: string; deleted_at: null } = {
  id: "p1", title: "Apartament de probă, Zona Test", reference: "HB-0001", status: "active", property_type: "apartment",
  transaction_kind: "sale", price: 81_000, currency: "EUR", surface: 54, floor: 3, building_floors: 8, development_id: null,
  organization_id: "o1", publish_status: "published", deleted_at: null,
};
const cell = (portalId: string, selected: boolean) => ({ portalId, selected }) as unknown as PropertyPortalCell;
const calls = { favorite: vi.fn(), select: vi.fn(), offer: vi.fn(), collaborator: vi.fn(), clone: vi.fn(), unarchive: vi.fn(), del: vi.fn() };

let cleanup: (() => void) | null = null;
afterEach(() => { cleanup?.(); cleanup = null; vi.clearAllMocks(); });

function render(row: Partial<typeof base> = {}, extra: Partial<Parameters<typeof PropertyCard>[0]> = {}) {
  const property = { ...base, ...row };
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(
    <PropertyCard
      property={property}
      cover={{ src: "https://exemplu.test/poza.jpg", alt: null }}
      favorite={false}
      onToggleFavorite={calls.favorite}
      selected={false}
      onSelectedChange={calls.select}
      portalCells={[cell("portal-a", true), cell("portal-b", false)]}
      agentName="Agent De Probă"
      promotions={[{ label: "Portal A · Top" }]}
      cloneMarks={<button type="button">Copiat în 2 ansambluri</button>}
      menu={
        <PropertyRowActions
          property={property as never}
          canManage
          canDelete
          onSendOffer={calls.offer}
          onCollaboratorOffer={calls.collaborator}
          onClone={calls.clone}
          onUnarchive={calls.unarchive}
          onDelete={calls.del}
        />
      }
      {...extra}
    />,
  ));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  return host;
}

async function openMenu(host: HTMLElement) {
  const trigger = host.querySelector<HTMLElement>("button[aria-label^='Acțiuni pentru']");
  if (!trigger) throw new Error("Meniul de acțiuni lipsește de pe card.");
  await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  return [...document.querySelectorAll<HTMLElement>("[role='menuitem']")];
}

describe("cardul de proprietate (WB3)", () => {
  it("arată poza, titlul, suprafața cu etajul, prețul și eticheta stării", () => {
    const host = render();
    expect(host.querySelector("img")?.getAttribute("src")).toBe("https://exemplu.test/poza.jpg");
    const title = host.querySelector<HTMLAnchorElement>("a.hb-p-t");
    expect(title?.textContent).toBe("Apartament de probă, Zona Test");
    expect(title?.getAttribute("href")).toBe("/app/properties/p1");
    expect(host.querySelector(".hb-p-body > small")?.textContent).toBe("54 mp, etaj 3 din 8");
    expect(host.querySelector(".hb-p-r strong")?.textContent).toBe("81.000 €");
    expect(host.querySelector(".hb-p-r .hb-tag")?.textContent).toBe("Activ");
  });

  it("fără poză pune un fond simplu cu iconița funcției, nu un desen", () => {
    const host = render({}, { cover: { src: null, alt: null } });
    expect(host.querySelector("img")).toBeNull();
    const empty = host.querySelector("[data-no-photo]");
    expect(empty?.querySelector("[data-glyph='pro']")).not.toBeNull();
    expect(empty?.querySelectorAll("svg")).toHaveLength(1);
  });

  it("fără preț și fără etaj nu inventează nimic", () => {
    const host = render({ price: null, floor: null, building_floors: null });
    expect(host.querySelector(".hb-p-r strong")?.textContent).toBe("Fără preț");
    expect(host.querySelector(".hb-p-body > small")?.textContent).toBe("54 mp");
    cleanup?.();
    const bare = render({ price: null, floor: null, surface: null });
    expect(bare.querySelector(".hb-p-body > small")?.textContent).toBe("Apartament");
    expect(bare.textContent).not.toContain("etaj");
    expect(bare.textContent).not.toContain("null");
  });

  it("un anunț activ de închiriat spune «De închiriat», iar ciorna «Ciornă»", () => {
    expect(render({ transaction_kind: "rent", price: 450 }).querySelector(".hb-p-r")?.textContent).toBe("450 € / lunăDe închiriat");
    cleanup?.();
    expect(render({ status: "draft" }).querySelector(".hb-p-r .hb-tag")?.textContent).toBe("Ciornă");
  });

  it("păstrează la îndemână codul, agentul, portalurile bifate, promovarea și „Copiat în N ansambluri”", () => {
    const host = render({ development_id: "d1" }, { developmentName: "Ansamblu de probă" });
    const extra = host.querySelector(".hb-p-x");
    expect(extra?.textContent).toContain("HB-0001");
    expect(extra?.textContent).toContain("Agent De Probă");
    expect(extra?.querySelector("[data-portals]")?.textContent).toBe("portal-a");
    expect(extra?.textContent).toContain("Portal A · Top");
    expect(extra?.textContent).toContain("Copiat în 2 ansambluri");
    expect(extra?.querySelector("[data-development]")?.textContent).toBe("Ansamblu de probă");
  });

  it("selecția multiplă și favoritele lucrează ca pe cardul vechi", () => {
    const host = render();
    const box = host.querySelector<HTMLElement>("[role='checkbox']");
    expect(box?.getAttribute("aria-label")).toBe("Selectează HB-0001");
    act(() => box?.click());
    expect(calls.select).toHaveBeenCalledWith(true);
    act(() => host.querySelector<HTMLElement>("button[aria-label='Adaugă la favorite']")?.click());
    expect(calls.favorite).toHaveBeenCalledTimes(1);
  });

  it("meniul cardului are fiecare acțiune din rândul vechi al listei", async () => {
    const items = await openMenu(render({ status: "archived" }));
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      "Deschide", "Trimite oferta", "Trimite unui colaborator", "Editează", "Clonează anunțul", "Publicare pe portaluri", "Dezarhivează", "Șterge",
    ]);
    const pick = async (label: string) => {
      const item = (await openMenu(document.body)).find((i) => i.textContent?.trim() === label);
      await act(async () => { item?.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    };
    await act(async () => { items.find((i) => i.textContent?.trim() === "Șterge")?.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(calls.del).toHaveBeenCalledTimes(1);
    await pick("Dezarhivează");
    expect(calls.unarchive).toHaveBeenCalledTimes(1);
    await pick("Clonează anunțul");
    expect(calls.clone).toHaveBeenCalledTimes(1);
  });

  it("fără drept, cardul nu oferă clonarea și ștergerea; anunțul nearhivat nu are „Dezarhivează”", async () => {
    const property = { ...base };
    const labels = (await openMenu(render({}, {
      menu: <PropertyRowActions property={property as never} canManage={false} canDelete={false} onSendOffer={calls.offer} onCollaboratorOffer={calls.collaborator} onClone={calls.clone} onUnarchive={calls.unarchive} onDelete={calls.del} />,
    }))).map((i) => i.textContent?.trim());
    expect(labels).not.toContain("Clonează anunțul");
    expect(labels).not.toContain("Șterge");
    expect(labels).not.toContain("Dezarhivează");
    expect(labels).toContain("Deschide");
  });

  it("doar primele carduri vin pe rând; cu „reducere mișcare” nu se mișcă nimic", () => {
    expect(render({}, { index: 3 }).querySelector<HTMLElement>(".hb-p")?.style.getPropertyValue("--i")).toBe("3");
    cleanup?.();
    const late = render({}, { index: 40 }).querySelector<HTMLElement>(".hb-p");
    expect(late?.classList.contains("hb-still")).toBe(true);
    expect(late?.style.getPropertyValue("--i")).toBe("");
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/\.hb-still \{ animation: none; \}/);
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g)].map((m) => m[1] ?? "").join("\n");
    expect(reduced).toContain(".hb-p, .hb-ld, .hb-chips button, .hb-hd-x * { animation: none !important; transition: none !important; }");
    expect(reduced).toContain(".hb-p:hover, .hb-ld:hover { transform: none; }");
  });
});
