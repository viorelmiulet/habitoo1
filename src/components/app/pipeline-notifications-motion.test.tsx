// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFlipBoard, useMovedInto } from "@/components/motion";

type Row = { id: string; title: string; body: string | null; type: string; link: string | null; read_at: string | null; created_at: string };
const db = vi.hoisted(() => ({ count: 0, rows: [] as unknown[] }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (listing = false): unknown => {
    const self: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "or", "in", "update"]) self[m] = () => self;
    self["order"] = () => chain(true);
    self["limit"] = () => self;
    self["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(listing ? { data: db.rows, error: null } : { count: db.count, error: null }).then(ok);
    return self;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a>,
  useNavigate: () => vi.fn(),
}));

import { NotificationsMenu } from "./NotificationsMenu";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let reduced = false;
window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;
let root: Root | null = null;
let host: HTMLElement;
const mount = async (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(node); });
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  reduced = false;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("pipeline: cardul mutat alunecă, coloana țintă se luminează", () => {
  type Card = { id: string; stage: string };
  const STAGES = ["new", "contacted"];
  function Board({ cards }: { cards: Card[] }) {
    const ref = useRef<HTMLDivElement>(null);
    useFlipBoard(ref, cards.map((c) => `${c.id}:${c.stage}`).join("|"));
    const moved = useMovedInto(Object.fromEntries(cards.map((c) => [c.id, c.stage])));
    return (
      <div ref={ref}>
        {STAGES.map((stage) => (
          <div key={stage} data-stage={stage} className={moved.target === stage ? "col-flash" : undefined}>
            {cards.filter((c) => c.stage === stage).map((c) => <div key={c.id} data-flip-key={c.id}>{c.id}</div>)}
          </div>
        ))}
      </div>
    );
  }
  // Coloane de 300px, carduri de 80px: poziția vine din locul cardului în tablă.
  const layout = () => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const col = this.closest("[data-stage]");
    const x = col && this.dataset["flipKey"] ? STAGES.indexOf(col.getAttribute("data-stage")!) * 300 : 0;
    const y = col && this.dataset["flipKey"] ? Array.from(col.children).indexOf(this) * 80 : 0;
    return { left: x, top: y, right: x, bottom: y, width: 0, height: 0, x, y, toJSON: () => ({}) } as DOMRect;
  });
  const card = (id: string) => host.querySelector<HTMLElement>(`[data-flip-key="${id}"]`)!;
  const column = (stage: string) => host.querySelector<HTMLElement>(`[data-stage="${stage}"]`)!;
  const START: Card[] = [{ id: "a", stage: "new" }, { id: "b", stage: "new" }, { id: "c", stage: "contacted" }];
  const MOVED: Card[] = [{ id: "a", stage: "new" }, { id: "b", stage: "contacted" }, { id: "c", stage: "contacted" }];

  it("prima încărcare nu animă; mutarea unui card aplică alunecarea (doar transform) și luminează coloana țintă", async () => {
    layout();
    await mount(<Board cards={[]} />);
    await act(async () => { root!.render(<Board cards={START} />); });
    expect(host.querySelector(".flip-play, .flip-from, .col-flash")).toBeNull();

    await act(async () => { root!.render(<Board cards={MOVED} />); });
    expect(card("b").classList.contains("flip-play")).toBe(true);
    // „b” era al doilea în prima coloană și ajunge primul în a doua: pornește de la vechiul loc.
    expect(card("b").style.getPropertyValue("--flip-x")).toBe("-300px");
    expect(card("b").style.getPropertyValue("--flip-y")).toBe("80px");
    expect(card("c").style.getPropertyValue("--flip-y")).toBe("-80px");
    expect(card("a").classList.contains("flip-play")).toBe(false);
    expect(card("b").style.transform).toBe("");
    expect(column("contacted").classList.contains("col-flash")).toBe(true);
    expect(column("new").classList.contains("col-flash")).toBe(false);

    // Tranzițiile altor proprietăți nu opresc alunecarea; sfârșitul ei, da.
    act(() => { card("b").dispatchEvent(Object.assign(new Event("transitionend"), { propertyName: "opacity" })); });
    expect(card("b").classList.contains("flip-play")).toBe(true);
    act(() => { card("b").dispatchEvent(Object.assign(new Event("transitionend"), { propertyName: "transform" })); });
    expect(card("b").classList.contains("flip-play")).toBe(false);
    // Luminarea ține cât durata lentă comună, apoi clasa dispare.
    await act(async () => { await new Promise((r) => setTimeout(r, 850)); });
    expect(host.querySelector(".col-flash")).toBeNull();
  });

  it("un lead nou sau un filtru nu pornesc alunecarea, iar la mișcare redusă nu alunecă nimic", async () => {
    layout();
    await mount(<Board cards={START} />);
    await act(async () => { root!.render(<Board cards={[{ id: "n", stage: "new" }, ...START]} />); });
    expect(host.querySelector(".flip-play, .flip-from, .col-flash")).toBeNull();
    await act(async () => { root!.render(<Board cards={START.slice(1)} />); });
    expect(host.querySelector(".flip-play, .flip-from, .col-flash")).toBeNull();

    await act(async () => { root!.render(<Board cards={START} />); });
    reduced = true;
    await act(async () => { root!.render(<Board cards={MOVED} />); });
    expect(host.querySelector(".flip-play, .flip-from")).toBeNull();
  });

  it("pipeline-ul de lead-uri folosește aceste piese pe carduri și coloane", () => {
    // Tabla pe etape s-a mutat din pagină în componenta ei (WB3); pagina o folosește.
    expect(readFileSync("src/routes/_authenticated/app.leads.tsx", "utf8")).toContain("<LeadBoard stages={columns} leads={visible} onMove={requestStageChange}");
    const leads = readFileSync("src/components/app/leads/LeadBoard.tsx", "utf8");
    expect(leads).toContain("useFlipBoard(boardRef, leads.map((l) => `${l.id}:${l.stage}`).join(\"|\"));");
    expect(leads).toContain("data-flip-key={l.id}");
    expect(leads).toContain('movedInto.target === stage && "col-flash"');
  });
});

describe("notificări", () => {
  const row = (id: string, over: Partial<Row> = {}): Row => ({ id, title: `Notificare ${id}`, body: null, type: "lead", link: null, read_at: null, created_at: new Date().toISOString(), ...over });
  let client: QueryClient;
  const renderMenu = async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mount(<QueryClientProvider client={client}><NotificationsMenu userId="u1" /></QueryClientProvider>);
    await settle();
  };
  const refresh = async () => {
    await act(async () => { await client.refetchQueries({ queryKey: ["notifications"] }); });
    await settle();
  };
  const trigger = () => host.querySelector<HTMLButtonElement>("button")!;
  const bell = () => trigger().querySelector<SVGElement>("[data-bell]")!;
  const badge = () => trigger().querySelector("span");
  const toggle = async () => {
    await act(async () => { trigger().click(); });
    await settle();
  };
  const items = () => Array.from(document.querySelectorAll<HTMLElement>("[data-notification]"));

  it("prima încărcare nu animă; o notificare nouă clatină clopoțelul o singură dată, iar contorul pulsează", async () => {
    db.count = 2;
    await renderMenu();
    expect(badge()?.textContent).toBe("2");
    expect(bell().classList.contains("bell-ring")).toBe(false);
    expect(badge()?.classList.contains("badge-pulse")).toBe(false);

    db.count = 3;
    await refresh();
    expect(badge()?.textContent).toBe("3");
    expect(bell().classList.contains("bell-ring")).toBe(true);
    expect(badge()?.classList.contains("badge-pulse")).toBe(true);

    // Aceeași valoare sau o scădere nu repornesc animația: elementul rămâne același.
    const rung = bell();
    await refresh();
    expect(bell()).toBe(rung);
    db.count = 1;
    await refresh();
    expect(badge()?.textContent).toBe("1");
    expect(bell()).toBe(rung);

    db.count = 2;
    await refresh();
    expect(bell()).not.toBe(rung);
    expect(bell().classList.contains("bell-ring")).toBe(true);
  });

  it("notificările noi din listă intră pe rând; cele de la prima deschidere și cele deja văzute nu", async () => {
    db.count = 2;
    db.rows = [row("b"), row("a")];
    await renderMenu();
    await toggle();
    expect(items().map((i) => i.dataset["notification"])).toEqual(["b", "a"]);
    expect(document.querySelector(".msg-in")).toBeNull();
    await toggle();

    db.rows = [row("d"), row("c"), row("b"), row("a")];
    await toggle();
    await refresh();
    expect(items().map((i) => i.classList.contains("msg-in"))).toEqual([true, true, false, false]);
    expect(items().map((i) => i.style.getPropertyValue("--delay"))).toEqual(["0ms", "70ms", "", ""]);

    await toggle();
    await toggle();
    expect(items()).toHaveLength(4);
    expect(document.querySelector(".msg-in")).toBeNull();
  });
});

describe("reguli CSS", () => {
  it("doar transform/opacity, tokenii comuni și oprire la mișcare redusă", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const crm = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
    expect(crm).toContain("@keyframes col-flash { from { opacity: 1; } to { opacity: 0; } }");
    expect(crm).toMatch(/\.bell-ring \{[^}]*animation: bell-ring var\(--dur-slow\) var\(--ease-out\) 1; \}/);
    expect(crm).toContain("[data-flip-key].flip-from { transform: translate(var(--flip-x, 0), var(--flip-y, 0)); transition: none; }");
    const reducedCss = crm.slice(crm.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducedCss).toContain(".col-flash::after, .bell-ring { animation: none; }");
    expect(reducedCss).toContain("[data-flip-key].flip-from, [data-flip-key].flip-play { transform: none; transition: none; }");
  });
});
