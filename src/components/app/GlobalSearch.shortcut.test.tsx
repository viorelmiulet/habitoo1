// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useLocation: () => "/app" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/onboarding-tour", () => ({ announceGuideContext: vi.fn() }));

import { GlobalSearch } from "./GlobalSearch";

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const dialogs = () => document.querySelectorAll('[role="dialog"]').length;
const inputs = () => [...document.querySelectorAll<HTMLInputElement>('[data-tour="global-search-input"]')];
function mount(hidden: "wide" | "compact") {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <div data-testid="wide" style={hidden === "wide" ? { display: "none" } : undefined}>
          <GlobalSearch />
        </div>
        <div data-testid="compact" style={hidden === "compact" ? { display: "none" } : undefined}>
          <GlobalSearch compact />
        </div>
      </QueryClientProvider>,
    ),
  );
}
function shortcut(init: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", { key: "k", bubbles: true, cancelable: true, ...init });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe("GlobalSearch ⌘K / Ctrl+K", () => {
  it("pe ecrane late pune cursorul în bară, fără fereastră, cu ambele variante montate", () => {
    mount("compact");
    expect(inputs()).toHaveLength(1);
    const event = shortcut({ ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(dialogs()).toBe(0);
    expect(inputs()).toHaveLength(1);
    expect(document.activeElement).toBe(inputs()[0]);
    expect(document.querySelector('[data-testid="wide"]')?.contains(document.activeElement)).toBe(true);
    // A doua apăsare lasă cursorul în același câmp.
    shortcut({ metaKey: true });
    expect(document.activeElement).toBe(inputs()[0]);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it("pe ecrane mici deschide câmpul din bara de sus și pune cursorul în el", () => {
    mount("wide");
    shortcut({ metaKey: true });
    expect(dialogs()).toBe(0);
    expect(inputs()).toHaveLength(2);
    expect(document.querySelector('[data-testid="compact"]')?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.getAttribute("role")).toBe("combobox");
  });

  it("alte taste nu fac nimic", () => {
    mount("compact");
    const event = shortcut({});
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(inputs()[0]);
  });
});
