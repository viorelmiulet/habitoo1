// @vitest-environment jsdom
// WB1 — meniul randat: rândul activ, insignele, starea restrânsă și butoanele de jos.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mock = vi.hoisted(() => ({ pathname: "/app", hash: "" }));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, hash, children, activeOptions, ...rest }: Record<string, unknown>) =>
      React.createElement("a", { href: `${String(to)}${hash ? `#${String(hash)}` : ""}`, "data-exact": String((activeOptions as { exact?: boolean } | undefined)?.exact === true), ...rest }, children as React.ReactNode),
    useRouterState: ({ select }: { select: (state: { location: { pathname: string; hash: string } }) => unknown }) => select({ location: mock }),
  };
});

import { AppSidebar, agencyNavFor, superadminNav, type NavGroup } from "./AppSidebar";
import { SectionTabs } from "./SectionTabs";
import { HbIcon } from "@/components/icons/HbIcon";
import { TooltipProvider } from "@/components/ui/tooltip";

let root: ReturnType<typeof createRoot> | null = null;

function render(node: React.ReactNode) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<TooltipProvider>{node}</TooltipProvider>));
}
const menu = (groups: NavGroup[], props: Partial<Parameters<typeof AppSidebar>[0]> = {}) => render(<AppSidebar groups={groups} onToggleCollapse={() => undefined} {...props} />);
const rows = () => [...document.querySelectorAll<HTMLAnchorElement>("a[data-nav-row]")];
const row = (href: string) => rows().find((link) => link.getAttribute("href") === href);

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  window.localStorage.clear();
  mock.pathname = "/app";
  mock.hash = "";
});

describe("WB1 — meniul randat", () => {
  it("arată grupurile din model, câte un rând cu desen pentru fiecare pagină și un singur rând activ", () => {
    mock.pathname = "/app/requests";
    menu(agencyNavFor(true));
    expect([...document.querySelectorAll("nav h3")].map((h) => h.textContent)).toEqual(["Vânzări", "Organizare", "Piață și marketing", "Cont"]);
    expect(rows()).toHaveLength(21);
    for (const link of rows()) expect(link.querySelectorAll(".hb-ic.hb-ic-s svg")).toHaveLength(1);
    const active = rows().filter((link) => link.getAttribute("aria-current") === "page");
    expect(active.map((link) => link.textContent)).toEqual(["Clienți"]);
    // Desenul rândului activ se mișcă o dată, la deschiderea paginii.
    expect(active[0]?.querySelector(".hb-ic")?.classList.contains("hb-go")).toBe(true);
    expect(row("/app")?.querySelector(".hb-ic")?.classList.contains("hb-go")).toBe(false);
    // WB4: legăturile cer potrivire exactă, ca „Acasă” să nu rămână marcat de router pe orice pagină de sub el.
    for (const link of rows()) expect(link.getAttribute("data-exact")).toBe("true");
    // Ancorele ghidurilor rămân.
    expect(row("/app/properties")?.getAttribute("data-tour")).toBe("group:Portofoliu");
    expect(row("/app/contacts")?.getAttribute("data-tour")).toBe("group:Clienți");
    expect(row("/app/contacts")?.getAttribute("data-nav-targets")).toBe("nav:/app/contacts nav:/app/contacts nav:/app/requests");
    expect(row("/app/collaboration")?.getAttribute("data-tour")).toBe("nav:/app/collaboration");
  });

  it("insignele arată numărul real; zero, lipsă sau valoare stricată înseamnă fără insignă", () => {
    menu(agencyNavFor(true), { badges: { "/app/whatsapp": 2, "/app/leads": 0, "/app/contracts": Number.NaN, "/app/calendar": 140 } });
    expect([...document.querySelectorAll(".hb-badge")].map((badge) => [badge.closest("a")?.getAttribute("href"), badge.textContent])).toEqual([
      ["/app/whatsapp", "2"], ["/app/calendar", "99+"],
    ]);
    menu(agencyNavFor(true), {});
    expect(document.querySelectorAll(".hb-badge")).toHaveLength(0);
  });

  it("restrâns: numai iconițe, fiecare cu numele ei pentru cititorul de ecran", () => {
    menu(agencyNavFor(false), { collapsed: true, badges: { "/app/leads": 4 } });
    expect(document.querySelector(".hb-menu")?.getAttribute("data-collapsed")).toBe("true");
    for (const link of rows()) {
      expect(link.textContent).toBe("");
      expect(link.getAttribute("aria-label")).toBeTruthy();
    }
    expect(row("/app/leads")?.getAttribute("aria-label")).toBe("Lead-uri, 4");
    expect(row("/app/settings")?.getAttribute("aria-label")).toBe("Profilul meu");
    expect(document.querySelectorAll(".hb-badge")).toHaveLength(0);
    // Ca în model: restrâns rămâne numai „›”, tema se schimbă din meniul contului.
    const foot = [...document.querySelectorAll(".hb-foot button")];
    expect(foot.map((button) => button.getAttribute("aria-label"))).toEqual(["Extinde meniul"]);
    expect(foot[0]?.textContent).toBe("›");
  });

  it("jos sunt „Restrânge” și „Temă”; tema aleasă se păstrează", () => {
    const toggle = vi.fn();
    menu(agencyNavFor(true), { onToggleCollapse: toggle });
    const [fold, theme] = [...document.querySelectorAll<HTMLButtonElement>(".hb-foot button")];
    expect(fold?.textContent).toBe("‹ Restrânge");
    expect(theme?.textContent?.trim()).toBe("Temă");
    act(() => fold?.click());
    expect(toggle).toHaveBeenCalledTimes(1);
    act(() => theme?.click());
    expect(window.localStorage.getItem("habitoo.theme")).toBe("dark");
    act(() => document.querySelectorAll<HTMLButtonElement>(".hb-foot button")[1]?.click());
    expect(window.localStorage.getItem("habitoo.theme")).toBe("light");
  });

  it("între 768 și 1020 px: restrâns automat, fără „Restrânge”, cu „Temă” ca iconiță", () => {
    menu(agencyNavFor(true), { narrow: true });
    expect(document.querySelector(".hb-menu")?.getAttribute("data-collapsed")).toBe("true");
    const foot = [...document.querySelectorAll(".hb-foot button")];
    expect(foot).toHaveLength(1);
    expect(foot[0]?.getAttribute("aria-label")).toContain("Schimbă tema");
    expect(foot[0]?.textContent).toBe("");
  });

  it("meniul SuperAdmin: „Cereri de înscriere” duce la secțiunea ei din Agenții și e activă numai cu ancora", () => {
    mock.pathname = "/superadmin/agencies";
    menu(superadminNav, { variant: "platform", badges: { "/superadmin/agencies#cereri-inscriere": 3 } });
    expect(row("/superadmin/agencies#cereri-inscriere")?.textContent).toBe("Cereri de înscriere3");
    expect(rows().filter((link) => link.getAttribute("aria-current")).map((link) => link.getAttribute("href"))).toEqual(["/superadmin/agencies"]);
    mock.hash = "cereri-inscriere";
    menu(superadminNav, { variant: "platform" });
    expect(rows().filter((link) => link.getAttribute("aria-current")).map((link) => link.getAttribute("href"))).toEqual(["/superadmin/agencies#cereri-inscriere"]);
    expect(document.querySelector<HTMLAnchorElement>(".hb-brand")?.getAttribute("href")).toBe("/superadmin");
  });
});

describe("WB1 — filele din capul paginii", () => {
  const clients = agencyNavFor(true).flatMap((group) => group.items).find((item) => item.to === "/app/contacts");
  it("pe Cereri apar Contacte și Cereri, cu adresele vechi și fila curentă marcată", () => {
    render(<SectionTabs pathname="/app/requests" item={clients} />);
    const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-section-tabs] a")];
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
      ["Contacte", "/app/contacts", null], ["Cereri", "/app/requests", "page"],
    ]);
  });
  it("pe fișa unui contact și pe paginile fără file nu apare nimic", () => {
    render(<SectionTabs pathname="/app/contacts/abc" item={clients} />);
    expect(document.querySelector("[data-section-tabs]")).toBeNull();
    render(<SectionTabs pathname="/app/leads" item={undefined} />);
    expect(document.querySelector("[data-section-tabs]")).toBeNull();
  });
});

describe("WB1 — iconița", () => {
  it("are desenul, cele două culori și mărimea cerută; mișcarea la apariție numai cu `go`", () => {
    render(<><HbIcon glyph="lea" /><HbIcon glyph="lea" size="m" /><HbIcon glyph="lea" size="s" go /></>);
    const [large, medium, small] = [...document.querySelectorAll<HTMLElement>(".hb-ic")];
    expect(large?.className).toBe("hb-ic");
    expect(medium?.classList.contains("hb-ic-m")).toBe(true);
    expect(small?.classList.contains("hb-ic-s")).toBe(true);
    expect(small?.classList.contains("hb-go")).toBe(true);
    expect(large?.style.getPropertyValue("--c1")).toBe("#ff9a62");
    expect(large?.style.getPropertyValue("--c2")).toBe("#d8401f");
    expect(large?.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(large?.querySelector("path.m-grow")).toBeTruthy();
    expect(large?.getAttribute("aria-hidden")).toBe("true");
  });
});
