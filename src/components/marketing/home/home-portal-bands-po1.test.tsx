// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params, className }: { children: ReactNode; to: string; params?: Record<string, string>; className?: string }) => (
    <a href={to.replace(/\$(\w+)/g, (_m, key: string) => params?.[key] ?? "")} className={className}>{children}</a>
  );
  return { ...actual, Link, useLocation: () => ({ pathname: "/" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("@/components/marketing/PublicFooter", () => ({ PublicFooter: () => null }));
vi.mock("@/components/marketing/CookieConsent", () => ({ CookieConsent: () => null }));

import { publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { HomeContent } from "@/components/marketing/home/HomeContent";
import { HomePortalBands, homePortalPlates } from "@/components/marketing/home/HomePortalBands";
import { portalsLabel, publicPortalEntries } from "@/lib/portals/integration-pages";
import type { PortalDefinition } from "@/lib/portals/registry";

const css = readFileSync("src/styles.css", "utf8");

/** Două portaluri inventate, adăugate din SuperAdmin: unul cu logo încărcat, unul fără. */
const invented = [
  { id: "po1_cu_logo", display_name: "Exemplu Imobil", logo_url: "https://exemplu.invalid/logo.png", dynamic_feed: true, status: "available", show_public: true },
  { id: "po1_fara_logo", display_name: "Portal Fără Siglă", logo_url: null, dynamic_feed: true, status: "available", show_public: true },
] as unknown as PortalDefinition[];

function parse(html: string) {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("PO1 — caruselul de portaluri de pe prima pagină", () => {
  const host = parse(renderToString(<HomePortalBands dynamic={invented} />));
  const entries = publicPortalEntries(invented);
  const live = [...host.querySelectorAll("ul.marquee__track > li")];
  const copies = [...host.querySelectorAll('.marquee__track[aria-hidden="true"]')];

  it("arată toate portalurile publice, o dată, în ordinea listei comune", () => {
    expect(entries.length).toBeGreaterThan(20);
    expect(live.map((li) => li.firstElementChild?.lastElementChild?.textContent)).toEqual(entries.map((entry) => entry.name));
    expect(entries.map((entry) => entry.id)).toEqual(expect.arrayContaining(["po1_cu_logo", "po1_fara_logo"]));
  });

  it("fiecare portal are logo-ul lui pe plăcuță, cu text alternativ, sau numele când nu are logo", () => {
    const plates = homePortalPlates(invented);
    live.forEach((li, index) => {
      const entry = plates[index]!;
      const plate = li.querySelector("[data-logo-plate]")!;
      expect(plate.className).toContain("ds-logo-plate");
      const img = plate.querySelector("img");
      if (entry.logo) {
        expect(img?.getAttribute("src"), entry.name).toBe(entry.logo);
        expect(img?.getAttribute("alt")).toBe(`Logo ${entry.name}`);
        expect(img?.getAttribute("width")).toBe("120");
        expect(img?.getAttribute("height")).toBe("36");
      } else {
        expect(img, entry.name).toBeNull();
        expect(plate.textContent).toBe(entry.name);
      }
    });
    const byId = new Map(plates.map((entry) => [entry.id, entry]));
    expect(byId.get("po1_cu_logo")?.logo).toBe("https://exemplu.invalid/logo.png");
    expect(byId.get("po1_fara_logo")?.logo).toBeUndefined();
    expect(byId.get("imobiliare_ro")?.logo).toBe(publicPortalLogoSrc("imobiliare_ro"));
    expect(plates.filter((entry) => !entry.logo).map((entry) => entry.id)).toEqual(["po1_fara_logo"]);
  });

  it("portalul cu pagină de integrare duce la ea; cel fără pagină nu are link", () => {
    live.forEach((li, index) => {
      const entry = entries[index]!;
      const link = li.querySelector("a");
      if (entry.slug) expect(link?.getAttribute("href"), entry.name).toBe(`/integrari/${entry.slug}`);
      else expect(link, entry.name).toBeNull();
    });
    expect(entries.filter((entry) => entry.slug).length).toBeGreaterThan(20);
    expect(live[entries.findIndex((entry) => entry.id === "po1_fara_logo")]?.querySelector("a")).toBeNull();
  });

  it("două benzi în sensuri opuse, fiecare cu o copie ascunsă pentru cititoare și tastatură", () => {
    const bands = [...host.querySelectorAll(".portal-bands > .marquee")];
    expect(bands.map((band) => band.className)).toEqual(["marquee", "marquee marquee--reverse"]);
    const half = Math.ceil(entries.length / 2);
    expect(bands.map((band) => band.querySelectorAll("ul.marquee__track > li").length)).toEqual([half, entries.length - half]);
    expect(copies).toHaveLength(2);
    expect(copies.reduce((n, copy) => n + copy.children.length, 0)).toBe(entries.length);
    for (const copy of copies) {
      expect(copy.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      for (const img of copy.querySelectorAll("img")) expect(img.getAttribute("alt")).toBe("");
    }
  });

  it("viteza, estomparea marginilor și oprirea la mouse și la focus sunt regulile caruselului de dinainte", () => {
    expect(css).toContain(".marquee__track { display: flex; flex-shrink: 0; min-width: 100%; align-items: center; justify-content: space-around; gap: var(--marquee-gap, 2rem); animation: marquee var(--marquee-duration, calc(var(--dur-slow) * 50)) linear infinite; }");
    expect(css).toContain(".marquee--reverse .marquee__track { animation-direction: reverse; }");
    expect(css).toContain(".marquee:hover .marquee__track, .marquee:focus-within .marquee__track { animation-play-state: paused; }");
    expect(css).toContain(".portal-bands { --marquee-gap: .75rem; }");
    expect(css).toContain(".portal-bands .marquee { padding-block: 8px 22px; mask-image: linear-gradient(90deg, transparent, black 5%, black 95%, transparent); }");
  });

  it("plăcuța este deschisă în ambele teme, iar logo-ul încape întreg pe ea", () => {
    expect(css).toMatch(/\.mk-root \.ds-logo-plate \{\s*background: #F4F6FB;/);
    expect(css).toContain(".mk-root .ds-logo-plate img { max-height: 36px; width: auto; object-fit: contain; }");
    expect(css).not.toMatch(/public-dark[^{]*\.ds-logo-plate[^{]*\{[^}]*background/);
    for (const img of host.querySelectorAll("img")) expect(img.className).toContain("max-w-full");
  });

  it("la „mișcare redusă” benzile stau pe loc, pe mai multe rânduri, fără copia repetată", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g)].map((m) => m[1] ?? "").join("\n");
    expect(reduced).toMatch(/\.marquee__track[^{]*\{ animation: none !important; \}/);
    expect(reduced).toContain('.marquee__track[aria-hidden="true"] { display: none; }');
    expect(reduced).toContain(".portal-bands .marquee { overflow: visible; mask-image: none; }");
    expect(reduced).toContain(".portal-bands .marquee__track { flex-wrap: wrap; flex-shrink: 1; min-width: 0; width: 100%; }");
  });
});

describe("PO1 — secțiunea de pe prima pagină", () => {
  const host = parse(renderToString(<HomeContent dynamic={invented} />));
  const section = host.querySelector("#portaluri")!;

  it("păstrează titlul și textul de acum, fără titlurile vechi și fără lista de nume", () => {
    expect(section.querySelector(".sp-sh h2")?.textContent).toBe(`O fișă, ${portalsLabel(publicPortalEntries(invented).length)}`);
    expect(section.querySelector(".sp-sh p")?.textContent).toBe("Alegi unde apare anunțul. Când proprietatea se vinde, se retrage automat de pe portalurile care permit asta.");
    expect(section.querySelectorAll("h2")).toHaveLength(1);
    expect(section.textContent).not.toContain("CRM-ul imobiliar cu cele mai multe integrări");
    expect(section.textContent).not.toContain("Vezi toate integrările");
    expect(section.querySelector(".sp-po")).toBeNull();
    expect(section.querySelector(".font-mono")).toBeNull();
  });

  it("caruselul stă în secțiune o singură dată și primește portalurile dinamice", () => {
    expect(host.querySelectorAll(".portal-bands")).toHaveLength(1);
    expect(section.querySelectorAll("ul.marquee__track > li")).toHaveLength(publicPortalEntries(invented).length);
    expect(section.textContent).toContain("Portal Fără Siglă");
  });
});
