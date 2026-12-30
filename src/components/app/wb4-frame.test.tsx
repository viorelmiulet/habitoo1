// @vitest-environment jsdom
// WB4 — ultimele diferențe față de model: filele sub titlu, Ghid și Suport în meniul contului, butoane și tabele la fel în ambele teme.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tour = vi.hoisted(() => ({ available: true, hasCurrent: true, start: vi.fn(), autoStart: true as boolean | null, setAutoStart: vi.fn() }));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, activeOptions, ...rest }: Record<string, unknown>) =>
      React.createElement("a", { href: String(to), "data-exact": String((activeOptions as { exact?: boolean } | undefined)?.exact === true), ...rest }, children as React.ReactNode),
  };
});
vi.mock("@/components/app/OnboardingTour", () => ({ useOnboardingTour: () => tour }));
vi.mock("@/components/app/SupportWidget", () => ({
  SupportWidget: ({ open }: { open?: boolean }) => (open ? <div data-testid="support-dialog">Trimite un tichet către suport</div> : null),
}));
vi.mock("@/components/app/UserAvatar", () => ({ UserAvatar: ({ name }: { name: string }) => <span>{name.slice(0, 1)}</span> }));

import { AccountMenu } from "./AccountMenu";
import { agencyNavFor } from "./AppSidebar";
import { PageHeader } from "./PageHeader";
import { PageGlyphProvider, PageTabsProvider } from "./page-glyph";
import type { CurrentUser } from "@/hooks/use-session";

let root: ReturnType<typeof createRoot> | null = null;
function render(node: React.ReactNode) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
}
afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  tour.available = true;
  vi.clearAllMocks();
});

const item = (to: string) => agencyNavFor(true).flatMap((group) => group.items).find((entry) => entry.to === to);
const header = (pathname: string, menu: string, props: Partial<Parameters<typeof PageHeader>[0]> = {}) =>
  render(
    <PageTabsProvider value={{ pathname, item: item(menu) }}>
      <PageGlyphProvider value="cli">
        <PageHeader title="Pagină de probă" description="Linie scurtă" {...props} />
      </PageGlyphProvider>
    </PageTabsProvider>,
  );

describe("WB4 — filele stau sub iconiță și titlu", () => {
  it("pe Cereri: întâi antetul, apoi Contacte și Cereri, în același bloc", () => {
    header("/app/requests", "/app/contacts");
    const block = document.querySelector(".hb-hdw");
    const head = block?.querySelector(".hb-hd");
    const tabs = block?.querySelector("[data-section-tabs]");
    expect(head?.querySelector("h1")?.textContent).toBe("Pagină de probă");
    expect(tabs).not.toBeNull();
    // Filele vin după antet în document, nu înaintea lui.
    expect(Boolean(head && tabs && head.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const links = [...(tabs?.querySelectorAll("a") ?? [])];
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
      ["Contacte", "/app/contacts", null],
      ["Cereri", "/app/requests", "page"],
    ]);
    // Fila curentă o hotărăște meniul: legăturile cer potrivire exactă, ca „Analize salvate” să nu fie marcată și pe „Analiză nouă”.
    for (const link of links) expect(link.getAttribute("data-exact")).toBe("true");
  });

  it("o pagină-filă cu „Înapoi” își păstrează filele", () => {
    header("/app/acp/new", "/app/acp", { backTo: "/app/acp" });
    expect([...document.querySelectorAll("[data-section-tabs] a")].map((link) => [link.textContent, link.getAttribute("aria-current")])).toEqual([
      ["Analiză nouă", "page"],
      ["Analize salvate", null],
    ]);
  });

  it("pe fișe și pe paginile fără file nu apare nimic, iar titlul rămâne unul singur", () => {
    header("/app/contacts/abc", "/app/contacts", { backTo: "/app/contacts" });
    expect(document.querySelector("[data-section-tabs]")).toBeNull();
    header("/app/leads", "/app/leads");
    expect(document.querySelector("[data-section-tabs]")).toBeNull();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });
});

const user = (over: Partial<CurrentUser> = {}): CurrentUser =>
  ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "ana@agentia-exemplu.test",
    profile: { full_name: "Ana Exemplu", avatar_url: null },
    organization: { id: "00000000-0000-4000-8000-000000000002", name: "Agenția Exemplu", plan: "pro", is_demo: false },
    roles: ["agency_admin"],
    role: "agency_admin",
    isSuperadmin: false,
    isAdmin: true,
    orgBlocked: null,
    registration: null,
    impersonation: null,
    ...over,
  }) as unknown as CurrentUser;

async function openAccount(variant: "agency" | "platform", who = user(), isDemo = false) {
  render(<AccountMenu user={who} roleLabel="Administrator agenție" organizationName="Agenția Exemplu" variant={variant} isDemo={isDemo} />);
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-label="Meniu utilizator"]')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')];
}
const labels = (items: HTMLElement[]) => items.map((el) => el.textContent?.trim() ?? "");

describe("WB4 — Ghid și Suport stau în meniul contului, cu numele scris", () => {
  it("agenție: cele două intrări de ghid și „Suport”, lângă cele de până acum", async () => {
    const items = await openAccount("agency");
    const names = labels(items);
    // TR2: lista „Ghidurile tale” a dispărut; rămân ghidul paginii deschise și alegerea replicii de primă deschidere.
    expect(names).toContain("Arată-mi pagina");
    expect(names).toContain("Habi îmi propune ghidul paginilor noi");
    expect(names.some((name) => name.includes("toate ghidurile"))).toBe(false);
    expect(names).toContain("Suport");
    for (const kept of ["Profil și agenție", "Utilizatori și roluri", "Ajutor", "Deconectare"]) expect(names).toContain(kept);
    // Ghidul „Primii pași” arată spre cercul auriu, unde stă acum Ghidul.
    expect(document.querySelector('button[aria-label="Meniu utilizator"]')?.getAttribute("data-tour")).toBe("guide-menu");
  });

  it("„Suport” deschide fereastra de tichet, iar ghidurile pornesc ca înainte", async () => {
    const items = await openAccount("agency");
    expect(document.querySelector('[data-testid="support-dialog"]')).toBeNull();
    const pick = async (name: string) => {
      const entry = items.find((el) => el.textContent?.trim() === name)!;
      await act(async () => {
        entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
    };
    await pick("Suport");
    expect(document.querySelector('[data-testid="support-dialog"]')).not.toBeNull();
    const again = await openAccount("agency");
    const auto = again.find((el) => el.textContent?.trim() === "Habi îmi propune ghidul paginilor noi")!;
    expect(auto.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      auto.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(tour.setAutoStart).toHaveBeenCalledWith(false);
    // Ghidul paginii pornește după ce meniul s-a închis.
    const guide = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')].find((el) => el.textContent?.trim() === "Arată-mi pagina")!;
    await act(async () => {
      guide.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(tour.start).toHaveBeenCalledTimes(1);
  });

  it("platformă: fără „Suport” (acolo se răspunde la tichete); fără ghiduri când nu sunt disponibile", async () => {
    tour.available = false;
    const names = labels(await openAccount("platform", user({ isSuperadmin: true, roles: ["superadmin"], role: "superadmin", organization: null })));
    expect(names).not.toContain("Suport");
    expect(names.some((name) => name.startsWith("Ghid"))).toBe(false);
    expect(names).toContain("Înapoi la CRM");
  });

  it("agenția de test își arată eticheta „Demo / QA” în meniul contului", async () => {
    await openAccount("agency", user(), true);
    expect(document.querySelector('[data-testid="demo-badge"]')?.textContent).toContain("Demo / QA");
  });
});

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("WB4 — bara de sus are numai ce are modelul", () => {
  it("nu mai ține Ghid, Suport sau etichete; rămân căutarea, „+ Adaugă”, clopoțelul și contul", () => {
    const topbar = source("src/components/app/Topbar.tsx");
    for (const gone of ["SupportWidget", "useOnboardingTour", 'aria-label="Ghid"', "Demo / QA", "ShieldCheck"]) expect(topbar).not.toContain(gone);
    for (const kept of ["<GlobalSearch", "<QuickAdd", "<NotificationsMenu", "<AccountMenu"]) expect(topbar).toContain(kept);
  });
});

describe("WB4 — aceleași reguli de formă în ambele teme", () => {
  const css = source("src/styles.css");
  const rule = (selectorStart: string) => css.split("\n").find((line) => line.startsWith(selectorStart)) ?? "";

  it("butonul principal și eticheta principală sunt aurii cu text închis, fără condiție de temă", () => {
    const button = css.slice(css.indexOf('html.app-ui [data-slot="button"]:is([data-variant="default"]'));
    expect(button.slice(0, 700)).toContain("background-color: var(--gold); color: #0e1e2b;");
    expect(button.slice(0, 120)).not.toContain(".dark");
    expect(rule('html.app-ui [data-slot="badge"][data-variant="default"]')).toContain("background-color: var(--gold); color: #0e1e2b;");
  });

  it("capul de tabel nu mai are litere mari spațiate, iar titlurile de card au grosimea de etichetă (FN1: 500)", () => {
    const head = rule("html.app-ui thead th");
    expect(head).toContain("text-transform: none");
    expect(head).toContain("letter-spacing: 0");
    expect(rule('html.app-ui :is([data-slot="card-title"]')).toContain("font-weight: var(--fw-ui)");
    expect(rule("html.app-ui body")).toContain("font-size: 15px");
  });

  it("cardurile au colțul de 22 și umbra din model, fără contur", () => {
    const card = rule('html.app-ui :is(.panel, [data-slot="card"]) {');
    expect(card).toContain("border-color: transparent");
    expect(card).toContain("border-radius: 22px");
    expect(card).toContain("box-shadow: var(--hb-sh)");
  });
});
