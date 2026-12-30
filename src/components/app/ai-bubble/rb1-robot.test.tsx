// @vitest-environment jsdom
// RB1 — robotul Habi în locul bulei: ce se vede în colț, când dispare și cazul în care lipsea după încărcare.
// Numai date inventate; niciun apel real către AI sau către server.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), send: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: "/app/developments", href: "/app/developments", search: {} }),
  useRouter: () => ({ history: { replace: vi.fn() } }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/features/features.functions", () => ({ listMyAiFeatures: m.load }));
vi.mock("@/lib/habi/habi-look.functions", () => ({ saveMyHabiLook: m.save }));
vi.mock("@/hooks/use-session", () => ({ currentUserQueryKey: ["current-user"] }));
vi.mock("@/lib/ai/ai-client", () => ({ sendAiMessage: m.send, listAiConversations: vi.fn(async () => []), getAiConversation: vi.fn(async () => []), deleteAiConversation: vi.fn() }));
vi.mock("@/lib/ai/agents/crm/crm-client", () => ({ askCrmAgent: m.send, decideCrmAction: vi.fn(), listCrmAgentRuns: vi.fn(async () => []), readPortalActionOutcome: vi.fn() }));
vi.mock("@/lib/ai/agents/manager/manager-client", () => ({ runManagerPlan: m.send, decideManagerPlan: vi.fn(), listManagerPlans: vi.fn(async () => []) }));
vi.mock("@/lib/ai/agents/marketing/marketing-client", () => ({ generateMarketing: m.send }));
vi.mock("@/lib/ai/assistant/habi-stream-client", () => ({ openHabiStream: vi.fn(async () => ({ status: 404, chunks: null })), stopHabiStream: vi.fn(async () => undefined) }));

import { AiAgentBubble, resetHabiGreeting } from "./AiAgentBubble";
import { assistantShown, readAssistantSeen, rememberAssistantSeen } from "./assistant-shown";
import { BUBBLE_GAP } from "./bubble-lift";
import { resetAssistantStore, setAssistantBusy, setAssistantOpen } from "./assistant-store";
import { resetHabiTourStore, setHabiHint, setHabiTourActive, setPageGuideActive } from "@/components/app/habi-tour/tour-store";
import { defaultAiFeatureMap, emptyAiFeatureMap } from "@/lib/ai/features/keys";
import { Habi } from "@/components/habi/Habi";
import { HabiLookProvider } from "@/components/habi/habi-look-context";
import { useSaveHabi } from "@/components/habi/use-save-habi";
import { HABI_STANDARD, type HabiChoice, type HabiLook } from "@/lib/habi/habi-look";

const USER = "utilizator-inventat-1";
const CAT: HabiLook = { m: "pis", c: "vio", f: "l" };
const BLOCK: HabiLook = { m: "blc", c: "ver", f: "d" };
const roots: Root[] = [];
let client: QueryClient;

async function mount(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>); });
  return root;
}
// Răspunsurile inventate sosesc pe coada de sarcini a browserului, ca o cerere adevărată.
const settle = async () => { for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
const robot = () => document.querySelector<HTMLButtonElement>('[data-testid="ai-agent-bubble"]');
/** Desenul fără numele gradientului, care diferă de la o montare la alta. */
const drawing = (html: string) => html.replace(/habi-([a-z]+)-[A-Za-z0-9]+/g, "habi-$1").replace(/\sclass="[^"]*"/, "").replace(/\sdata-state="[^"]*"/, "");
/** Același Habi desenat separat, în același fel de pagină, ca reper. */
async function drawn(look: HabiLook) {
  const root = await mount(<span data-reper><Habi look={look} /></span>);
  const html = drawing(document.querySelector("[data-reper] svg")!.outerHTML);
  act(() => { root.unmount(); });
  roots.splice(roots.indexOf(root), 1);
  return html;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.load.mockReset();
  m.load.mockResolvedValue(defaultAiFeatureMap());
  m.save.mockReset();
  m.send.mockReset();
  window.localStorage.clear();
  resetAssistantStore();
  resetHabiGreeting();
});
afterEach(() => {
  act(() => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** Cadrul platformei, redus la ce contează aici: alegerea vine din datele utilizatorului conectat. */
function Frame() {
  const { data } = useQuery<{ habi: HabiChoice }>({ queryKey: ["current-user"], queryFn: () => new Promise(() => undefined), staleTime: Infinity });
  const save = useSaveHabi();
  return (
    <HabiLookProvider look={data?.habi.look ?? HABI_STANDARD}>
      <AiAgentBubble owner={USER} />
      <button data-save onClick={() => save.mutate({ kind: "look", look: BLOCK, first: false })}>Salvează</button>
    </HabiLookProvider>
  );
}

describe("RB1 — robotul ales stă în colț", () => {
  it("apare întreg, cu modelul, culoarea și fața alese, și se schimbă imediat după salvarea altei alegeri", async () => {
    client.setQueryData(["current-user"], { habi: { look: CAT, asked: true, chosenAt: "2026-12-30T08:00:00Z" } });
    m.save.mockImplementation(async ({ data }: { data: { look: HabiLook } }) => ({ look: data.look, asked: true, chosenAt: "2026-12-30T09:00:00Z" }));
    await mount(<Frame />);
    await settle();
    const svg = () => robot()!.querySelector("svg")!;
    expect(svg().getAttribute("viewBox")).toBe("0 -8 130 160");
    const cat = await drawn(CAT);
    const block = await drawn(BLOCK);
    expect(cat).not.toBe(block);
    expect(drawing(svg().outerHTML)).toBe(cat);
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-save]")!.click(); });
    await settle();
    expect(m.save).toHaveBeenCalledTimes(1);
    expect(drawing(svg().outerHTML)).toBe(block);
  });

  it("este un buton fără text la vedere: nume pentru cititorul de ecran, replica doar decorativă", async () => {
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    const el = robot()!;
    expect(el.tagName).toBe("BUTTON");
    expect(el.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
    expect(el.getAttribute("aria-haspopup")).toBe("dialog");
    expect(el.className).toBe("habi-bub");
    const say = el.querySelector(".habi-bub-say")!;
    expect(say.textContent).toBe("Cu ce te ajut?");
    expect(say.getAttribute("aria-hidden")).toBe("true");
    expect(el.textContent).toBe("Cu ce te ajut?");
    expect(el.querySelector(".habi-breath, .habi-ring, .habi-seat")).toBeNull();
  });

  it("salută o singură dată la intrarea în platformă, apoi așteaptă; cât lucrează Habi, se gândește", async () => {
    const first = await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(robot()!.querySelector("svg")!.getAttribute("class")).toBe("habi-svg s-hi");
    await act(async () => { setAssistantBusy(true); });
    expect(robot()!.querySelector("svg")!.getAttribute("class")).toBe("habi-svg s-think");
    await act(async () => { setAssistantBusy(false); });
    expect(robot()!.querySelector("svg")!.getAttribute("class")).toBe("habi-svg");
    act(() => { first.unmount(); roots.splice(0); });
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(robot()!.querySelector("svg")!.getAttribute("class")).toBe("habi-svg");
  });
});

describe("RB1 — când nu se vede", () => {
  it("asistent oprit pe agenție: niciun robot, nici când înainte era pornit, iar pagina nu mai lasă loc pentru el", async () => {
    rememberAssistantSeen(USER, true);
    const answer = deferred<ReturnType<typeof emptyAiFeatureMap>>();
    m.load.mockReturnValue(answer.promise);
    await mount(<AiAgentBubble owner={USER} />);
    expect(robot()).not.toBeNull();
    await act(async () => { answer.resolve(emptyAiFeatureMap()); });
    await settle();
    expect(robot()).toBeNull();
    expect(document.documentElement.hasAttribute("data-habi-corner")).toBe(false);
    expect(readAssistantSeen(USER)).toBe(false);
  });

  it("panou deschis: robotul din colț nu se vede și revine la închidere", async () => {
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(robot()!.dataset["open"]).toBe("false");
    await act(async () => { robot()!.click(); });
    expect(document.querySelector('[data-testid="assistant-panel"]')).not.toBeNull();
    expect(robot()!.dataset["open"]).toBe("true");
    expect(robot()!.getAttribute("aria-expanded")).toBe("true");
    expect(readFileSync("src/styles.css", "utf8")).toContain('.habi-bub[data-open="true"] { visibility: hidden; }');
    await act(async () => { setAssistantOpen(false); });
    expect(robot()!.dataset["open"]).toBe("false");
    expect(m.send).not.toHaveBeenCalled();
  });

  it("bară de salvare lipită jos: robotul urcă deasupra ei; la capătul paginii, când bara rămâne mai sus, coboară la loc", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    vi.stubGlobal("innerHeight", 844);
    const flush = async () => { await act(async () => { await Promise.resolve(); for (const cb of frames.splice(0)) cb(0); }); };
    const box = (top: number, height: number, left = 0, width = 390) => ({ left, right: left + width, top, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    // Telefon de 390 × 844: bara de jos a aplicației ocupă 72 px, bara de salvare (120 px) stă lipită deasupra ei.
    let barTop = 844 - 72 - 120;
    const bar = document.createElement("div");
    bar.setAttribute("data-bottom-save-bar", "");
    bar.style.position = "sticky";
    bar.getBoundingClientRect = () => box(barTop, 120);
    document.body.appendChild(bar);
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    const el = robot()!;
    el.getBoundingClientRect = () => box(686, 86, 308, 70);
    document.querySelector<HTMLElement>("[data-habi-rest]")!.getBoundingClientRect = () => box(772, 0, 390, 0);
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe(`${72 + 120 + BUBBLE_GAP}px`);
    // Capătul paginii: bara s-a oprit deasupra locului lăsat pentru robot.
    barTop = 540;
    await act(async () => { window.dispatchEvent(new Event("scroll")); });
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe("");
    barTop = 844 - 72 - 120;
    await act(async () => { window.dispatchEvent(new Event("scroll")); });
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe(`${72 + 120 + BUBBLE_GAP}px`);
    bar.remove();
    await flush();
    expect(el.style.getPropertyValue("--habi-lift")).toBe("");
  });
});

describe("RB1 — încărcare lentă și cazul de la Ansambluri", () => {
  it("regula: un răspuns primit hotărăște; fără răspuns rămâne ultimul primit", () => {
    expect(assistantShown({ answered: true, enabled: true, remembered: null })).toBe(true);
    expect(assistantShown({ answered: true, enabled: false, remembered: true })).toBe(false);
    expect(assistantShown({ answered: false, enabled: false, remembered: true })).toBe(true);
    expect(assistantShown({ answered: false, enabled: false, remembered: false })).toBe(false);
    expect(assistantShown({ answered: false, enabled: false, remembered: null })).toBe(false);
  });

  it("încărcare lentă, prima intrare: robotul apare când sosește răspunsul și este ținut minte", async () => {
    const answer = deferred<ReturnType<typeof defaultAiFeatureMap>>();
    m.load.mockReturnValue(answer.promise);
    await mount(<AiAgentBubble owner={USER} />);
    expect(robot()).toBeNull();
    await act(async () => { answer.resolve(defaultAiFeatureMap()); });
    await settle();
    expect(robot()).not.toBeNull();
    expect(document.documentElement.hasAttribute("data-habi-corner")).toBe(true);
    expect(readAssistantSeen(USER)).toBe(true);
    expect(readAssistantSeen("alt-utilizator-inventat")).toBeNull();
  });

  it("încărcare lentă, utilizator care l-a mai văzut: robotul e pe ecran de la primul cadru", async () => {
    rememberAssistantSeen(USER, true);
    m.load.mockReturnValue(new Promise(() => undefined));
    await mount(<AiAgentBubble owner={USER} />);
    expect(robot()).not.toBeNull();
  });

  it("cazul reprodus: o citire eșuată a stării asistentului nu mai scoate robotul din pagină", async () => {
    // Prima cerere eșuează (înainte, serverul răspundea „totul oprit” la o citire eșuată și robotul lipsea toată încărcarea).
    rememberAssistantSeen(USER, true);
    m.load.mockRejectedValueOnce(new Error("citire eșuată"));
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(m.load).toHaveBeenCalledTimes(1);
    expect(robot()).not.toBeNull();
    // Următoarea reușește, apoi una eșuează din nou, după ce robotul era deja pe ecran.
    await act(async () => { await client.refetchQueries({ queryKey: ["ai-features", "mine"] }); });
    expect(robot()).not.toBeNull();
    m.load.mockRejectedValueOnce(new Error("citire eșuată"));
    await act(async () => { await client.refetchQueries({ queryKey: ["ai-features", "mine"] }); });
    expect(m.load).toHaveBeenCalledTimes(3);
    expect(robot()).not.toBeNull();
    expect(readAssistantSeen(USER)).toBe(true);
  });
});

describe("RB1 — stilul din model", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const rule = css.match(/\n\.habi-bub \{[^}]*\}/)?.[0] ?? "";

  it("92 px la dreapta 26 și jos 14; sub 760 px, 70 px la dreapta 12, deasupra barei de jos", () => {
    expect(css).toContain(":root { --habi-w: 92px; --habi-right: 26px; --habi-bottom: 14px;");
    expect(css).toContain("@media (max-width: 759.98px) { :root { --habi-w: 70px; --habi-right: 12px; } }");
    expect(css).toContain("@media (max-width: 767.98px) { :root { --habi-bottom: calc(env(safe-area-inset-bottom) + 4.5rem); } }");
    expect(rule).toContain("position: fixed; right: var(--habi-right); bottom: max(var(--habi-bottom), var(--habi-lift, 0px));");
    expect(rule).toContain("width: var(--habi-w); min-height: 48px;");
  });

  it("fără pastilă, inel sau cerc: doar umbra desenului", () => {
    expect(rule).toContain("background: none;");
    expect(rule).toContain("border: 0;");
    expect(rule).toContain("filter: drop-shadow(0 12px 14px var(--habi-shade));");
    expect(rule).not.toMatch(/box-shadow|border-color/);
    expect(css).toContain(".dark { --habi-shade: #0007; }");
    expect(css).not.toMatch(/\.ai-agent-bubble/);
    expect(readFileSync("src/components/app/ai-bubble/AiAgentBubble.tsx", "utf8")).not.toMatch(/Întreabă-l pe Habi|HabiRing|habi-breath/);
  });

  it("se ridică 5 px și arată replica la mouse sau focus; pe telefon replica nu apare; „reducere mișcare” oprește tot", () => {
    expect(css).toContain("@media (hover: hover) and (prefers-reduced-motion: no-preference) { .habi-bub:hover:not(:active) { transform: translateY(-5px); } }");
    expect(css).toContain("@media (prefers-reduced-motion: no-preference) { .habi-bub:focus-visible:not(:active) { transform: translateY(-5px); } }");
    expect(css).toContain("@media (hover: hover) { .habi-bub:hover .habi-bub-say { opacity: 1; transform: none; } }");
    expect(css).toContain(".habi-bub:focus-visible .habi-bub-say { opacity: 1; transform: none; }");
    expect(css).toContain("@media (max-width: 759.98px), (hover: none) { .habi-bub-say { display: none; } }");
    expect(css).toContain("@media (prefers-reduced-motion: reduce) { .habi-bub, .habi-bub-say { transition: none; } .habi-bub:active, .habi-bub-say { transform: none; } }");
    // Nicio ridicare în afara regulilor de mai sus: altfel ar rămâne și la „reducere mișcare”.
    expect(css.match(/\.habi-bub[^{]*\{ transform: translateY\(-5px\); \}/g)).toHaveLength(2);
    expect(css).toContain("@media (prefers-reduced-motion: reduce) { .habi-svg, .habi-svg * { animation: none !important; transition: none !important; } }");
  });

  it("ultimul rând al paginii are loc deasupra robotului, numai cât robotul e pe ecran", () => {
    expect(css).toContain("html[data-habi-corner] .hb-view { padding-bottom: calc(var(--habi-bottom) + var(--habi-w) * 1.2308 + 18px); }");
  });
});

describe("TR1 — în timpul turului cu Habi", () => {
  afterEach(() => resetHabiTourStore());
  it("robotul din colț nu se vede: el este ghidul; după tur revine", async () => {
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(robot()?.getAttribute("data-touring")).toBeNull();
    act(() => setHabiTourActive(true));
    expect(robot()?.getAttribute("data-touring")).toBe("true");
    expect(readFileSync("src/styles.css", "utf8")).toContain('html[data-habi-tour] .habi-bub, .habi-bub[data-touring="true"] { visibility: hidden; }');
    act(() => setHabiTourActive(false));
    expect(robot()?.getAttribute("data-touring")).toBeNull();
  });
});

describe("TR2 — replica de primă deschidere a unei pagini", () => {
  afterEach(() => resetHabiTourStore());
  it("robotul spune „Prima dată aici? Îți arăt.”, o aude și cititorul de ecran, iar apăsarea pornește ghidul, nu conversația", async () => {
    const start = vi.fn();
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    expect(robot()?.querySelector(".habi-bub-say")?.textContent).toBe("Cu ce te ajut?");
    expect(document.querySelector('[data-testid="habi-hint-status"]')?.textContent).toBe("");
    act(() => setHabiHint({ text: "Prima dată aici? Îți arăt.", start }));
    expect(robot()?.getAttribute("data-hint")).toBe("true");
    expect(robot()?.querySelector(".habi-bub-say")?.textContent).toBe("Prima dată aici? Îți arăt.");
    expect(document.querySelector('[data-testid="habi-hint-status"]')?.getAttribute("role")).toBe("status");
    expect(document.querySelector('[data-testid="habi-hint-status"]')?.textContent).toBe("Prima dată aici? Îți arăt.");
    // Numele butonului rămâne cel de la RB1.
    expect(robot()?.getAttribute("aria-label")).toBe("Deschide Habi – asistentul AI");
    act(() => robot()?.click());
    expect(start).toHaveBeenCalledTimes(1);
    expect(robot()?.getAttribute("data-open")).toBe("false");
    // După ce replica a dispărut, robotul deschide din nou conversația.
    act(() => setHabiHint(null));
    expect(robot()?.getAttribute("data-hint")).toBeNull();
    act(() => robot()?.click());
    expect(robot()?.getAttribute("data-open")).toBe("true");
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("replica se vede fără mouse și pe telefon; cât Habi arată o pagină, robotul din colț e ascuns", async () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain('.habi-bub[data-hint="true"] .habi-bub-say { display: block; opacity: 1; transform: none; }');
    expect(css.indexOf('.habi-bub[data-hint="true"] .habi-bub-say')).toBeGreaterThan(css.indexOf("(hover: none) { .habi-bub-say { display: none; } }"));
    await mount(<AiAgentBubble owner={USER} />);
    await settle();
    act(() => setPageGuideActive(true));
    expect(robot()?.getAttribute("data-touring")).toBe("true");
    act(() => setPageGuideActive(false));
    expect(robot()?.getAttribute("data-touring")).toBeNull();
  });
});
