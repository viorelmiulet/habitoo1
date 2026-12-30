// @vitest-environment jsdom
/**
 * TR1 — Turul cu Habi: cine îl vede și când, ce listă primește, întrerupere și reluare, clic pe altă opțiune,
 * tastatura, opțiune lipsă, „Am o întrebare” și „Arată pagina”. Numai date inventate; niciun apel real către AI.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/hooks/use-session";
import { agencyNavFor, type NavGroup } from "@/components/app/AppSidebar";
import { filterAiNavigation } from "@/components/app/sidebar-navigation";
import { emptyAiFeatureMap } from "@/lib/ai/features/keys";
import { resetAssistantStore, setAssistantAvailable } from "@/components/app/ai-bubble/assistant-store";
import { HabiTourProvider } from "./HabiTour";
import { TourInviteRow } from "./TourInviteRow";
import { habiTourActive, requestHabiTour, resetHabiTourStore } from "./tour-store";

const mock = vi.hoisted(() => ({
  path: "/app",
  auto: true,
  records: new Map<string, string>(),
  claims: 0,
  marks: [] as { id: string; completed: boolean }[],
  guideActive: false,
  guidePaths: ["/app/properties"],
  launched: [] as string[],
  launchOptions: [] as unknown[],
  exit: "done" as "done" | "stopped",
  asks: [] as { message: string }[],
  credits: { used: 3, limit: 300 } as { used: number; limit: number } | null,
  answer: { status: "ok", answer: "Aici vezi tot ce ai de făcut azi.", warnings: [], conversationId: null } as Record<string, unknown>,
  menu: { opens: 0, closes: 0 },
}));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useLocation: (options?: { select?: (location: { pathname: string }) => unknown }) => (options?.select ? options.select({ pathname: mock.path }) : { pathname: mock.path }),
}));
vi.mock("@tanstack/react-start", async (original) => ({ ...(await original<Record<string, unknown>>()), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/onboarding.functions", () => ({
  getGuideProgress: async () => ({ autoStart: mock.auto, progress: [...mock.records].map(([guide_id, status]) => ({ guide_id, status })) }),
}));
vi.mock("@/lib/habi-tour/habi-tour.functions", () => ({
  claimHabiTour: async () => {
    mock.claims += 1;
    if (!mock.auto || mock.records.has("tur-web")) return false;
    mock.records.set("tur-web", "seen");
    return true;
  },
  markHabiTour: async ({ data }: { data: { id: string; completed: boolean } }) => {
    mock.marks.push(data);
    mock.records.set(data.id, data.completed || mock.records.get(data.id) === "completed" ? "completed" : "skipped");
    return { ok: true };
  },
}));
vi.mock("@/lib/ai/ai.functions", () => ({
  sendAiMessage: async ({ data }: { data: { message: string } }) => {
    mock.asks.push(data);
    return mock.answer;
  },
}));
vi.mock("@/lib/ai/credits/credits.functions", () => ({ getMyAiCredits: async () => mock.credits }));
vi.mock("@/components/app/OnboardingTour", () => ({
  useOnboardingTour: () => ({
    available: true,
    hasCurrent: false,
    start: () => {},
    guideActive: mock.guideActive,
    hasGuideAt: (path: string) => mock.guidePaths.includes(path),
    launchAt: (path: string, options?: unknown) => {
      mock.launched.push(path);
      mock.launchOptions.push(options);
      return true;
    },
    exit: () => mock.exit,
  }),
}));

const allOn = Object.fromEntries(Object.keys(emptyAiFeatureMap()).map((key) => [key, true])) as ReturnType<typeof emptyAiFeatureMap>;
const menuFor = (admin: boolean, features = allOn) => filterAiNavigation(agencyNavFor(admin), features);
const person = (role: "agent" | "agency_admin", name = "Ana Exemplu") =>
  ({ userId: `u-${role}`, role, isAdmin: role === "agency_admin", profile: { id: `u-${role}`, full_name: name }, organization: { id: "org-exemplu", name: "Agenția Exemplu" }, impersonation: null }) as unknown as CurrentUser;

const clicks: string[] = [];
/** Meniul și bara de sus, reduse la ce caută turul: câte un element pentru fiecare opțiune. */
function Frame({ groups, habi = true, without = [] as string[] }: { groups: NavGroup[]; habi?: boolean; without?: string[] }) {
  const rows = groups.flatMap((group) => group.items);
  return (
    <div>
      <button type="button" id="inainte-de-tur">Buton din pagină</button>
      <div className="hb-menu">
        <nav className="hb-nav">
          {rows.map((item) =>
            without.includes(item.icon) ? null : (
              <a key={item.icon} href={String(item.to)} data-tour-key={item.icon} onClick={() => clicks.push(item.icon)}>{item.label}</a>
            ),
          )}
          {habi && !without.includes("habi") ? <button type="button" data-tour-key="habi" onClick={() => clicks.push("habi")}>Habi</button> : null}
        </nav>
      </div>
      <header>
        {["q", "add", "bell"].map((key) => (without.includes(key) ? null : <button key={key} type="button" data-tour-key={key} onClick={() => clicks.push(key)}>{key}</button>))}
      </header>
      <TourInviteRow />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root | null = null;
let client: QueryClient;
type Options = { user?: CurrentUser; groups?: NavGroup[]; habi?: boolean; without?: string[] };
async function mount(options: Options = {}) {
  const user = options.user ?? person("agency_admin");
  const groups = options.groups ?? menuFor(user.isAdmin);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(host);
  const draw = () =>
    act(async () =>
      root?.render(
        <QueryClientProvider client={client}>
          <HabiTourProvider user={user} groups={groups} openMenu={() => { mock.menu.opens += 1; }} closeMenu={() => { mock.menu.closes += 1; }}>
            <Frame groups={groups} habi={options.habi ?? true} without={options.without ?? []} />
          </HabiTourProvider>
        </QueryClientProvider>,
      ),
    );
  await draw();
  return draw;
}
async function unmount() {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
}
const wait = (ms = 60) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const say = () => document.querySelector<HTMLElement>(".tr-layer .tr-say");
const title = () => say()?.querySelector("h1, h2")?.textContent ?? null;
const text = () => say()?.querySelector("p")?.textContent ?? null;
function button(name: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>(".tr-layer button, [data-testid='tour-invite-row'] button")).find((el) => (el.getAttribute("aria-label") ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`lipsește butonul „${name}”`);
  return found;
}
const hasButton = (name: string) => Array.from(document.querySelectorAll(".tr-layer button")).some((el) => el.textContent?.trim() === name);
const press = async (name: string) => { await act(async () => button(name).click()); await wait(20); };
const key = async (name: string, target: EventTarget = document.activeElement ?? document.body) => {
  await act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });
  await wait(20);
};
/** Turul pornit singur pe Acasă, până la ecranul de început. */
async function autoStart(options: Options = {}) {
  const draw = await mount(options);
  await wait(900);
  return draw;
}
/** Parcurge turul de la opțiunea curentă până la final și întoarce titlurile văzute. */
async function walk(): Promise<string[]> {
  const seen: string[] = [];
  for (let guard = 0; guard < 60; guard += 1) {
    const kind = say()?.getAttribute("data-tour-say");
    if (!kind || kind === "welcome") break;
    if (kind === "break") {
      await press("Continuăm");
      continue;
    }
    seen.push(title() ?? "");
    await press("Înainte");
  }
  return seen;
}

beforeEach(() => {
  Object.assign(mock, { path: "/app", auto: true, claims: 0, marks: [], guideActive: false, guidePaths: ["/app/properties"], launched: [], launchOptions: [], exit: "done", asks: [], credits: { used: 3, limit: 300 }, menu: { opens: 0, closes: 0 } });
  mock.answer = { status: "ok", answer: "Aici vezi tot ce ai de făcut azi.", warnings: [], conversationId: null };
  mock.records.clear();
  clicks.length = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  // jsdom nu așază nimic pe ecran: fiecare opțiune primește un loc inventat, ca un rând de meniu.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rect = (x: number, y: number, w: number, h: number) => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;
    if (!this.hasAttribute("data-tour-key")) return rect(0, 0, 0, 0);
    const index = Array.from(document.querySelectorAll("[data-tour-key]")).indexOf(this);
    return rect(10, 74 + (index % 12) * 46, 243, 46);
  });
  resetHabiTourStore();
  resetAssistantStore();
  setAssistantAvailable(true);
  window.localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  if (root) await unmount();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("pornirea turului", () => {
  it("utilizator nou, administrator: pornește singur pe Acasă, o singură dată, cu lista lui", async () => {
    await autoStart();
    expect(say()?.getAttribute("role")).toBe("dialog");
    expect(say()?.getAttribute("aria-label")).toBe("Turul aplicației");
    expect(title()).toBe("Bună, Ana! Facem un tur?");
    expect(text()).toBe("Îți arăt pe rând cele 25 de opțiuni. Te oprești când vrei, iar eu țin minte unde am rămas.");
    expect(Array.from(document.querySelectorAll(".tr-cp")).map((el) => el.textContent)).toEqual(["Pornire6 opțiuni", "Vânzări6 opțiuni", "Organizare2 opțiuni", "Piață și marketing5 opțiuni", "Cont6 opțiuni"]);
    expect(mock.claims).toBe(1);
    // În timpul turului robotul din colț nu se vede: el este ghidul.
    expect(habiTourActive()).toBe(true);
    expect(document.documentElement.hasAttribute("data-habi-tour")).toBe(true);

    await press("Mai târziu");
    expect(say()).toBeNull();
    expect(habiTourActive()).toBe(false);
    expect(document.documentElement.hasAttribute("data-habi-tour")).toBe(false);
    expect(mock.marks).toEqual([{ id: "tur-web", completed: false }]);

    // „Mai târziu” nu îl mai pornește singur, nici pe alt calculator.
    await unmount();
    await autoStart();
    expect(say()).toBeNull();
    expect(mock.claims).toBe(1);
  });

  it("utilizator vechi, care a văzut turul vechi: pornește o dată, fiind versiunea 2.0", async () => {
    mock.records.set("first-steps", "completed");
    mock.records.set("properties-list", "skipped");
    await autoStart();
    expect(title()).toBe("Bună, Ana! Facem un tur?");
    expect(mock.records.get("tur-web")).toBe("seen");
  });

  it("nu pornește pe altă pagină și nici peste o fereastră deschisă", async () => {
    mock.path = "/app/properties";
    const draw = await autoStart();
    expect(say()).toBeNull();
    expect(mock.claims).toBe(0);

    mock.path = "/app";
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    await draw();
    await wait(1600);
    expect(say()).toBeNull();
    expect(mock.claims).toBe(0);

    dialog.remove();
    await wait(900);
    expect(title()).toBe("Bună, Ana! Facem un tur?");
  });

  it("cine a oprit ghidurile automate vede numai rândul de pe Acasă, pe care îl închide definitiv", async () => {
    mock.auto = false;
    await autoStart();
    expect(say()).toBeNull();
    expect(mock.claims).toBe(0);
    const row = document.querySelector("[data-testid='tour-invite-row']");
    expect(row?.querySelector("p")?.textContent).toBe("Vrei un tur? Ți-l fac eu.");

    await press("Nu mai arăta");
    expect(document.querySelector("[data-testid='tour-invite-row']")).toBeNull();
    expect(mock.marks).toEqual([{ id: "tur-web:rand", completed: false }]);
    await unmount();
    await autoStart();
    expect(document.querySelector("[data-testid='tour-invite-row']")).toBeNull();
    expect(say()).toBeNull();
  });

  it("din rând, turul pornește la cerere și rândul nu mai apare", async () => {
    mock.auto = false;
    await autoStart();
    await press("Începe turul");
    expect(title()).toBe("Bună, Ana! Facem un tur?");
    expect(document.querySelector("[data-testid='tour-invite-row']")).toBeNull();
    await key("Escape");
    expect(say()).toBeNull();
    expect(document.querySelector("[data-testid='tour-invite-row']")).toBeNull();
  });

  it("superadminul intrat în contul altcuiva nu primește turul", async () => {
    await autoStart({ user: { ...person("agency_admin"), impersonation: { by: "sa" } } as unknown as CurrentUser });
    expect(say()).toBeNull();
    expect(mock.claims).toBe(0);
    await act(async () => requestHabiTour());
    expect(say()).toBeNull();
  });
});

describe("lista fiecărui utilizator", () => {
  it("agentul trece prin 24 de opțiuni, fără „Agenți”, cu „Profilul meu” la final", async () => {
    await autoStart({ user: person("agent", "Dan Exemplu") });
    expect(title()).toBe("Bună, Dan! Facem un tur?");
    expect(text()).toContain("cele 24 de opțiuni");
    expect(document.querySelector(".tr-cp[data-part='cont']")?.textContent).toBe("Cont5 opțiuni");
    await press("Începe turul");
    const seen = await walk();
    expect(seen.length).toBe(24);
    expect(seen).not.toContain("Agenți");
    expect(seen).not.toContain("Setări agenție");
    expect(seen.at(-1)).toBe("Profilul meu");
    expect(title()).toBe("Gata, știi unde e tot");
    expect(text()).toBe("Mă găsești în meniu. Poți relua orice parte de aici.");
    expect(mock.marks.filter((entry) => entry.completed).map((entry) => entry.id)).toEqual(["tur-web:pornire", "tur-web:vanzari", "tur-web:organizare", "tur-web:piata", "tur-web:cont", "tur-web"]);
    await press("Încep lucrul");
    expect(say()).toBeNull();
  });

  it("administratorul vede „Agenți” și „Setări agenție”, cu textele din model", async () => {
    await autoStart();
    await act(async () => document.querySelector<HTMLButtonElement>(".tr-cp[data-part='cont']")?.click());
    const seen = await walk();
    expect(seen).toEqual(["Comisioane", "Rapoarte", "Obiective", "Agenți", "Tichetele mele", "Setări agenție"]);
  });

  it("funcțiile oprite pentru agenție și asistentul oprit nu apar, iar numerele urmează lista", async () => {
    const groups = menuFor(true, emptyAiFeatureMap());
    const count = groups.flatMap((group) => group.items).length + 3;
    expect(count).toBeLessThan(24);
    setAssistantAvailable(false);
    await autoStart({ groups, habi: false });
    expect(text()).toContain(count >= 20 ? `cele ${count} de opțiuni` : `cele ${count} opțiuni`);
    await press("Începe turul");
    const seen = await walk();
    expect(seen.length).toBe(count);
    expect(seen).not.toContain("Habi");
    expect(seen).not.toContain("Studio AI");
    // Asistent oprit: „Am o întrebare” nu apare nicăieri, iar turul nu a cerut nimic de la AI.
    expect(mock.asks).toEqual([]);
  });
});

describe("întrerupere și reluare", () => {
  it("oprit după prima parte, turul continuă pe alt calculator de la partea următoare", async () => {
    await autoStart();
    await press("Începe turul");
    expect(title()).toBe("Acasă");
    for (let index = 0; index < 6; index += 1) await press("Înainte");
    expect(say()?.getAttribute("data-tour-say")).toBe("break");
    expect(say()?.querySelector("small")?.textContent).toBe("1 din 5 părți");
    expect(title()).toBe("Pornire: gata");
    expect(text()).toBe("Mergem la „Vânzări”? Sunt 6 opțiuni.");
    await press("Mă opresc aici");
    expect(say()).toBeNull();
    expect(mock.records.get("tur-web:pornire")).toBe("completed");

    // Alt calculator: aceleași înregistrări de pe server, nimic ținut în browser.
    await unmount();
    window.localStorage.clear();
    await autoStart();
    expect(say()).toBeNull();
    await act(async () => requestHabiTour());
    expect(title()).toBe("Continuăm turul?");
    expect(document.querySelector(".tr-cp[data-part='pornire']")?.textContent).toBe("PornireVăzut");
    expect(document.querySelector(".tr-cp[data-part='vanzari']")?.textContent).toBe("Vânzări6 opțiuni");
    await press("Începe turul");
    expect(title()).toBe("Proprietăți");
  });

  it("oprit la mijlocul unei părți, partea rămâne nevăzută și se reia de la începutul ei", async () => {
    await autoStart();
    await press("Începe turul");
    await press("Înainte");
    await press("Înainte");
    await press("Oprește turul");
    expect(say()).toBeNull();
    expect(mock.records.has("tur-web:pornire")).toBe(false);
    await act(async () => requestHabiTour());
    expect(title()).toBe("Bună, Ana! Facem un tur?");
    await press("Începe turul");
    expect(title()).toBe("Acasă");
  });

  it("orice parte se reia din ecranul de început", async () => {
    await autoStart();
    await act(async () => document.querySelector<HTMLButtonElement>(".tr-cp[data-part='organizare']")?.click());
    expect(title()).toBe("Calendar");
    expect(say()?.querySelector(".tr-pg")?.getAttribute("aria-label")).toBe("1 din 2");
  });
});

describe("în timpul turului", () => {
  it("clicul pe altă opțiune îl duce pe Habi la ea, fără să părăsească pagina", async () => {
    await autoStart();
    await press("Începe turul");
    const row = document.querySelector<HTMLElement>("[data-tour-key='con']");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => { row?.dispatchEvent(event); });
    await wait(20);
    expect(title()).toBe("Contracte");
    expect(text()).toBe("Pregătești contractul, îl trimiți la semnat și vezi cine a semnat.");
    expect(event.defaultPrevented).toBe(true);
    expect(clicks).toEqual([]);

    // Și un element din bara de sus, și un clic în afara oricărei opțiuni: nimic nu ajunge la pagină.
    await act(async () => { document.querySelector<HTMLElement>("[data-tour-key='bell']")?.click(); });
    await wait(20);
    expect(title()).toBe("Notificările");
    await act(async () => { document.getElementById("inainte-de-tur")?.click(); });
    expect(title()).toBe("Notificările");
    expect(clicks).toEqual([]);
  });

  it("tastatura: săgeți, Enter, Esc; focusul rămâne în replică și revine de unde a plecat", async () => {
    await mount();
    const before = document.getElementById("inainte-de-tur") as HTMLButtonElement;
    before.focus();
    await wait(900);
    expect(say()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toBe("Începe turul");
    // Enter pe butonul focalizat este apăsarea lui.
    await act(async () => (document.activeElement as HTMLButtonElement).click());
    await wait(20);
    expect(title()).toBe("Acasă");
    expect(document.activeElement?.textContent).toBe("Înainte");

    await key("ArrowRight");
    expect(title()).toBe("Habi");
    await key("ArrowRight");
    expect(title()).toBe("WhatsApp");
    await key("ArrowLeft");
    expect(title()).toBe("Habi");
    expect(say()?.contains(document.activeElement)).toBe(true);

    // Tab nu iese din replică: de pe ultimul buton trece pe primul.
    const items = Array.from(say()?.querySelectorAll<HTMLElement>("button") ?? []);
    items.at(-1)?.focus();
    await key("Tab");
    expect(document.activeElement).toBe(items[0]);
    // Focusul mutat în pagină se întoarce în replică.
    await act(async () => before.focus());
    expect(say()?.contains(document.activeElement)).toBe(true);

    await key("Escape");
    expect(say()).toBeNull();
    await wait(20);
    expect(document.activeElement).toBe(before);
  });

  it("la pauză, săgeata dreapta continuă cu partea următoare", async () => {
    await autoStart();
    await act(async () => document.querySelector<HTMLButtonElement>(".tr-cp[data-part='organizare']")?.click());
    await key("ArrowRight");
    await key("ArrowRight");
    expect(title()).toBe("Organizare: gata");
    expect(text()).toBe("Mergem la „Piață și marketing”? Sunt 5 opțiuni.");
    await key("ArrowRight");
    expect(title()).toBe("Colaborare");
  });

  it("cititorul de ecran primește titlul și textul o singură dată", async () => {
    await autoStart();
    await press("Începe turul");
    const box = say() as HTMLElement;
    expect(box.getAttribute("role")).toBe("dialog");
    expect(box.hasAttribute("aria-live")).toBe(false);
    expect(document.getElementById(box.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Acasă");
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("De aici începi ziua: lead-urile fără răspuns, vizionările de azi și ce ai de semnat.");
    expect(document.querySelectorAll(".tr-layer [role='dialog']").length).toBe(1);
    expect(document.querySelectorAll(".tr-layer [aria-live]").length).toBe(0);
    expect(box.querySelector(".tr-pg")?.getAttribute("aria-label")).toBe("1 din 6");
    expect(button("Oprește turul").textContent).toBe("×");
    // Robotul-ghid arată spre opțiune.
    expect(document.querySelector(".tr-gd .pk")).not.toBeNull();
  });

  it("o opțiune care lipsește de pe ecran se sare, fără eroare", async () => {
    await autoStart({ without: ["wha"] });
    await press("Începe turul");
    await press("Înainte");
    expect(title()).toBe("Habi");
    await press("Înainte");
    await wait(2000);
    expect(title()).toBe("Căutarea");
    // Și înapoi peste ea.
    await press("Înapoi");
    await wait(2000);
    expect(title()).toBe("Habi");
  });

  it("sub 768 px turul deschide meniul mobil pentru rândurile din meniu, îl închide pentru bara de sus și la final", async () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 844, configurable: true });
    await autoStart();
    expect(mock.menu.opens).toBe(0);
    await press("Începe turul");
    expect(mock.menu.opens).toBeGreaterThan(0);
    const closedBefore = mock.menu.closes;
    await press("Înainte");
    await press("Înainte");
    await press("Înainte");
    expect(title()).toBe("Căutarea");
    expect(mock.menu.closes).toBeGreaterThan(closedBefore);
    await press("Înapoi");
    const closes = mock.menu.closes;
    await press("Oprește turul");
    expect(mock.menu.closes).toBeGreaterThan(closes);
  });
});

describe("„Am o întrebare” și „Arată pagina”", () => {
  it("întrebarea pleacă la Habi cu opțiunea la care e turul, răspunsul apare în aceeași replică, apoi turul continuă", async () => {
    await autoStart();
    await press("Începe turul");
    await wait(40);
    await press("Am o întrebare");
    expect(hasButton("Am o întrebare")).toBe(false);
    const input = say()?.querySelector<HTMLInputElement>("input[aria-label='Întrebarea ta']");
    expect(input?.placeholder).toBe("Ce vrei să știi?");
    expect(document.activeElement).toBe(input);
    await act(async () => {
      if (input) input.value = "Ce văd aici dimineața?";
      say()?.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await wait(40);
    expect(mock.asks.length).toBe(1);
    expect(mock.asks[0]?.message).toBe("Sunt în turul aplicației, la opțiunea „Acasă”. Ce văd aici dimineața?");
    expect(title()).toBe("Acasă");
    expect(say()?.querySelector(".tr-ans")?.textContent).toBe("Aici vezi tot ce ai de făcut azi.");
    await press("Înainte");
    expect(title()).toBe("Habi");
    expect(say()?.querySelector(".tr-ans")).toBeNull();
    expect(hasButton("Am o întrebare")).toBe(true);
  });

  it("fără credite butonul nu apare, iar textele turului rămân", async () => {
    mock.credits = { used: 300, limit: 300 };
    await autoStart();
    await press("Începe turul");
    await wait(40);
    expect(hasButton("Am o întrebare")).toBe(false);
    expect(text()).toBe("De aici începi ziua: lead-urile fără răspuns, vizionările de azi și ce ai de semnat.");
    await press("Înainte");
    expect(hasButton("Am o întrebare")).toBe(false);
    expect(mock.asks).toEqual([]);
  });

  it("un răspuns care nu vine lasă mesajul fix și turul merge mai departe", async () => {
    mock.answer = { status: "failed", answer: "", warnings: [], conversationId: null };
    await autoStart();
    await press("Începe turul");
    await wait(40);
    await press("Am o întrebare");
    await act(async () => {
      const input = say()?.querySelector<HTMLInputElement>("input");
      if (input) input.value = "Ceva";
      say()?.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await wait(40);
    expect(say()?.querySelector(".tr-ans")?.textContent).toBe("Nu am putut răspunde acum. Încearcă din nou din conversația cu mine.");
    await press("Înainte");
    expect(title()).toBe("Habi");
  });

  it("„Arată pagina” apare numai la opțiunile cu ghid, îl pornește pe cel existent, iar turul continuă după el", async () => {
    const draw = await autoStart();
    await press("Începe turul");
    expect(hasButton("Arată pagina")).toBe(false);
    await act(async () => { document.querySelector<HTMLElement>("[data-tour-key='pro']")?.click(); });
    await wait(20);
    expect(title()).toBe("Proprietăți");
    await press("Arată pagina");
    expect(mock.launched).toEqual(["/app/properties"]);
    // Ghidul paginii știe că vine din tur: ultimul lui buton este „Înapoi la meniu”.
    expect(mock.launchOptions).toEqual([{ fromTour: true }]);
    expect(say()).toBeNull();
    // Robotul din colț rămâne ascuns cât Habi arată pagina.
    expect(habiTourActive()).toBe(true);

    // Ghidul paginii rulează, apoi se încheie: turul revine la aceeași opțiune.
    mock.guideActive = true;
    await draw();
    await wait(20);
    expect(say()).toBeNull();
    mock.guideActive = false;
    await draw();
    await wait(20);
    expect(title()).toBe("Proprietăți");

    // „×” în ghidul paginii oprește tot turul.
    await press("Arată pagina");
    mock.guideActive = true;
    await draw();
    await wait(20);
    mock.exit = "stopped";
    mock.guideActive = false;
    await draw();
    await wait(20);
    expect(say()).toBeNull();
    expect(habiTourActive()).toBe(false);
  });

  it("turul scrie pe server numai propriul progres", async () => {
    await autoStart();
    await press("Începe turul");
    await walk();
    expect(mock.marks.every((entry) => entry.id === "tur-web" || entry.id.startsWith("tur-web:"))).toBe(true);
    expect(mock.asks).toEqual([]);
    expect(mock.launched).toEqual([]);
    expect(clicks).toEqual([]);
  });
});
