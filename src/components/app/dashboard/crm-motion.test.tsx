// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const home = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: true } }));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children, className }: Record<string, unknown>) =>
      React.createElement("a", { href: String(to), className: className as string }, children as React.ReactNode),
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isLoading: true, isPending: true, isError: false, refetch: vi.fn() }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn() }),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(),
}));
vi.mock("@/lib/daily-brief/daily-brief.functions", () => ({ getDailyBrief: {}, setHomeActionPreference: {}, ignoreHomeActionGroup: {} }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: { userId: "u1", role: "agent" } }) }));
vi.mock("@/hooks/use-home-dashboard", () => ({
  HOME_STAGES: ["new", "contacted", "viewing", "offer", "negotiation"],
  useHomeDashboard: () => home.value,
}));
vi.mock("@/components/app/PropertyThumb", () => ({ PropertyThumb: () => null, usePropertyCovers: () => () => ({}) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("./DailyNoteCard", () => ({ DailyNoteCard: () => null }));
vi.mock("./HabitooNewsCard", () => ({ HabitooNewsCard: () => null }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { HomeDashboard } from "./HomeDashboard";
import { DailyBriefCard } from "./DailyBriefCard";
import { LivePublishView } from "./LivePublishCard";
import { sparkPath } from "./home-stats";
import { LIVE_LINGER_MS, useLiveRuns } from "@/hooks/use-live-publish";
import { liveRuns, livePublishToast, type LiveJob } from "@/lib/portals/live-publish";
import { CardGridSkeleton, ListSkeleton } from "@/components/app/LoadingState";
import { ANIMATED_ROWS, PageTransition, StatusButton, STATUS_CONFIRM_MS, rowIn } from "@/components/motion";

const css = readFileSync("src/styles.css", "utf8");
const crmCss = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
const crmReduced = crmCss.slice(crmCss.indexOf("@media (prefers-reduced-motion: reduce)"));

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;
let reduced = false;

beforeEach(() => {
  reduced = false;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const NOW = new Date("2026-12-05T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const homeData = {
  metrics: {
    properties: { total: 12345, createdAt: [daysAgo(0), daysAgo(1), daysAgo(1), daysAgo(3)] },
    leads: { total: 17, createdAt: [daysAgo(2)] },
    // Există doar adăugări mai vechi de 7 zile: fără grafic.
    requests: { total: 5, createdAt: [daysAgo(20)] },
    contacts: { total: 0, createdAt: [] },
  },
  stages: [],
  latestProperties: [],
  latestLeads: [],
  today: [],
  recProperties: [],
  newMatches: [],
};

describe("Acasă: cifre și mini-grafice", () => {
  it("nu desenează grafic fără date și desenează un traseu când există", () => {
    expect(sparkPath([0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(sparkPath([])).toBeNull();
    expect(sparkPath([0, 2, 1])).toBe("M0.0 37.0 L50.0 3.0 L100.0 20.0");
  });

  it("afișează cifrele finale, indicatorul LIVE și graficele doar pe cardurile cu date din ultimele 7 zile", () => {
    vi.useFakeTimers({ now: NOW });
    home.value = { data: homeData, isLoading: false };
    act(() => root!.render(<HomeDashboard organizationId="o1" firstName="Ana" />));
    const cards = [...host.querySelectorAll<HTMLElement>("[data-metric-card]")];
    expect(cards.map((card) => card.querySelector("[data-count-up]")?.textContent)).toEqual(["12.345", "17", "5", "0"]);
    expect(cards.map((card) => card.querySelectorAll(".draw-line").length)).toEqual([1, 1, 0, 0]);
    expect(cards.map((card) => card.style.getPropertyValue("--delay"))).toEqual(["0ms", "70ms", "140ms", "210ms"]);
    expect(cards.every((card) => card.querySelector("a.lift"))).toBe(true);
    const live = host.querySelector('[data-testid="home-live"]')!;
    expect(live.textContent).toBe("LIVE");
    expect(live.querySelector(".pulse-dot")).not.toBeNull();
  });

  it("arată skeleton cât timp se încarcă cifrele și „Top acțiuni”", () => {
    home.value = { data: undefined, isLoading: true };
    act(() => root!.render(<><HomeDashboard organizationId="o1" firstName="Ana" /><DailyBriefCard userId="u1" organizationId="o1" /></>));
    expect(host.querySelector("[data-metric-card]")).toBeNull();
    expect(host.querySelectorAll(".skeleton").length).toBeGreaterThanOrEqual(6);
    expect(host.querySelectorAll('[data-testid="home-actions-skeleton"] .skeleton')).toHaveLength(4);
  });
});

const job = (portal: string, patch: Partial<LiveJob> = {}): LiveJob => ({
  id: `${patch.property_id ?? "p1"}-${portal}-${patch.created_at ?? "a"}`,
  property_id: "p1",
  portal_key: portal,
  status: "queued",
  enabled: true,
  result_ok: null,
  result_action: null,
  created_at: "2026-12-05T11:59:00.000Z",
  next_attempt_at: "2026-12-05T11:59:00.000Z",
  cancelled_at: null,
  reference: "HB-1528",
  ...patch,
});
const ok = { status: "done", result_ok: true } as const;
const failed = { status: "error", result_ok: false } as const;

describe("Publicare live", () => {
  const now = NOW.getTime();

  it("nu arată nimic fără joburi în curs, nici pentru joburi programate mult mai târziu", () => {
    expect(liveRuns([], {}, now)).toEqual([]);
    expect(liveRuns([job("storia", ok), job("olx", failed)], {}, now)).toEqual([]);
    expect(liveRuns([job("storia", { next_attempt_at: "2026-12-05T18:00:00.000Z" })], {}, now)).toEqual([]);
  });

  it("numără joburile terminate din total și marchează fiecare portal", () => {
    const [run] = liveRuns(
      [
        job("storia", ok),
        job("homezz", failed),
        job("vrexa", { status: "running" }),
        job("imobiliare_ro"),
        // Publicare mai veche a aceleiași proprietăți: nu intră în progres.
        job("lacheie", { ...ok, created_at: "2026-12-05T09:00:00.000Z" }),
      ],
      {},
      now,
    );
    expect(run).toMatchObject({ reference: "HB-1528", total: 4, finished: 2, published: 1, done: false });
    expect(Object.fromEntries(run!.portals.map((p) => [p.key, p.state]))).toEqual({
      homezz: "error",
      imobiliare_ro: "working",
      storia: "ok",
      vrexa: "working",
    });
    expect(livePublishToast(run!)).toBeNull();
  });

  it("anunță la final câte portaluri au primit anunțul, fără retrageri și erori", () => {
    const jobs = [job("storia", ok), job("homezz", ok), job("vrexa", { ...ok, enabled: false }), job("olx", failed)];
    const [run] = liveRuns(jobs, { p1: "2026-12-05T11:58:00.000Z" }, now);
    expect(run).toMatchObject({ total: 4, finished: 4, published: 2, done: true });
    expect(livePublishToast(run!)).toBe("HB-1528 publicat pe 2 portaluri");
    const [single] = liveRuns([job("storia", ok)], { p1: "2026-12-05T11:58:00.000Z" }, now);
    expect(livePublishToast(single!)).toBe("HB-1528 publicat pe 1 portal");
    const [none] = liveRuns([job("olx", failed)], { p1: "2026-12-05T11:58:00.000Z" }, now);
    expect(livePublishToast(none!)).toBeNull();
  });

  it("cardul apare doar cu joburi active, arată progresul, anunță o singură dată și dispare după final", () => {
    vi.useFakeTimers({ now: NOW });
    const announce = vi.fn();
    function Card({ jobs }: { jobs: LiveJob[] }) {
      return <LivePublishView runs={useLiveRuns(jobs, announce)} />;
    }
    const card = () => host.querySelector('[data-testid="live-publish"]');

    act(() => root!.render(<Card jobs={[job("storia", ok)]} />));
    expect(card()).toBeNull();

    act(() => root!.render(<Card jobs={[job("storia", ok), job("homezz"), job("vrexa")]} />));
    expect(card()!.textContent).toContain("HB-1528");
    expect(card()!.querySelector("[data-live-progress]")!.textContent).toBe("1 / 3");
    expect(card()!.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe("1");
    expect((card()!.querySelector(".live-bar__fill") as HTMLElement).style.getPropertyValue("--progress")).toBe(String(1 / 3));
    expect(card()!.querySelector('[data-portal="storia"] .check-pop')).not.toBeNull();
    expect(card()!.querySelector('[data-portal="homezz"] .check-pop')).toBeNull();
    expect(announce).not.toHaveBeenCalled();

    const finished = [job("storia", ok), job("homezz", ok), job("vrexa", failed)];
    act(() => root!.render(<Card jobs={finished} />));
    expect(card()!.querySelector("[data-live-progress]")!.textContent).toBe("3 / 3");
    expect(card()!.querySelector('[data-portal="vrexa"]')!.getAttribute("data-state")).toBe("error");
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("HB-1528 publicat pe 2 portaluri");

    act(() => root!.render(<Card jobs={[...finished]} />));
    expect(announce).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(LIVE_LINGER_MS - 100));
    expect(card()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(200));
    expect(card()).toBeNull();
  });
});

describe("liste: skeleton la încărcare", () => {
  it("componentele comune de încărcare folosesc clasa .skeleton", () => {
    act(() => root!.render(<><ListSkeleton rows={3} /><CardGridSkeleton count={2} /></>));
    expect(host.querySelectorAll(".skeleton").length).toBeGreaterThan(10);
    expect(host.querySelector(".animate-pulse, .animate-spin")).toBeNull();
  });

  it("Proprietăți, Clienți, Cereri, Ansambluri și Leaduri arată skeleton, nu spinner", () => {
    const route = (name: string) => readFileSync(`src/routes/_authenticated/${name}.tsx`, "utf8");
    for (const name of ["app.properties.index", "app.contacts.index", "app.requests"]) {
      expect(route(name), name).toMatch(/isLoading[^?]*\? \(?\s*<ListSkeleton/);
    }
    expect(route("app.leads")).toMatch(/isLoading \? \(\s*<CardGridSkeleton/);
    expect(route("app.leads")).not.toContain("InlineLoading");
    expect(route("app.developments.index")).toMatch(/pendingComponent:[^,]*<ListSkeleton/);
  });

  it("doar primele 12 rânduri ale unei liste intră animat", () => {
    expect(ANIMATED_ROWS).toBe(12);
    expect(rowIn(11)).toBe("anim-in");
    expect(rowIn(12)).toBeUndefined();
  });
});

describe("mișcare redusă și durate", () => {
  it("regulile CSS opresc toate animațiile CRM-ului", () => {
    expect(crmReduced).toContain(".page-in, .check-pop, .status-spin { animation: none; }");
    expect(crmReduced).toContain(".row-hover, .live-bar__fill { transition: none; }");
    expect(crmReduced).toContain(".row-hover:hover, .row-hover:focus-within { transform: none; }");
    expect(crmReduced).toMatch(/\[data-app-shell\] \*[^{]*\{ animation-duration: \.01ms !important; animation-iteration-count: 1 !important; transition-duration: \.01ms !important; \}/);
    expect(css).toContain(".ai-robot, .ai-robot * { animation: none !important; }");
  });

  it("animă doar transform și opacity, iar tranziția între pagini folosește durata scurtă", () => {
    const frames = [...crmCss.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)];
    expect(frames.length).toBeGreaterThanOrEqual(3);
    for (const [frame, body] of frames) {
      const props = [...body!.matchAll(/([\w-]+):/g)].map((m) => m[1]);
      // Singura excepție aprobată: bifa din <SuccessCheck> se desenează pe contur.
      if (frame.startsWith("@keyframes success-draw ")) expect(props).toEqual(["stroke-dashoffset", "stroke-dashoffset"]);
      else expect(props.every((prop) => prop === "transform" || prop === "opacity"), body).toBe(true);
    }
    expect(crmCss).toContain(".page-in { animation: page-in var(--dur-fast) var(--ease-out) both; }");
    expect(crmCss).toContain("translateY(8px)");
    expect(css).toMatch(/--dur-fast:\s*(0?\.2s|200ms)/);
  });

  it("tranziția între pagini pornește la schimbarea paginii, fără remontare, și lipsește la mișcare redusă", () => {
    act(() => root!.render(<PageTransition pageKey="/app"><input data-keep /></PageTransition>));
    const wrapper = host.querySelector("[data-page-transition]")!;
    const input = host.querySelector("[data-keep]");
    expect(wrapper.classList.contains("page-in")).toBe(true);
    wrapper.classList.remove("page-in");
    act(() => root!.render(<PageTransition pageKey="/app/leads"><input data-keep /></PageTransition>));
    expect(wrapper.classList.contains("page-in")).toBe(true);
    expect(host.querySelector("[data-keep]")).toBe(input);

    act(() => root!.unmount());
    reduced = true;
    root = createRoot(host);
    act(() => root!.render(<PageTransition pageKey="/app"><p>conținut</p></PageTransition>));
    expect(host.querySelector(".page-in")).toBeNull();
    expect(host.textContent).toBe("conținut");
  });
});

describe("butonul de salvare", () => {
  it("arată „Se salvează…”, apoi bifa de confirmare 1,5 secunde", () => {
    vi.useFakeTimers();
    const button = () => host.querySelector("button")!;
    act(() => root!.render(<StatusButton pending={false}>Salvează</StatusButton>));
    expect(button().textContent).toBe("Salvează");
    expect(button().querySelector("svg")).toBeNull();

    act(() => root!.render(<StatusButton pending>Salvează</StatusButton>));
    expect(button().textContent).toBe("Se salvează…");
    expect(button().disabled).toBe(true);
    expect(button().querySelector(".status-spin")).not.toBeNull();

    act(() => root!.render(<StatusButton pending={false}>Salvează</StatusButton>));
    expect(button().textContent).toBe("Salvează");
    expect(button().querySelector("[data-success-check]")).not.toBeNull();
    expect(STATUS_CONFIRM_MS).toBe(1500);
    act(() => void vi.advanceTimersByTime(STATUS_CONFIRM_MS));
    expect(button().querySelector("[data-success-check]")).toBeNull();
  });

  it("nu confirmă o salvare eșuată", () => {
    act(() => root!.render(<StatusButton pending pendingLabel="Se publică…">Publică</StatusButton>));
    expect(host.querySelector("button")!.textContent).toBe("Se publică…");
    act(() => root!.render(<StatusButton pending={false} failed>Publică</StatusButton>));
    expect(host.querySelector("[data-success-check], .check-pop")).toBeNull();
  });
});
