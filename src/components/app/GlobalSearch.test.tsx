// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

type Rows = Record<string, unknown>[];
type Answer = { data: Rows | null; error: { message: string } | null };

const m = vi.hoisted(() => ({
  path: "/app",
  navigate: vi.fn(),
  announce: vi.fn(),
  /** Răspunsul bazei simulate, după tabel și textul căutat. */
  respond: (_table: string, _term: string): Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }> =>
    Promise.resolve({ data: [], error: null }),
  calls: [] as string[],
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => m.navigate,
  useLocation: (options?: { select?: (location: { pathname: string }) => unknown }) =>
    options?.select ? options.select({ pathname: m.path }) : { pathname: m.path },
}));
vi.mock("@/lib/onboarding-tour", () => ({ announceGuideContext: m.announce }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from(table: string) {
      let term = "";
      const read = (text: string) => {
        const found = /%([^%]*)%/.exec(text);
        if (found) term = found[1] ?? "";
      };
      const builder = {
        select: () => builder,
        neq: () => builder,
        limit: () => builder,
        or: (filter: string) => (read(filter), builder),
        ilike: (_column: string, like: string) => (read(like), builder),
        then: (ok: (value: unknown) => unknown, fail: (reason: unknown) => unknown) => {
          m.calls.push(`${table}:${term}`);
          return m.respond(table, term).then(ok, fail);
        },
      };
      return builder;
    },
  },
}));

import { GlobalSearch } from "./GlobalSearch";
import { resetAssistantStore, setAssistantAvailable, takeAssistantDraft, useAssistantOpen } from "./ai-bubble/assistant-store";

// Date fictive.
const FOUND: Record<string, Record<string, Rows>> = {
  pop: {
    properties: [{ id: "p1", title: "Apartament Popa Tatu", reference: "HB-1001", city: "București", district: "Sector 1" }],
    contacts: [{ id: "c1", first_name: "Ilinca", last_name: "Popovici", phone: "0700000001", email: null }],
    leads: [{ id: "l1", name: "Popa Tudor", phone: "0700000002", email: null }],
  },
  popa: { properties: [{ id: "p2", title: "Casă Popasului", reference: "HB-2002", city: "Cluj-Napoca", district: null }] },
};
const fixtures = (table: string, term: string): Promise<Answer> =>
  Promise.resolve(term === "err" ? { data: null, error: { message: "boom" } } : { data: FOUND[term]?.[table] ?? [], error: null });

let root: Root | null = null;
let host: HTMLElement;
function Probe() {
  return <output data-testid="habi-open">{String(useAssistantOpen())}</output>;
}
function tree(compact: boolean) {
  return (
    <QueryClientProvider client={client}>
      <header style={{ position: "relative" }}>
        <GlobalSearch compact={compact} />
      </header>
      <button type="button" data-testid="elsewhere">
        altceva
      </button>
      <Probe />
    </QueryClientProvider>
  );
}
let client: QueryClient;
function mount(compact = false) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(tree(compact)));
}

beforeEach(() => {
  m.path = "/app";
  m.navigate.mockReset();
  m.announce.mockReset();
  m.calls.length = 0;
  m.respond = fixtures;
  resetAssistantStore();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const input = () => document.querySelector<HTMLInputElement>('[data-tour="global-search-input"]');
const panel = () => document.querySelector<HTMLElement>('[data-tour="global-search-results"]');
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const labels = () => options().map((o) => o.textContent ?? "");
const dialogs = () => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length;
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
function type(text: string) {
  const field = input();
  if (!field) throw new Error("lipsește câmpul de căutare");
  act(() => {
    field.focus();
    setValue.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function key(name: string) {
  act(() => {
    input()!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}
function click(el: Element | null | undefined) {
  if (!el) throw new Error("lipsește elementul de apăsat");
  act(() => {
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    (el as HTMLElement).click();
  });
}
async function until(check: () => boolean, what: string) {
  const start = Date.now();
  for (;;) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    if (check()) return;
    if (Date.now() - start > 3000) throw new Error(`nu s-a întâmplat: ${what}`);
  }
}
const arrived = () => until(() => options().some((o) => !o.dataset["habi"]), "rezultatele");

describe("căutarea din bara de sus, pe ecrane late", () => {
  it("un clic pe bară doar pune cursorul: fără fereastră și fără listă", () => {
    mount();
    click(document.querySelector('[data-tour="global-search-open"]'));
    expect(document.activeElement).toBe(input());
    expect(dialogs()).toBe(0);
    expect(panel()).toBeNull();
    expect(input()?.getAttribute("role")).toBe("combobox");
    expect(input()?.getAttribute("aria-expanded")).toBe("false");
    expect(input()?.getAttribute("aria-label")).toBe("Caută în agenție");
    expect(m.announce).toHaveBeenCalledWith("topbar:tools");
  });

  it("lista apare de la două caractere, cu „Se caută…”, apoi cu grupurile de rezultate", async () => {
    mount();
    type("p");
    expect(panel()).toBeNull();
    type("pop");
    expect(panel()?.textContent).toContain("Se caută…");
    expect(m.calls).toEqual([]);
    await arrived();
    expect(labels()).toEqual(["Apartament Popa TatuHB-1001 · București · Sector 1", "Ilinca Popovici0700000001", "Popa Tudor0700000002"]);
    expect([...panel()!.querySelectorAll('[role="group"]')].map((g) => g.textContent?.slice(0, 8))).toEqual(["Propriet", "Contacte", "Lead-uri"]);
    expect(panel()?.textContent).not.toContain("Se caută…");
    expect(m.calls.sort()).toEqual(["activities:pop", "contacts:pop", "leads:pop", "properties:pop", "requests:pop"]);
    const list = document.querySelector('[role="listbox"]');
    expect(input()?.getAttribute("aria-controls")).toBe(list?.id);
    expect(input()?.getAttribute("aria-expanded")).toBe("true");
    expect(dialogs()).toBe(0);
  });

  it("alegerea cu mouse-ul deschide pagina rezultatului, închide lista și șterge textul", async () => {
    mount();
    type("pop");
    await arrived();
    click(options()[1]);
    expect(m.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/app/contacts/$id", params: { id: "c1" } });
    expect(panel()).toBeNull();
    expect(input()?.value).toBe("");
  });

  it("săgețile aleg un rând, iar Enter îl deschide", async () => {
    mount();
    type("pop");
    await arrived();
    key("ArrowDown");
    expect(input()?.getAttribute("aria-activedescendant")).toBe(options()[0]?.id);
    key("ArrowDown");
    key("ArrowDown");
    expect(options().map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "false", "true"]);
    key("ArrowUp");
    key("Enter");
    expect(m.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/app/contacts/$id", params: { id: "c1" } });
  });

  it("Enter fără alegere așteaptă rezultatele textului de acum, apoi deschide primul", async () => {
    mount();
    type("pop");
    key("Enter");
    expect(m.navigate).not.toHaveBeenCalled();
    await arrived();

    // Textul se schimbă, iar răspunsul nou întârzie: rezultatele vechi nu se mai aleg.
    let release: (answer: Answer) => void = () => {};
    m.respond = (table, term) =>
      table === "properties" && term === "popa" ? new Promise<Answer>((resolve) => (release = resolve)) : fixtures(table, term);
    type("popa");
    key("Enter");
    expect(labels()).toEqual([]);
    await until(() => m.calls.includes("properties:popa"), "cererea nouă");
    key("Enter");
    expect(m.navigate).not.toHaveBeenCalled();
    expect(panel()?.textContent).toContain("Se caută…");

    await act(async () => release({ data: FOUND["popa"]!["properties"]!, error: null }));
    await arrived();
    expect(labels()).toEqual(["Casă PopasuluiHB-2002 · Cluj-Napoca"]);
    key("Enter");
    expect(m.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/app/properties/$id", params: { id: "p2" } });
  });

  it("Esc și clicul în afară închid lista și păstrează textul; scrisul o redeschide", async () => {
    mount();
    type("pop");
    await arrived();
    key("Escape");
    expect(panel()).toBeNull();
    expect(input()?.value).toBe("pop");
    type("popa");
    await arrived();
    click(document.querySelector('[data-testid="elsewhere"]'));
    expect(panel()).toBeNull();
    expect(input()?.value).toBe("popa");
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it("butonul X șterge textul și închide lista", async () => {
    mount();
    expect(document.querySelector('[data-tour="global-search-close"]')).toBeNull();
    type("pop");
    await arrived();
    const clear = document.querySelector('[data-tour="global-search-close"]');
    expect(clear?.getAttribute("aria-label")).toBe("Șterge textul căutării");
    click(clear);
    expect(input()?.value).toBe("");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(input());
  });

  it("fără rezultate și la eroare, starea apare în listă", async () => {
    mount();
    type("zz");
    await until(() => panel()?.textContent?.includes("Niciun rezultat.") ?? false, "„Niciun rezultat”");
    key("Enter");
    expect(m.navigate).not.toHaveBeenCalled();
    type("err");
    await until(() => panel()?.querySelector('[role="alert"]') !== null, "eroarea");
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toBe("Căutarea nu a reușit. Încearcă din nou.");
  });

  it("schimbarea paginii închide lista și șterge textul", async () => {
    mount();
    type("pop");
    await arrived();
    m.path = "/app/leads";
    act(() => root!.render(tree(false)));
    expect(panel()).toBeNull();
    expect(input()?.value).toBe("");
  });

  it("fără acces la Habi, rândul „Întreabă Habi” lipsește", async () => {
    mount();
    type("pop");
    await arrived();
    expect(labels().some((label) => label.includes("Habi"))).toBe(false);
  });

  it("„Întreabă Habi” e ultimul rând și deschide asistentul cu textul pregătit", async () => {
    mount();
    act(() => setAssistantAvailable(true));
    type("  vile în Corbeanca ");
    expect(labels()).toEqual(["Întreabă Habi: „vile în Corbeanca”"]);
    type("pop");
    await arrived();
    expect(labels().at(-1)).toBe("Întreabă Habi: „pop”");
    expect(labels()).toHaveLength(4);
    // Enter fără alegere nu pornește asistentul din greșeală: merge la primul rezultat.
    key("ArrowUp");
    expect(options().at(-1)?.getAttribute("aria-selected")).toBe("true");
    key("Enter");
    expect(m.navigate).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="habi-open"]')?.textContent).toBe("true");
    expect(takeAssistantDraft()).toBe("pop");
    expect(panel()).toBeNull();
    expect(input()?.value).toBe("");
  });
});

describe("căutarea din bara de sus, pe ecrane mici", () => {
  it("lupa deschide câmpul în bară, fără fereastră; butonul de închidere îl ascunde", async () => {
    mount(true);
    expect(input()).toBeNull();
    const opener = document.querySelector('[data-tour="global-search-open"]');
    click(opener);
    expect(dialogs()).toBe(0);
    expect(document.activeElement).toBe(input());
    expect(opener?.getAttribute("aria-expanded")).toBe("true");
    expect(panel()).toBeNull();
    type("pop");
    await arrived();
    expect(panel()?.style.maxHeight).toMatch(/px$/);
    const closer = document.querySelector('[data-tour="global-search-close"]');
    expect(closer?.getAttribute("aria-label")).toBe("Închide căutarea");
    click(closer);
    expect(input()).toBeNull();
    expect(panel()).toBeNull();
  });

  it("Esc și clicul în afară închid câmpul; alegerea deschide pagina", async () => {
    mount(true);
    click(document.querySelector('[data-tour="global-search-open"]'));
    type("pop");
    key("Escape");
    expect(input()).toBeNull();
    click(document.querySelector('[data-tour="global-search-open"]'));
    expect(input()?.value).toBe("");
    type("pop");
    await arrived();
    click(options()[0]);
    expect(m.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/app/properties/$id", params: { id: "p1" } });
    expect(input()).toBeNull();
    click(document.querySelector('[data-tour="global-search-open"]'));
    click(document.querySelector('[data-testid="elsewhere"]'));
    expect(input()).toBeNull();
  });
});
