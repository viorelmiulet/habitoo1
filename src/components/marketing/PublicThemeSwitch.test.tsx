// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PUBLIC_DARK_CLASS, useApplyPublicTheme } from "@/hooks/use-theme";
import { THEME_STORAGE_KEY } from "@/hooks/theme-bootstrap";
import { PublicThemeSwitch } from "./PublicThemeSwitch";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let mounted: Root | null = null;
function render(el: React.ReactElement) {
  const host = document.createElement("div"); document.body.appendChild(host);
  mounted = createRoot(host); act(() => mounted?.render(el));
}
function cleanup() { if (mounted) act(() => mounted?.unmount()); mounted = null; document.body.innerHTML = ""; }
function button(name: string) {
  const found = [...document.querySelectorAll("button")].filter((b) => b.getAttribute("aria-label") === name);
  expect(found).toHaveLength(1);
  return found[0]!;
}
const click = (name: string) => act(() => button(name).click());

function PublicPage() {
  useApplyPublicTheme();
  return <PublicThemeSwitch />;
}

const root = () => document.documentElement.classList;

describe("comutatorul de temă de pe paginile publice", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    // Sistemul vizitatorului este pe dark: tema implicită trebuie să rămână light.
    window.matchMedia = ((query: string) => ({ matches: query.includes("dark"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("fără alegere salvată tema este light", () => {
    render(<PublicPage />);
    button("Temă: Luminoasă. Treci la Întunecată");
    expect(root().contains(PUBLIC_DARK_CLASS)).toBe(false);
  });

  it("apăsarea trece pe dark, salvează alegerea și revine la light la a doua apăsare", () => {
    render(<PublicPage />);
    click("Temă: Luminoasă. Treci la Întunecată");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(root().contains(PUBLIC_DARK_CLASS)).toBe(true);
    // Tema CRM nu este aplicată pe paginile publice.
    expect(root().contains("dark")).toBe(false);
    click("Temă: Întunecată. Treci la Luminoasă");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(root().contains(PUBLIC_DARK_CLASS)).toBe(false);
  });

  it("alegerea dark salvată se păstrează la încărcare", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<PublicPage />);
    button("Temă: Întunecată. Treci la Luminoasă");
    expect(root().contains(PUBLIC_DARK_CLASS)).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("rândul din meniul de pe telefon schimbă aceeași temă", () => {
    render(<><PublicPage /><PublicThemeSwitch withLabel /></>);
    const row = document.querySelector<HTMLButtonElement>('[data-public-theme-switch="menu"]');
    expect(row?.textContent).toBe("Temă: Luminoasă");
    act(() => row?.click());
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(root().contains(PUBLIC_DARK_CLASS)).toBe(true);
  });

  it("apare în ambele antete publice, iar aspectul public aplică tema", () => {
    for (const file of ["HomeHeader.tsx", "PublicHeader.tsx"]) {
      const source = readFileSync(`src/components/marketing/${file}`, "utf8");
      // O dată pentru ecrane mari, o dată lângă meniul de pe telefon.
      expect(source.match(/<PublicThemeSwitch \/>/g)?.length).toBe(2);
      // Și ca rând în meniul de pe telefon.
      expect(source.match(/<PublicThemeSwitch withLabel \/>/g)?.length).toBe(1);
    }
    for (const file of ["src/components/marketing/PublicLayout.tsx", "src/components/marketing/home/HomeContent.tsx", "src/components/auth/AuthShell.tsx", "src/routes/login.tsx"]) {
      expect(readFileSync(file, "utf8")).toContain("useApplyPublicTheme();");
    }
  });
});
