// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, ...rest }: Record<string, unknown>) =>
      React.createElement("a", { href: String(to), ...rest }, children as React.ReactNode),
    useNavigate: () => () => undefined,
  };
});
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: () => undefined, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: () => undefined }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: async () => ({ error: null }) }) } }));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({ data: { userId: "u1", organization: { id: "o1" } } }),
}));
const rights = vi.hoisted(() => ({ canCreate: false as boolean | null }));
vi.mock("@/components/app/developments/DevelopmentPermissions", () => ({ useCanCreateDevelopment: () => rights.canCreate }));
vi.mock("@/components/app/ActivityDialog", () => ({ ActivityDialog: () => null }));
vi.mock("@/lib/onboarding-tour", () => ({ announceGuideContext: () => undefined }));
vi.mock("@/components/app/contracts/NewContractDialog", async () => {
  const React = await import("react");
  return {
    NewContractDialog: ({ open }: { open: boolean }) =>
      open ? React.createElement("div", { role: "dialog" }, "Document nou") : null,
  };
});

import { QuickAdd } from "./QuickAdd";

let root: ReturnType<typeof createRoot> | null = null;

function renderQuickAdd(variant: "topbar" | "mobile-nav" = "mobile-nav") {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<QuickAdd variant={variant} />));
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  rights.canCreate = false;
});

async function openMenu() {
  const trigger = document.querySelector<HTMLButtonElement>('[data-tour="quick-add-open"]')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[data-tour="quick-add-menu"] [role="menuitem"]')];
}

describe("WB1 — butonul auriu „+ Adaugă” din bara de sus", () => {
  it("deschide meniul: întâi Proprietate, Lead, Contact, apoi Cerere, Contract, Activitate, Vizionare (WB4)", async () => {
    renderQuickAdd("topbar");
    expect(document.querySelector('[data-tour="quick-add-open"]')?.textContent?.trim()).toBe("+ Adaugă");
    const items = await openMenu();
    expect(items.map((el) => el.textContent?.trim())).toEqual(["Proprietate", "Lead", "Contact", "Cerere", "Contract", "Activitate", "Vizionare"]);
    expect(items[0]?.getAttribute("href")).toBe("/app/properties/new");
  });

  it("are și „Ansamblu” numai când rolul are dreptul să adauge ansambluri", async () => {
    rights.canCreate = true;
    renderQuickAdd("topbar");
    const items = await openMenu();
    expect(items.map((el) => el.textContent?.trim())).toEqual(["Proprietate", "Lead", "Contact", "Ansamblu", "Cerere", "Contract", "Activitate", "Vizionare"]);
    expect(items[3]?.getAttribute("href")).toBe("/app/developments/new");
  });

  it("cât dreptul nu e încă știut, „Ansamblu” nu apare", async () => {
    rights.canCreate = null;
    renderQuickAdd("topbar");
    expect((await openMenu()).map((el) => el.textContent?.trim())).not.toContain("Ansamblu");
  });
});

describe("Adăugare rapidă — Contract (plusul din bara de jos, pe telefon)", () => {
  it("meniul conține „Contract” imediat după „Cerere”", async () => {
    renderQuickAdd();
    const trigger = document.querySelector<HTMLButtonElement>('[data-tour="quick-add-open"]')!;
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const labels = [...document.querySelectorAll('[data-tour="quick-add-menu"] [role="menuitem"]')].map(
      (el) => el.textContent?.trim(),
    );
    expect(labels).toEqual(["Proprietate", "Contact", "Lead", "Cerere", "Contract", "Activitate", "Vizionare"]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("alegerea „Contract” deschide fereastra „Document nou”", async () => {
    renderQuickAdd();
    const trigger = document.querySelector<HTMLButtonElement>('[data-tour="quick-add-open"]')!;
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (el) => el.textContent?.trim() === "Contract",
    )!;
    await act(async () => {
      item.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Document nou");
  });
});
