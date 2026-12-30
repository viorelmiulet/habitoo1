// @vitest-environment jsdom
/**
 * NU1 — numele asistentului pe ecran: „Alege-ți asistentul” la prima pornire, „Asistentul meu” din Profilul meu,
 * revenirea la standard și schimbarea imediată, fără reîncărcare. Numai date inventate; salvarea este simulată.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => m.save,
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: () => m.save };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => true }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { HABI_NO_CHOICE, HABI_STANDARD, mustChooseHabi, type HabiChoice, type HabiLook, type HabiSaveInput } from "@/lib/habi/habi-look";
import { currentUserQueryKey } from "@/hooks/use-session";
import { ChooseHabi } from "./ChooseHabi";
import { MyHabiSettings } from "./MyHabiSettings";
import { HabiLookProvider, useHabiCopy, useHabiName, useHabiNamed } from "./habi-look-context";
import { HabiTyping } from "@/components/app/ai-bubble/HabiMotion";

const USER = "00000000-0000-4000-8000-000000000011";
const roots: Root[] = [];
let client: QueryClient;
async function mount(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>); });
  return host;
}
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const click = async (el: Element | null | undefined) => {
  if (!el) throw new Error("lipsește elementul de apăsat");
  await act(async () => { (el as HTMLElement).click(); });
  await settle();
};
const radio = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((el) => el.getAttribute("aria-label") === name);
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((el) => el.textContent === name);
const field = () => document.querySelector<HTMLInputElement>('[data-testid="habi-name"]')!;
const error = () => document.querySelector("#habi-name-error")?.textContent ?? null;
const say = () => document.querySelector('[data-testid="choose-habi-say"]')?.textContent;
async function type(text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** Serverul simulat: ține un rând ca tabelul real și răspunde cu ce a rămas salvat. */
function fakeServer(start: HabiChoice = HABI_NO_CHOICE) {
  let saved = start;
  m.save.mockImplementation(async ({ data }: { data: HabiSaveInput }) => {
    if (data.kind === "later") saved = { ...saved, asked: true };
    else {
      const name = data.name === undefined ? saved.name : (data.name ?? "Habi");
      saved = { look: data.kind === "look" ? data.look : HABI_STANDARD, name, asked: true, chosenAt: "2027-01-14T08:00:00Z" };
    }
    return saved;
  });
}
const savedHabi = () => (client.getQueryData(currentUserQueryKey) as { habi: HabiChoice }).habi;

/** O bucată din platformă: meniul, căutarea, salutul și conversația își iau numele din același loc. */
function Platform({ children }: { children?: React.ReactNode }) {
  const [habi, setHabi] = React.useState<HabiChoice>(() => savedHabi());
  React.useEffect(() => client.getQueryCache().subscribe(() => setHabi(savedHabi())), []);
  return <HabiLookProvider look={habi.look} name={habi.name}><Rest />{children}</HabiLookProvider>;
}
function Rest() {
  const copy = useHabiCopy();
  const named = useHabiNamed();
  return (
    <div data-rest>
      <span data-k="name">{useHabiName()}</span>
      <span data-k="menu">{copy.menu}</span>
      <span data-k="search">{copy.search}</span>
      <span data-k="open">{copy.open}</span>
      <span data-k="greet">{copy.greet}</span>
      <span data-k="tour">{named("Turul cu Habi")}</span>
      <span data-k="typing"><HabiTyping /></span>
    </div>
  );
}
const rest = (key: string) => document.querySelector(`[data-rest] [data-k="${key}"]`)?.textContent;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  m.save.mockReset();
  window.localStorage.clear();
});
afterEach(() => {
  act(() => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.innerHTML = "";
});

describe("„Alege-ți asistentul”, la prima pornire", () => {
  it("„Numele” este prima secțiune, deasupra modelului, cu „Habi” și patru sugestii", async () => {
    await mount(<ChooseHabi userId={USER} onDone={() => undefined} />);
    expect([...document.querySelectorAll(".habi-pan h2")].map((el) => el.textContent)).toEqual(["Numele", "Modelul", "Culoarea: auriu", "Fața"]);
    expect(field().value).toBe("Habi");
    expect(field().getAttribute("aria-labelledby")).toBe("habi-name-title");
    expect([...document.querySelectorAll(".habi-sg button")].map((el) => el.textContent)).toEqual(["Habi", "Max", "Sofia", "Robi"]);
    expect(document.querySelector('.habi-sg [aria-pressed="true"]')?.textContent).toBe("Habi");
    expect(document.querySelector(".habi-pan > .habi-m")?.textContent).toBe("Numele și aspectul se schimbă oricând din Profilul meu.");
    expect(say()).toBe("Salut! Sunt Habi. Cum vrei să mă cheme și cum să arăt?");
  });

  it("robotul spune numele la fiecare literă, iar o sugestie îl completează", async () => {
    await mount(<ChooseHabi userId={USER} onDone={() => undefined} />);
    for (const typed of ["S", "So", "Sof", "Sofi", "Sofia"]) {
      await type(typed);
      expect(say()).toBe(`Salut! Sunt ${typed}. Cum vrei să mă cheme și cum să arăt?`);
    }
    await click(button("Max"));
    expect(field().value).toBe("Max");
    expect(say()).toBe("Salut! Sunt Max. Cum vrei să mă cheme și cum să arăt?");
    expect(document.querySelector('.habi-sg [aria-pressed="true"]')?.textContent).toBe("Max");
    await type("");
    expect(say()).toBe("Salut! Sunt Habi. Cum vrei să mă cheme și cum să arăt?");
  });

  it.each([["M", "Scrie cel puțin 2 litere."], ["Asistentul meu preferat", "Cel mult 16 caractere."], ["Max 2", "Folosește doar litere, spațiu sau cratimă."]])("numele greșit „%s” nu se salvează: eroarea apare sub câmp și câmpul primește focus", async (typed, message) => {
    fakeServer();
    const done = vi.fn();
    await mount(<ChooseHabi userId={USER} onDone={done} />);
    await type(typed);
    expect(error()).toBeNull();
    await click(button("Așa îl vreau"));
    expect(m.save).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(error()).toBe(message);
    expect(field().nextElementSibling?.id).toBe("habi-name-error");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().getAttribute("aria-describedby")).toBe("habi-name-error");
    expect(document.activeElement).toBe(field());
    // După corectare, eroarea dispare și alegerea se salvează.
    await type("Max");
    expect(error()).toBeNull();
    await click(button("Așa îl vreau"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: HABI_STANDARD, first: true, name: "Max" } });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("„Așa îl vreau” salvează numele cu aspectul; „Habi” se salvează ca nume standard", async () => {
    fakeServer();
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: HABI_NO_CHOICE });
    await mount(<ChooseHabi userId={USER} onDone={() => undefined} />);
    await click(button("Sofia"));
    await click(radio("Pisică"));
    await click(button("Așa îl vreau"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: { m: "pis", c: "aur", f: "d" }, first: true, name: "Sofia" } });
    expect(savedHabi()).toMatchObject({ name: "Sofia", asked: true });
    act(() => { for (const root of roots.splice(0)) root.unmount(); });
    m.save.mockClear();
    await mount(<ChooseHabi userId={USER} onDone={() => undefined} />);
    await click(button("Așa îl vreau"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: HABI_STANDARD, first: true, name: null } });
  });

  it("„Surprinde-mă” nu schimbă numele", async () => {
    await mount(<ChooseHabi userId={USER} onDone={() => undefined} />);
    await type("Robi");
    const before = document.querySelector(".habi-big svg")?.outerHTML;
    for (let i = 0; i < 6; i++) await click(button("Surprinde-mă"));
    expect(field().value).toBe("Robi");
    expect(say()).toBe("Salut! Sunt Robi. Cum vrei să mă cheme și cum să arăt?");
    expect(before).toBeTruthy();
  });

  it("„Îl aleg mai târziu” păstrează „Habi”, chiar dacă în câmp s-a scris alt nume", async () => {
    fakeServer();
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: HABI_NO_CHOICE });
    const done = vi.fn();
    await mount(<ChooseHabi userId={USER} onDone={done} />);
    await type("Max");
    await click(button("Îl aleg mai târziu"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "later" } });
    expect(savedHabi()).toMatchObject({ name: "Habi", asked: true });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("cine a răspuns deja nu este întrebat din nou, nici pentru nume", () => {
    const base = { answeredHere: false, assistantOn: true, assistantLoading: false, impersonating: false, hasAgency: true, pathname: "/app" };
    expect(mustChooseHabi({ ...base, asked: false })).toBe(true);
    // Rândul salvat înainte de NU1 nu are nume: `asked` rămâne adevărat și ecranul nu mai apare.
    expect(mustChooseHabi({ ...base, asked: true })).toBe(false);
  });
});

describe("„Asistentul meu” din Profilul meu", () => {
  const START: HabiChoice = { look: HABI_STANDARD, name: "Habi", asked: true, chosenAt: null };

  it("secțiunea „Numele” este prima; previzualizarea arată numele și, sub el, aspectul", async () => {
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: START });
    await mount(<Platform><MyHabiSettings /></Platform>);
    expect([...document.querySelectorAll('[data-testid="my-habi"] .habi-pan h2')].map((el) => el.textContent)).toEqual(["Numele", "Modelul", "Culoarea: auriu", "Fața"]);
    const name = document.querySelector('[data-testid="my-habi-name"]')!;
    expect(name.textContent).toBe("Habi");
    expect(name.nextElementSibling?.textContent).toBe("Clasic, auriu");
    await type("Sof");
    expect(name.textContent).toBe("Sof");
    // Ciorna rămâne aici: restul platformei arată numele salvat.
    expect(rest("menu")).toBe("Habi");
  });

  it("„Salvează” devine activ și când se schimbă doar numele, iar numele apare imediat peste tot", async () => {
    fakeServer(START);
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: START });
    await mount(<Platform><MyHabiSettings /></Platform>);
    expect(button("Salvat")?.disabled).toBe(true);
    expect(rest("search")).toBe("Caută sau întreabă-l pe Habi");
    await click(button("Max"));
    expect(button("Salvează")?.disabled).toBe(false);
    await click(button("Salvează"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: HABI_STANDARD, first: false, name: "Max" } });
    expect(button("Salvat")?.disabled).toBe(true);
    // Fără reîncărcare: aceeași pagină, alt nume.
    expect(rest("name")).toBe("Max");
    expect(rest("menu")).toBe("Max");
    expect(rest("search")).toBe("Caută sau vorbește cu Max");
    expect(rest("open")).toBe("Deschide Max – asistentul AI");
    expect(rest("greet")).toBe("Salut, sunt Max. Cu ce te ajut?");
    expect(rest("tour")).toBe("Turul cu Max");
    expect(rest("typing")).toContain("Max scrie");
  });

  it("un nume greșit nu se salvează: eroare sub câmp și focus", async () => {
    fakeServer(START);
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: START });
    await mount(<Platform><MyHabiSettings /></Platform>);
    await type("Max!");
    await click(button("Salvează"));
    expect(m.save).not.toHaveBeenCalled();
    expect(error()).toBe("Folosește doar litere, spațiu sau cratimă.");
    expect(document.activeElement).toBe(field());
    expect(rest("menu")).toBe("Habi");
  });

  it("„Revino la Habi standard” readuce și numele", async () => {
    const sofia: HabiChoice = { look: { m: "pis", c: "vio", f: "l" } as HabiLook, name: "Sofia", asked: true, chosenAt: "2027-01-10T08:00:00Z" };
    fakeServer(sofia);
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: sofia });
    await mount(<Platform><MyHabiSettings /></Platform>);
    expect(field().value).toBe("Sofia");
    expect(rest("menu")).toBe("Sofia");
    await click(button("Revino la Habi standard"));
    expect(field().value).toBe("Habi");
    expect(document.querySelector('[data-testid="my-habi-name"]')?.textContent).toBe("Habi");
    expect(document.querySelector('[data-testid="my-habi-look"]')?.textContent).toBe("Clasic, auriu");
    expect(rest("menu")).toBe("Sofia");
    await click(button("Salvează"));
    expect(m.save).toHaveBeenLastCalledWith({ data: { kind: "standard", name: null } });
    expect(rest("menu")).toBe("Habi");
    expect(rest("search")).toBe("Caută sau întreabă-l pe Habi");
  });

  it("doi utilizatori, două nume: fiecare își vede numai asistentul lui", async () => {
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: { ...START, name: "Max" } });
    const first = await mount(<Platform />);
    expect(first.querySelector('[data-k="menu"]')?.textContent).toBe("Max");
    const other = new QueryClient();
    other.setQueryData(currentUserQueryKey, { userId: "00000000-0000-4000-8000-000000000012", habi: { ...START, name: "Sofia" } });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    roots.push(root);
    await act(async () => { root.render(<HabiLookProvider look={HABI_STANDARD} name="Sofia"><Rest /></HabiLookProvider>); });
    expect(host.querySelector('[data-k="menu"]')?.textContent).toBe("Sofia");
    expect(first.querySelector('[data-k="menu"]')?.textContent).toBe("Max");
    // În afara platformei (site-ul public) nu există furnizor: mereu „Habi”.
    const bare = document.createElement("div");
    document.body.appendChild(bare);
    const bareRoot = createRoot(bare);
    roots.push(bareRoot);
    await act(async () => { bareRoot.render(<Rest />); });
    expect(bare.querySelector('[data-k="menu"]')?.textContent).toBe("Habi");
  });
});
