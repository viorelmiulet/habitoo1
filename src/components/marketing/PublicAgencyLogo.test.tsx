// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import lightLogo from "@/assets/habitoo-logo.webp.asset.json";
import { PublicAgencyLogo } from "./PublicAgencyLogo";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("logo public de agenție", () => {
  it("arată sigla Habitoo când agenția nu are logo, cu numele agenției ca text alternativ", () => {
    const html = renderToStaticMarkup(<PublicAgencyLogo name="Agenția Exemplu" logoUrl={null} />);
    const host = document.createElement("div");
    host.innerHTML = html;
    const images = Array.from(host.querySelectorAll("img"));
    // SP6: o singură imagine, aceeași în ambele teme: fără variantă închisă și fără fundal pus în jurul ei.
    expect(images.map((image) => image.getAttribute("src"))).toEqual([lightLogo.url]);
    expect(images.every((image) => image.alt === "Agenția Exemplu")).toBe(true);
    expect(html).not.toMatch(/mk-logo-(light|dark)|bg-card|logo-dark/);
    expect(renderToStaticMarkup(<PublicAgencyLogo name="Agenția Exemplu" logoUrl={null} className="size-full object-contain" />)).toContain('class="size-full object-contain"');
  });

  it("înlocuiește automat rezerva cu logo-ul aceleiași agenții când acesta este setat", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    try {
      act(() => root.render(<PublicAgencyLogo name="Agenția Exemplu" logoUrl={null} />));
      expect(host.querySelector("img")?.getAttribute("src")).toBe(lightLogo.url);
      act(() => root.render(<PublicAgencyLogo name="Agenția Exemplu" logoUrl="/logo-agentie.webp" />));
      expect(host.querySelectorAll("img")).toHaveLength(1);
      expect(host.querySelector("img")?.getAttribute("src")).toBe("/logo-agentie.webp");
      expect(host.querySelector("img")?.alt).toBe("Agenția Exemplu");
    } finally {
      act(() => root.unmount());
    }
  });

  it("fiecare agenție are o imagine în HTML-ul de server, fără modificarea datelor ei", () => {
    const agencies = [{ name: "Fără logo", logoUrl: null }, { name: "Cu logo", logoUrl: "/real.webp" }, { name: "Logo gol", logoUrl: "" }];
    const original = structuredClone(agencies);
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<ul>{agencies.map((agency) => <li key={agency.name}><PublicAgencyLogo {...agency} /></li>)}</ul>);
    expect(host.querySelectorAll("li")).toHaveLength(3);
    for (const item of host.querySelectorAll("li")) expect(item.querySelector("img")?.getAttribute("src")).toBeTruthy();
    expect(agencies).toEqual(original);
  });
});