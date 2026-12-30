// @vitest-environment jsdom
// WB5 — ecranul de eroare în română, pe site, în CRM și în administrare.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mock = vi.hoisted(() => ({ pathname: "/", invalidate: vi.fn(async () => undefined), report: vi.fn(), stale: vi.fn(() => "reload") }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ state: { location: { pathname: mock.pathname, href: mock.pathname } }, invalidate: mock.invalidate }) }));
vi.mock("@/lib/lovable-error-reporting", () => ({ reportLovableError: mock.report }));
vi.mock("@/lib/stale-chunk-reload", () => ({ handleStaleVersion: mock.stale, isChunkLoadError: (error: unknown) => error instanceof Error && error.message.includes("dynamically imported module") }));

import { ERROR_HOME, ERROR_RETRY, ERROR_TEXT, ERROR_TITLE, RootError, RouteError, errorHome } from "./ErrorScreen";
import { renderErrorPage } from "@/lib/error-page";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const ENGLISH = ["This page didn't load", "Something went wrong", "Try again", "Go home", "Show Error", "Not Found", "refreshing"];
const SECRET = "eroare tehnică inventată: relation \"tabel_inventat\" does not exist";
let root: ReturnType<typeof createRoot> | undefined;

function show(Component: typeof RouteError, pathname: string, error: Error = new Error(SECRET)) {
  mock.pathname = pathname;
  const reset = vi.fn();
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<Component error={error} reset={reset} />));
  return { host, reset, error };
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("WB5 — ecranul de eroare", () => {
  it("textele sunt cele cerute", () => {
    expect(ERROR_TITLE).toBe("Pagina nu s-a încărcat");
    expect(ERROR_TEXT).toBe("Ceva nu a mers la noi. Încearcă din nou sau mergi la prima pagină.");
    expect(ERROR_RETRY).toBe("Încearcă din nou");
    expect(ERROR_HOME).toBe("Acasă");
  });

  it("„Acasă” duce la Acasă din administrare, la Acasă din CRM sau la prima pagină a site-ului", () => {
    expect(errorHome("/superadmin")).toBe("/superadmin");
    expect(errorHome("/superadmin/portaluri-api")).toBe("/superadmin");
    expect(errorHome("/app")).toBe("/app");
    expect(errorHome("/app/clipurile-mele")).toBe("/app");
    expect(errorHome("/abonament")).toBe("/app");
    for (const path of ["/", "/blog/un-articol-inventat", "/preturi", "/login", "/aplicatie-mobila", "/superadministrare"]) expect(errorHome(path), path).toBe("/");
  });

  it.each([
    ["site", "/blog/un-articol-inventat", "/"],
    ["CRM", "/app/developments", "/app"],
    ["administrare", "/superadmin/statistici", "/superadmin"],
  ])("pe %s: titlu, text, două butoane, „Acasă” spre locul potrivit și nimic tehnic pe ecran", (_where, pathname, home) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { host, reset, error } = show(RouteError, pathname);
    const screen = host.querySelector('[data-testid="error-screen"]');
    expect(screen?.getAttribute("role")).toBe("alert");
    expect(host.querySelector("h1")?.textContent).toBe("Pagina nu s-a încărcat");
    expect(host.textContent).toContain("Ceva nu a mers la noi. Încearcă din nou sau mergi la prima pagină.");
    expect([...host.querySelectorAll("button, a")].map((el) => el.textContent)).toEqual(["Încearcă din nou", "Acasă"]);
    expect(host.querySelector("a")?.getAttribute("href")).toBe(home);
    // Butonul principal este auriu, cu text bleumarin, în ambele teme.
    expect(host.querySelector("button")?.className).toContain("bg-gold");
    expect(host.querySelector("button")?.className).toContain("text-gold-foreground");
    // Nimic din eroare și nimic în engleză.
    expect(host.textContent).not.toContain("tabel_inventat");
    expect(host.textContent).not.toContain("eroare tehnică");
    for (const text of [...ENGLISH, "Reîncarcă pagina"]) expect(host.textContent, text).not.toContain(text);
    // Eroarea întreagă ajunge în jurnal, ca până acum.
    expect(log).toHaveBeenCalledWith(error);
    expect(mock.report).toHaveBeenCalledWith(error, { boundary: "tanstack_route_error_component" });
    // „Încearcă din nou” cere din nou datele paginii.
    act(() => host.querySelector("button")?.click());
    expect(mock.invalidate).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("în pagină rămâne în cadru; la rădăcină ocupă tot ecranul și are aceleași texte", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const inPage = show(RouteError, "/app/leads").host.querySelector('[data-testid="error-screen"]');
    expect(inPage?.className).not.toContain("min-h-screen");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const { host, error } = show(RootError, "/app/leads");
    expect(host.querySelector('[data-testid="error-screen"]')?.className).toContain("min-h-screen");
    expect([...host.querySelectorAll("button, a")].map((el) => el.textContent)).toEqual(["Încearcă din nou", "Acasă"]);
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/app");
    expect(mock.report).toHaveBeenCalledWith(error, { boundary: "tanstack_root_error_component" });
  });

  it("o versiune nouă a aplicației nu arată ecranul de eroare, ci reîncarcă pagina", () => {
    const { host } = show(RouteError, "/app", new Error("Failed to fetch dynamically imported module"));
    expect(host.querySelector('[data-testid="error-screen"]')).toBeNull();
    expect(mock.stale).toHaveBeenCalledTimes(1);
    expect(mock.report).not.toHaveBeenCalled();
  });

  it("pagina de rezervă a serverului are aceleași texte, în română, fără importuri", () => {
    const html = renderErrorPage();
    expect(html).toContain('<html lang="ro">');
    expect(html).toContain("<title>Pagina nu s-a încărcat</title>");
    expect(html).toContain(`<h1>${ERROR_TITLE}</h1>`);
    expect(html).toContain(`<p>${ERROR_TEXT}</p>`);
    expect(html).toContain(`>${ERROR_RETRY}</button>`);
    expect(html).toContain(`>${ERROR_HOME}</a>`);
    for (const text of ENGLISH) expect(html, text).not.toContain(text);
    expect(read("src/lib/error-page.ts")).not.toMatch(/^import /m);
    // „Acasă” alege aceeași destinație ca în aplicație.
    document.body.innerHTML = '<a id="acasa" href="/"></a>';
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    for (const [path, home] of [["/superadmin/agencies", "/superadmin"], ["/app/leads", "/app"], ["/abonament", "/app"], ["/preturi", "/"]] as const) {
      window.history.replaceState(null, "", path);
      new Function(script)();
      expect(document.getElementById("acasa")?.getAttribute("href"), path).toBe(home);
      expect(errorHome(path)).toBe(home);
    }
    window.history.replaceState(null, "", "/");
  });

  it("routerul folosește ecranul nou pentru orice pagină, iar rădăcina nu mai are texte în engleză", () => {
    expect(read("src/router.tsx")).toContain("defaultErrorComponent: RouteError");
    const rootFile = read("src/routes/__root.tsx");
    expect(rootFile).toContain("errorComponent: RootError");
    expect(rootFile).toContain("notFoundComponent: NotFoundComponent");
    expect(rootFile).toContain("Pagina nu a fost găsită");
    for (const text of ENGLISH) expect(rootFile, text).not.toContain(text);
  });
});
