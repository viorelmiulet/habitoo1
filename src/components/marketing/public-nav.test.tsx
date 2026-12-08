// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, activeProps: _active, ...props }: { to: string; children: ReactNode; activeProps?: unknown }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock("./CrmLink", () => ({
  CrmLink: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("./PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));
vi.mock("./use-header-pill", () => ({ useHeaderPill: () => false }));

import { HomeHeader } from "./HomeHeader";
import { PublicHeader } from "./PublicHeader";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

describe.each([["HomeHeader", HomeHeader], ["PublicHeader", PublicHeader]] as const)("%s navigation", (_name, Header) => {
  it.each(["Navigare principală", "Navigare mobilă"])("links to partner agencies immediately before Contact in %s", (label) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(<Header />));
    if (label === "Navigare mobilă") {
      const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Deschide meniul"]');
      expect(trigger).not.toBeNull();
      act(() => trigger?.click());
    }
    const nav = document.querySelector(`nav[aria-label="${label}"]`);
    expect(nav).not.toBeNull();
    const links = Array.from(nav?.querySelectorAll("a") ?? []);
    const index = links.findIndex((link) => link.textContent === "Agenții partenere");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(links[index]?.getAttribute("href")).toBe("/agentii");
    expect(links[index + 1]?.textContent).toBe("Contact");
    expect(links[index + 1]?.getAttribute("href")).toBe("/contact");
  });
});