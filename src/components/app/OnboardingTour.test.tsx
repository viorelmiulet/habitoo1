// @vitest-environment jsdom
/**
 * TR2 — ghidurile de pagină arătate de Habi: fiecare ghid pe rol, ancore lipsă, replica de primă deschidere,
 * pornirea la cerere, tastatura și întoarcerea în tur. Numai date inventate; niciun apel real către AI.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/hooks/use-session";
import { emptyAiFeatureMap } from "@/lib/ai/features/keys";
import { resetAssistantStore, setAssistantAvailable, setAssistantOpen } from "@/components/app/ai-bubble/assistant-store";
import { habiTourActive, resetHabiTourStore, useHabiHint } from "@/components/app/habi-tour/tour-store";
import { GUIDE_HINT_TEXT, accessibleGuides, announceGuideContext, implementedGuides, stepsForUser, type GuideDefinition } from "@/lib/onboarding-tour";
import { GUIDE_MISSING_AFTER_MS, OnboardingTourProvider, useOnboardingTour } from "./OnboardingTour";

const mock = vi.hoisted(() => ({
  path: "/app/properties",
  auto: true,
  records: new Map<string, string>(),
  claims: [] as string[],
  finishes: [] as { guideId: string; completed: boolean }[],
  autoSaves: [] as boolean[],
  navigations: [] as string[],
  asks: [] as string[],
  features: {} as Record<string, boolean>,
  toasts: [] as string[],
}));

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: mock.path }),
  useNavigate: () => async ({ to }: { to: string }) => {
    mock.navigations.push(to);
    mock.path = to;
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ features: mock.features }) }));
vi.mock("sonner", () => ({ toast: { error: (text: string) => mock.toasts.push(text), success: () => {} } }));
// Replica rămâne 8 secunde (verificat în testele de reguli); aici timpul e scurtat ca testul să nu aștepte.
vi.mock("@/lib/onboarding-tour", async (original) => ({ ...(await original<Record<string, unknown>>()), GUIDE_HINT_MS: 400 }));
vi.mock("@/lib/onboarding.functions", () => ({
  getGuideProgress: async () => ({ autoStart: mock.auto, progress: [...mock.records].map(([guide_id, status]) => ({ guide_id, status })) }),
  claimGuide: async ({ data }: { data: { guideId: string } }) => {
    mock.claims.push(data.guideId);
    if (!mock.auto || mock.records.has(data.guideId)) return false;
    mock.records.set(data.guideId, "seen");
    return true;
  },
  finishGuide: async ({ data }: { data: { guideId: string; completed: boolean } }) => {
    mock.finishes.push(data);
    mock.records.set(data.guideId, data.completed ? "completed" : "skipped");
    return { ok: true };
  },
  setGuideAutoStart: async ({ data }: { data: { enabled: boolean } }) => {
    mock.autoSaves.push(data.enabled);
    mock.auto = data.enabled;
    return { ok: true };
  },
}));
vi.mock("@/lib/ai/ai.functions", () => ({
  sendAiMessage: async ({ data }: { data: { message: string } }) => {
    mock.asks.push(data.message);
    return { status: "ok", answer: "Răspuns inventat.", warnings: [], conversationId: null };
  },
}));
vi.mock("@/lib/ai/credits/credits.functions", () => ({ getMyAiCredits: async () => ({ used: 1, limit: 300 }) }));

const allOn = Object.fromEntries(Object.keys(emptyAiFeatureMap()).map((key) => [key, true])) as Record<string, boolean>;
const person = (role: "agent" | "agency_admin") =>
  ({ userId: `u-${role}`, role, isAdmin: role === "agency_admin", profile: { id: `u-${role}`, full_name: "Ana Exemplu" }, organization: { id: "org-exemplu", name: "Agenția Exemplu" }, impersonation: null }) as unknown as CurrentUser;

/** Un element care se potrivește cu selectorul unui pas, pus în pagina inventată. */
function elementFor(selector: string): HTMLElement {
  const parts = selector.split(",")[0]!.trim().split(/\s+/);
  let top: HTMLElement | null = null;
  let parent: HTMLElement | null = null;
  for (const part of parts) {
    const tag = /^[a-z]+/.exec(part)?.[0] ?? "div";
    const el = document.createElement(tag);
    for (const [, name, value] of part.matchAll(/\[([\w-]+)="([^"]+)"\]/g)) el.setAttribute(name!, value!);
    const id = /#([\w-]+)/.exec(part)?.[1];
    if (id) el.id = id;
    for (const [, cls] of part.replace(/\[[^\]]*\]/g, "").matchAll(/\.([\w-]+)/g)) el.classList.add(cls!);
    if (parent) parent.append(el);
    else top = el;
    parent = el;
  }
  return top!;
}

const api: { current: ReturnType<typeof useOnboardingTour> | null; hint: ReturnType<typeof useHabiHint> } = { current: null, hint: null };
function Probe() {
  api.current = useOnboardingTour();
  api.hint = useHabiHint();
  return <span data-testid="replica-din-colt">{api.hint?.text ?? ""}</span>;
}

let host: HTMLDivElement;
let page: HTMLDivElement;
let root: Root | null = null;
let client: QueryClient;
const pageClicks: string[] = [];
async function mount(user: CurrentUser = person("agency_admin")) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(host);
  const draw = () =>
    act(async () =>
      root?.render(
        <QueryClientProvider client={client}>
          <OnboardingTourProvider user={user} closeMenu={() => {}}>
            <Probe />
          </OnboardingTourProvider>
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
/** Pune în pagină elementele pașilor dați; fiecare ține minte dacă a fost apăsat. */
function show(guide: GuideDefinition, only?: string[]) {
  for (const step of guide.steps) {
    if (only && !only.includes(step.id)) continue;
    const el = elementFor(step.selector);
    el.addEventListener("click", () => pageClicks.push(`${guide.id}/${step.id}`));
    page.append(el);
  }
}
const guide = (id: string) => implementedGuides.find((g) => g.id === id)!;
const wait = (ms = 40) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const layer = () => document.querySelector<HTMLElement>(".tr-layer");
const say = () => document.querySelector<HTMLElement>(".tr-layer .tr-say");
const title = () => say()?.querySelector("h2")?.textContent ?? null;
const text = () => say()?.querySelector("p")?.textContent ?? null;
const hint = () => document.querySelector('[data-testid="replica-din-colt"]')?.textContent ?? "";
function button(name: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>(".tr-layer button")).find((el) => (el.getAttribute("aria-label") ?? el.textContent?.trim()) === name);
  if (!found) throw new Error(`lipsește butonul „${name}”`);
  return found;
}
const hasButton = (name: string) => Array.from(document.querySelectorAll(".tr-layer button")).some((el) => (el.getAttribute("aria-label") ?? el.textContent?.trim()) === name);
const press = async (name: string) => { await act(async () => button(name).click()); await wait(20); };
const key = async (name: string) => {
  await act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });
  await wait(20);
};
const start = async (id: string) => { await act(async () => { expect(api.current?.launch(id)).toBe(true); }); await wait(30); };

beforeEach(() => {
  Object.assign(mock, { path: "/app/properties", auto: true, claims: [], finishes: [], autoSaves: [], navigations: [], asks: [], features: allOn, toasts: [] });
  mock.records.clear();
  pageClicks.length = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  // jsdom nu așază nimic pe ecran: elementele din pagina inventată primesc un loc, restul nu au mărime.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rect = (x: number, y: number, w: number, h: number) => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;
    if (!this.closest("#pagina") || this.id === "pagina") return rect(0, 0, 0, 0);
    return rect(320, 140, 400, 60);
  });
  resetHabiTourStore();
  resetAssistantStore();
  setAssistantAvailable(true);
  window.localStorage.clear();
  page = document.createElement("div");
  page.id = "pagina";
  document.body.append(page);
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  if (root) await unmount();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("fiecare ghid, pe rol", () => {
  it.each(["agent", "agency_admin"] as const)("%s: fiecare ghid care se poate arăta trece prin pașii rolului, cu textele din registru", async (role) => {
    const user = person(role);
    const guides = accessibleGuides(implementedGuides, role, allOn as never).filter((g) => !g.inWindow);
    expect(guides.length).toBeGreaterThan(role === "agent" ? 35 : 40);
    for (const g of guides) {
      mock.path = g.path === "/app/*" ? "/app" : g.path.replace(":id", "exemplu-1");
      page.innerHTML = "";
      show(g);
      await mount(user);
      await wait(20);
      await start(g.id);
      const want = stepsForUser(g, role, allOn as never);
      const seen: string[][] = [];
      for (let guard = 0; guard < 6 && say(); guard += 1) {
        expect(say()?.querySelector("small")?.textContent, g.id).toContain(g.title);
        expect(say()?.querySelector(".tr-pg")?.getAttribute("aria-label"), g.id).toBe(`${seen.length + 1} din ${want.length}`);
        seen.push([title() ?? "", text() ?? ""]);
        // Robotul arată cu mâna, iar zona e evidențiată.
        expect(document.querySelector(".tr-layer .tr-gd svg"), g.id).not.toBeNull();
        expect(document.querySelector(".tr-layer .tr-spot"), g.id).not.toBeNull();
        await press(seen.length === want.length ? "Am înțeles" : "Înainte");
      }
      expect(seen, g.id).toEqual(want.map((s) => [s.title, s.text]));
      expect(layer(), g.id).toBeNull();
      expect(mock.finishes.at(-1), g.id).toEqual({ guideId: g.id, completed: true });
      await unmount();
    }
    // Ghidul doar arată: nicio apăsare nu a ajuns la pagină și nimic nu a dat eroare.
    expect(pageClicks).toEqual([]);
    expect(mock.toasts).toEqual([]);
  }, 60_000);

  it("agentul nu poate porni un ghid al administratorului și nici pe cel al unei funcții oprite", async () => {
    mock.features = { ...allOn, ai_floor_planner: false };
    await mount(person("agent"));
    await wait(20);
    for (const id of ["reports", "team", "goals", "floor-planner", "contact-create"]) {
      expect(api.current?.canLaunch(id), id).toBe(false);
      expect(api.current?.launch(id), id).toBe(false);
    }
    expect(api.current?.hasGuideAt("/app/reports")).toBe(false);
    expect(api.current?.hasGuideAt("/app/floor-planner")).toBe(false);
    expect(api.current?.hasGuideAt("/app/calendar")).toBe(true);
    expect(layer()).toBeNull();
  });

  it("în Setări agentul vede numai pasul profilului, administratorul și agenția cu brandingul", async () => {
    for (const [role, titles] of [["agent", ["Profil"]], ["agency_admin", ["Profil", "Agenție", "Branding"]]] as const) {
      mock.path = "/app/settings";
      page.innerHTML = "";
      show(guide("settings"));
      await mount(person(role));
      await act(async () => announceGuideContext("settings:profile"));
      await wait(20);
      await start("settings");
      const seen: string[] = [];
      for (let guard = 0; guard < 5 && say(); guard += 1) {
        seen.push(title() ?? "");
        await press(hasButton("Am înțeles") ? "Am înțeles" : "Înainte");
      }
      expect(seen, role).toEqual(titles);
      await unmount();
    }
  });
});

describe("ancore lipsă", () => {
  it("un pas al cărui element lipsește se sare fără mesaj", async () => {
    show(guide("properties-list"), ["new", "item"]);
    await mount();
    await wait(20);
    await start("properties-list");
    expect(title()).toBe("Un anunț nou");
    await press("Înainte");
    // „Filtrele” nu sunt pe ecran: după o scurtă așteptare ghidul trece singur la pasul următor.
    await wait(GUIDE_MISSING_AFTER_MS + 400);
    expect(title()).toBe("Un anunț");
    expect(say()?.textContent).not.toMatch(/nu este vizibil|lipsește|sari/i);
    expect(mock.toasts).toEqual([]);
    await press("Am înțeles");
    expect(mock.finishes.at(-1)).toEqual({ guideId: "properties-list", completed: true });
  });

  it("dacă nu se vede niciun element, ghidul se încheie singur, fără mesaj", async () => {
    await mount();
    await wait(20);
    await start("properties-list");
    for (let i = 0; i < 3 && layer(); i += 1) await wait(GUIDE_MISSING_AFTER_MS + 300);
    expect(layer()).toBeNull();
    expect(mock.toasts).toEqual([]);
    expect(habiTourActive()).toBe(false);
  }, 20_000);
});

describe("replica de primă deschidere", () => {
  it("ghidul nu pornește singur; robotul spune o dată replica, apăsarea pornește ghidul", async () => {
    show(guide("properties-list"));
    const draw = await mount();
    await wait(1000);
    expect(layer()).toBeNull();
    expect(hint()).toBe(GUIDE_HINT_TEXT);
    expect(hint()).toBe("Prima dată aici? Îți arăt.");
    expect(mock.claims).toEqual(["properties-list"]);
    await act(async () => api.hint?.start());
    await wait(30);
    expect(title()).toBe("Un anunț nou");
    expect(hint()).toBe("");
    // Cât rulează ghidul, robotul din colț nu se vede.
    expect(habiTourActive()).toBe(true);
    await press("Închide ghidul");
    expect(layer()).toBeNull();
    expect(habiTourActive()).toBe(false);
    // A doua deschidere a paginii: nicio replică.
    await draw();
    await wait(1000);
    expect(hint()).toBe("");
    expect(layer()).toBeNull();
  });

  it("replica dispare singură și nu mai revine, nici pe alt calculator", async () => {
    show(guide("properties-list"));
    await mount();
    await wait(1000);
    expect(hint()).toBe(GUIDE_HINT_TEXT);
    await wait(600);
    expect(hint()).toBe("");
    expect(layer()).toBeNull();
    await unmount();
    // Alt calculator: progresul vine de pe server.
    await mount();
    await wait(1000);
    expect(hint()).toBe("");
    expect(mock.claims).toEqual(["properties-list"]);
  });

  it("cine a oprit ghidurile automate nu o vede, dar poate cere ghidul", async () => {
    mock.auto = false;
    show(guide("properties-list"));
    await mount();
    await wait(1000);
    expect(hint()).toBe("");
    expect(mock.claims).toEqual([]);
    expect(api.current?.autoStart).toBe(false);
    expect(api.current?.hasCurrent).toBe(true);
    await act(async () => api.current?.start());
    await wait(30);
    expect(title()).toBe("Un anunț nou");
  });

  it("nu apare peste o fereastră deschisă, cu Habi deschis sau fără robotul din colț", async () => {
    show(guide("properties-list"));
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    await mount();
    await wait(1000);
    expect(hint()).toBe("");
    expect(mock.claims).toEqual([]);
    dialog.remove();
    await act(async () => setAssistantOpen(true));
    await wait(1000);
    expect(hint()).toBe("");
    await act(async () => { setAssistantOpen(false); setAssistantAvailable(false); });
    await wait(1000);
    expect(hint()).toBe("");
    expect(mock.claims).toEqual([]);
    await act(async () => setAssistantAvailable(true));
    await wait(1000);
    expect(hint()).toBe(GUIDE_HINT_TEXT);
  });

  it("pe Acasă vine abia după ce turul cu Habi a fost propus, iar o pagină fără nimic de arătat nu o primește", async () => {
    mock.path = "/app";
    show(guide("first-steps"));
    await mount(person("agent"));
    await wait(1000);
    expect(hint()).toBe("");
    await unmount();
    mock.records.set("tur-web", "skipped");
    await mount(person("agent"));
    await wait(1000);
    expect(hint()).toBe(GUIDE_HINT_TEXT);
    await unmount();
    // Lista încă se încarcă: fără element, fără replică și fără înregistrare.
    mock.path = "/app/calendar";
    page.innerHTML = "";
    await mount(person("agent"));
    await wait(1000);
    expect(hint()).toBe("");
    expect(mock.claims).not.toContain("calendar");
  });

  it("o filă propune un singur ghid la o deschidere, pe următorul la altă vizită", async () => {
    mock.path = "/app/properties/exemplu-1";
    for (const id of ["property-publishing", "property-promotions"]) show(guide(id));
    await mount();
    await act(async () => announceGuideContext("property-tab:publishing"));
    await wait(1000);
    expect(hint()).toBe(GUIDE_HINT_TEXT);
    await wait(1700);
    expect(hint()).toBe("");
    expect(mock.claims).toEqual(["property-publishing"]);
  });
});

describe("pornirea la cerere și tastatura", () => {
  it("un ghid al unei pagini din meniu se deschide de oriunde, cu pagina lui", async () => {
    mock.path = "/app/leads";
    show(guide("calendar"));
    await mount();
    await wait(20);
    expect(api.current?.canLaunch("calendar")).toBe(true);
    // Un ghid de filă se arată numai cu fila deschisă.
    expect(api.current?.canLaunch("property-publishing")).toBe(false);
    await act(async () => { api.current?.launch("calendar"); });
    await wait(40);
    expect(mock.navigations).toEqual(["/app/calendar"]);
  });

  it("săgețile, Esc și focusul: replica ține focusul și îl dă înapoi; pagina nu primește apăsări", async () => {
    show(guide("properties-list"));
    const before = document.createElement("button");
    before.textContent = "Buton din pagină";
    before.addEventListener("click", () => pageClicks.push("buton"));
    page.append(before);
    await mount();
    await wait(20);
    before.focus();
    await start("properties-list");
    expect(say()?.getAttribute("role")).toBe("dialog");
    expect(document.getElementById(say()!.getAttribute("aria-labelledby")!)?.textContent).toBe("Un anunț nou");
    expect(document.getElementById(say()!.getAttribute("aria-describedby")!)?.textContent).toBe("Tu completezi datele, eu te pot ajuta cu descrierea.");
    expect(say()?.contains(document.activeElement)).toBe(true);
    expect(hasButton("Înapoi")).toBe(false);
    await key("ArrowRight");
    expect(title()).toBe("Filtrele");
    await key("ArrowLeft");
    expect(title()).toBe("Un anunț nou");
    await act(async () => { before.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    await act(async () => { page.querySelector<HTMLElement>('[data-tour="property-add"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    expect(pageClicks).toEqual([]);
    await key("Escape");
    expect(layer()).toBeNull();
    await wait(20);
    expect(document.activeElement).toBe(before);
    expect(mock.finishes.at(-1)).toEqual({ guideId: "properties-list", completed: false });
    expect(api.current?.exit()).toBe("stopped");
  });

  it("pornit din tur („Arată pagina”): ultimul buton duce înapoi la meniu, iar „×” oprește turul", async () => {
    show(guide("properties-list"));
    await mount();
    await wait(20);
    await act(async () => { expect(api.current?.launchAt("/app/properties", { fromTour: true })).toBe(true); });
    await wait(30);
    expect(api.current?.guideActive).toBe(true);
    // Din tur există „Înapoi” și la primul pas: duce la opțiunea din meniu.
    expect(hasButton("Înapoi")).toBe(true);
    await press("Înainte");
    await press("Înainte");
    expect(hasButton("Am înțeles")).toBe(false);
    await press("Înapoi la meniu");
    expect(layer()).toBeNull();
    expect(api.current?.exit()).toBe("done");

    await act(async () => { api.current?.launchAt("/app/properties", { fromTour: true }); });
    await wait(30);
    await press("Oprește turul");
    expect(api.current?.exit()).toBe("stopped");
  });

  it("„Am o întrebare” trimite întrebarea împreună cu pagina și pasul arătat", async () => {
    show(guide("properties-list"));
    await mount();
    await wait(20);
    await start("properties-list");
    await press("Am o întrebare");
    const field = say()!.querySelector<HTMLInputElement>("input")!;
    field.value = "Pot filtra după preț?";
    await act(async () => { say()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await wait(40);
    expect(mock.asks).toHaveLength(1);
    expect(mock.asks[0]).toContain("Proprietăți – Un anunț nou");
    expect(mock.asks[0]).toContain("Pot filtra după preț?");
    expect(say()?.textContent).toContain("Răspuns inventat.");
    expect(title()).toBe("Un anunț nou");
  });

  it("alegerea „Habi îmi propune ghidul paginilor noi” se salvează", async () => {
    await mount();
    await wait(20);
    expect(api.current?.autoStart).toBe(true);
    await act(async () => api.current?.setAutoStart(false));
    await wait(20);
    expect(mock.autoSaves).toEqual([false]);
    expect(api.current?.autoStart).toBe(false);
  });
});
