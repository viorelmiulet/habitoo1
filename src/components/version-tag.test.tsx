// @vitest-environment jsdom
// V20 — eticheta „2.0” de lângă siglă: pe site (antet și meniul mobil) și în meniul CRM-ului.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, hash, children, activeOptions: _exact, activeProps: _active, ...rest }: Record<string, unknown>) =>
      React.createElement("a", { href: `${String(to)}${hash ? `#${String(hash)}` : ""}`, ...rest }, children as ReactNode),
    useRouterState: ({ select }: { select: (state: { location: { pathname: string; hash: string } }) => unknown }) =>
      select({ location: { pathname: "/app", hash: "" } }),
  };
});
vi.mock("@/components/marketing/CrmLink", () => ({
  CrmLink: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/marketing/PublicThemeSwitch", () => ({ PublicThemeSwitch: () => null }));

import { AppSidebar, agencyNavFor, superadminNav } from "@/components/app/AppSidebar";
import { HomeHeader } from "@/components/marketing/HomeHeader";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HABITOO_VERSION, HABITOO_VERSION_LABEL } from "@/lib/release";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
let root: ReturnType<typeof createRoot> | undefined;

function render(node: ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<TooltipProvider>{node}</TooltipProvider>));
  return host;
}
const tags = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLElement>('[data-testid="version-tag"]')];

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

describe("V20 — eticheta de versiune", () => {
  it("numărul stă într-o singură constantă pe web", () => {
    expect(HABITOO_VERSION).toBe("2.0");
    expect(HABITOO_VERSION_LABEL).toBe("Habitoo CRM, versiunea 2.0");
    for (const path of ["src/components/VersionTag.tsx", "src/components/marketing/PublicHeader.tsx", "src/components/app/AppSidebar.tsx"]) {
      expect(read(path), path).not.toContain("2.0");
    }
  });

  it.each([["PublicHeader", PublicHeader], ["HomeHeader", HomeHeader]] as const)("%s: „2.0” lângă siglă, în aceeași legătură, și în meniul mobil", (_name, Header) => {
    const host = render(<Header />);
    const logo = host.querySelector<HTMLAnchorElement>("a.sp-logo");
    expect(logo?.getAttribute("aria-label")).toBe("Habitoo CRM, versiunea 2.0 — pagina principală");
    expect(tags(logo ?? undefined).map((tag) => tag.textContent)).toEqual(["2.0"]);
    // Cititorul de ecran aude numele legăturii, nu și eticheta separat.
    expect(tags()[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(tags()[0]?.className).toBe("hb-ver");
    // Sigla rămâne la mărimea ei, înaintea etichetei.
    expect(logo?.querySelector("img")?.getAttribute("height")).toBe("40");
    expect(logo?.lastElementChild).toBe(tags()[0]);
    // Antetul nu mai are altă etichetă lângă siglă.
    expect(host.querySelector("header")?.textContent).not.toContain("asistentul AI");

    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Deschide meniul"]')?.click());
    const sheet = document.querySelector(".public-mobile-menu");
    const sheetLogo = sheet?.querySelector<HTMLAnchorElement>('a[href="/"]');
    expect(sheetLogo?.getAttribute("aria-label")).toBe("Habitoo CRM, versiunea 2.0 — pagina principală");
    expect(tags(sheetLogo ?? undefined).map((tag) => tag.textContent)).toEqual(["2.0"]);
  });

  it.each([
    ["agenție", agencyNavFor(true), "agency", "/app"],
    ["administrator de platformă", superadminNav, "platform", "/superadmin"],
  ] as const)("CRM, %s: „2.0” lângă „habitoo” în meniul deschis, nimic când e restrâns", (_name, groups, variant, home) => {
    const host = render(<AppSidebar groups={[...groups]} variant={variant} onToggleCollapse={() => undefined} />);
    const brand = host.querySelector<HTMLAnchorElement>("a.hb-brand");
    expect(brand?.getAttribute("href")).toBe(home);
    expect(brand?.getAttribute("aria-label")).toBe("Habitoo CRM, versiunea 2.0 — acasă");
    expect(brand?.textContent).toBe("habitoo2.0");
    expect(tags(brand ?? undefined)).toHaveLength(1);
    expect(tags()[0]?.previousElementSibling?.textContent).toBe("habitoo");
    act(() => root?.unmount());
    root = undefined;
    document.body.innerHTML = "";

    for (const props of [{ collapsed: true }, { narrow: true }]) {
      const mini = render(<AppSidebar groups={[...groups]} variant={variant} onToggleCollapse={() => undefined} {...props} />);
      expect(tags(mini)).toHaveLength(0);
      expect(mini.querySelector("a.hb-brand")?.textContent).toBe("");
      // Versiunea rămâne în numele legăturii și când eticheta nu se vede.
      expect(mini.querySelector("a.hb-brand")?.getAttribute("aria-label")).toBe("Habitoo CRM, versiunea 2.0 — acasă");
      act(() => root?.unmount());
      root = undefined;
      document.body.innerHTML = "";
    }
  });

  it("meniul CRM deschis pe telefon folosește același meniu, deci aceeași etichetă", () => {
    const host = render(<AppSidebar groups={agencyNavFor(true)} onNavigate={() => undefined} />);
    expect(tags(host).map((tag) => tag.textContent)).toEqual(["2.0"]);
  });

  it("aspectul e cel cerut, același pe site și în CRM, în ambele teme", () => {
    const css = read("src/styles.css");
    const rule = /\.hb-ver \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const part of [
      "background: #D6A85A",
      "color: #0E1E2B",
      "font-family: var(--font-sans)",
      "font-size: 14px",
      "font-weight: 600",
      "border-radius: 9px",
      "padding: 2px 8px",
      "margin-left: 11px",
      "align-self: center",
      "flex: none",
      "white-space: nowrap",
    ]) expect(rule, part).toContain(part);
    // În meniul CRM distanța de 11 px vine din rândul siglei, nu se adună cu a etichetei.
    expect(css).toMatch(/\.hb-brand \{[^}]*gap: 11px/);
    expect(css).toContain(".hb-brand .hb-ver { margin-left: 0; }");
    // Nicio regulă de temă nu îi schimbă culorile.
    expect(css.match(/\.hb-ver\b/g)).toHaveLength(2);
  });
});
