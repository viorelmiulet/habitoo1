// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
function render(el: React.ReactElement) {
  const host = document.createElement("div"); document.body.appendChild(host);
  root = createRoot(host); act(() => root?.render(el));
  return { unmount: () => { root?.unmount(); root = null; } };
}
function cleanup() { if (root) act(() => root?.unmount()); root = null; document.body.innerHTML = ""; }
import { readFileSync } from "node:fs";
import { useApplyTheme, useTheme, APP_DEEP_CLASS } from "./use-theme";

function Shell() { useApplyTheme(); return <div data-testid="shell" />; }

describe("CR1 — tema Deep Space a aplicației", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  });
  afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

  it("fără alegere salvată aplică light chiar dacă sistemul este dark", () => {
    render(<Shell />);
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(localStorage.getItem("habitoo.theme")).toBeNull();
  });

  it("păstrează preferința dark salvată", () => {
    localStorage.setItem("habitoo.theme", "dark");
    render(<Shell />);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(localStorage.getItem("habitoo.theme")).toBe("dark");
  });

  it("păstrează alegerea system existentă", () => {
    localStorage.setItem("habitoo.theme", "system");
    render(<Shell />);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(localStorage.getItem("habitoo.theme")).toBe("system");
  });

  it("schimbarea temei se salvează și se aplică imediat", () => {
    let choose: ((next: "dark" | "light") => void) | undefined;
    function Switch() {
      const { setPreference } = useTheme();
      choose = setPreference;
      return <Shell />;
    }
    render(<Switch />);
    act(() => choose?.("dark"));
    expect(localStorage.getItem("habitoo.theme")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    act(() => choose?.("light"));
    expect(localStorage.getItem("habitoo.theme")).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("preferința „luminoasă” scoate scope-ul închis", () => {
    localStorage.setItem("habitoo.theme", "light");
    render(<Shell />);
    expect(document.documentElement.classList.contains(APP_DEEP_CLASS)).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("scope-ul dispare la ieșirea din aplicație (site-ul public)", () => {
    localStorage.setItem("habitoo.theme", "dark");
    const { unmount } = render(<Shell />);
    act(() => unmount());
    expect(document.documentElement.classList.contains(APP_DEEP_CLASS)).toBe(false);
  });

  it("regulile .mk-root ale site-ului public nu depind de app-deep", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const mkRules = css.split("\n").filter((l) => l.includes(".mk-root"));
    expect(mkRules.length).toBeGreaterThan(0);
    expect(mkRules.some((l) => l.includes("app-deep"))).toBe(false);
    const deepRules = css.split("\n").filter((l) => l.includes("app-deep"));
    expect(deepRules.some((l) => l.includes(".mk-root"))).toBe(false);
  });
});
