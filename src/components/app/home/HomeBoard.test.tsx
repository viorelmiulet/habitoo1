// @vitest-environment jsdom
// WB2 — pagina Acasă randată: cifre și funcții pe roluri, fără date, eroare la un card, „reducere mișcare”.
// Numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, hash, search, params, children, ...rest }: Record<string, unknown>) => {
      const query = search ? `?${new URLSearchParams(Object.entries(search as Record<string, unknown>).map(([key, value]) => [key, String(value)])).toString()}` : "";
      const path = String(to).replace("$id", String((params as { id?: string } | undefined)?.id ?? "$id"));
      return React.createElement("a", { href: `${path}${query}${hash ? `#${String(hash)}` : ""}`, ...rest }, children as React.ReactNode);
    },
    useRouterState: () => "/app",
  };
});
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined, isPending: true, isError: false, refetch: vi.fn() }) }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-start")>()), useServerFn: () => vi.fn() }));
vi.mock("@/lib/home-frame.functions", () => ({ getHomeFrame: {}, getPlatformHome: {} }));
// „Notița zilei” citește notița utilizatorului; aici primește una inventată, fără rețea.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u-inventat" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { content: "Notiță inventată" } }) }) }), upsert: async () => ({ error: null }) }),
  },
}));
vi.mock("@/hooks/use-agency-leads-view", () => ({ useAgencyLeadsView: () => ({ canToggle: false, showAgency: false, setShowAgency: vi.fn(), ownUserId: null }) }));

import { agencyNavFor, superadminNav } from "@/components/app/AppSidebar";
import { filterAiNavigation } from "@/components/app/sidebar-navigation";
import { dayBounds, type HomeFrameData, type PlatformHomeData } from "@/lib/home-frame";
import { AgencyHomeView } from "./AgencyHome";
import { PlatformHomeView } from "./PlatformHome";

const NOW = new Date(2026, 11, 29, 15, 45);
const at = (h: number, m = 0) => new Date(2026, 11, 29, h, m).toISOString();
const DAYS = dayBounds(NOW);
const FULL: HomeFrameData = {
  leads: 4, oldestNewLeadAt: at(13, 40), viewingsToday: 2, contracts: 1, matches: 7, noDescription: 2,
  viewings: [{ id: "v1", at: at(16, 30), title: "Vizionare inventată", done: false, propertyId: "p1", propertyTitle: "apartament inventat", zone: "Zona Test", address: "Strada Exemplu 1", person: "Client Fictiv", phone: "0700 000 000" }],
  agenda: [{ id: "a1", at: at(16, 30), title: "Vizionare, Zona Test", note: "cu Client Fictiv" }],
  };
const EMPTY: HomeFrameData = { leads: 0, oldestNewLeadAt: null, viewingsToday: 0, contracts: 0, matches: 0, noDescription: 0, viewings: [], agenda: [] };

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
});

const retry = vi.fn();
function agency(props: Partial<Parameters<typeof AgencyHomeView>[0]> = {}) {
  retry.mockClear();
  render(<AgencyHomeView firstName="Ana" agencyName="Agenția Inventată" groups={agencyNavFor(true)} data={FULL} loading={false} failed={false} onRetry={retry} now={NOW} days={DAYS} habi onHabi={() => undefined} {...props} />);
}
const figures = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-figure]")].map((el) => [el.dataset["figure"], el.textContent]));
const card = (key: string) => document.querySelector<HTMLElement>(`[data-figure-card="${key}"]`)!;
const quick = () => [...document.querySelectorAll<HTMLElement>("[data-quick]")].map((el) => el.dataset["quick"]);
const text = (testId: string) => document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? "";

describe("WB2 — Acasă, agenție", () => {
  it("un singur h1, rândul cu agenția și data, cele patru cifre care deschid pagina lor", () => {
    agency();
    expect([...document.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Bună, Ana"]);
    expect(document.querySelector(".hb-sub")?.textContent).toBe("Agenția Inventată, marți, 29 decembrie");
    expect(figures()).toEqual({ leads: "4", viewings: "2", contracts: "1", matches: "7" });
    expect(["leads", "viewings", "contracts", "matches"].map((key) => card(key).getAttribute("href"))).toEqual(["/app/leads?stage=new", "/app/calendar", "/app/contracts", "/app/potriviri-noi"]);
    expect(card("leads").getAttribute("aria-label")).toBe("4 lead-uri noi. Deschide Lead-uri");
    for (const key of ["leads", "viewings", "contracts", "matches"]) expect(card(key).querySelectorAll(".hb-ic.hb-ic-m svg")).toHaveLength(1);
  });

  it("vizionarea următoare are „Traseu” și „Sună” doar cu adresă, respectiv telefon", () => {
    agency();
    const next = document.querySelector('[data-testid="home-next-viewing"]')!;
    expect(next.querySelector("strong")?.textContent).toBe("16:30");
    expect(next.querySelector("b")?.textContent).toBe("Vizionare, apartament inventat");
    expect(next.querySelector("p")?.textContent).toBe("Zona Test, cu Client Fictiv, în 45 de minute");
    expect([...next.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Vizionare, apartament inventat", "/app/properties/p1"],
      ["Traseu", "https://www.google.com/maps/search/?api=1&query=Strada%20Exemplu%201"],
      ["Sună", "tel:0700000000"],
    ]);
    agency({ data: { ...FULL, viewings: [{ ...FULL.viewings![0]!, address: null, phone: null, propertyId: null }] } });
    expect(document.querySelectorAll('[data-testid="home-next-viewing"] a')).toHaveLength(0);
  });

  it("administratorul și agentul văd funcțiile rolului lor; funcțiile AI oprite și Habi oprit lipsesc", () => {
    agency();
    expect(quick()).toContain("/app/team");
    expect(quick().slice(-2)).toEqual(["habi", "/app/notifications"]);
    expect(quick()).not.toContain("/app");
    expect(quick()).not.toContain("/app/whatsapp");
    agency({ groups: agencyNavFor(false) });
    expect(quick()).not.toContain("/app/team");
    expect(document.querySelector('[data-quick="/app/settings"]')?.textContent).toBe("Profilul meu");
    agency({ groups: filterAiNavigation(agencyNavFor(true), { ai_media: false, ai_floor_planner: false } as never), habi: false });
    expect(quick()).not.toContain("/app/ai-media");
    expect(quick()).not.toContain("/app/floor-planner");
    expect(quick()).not.toContain("habi");
    for (const tile of document.querySelectorAll("[data-quick]")) expect(tile.querySelectorAll(".hb-ic svg")).toHaveLength(1);
  });

  it("„Te așteaptă” și programul arată datele primite", () => {
    agency();
    expect([...document.querySelectorAll('[data-testid="home-waiting"] [data-row]')].map((row) => [row.getAttribute("data-row"), row.getAttribute("href")])).toEqual([["leads", "/app/leads?stage=new"], ["contracts", "/app/contracts"], ["matches", "/app/potriviri-noi"], ["descriptions", "/app/properties"]]);
    expect(text("home-program")).toContain("16:30");
    expect(text("home-program")).toContain("Vizionare, Zona Test");
  });

  it("AC1: „Notița zilei” stă în locul graficului cu lead-uri, la administrator și la agent; graficul nu mai apare", async () => {
    for (const groups of [agencyNavFor(true), agencyNavFor(false)]) {
      agency({ groups });
      await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
      // Coloana din dreapta: „Te așteaptă”, „Programul de azi”, apoi notița, pe locul fostului grafic.
      const right = document.querySelectorAll(".hb-cols > .hb-col")[1]!;
      expect([...right.children].map((child) => child.getAttribute("data-testid"))).toEqual(["home-waiting", "home-program", "home-note"]);
      const note = right.querySelector<HTMLElement>('[data-testid="home-note"]')!;
      expect(note.className).toBe("hb-card hb-box");
      expect(note.style.getPropertyValue("--i")).toBe("7");
      expect(note.querySelector("h2.hb-h2")?.textContent).toBe("Notița zilei");
      expect(note.querySelector("textarea")?.value).toBe("Notiță inventată");
      expect(document.querySelector('[data-testid="home-chart"]')).toBeNull();
      expect(document.querySelector(".hb-ch")).toBeNull();
      expect(document.body.textContent).not.toContain("Lead-uri în ultimele 7 zile");
      expect(document.querySelectorAll('[data-testid="home-note"]')).toHaveLength(1);
    }
  });

  it("fără date: zero adevărat, card care oferă programarea unei vizionări și liste goale, fără „Reîncearcă”", () => {
    agency({ data: EMPTY });
    expect(figures()).toEqual({ leads: "0", viewings: "0", contracts: "0", matches: "0" });
    const next = document.querySelector('[data-testid="home-next-viewing"]')!;
    expect(next.textContent).toContain("Nicio vizionare programată");
    expect(next.querySelector("a")?.getAttribute("href")).toBe("/app/activities?new=true");
    expect(next.querySelector("a")?.textContent).toBe("Programează o vizionare");
    expect(text("home-waiting")).toContain("Nimic nu te așteaptă acum.");
    expect(text("home-program")).toContain("Nicio activitate pentru azi.");
    expect(document.body.textContent).not.toContain("Reîncearcă");
  });

  it("eroare la un card: „–” și „Reîncearcă” doar acolo, restul rămâne, nicio cifră falsă de zero", () => {
    const { contracts: _contracts, ...rest } = FULL;
    agency({ data: rest });
    expect(figures()).toEqual({ leads: "4", viewings: "2", contracts: "–", matches: "7" });
    expect(card("contracts").tagName).toBe("DIV");
    expect(card("leads").tagName).toBe("A");
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("button.hb-retry")];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["Reîncearcă: de semnat"]);
    act(() => buttons[0]?.click());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(text("home-program")).toContain("Vizionare, Zona Test");
  });

  it("cererea întreagă eșuată: toate cifrele „–”, fără zero, iar „Toate funcțiile” rămâne", () => {
    agency({ data: undefined, failed: true });
    expect(figures()).toEqual({ leads: "–", viewings: "–", contracts: "–", matches: "–" });
    expect(document.querySelectorAll("button.hb-retry").length).toBeGreaterThanOrEqual(6);
    expect(quick().length).toBeGreaterThan(10);
    agency({ data: undefined, loading: true });
    expect(figures()).toEqual({ leads: "–", viewings: "–", contracts: "–", matches: "–" });
    expect(document.querySelectorAll("button.hb-retry")).toHaveLength(0);
    expect(card("leads").getAttribute("aria-busy")).toBe("true");
  });
});

describe("WB2 — Acasă platformă", () => {
  const DATA: PlatformHomeData = {
    registrations: 3, subscriptions: 2, tickets: 5, portals: 4,
    tasks: [{ kind: "registration", id: "r1", title: "Firma Test cere înscrierea", note: "Firma este verificată la ANAF", at: at(9) }, { kind: "ticket", id: "t1", title: "Tichet: întrebare inventată", note: null, at: at(15, 25) }],
    lastSignIns: [1, 2, 0, 3, 2, 0, 1],
  };
  const platform = (data: PlatformHomeData | undefined, failed = false) => render(<PlatformHomeView groups={superadminNav} data={data} loading={false} failed={failed} onRetry={retry} now={NOW} days={DAYS} />);

  it("cele patru cifre, toate paginile platformei, cele mai vechi cereri și graficul numit după ce arată", () => {
    platform(DATA);
    expect(document.querySelector("h1")?.textContent).toBe("Administrare platformă");
    expect(figures()).toEqual({ registrations: "3", subscriptions: "2", tickets: "5", portals: "4" });
    expect(["registrations", "subscriptions", "tickets", "portals"].map((key) => card(key).getAttribute("href"))).toEqual(["/superadmin/agencies#cereri-inscriere", "/superadmin/cereri-abonament", "/superadmin/support", "/superadmin/portals"]);
    expect(quick()).toHaveLength(superadminNav.slice(1).flatMap((group) => group.items).length);
    expect([...document.querySelectorAll('[data-testid="platform-tasks"] [data-row]')].map((row) => row.textContent)).toEqual(["Firma Test cere înscriereaFirma este verificată la ANAF", "Tichet: întrebare inventatăAcum 20 de minute"]);
    expect(text("home-chart")).toContain("Ultima intrare în cont, pe zile");
    expect(text("home-chart")).not.toContain("Agenții active pe zi");
  });

  it("fără cereri și cu o cifră necunoscută: listă goală, „–” cu „Reîncearcă” doar la cifra lipsă", () => {
    platform({ registrations: 0, subscriptions: 0, portals: 0, tasks: [], lastSignIns: [0, 0, 0, 0, 0, 0, 0] });
    expect(figures()).toEqual({ registrations: "0", subscriptions: "0", tickets: "–", portals: "0" });
    expect(text("platform-tasks")).toContain("Nicio cerere în așteptare.");
    expect([...document.querySelectorAll("button.hb-retry")].map((button) => button.getAttribute("aria-label"))).toEqual(["Reîncearcă: tichete deschise"]);
  });
});

describe("WB2 — mișcare", () => {
  const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

  it("cardurile, iconițele și coloanele graficului vin pe rând, cu duratele din model", () => {
    agency();
    expect(["leads", "viewings", "contracts", "matches"].map((key) => card(key).style.getPropertyValue("--i"))).toEqual(["0", "1", "2", "3"]);
    expect([...document.querySelectorAll<HTMLElement>("[data-quick]")].slice(0, 3).map((tile) => tile.style.getPropertyValue("--i"))).toEqual(["0", "1", "2"]);
    // Graficul a rămas numai pe Acasă platformă.
    render(<PlatformHomeView groups={superadminNav} data={{ lastSignIns: [1, 2, 0, 3, 2, 0, 1] }} loading={false} failed={false} onRetry={retry} now={NOW} days={DAYS} />);
    expect([...document.querySelectorAll<HTMLElement>(".hb-ch i")].map((bar) => bar.style.getPropertyValue("--i"))).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    expect(css).toContain("animation: hb-in .5s cubic-bezier(.2, 1.1, .4, 1) both; animation-delay: calc(var(--i, 0) * 55ms);");
    expect(css).toContain("animation: hb-pin .5s cubic-bezier(.2, 1.5, .4, 1) both; animation-delay: calc(var(--i, 0) * 32ms + .15s);");
    expect(css).toContain("animation: hb-gr .7s cubic-bezier(.2, 1.2, .4, 1) both; animation-delay: calc(var(--i, 0) * 70ms + .2s);");
  });

  it("cu „reducere mișcare” nu se mișcă nimic: regula oprește cardurile, iconițele și coloanele", () => {
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("Acasă își aduce singură cardurile")));
    expect(reduced).toContain(".hb-card, .hb-q, .hb-ch i, .hb-kpi { animation: none !important; transition: none !important; }");
    expect(reduced).toContain(".hb-ic, .hb-ic *");
  });
});
