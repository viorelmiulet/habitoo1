// @vitest-environment jsdom
/**
 * HB2 — Habi în stilul nou: lista de opțiuni, desenul, regulile ecranului de primă conectare,
 * salvarea pe server și site-ul public rămas pe Habi standard. Numai date inventate; fără apeluri reale.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({ save: vi.fn(), assistant: true }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => m.save,
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: () => m.save };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => m.assistant }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { toast } from "sonner";
import {
  HABI_COLORS, HABI_COLOR_KEYS, HABI_FACE_KEYS, HABI_MODELS, HABI_MODEL_KEYS, HABI_NO_CHOICE, HABI_SILENT, HABI_STANDARD,
  habiChoiceFromRow, habiLookName, habiLookOr, mustChooseHabi, parseHabiLook, randomHabiLook, type HabiLook, type HabiSaveInput,
} from "@/lib/habi/habi-look";
import { habiSaveSchema } from "@/lib/habi/habi-look.functions";
import { saveHabiChoice } from "@/lib/habi/habi-look.server";
import { currentUserQueryKey } from "@/hooks/use-session";
import { HabiNote, HabiRobot } from "@/components/marketing/Habi";
import { Habi } from "./Habi";
import { ChooseHabi, HABI_SAVE_ERROR, habiAnsweredLocally } from "./ChooseHabi";
import { MyHabiSection, MyHabiSettings } from "./MyHabiSettings";
import { HabiLookProvider, MyHabi } from "./habi-look-context";

const CAT: HabiLook = { m: "pis", c: "vio", f: "l" };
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
const click = async (el: Element | null | undefined) => {
  if (!el) throw new Error("lipsește elementul de apăsat");
  await act(async () => { (el as HTMLElement).click(); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};
const radio = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((el) => el.getAttribute("aria-label") === name);
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((el) => el.textContent === name);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  m.save.mockReset();
  m.assistant = true;
  vi.mocked(toast.error).mockReset();
  window.localStorage.clear();
});
afterEach(() => {
  act(() => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.innerHTML = "";
});

describe("lista de opțiuni, într-un singur loc", () => {
  it("are cele 6 modele, cele 8 culori și cele două fețe din model", () => {
    expect(Object.values(HABI_MODELS)).toEqual(["Clasic", "Căsuță", "Bloc", "Rotund", "Pisică", "Astronaut"]);
    expect(HABI_COLOR_KEYS.map((key) => HABI_COLORS[key].name)).toEqual(["Auriu", "Violet", "Albastru", "Turcoaz", "Verde", "Coral", "Roz", "Grafit"]);
    expect(HABI_FACE_KEYS).toEqual(["d", "l"]);
    expect(HABI_STANDARD).toEqual({ m: "cls", c: "aur", f: "d" });
    expect(habiLookName(CAT)).toBe("Pisică, violet");
  });

  it("culorile sunt cele din modelul aprobat", () => {
    const model = readFileSync("docs/model-habi.html", "utf8");
    for (const key of HABI_COLOR_KEYS) {
      const { name, a, b, light, deep } = HABI_COLORS[key];
      expect(model).toContain(`${key}:['${name}','${a}','${b}','${light}','${deep}']`);
    }
    for (const key of HABI_MODEL_KEYS) expect(model).toContain(`${key}:'${HABI_MODELS[key]}'`);
  });

  it("o valoare lipsă sau necunoscută înseamnă Habi standard", () => {
    expect(parseHabiLook({ model: "dragon", color: "aur", face: "d" })).toBeNull();
    expect(habiLookOr({ model: "pis", color: "negru", face: "d" })).toEqual(HABI_STANDARD);
    expect(habiLookOr({ model: "pis", color: "vio" })).toEqual(HABI_STANDARD);
    expect(habiLookOr(null)).toEqual(HABI_STANDARD);
    expect(habiLookOr({ model: "pis", color: "vio", face: "l" })).toEqual(CAT);
    expect(habiChoiceFromRow(null)).toEqual(HABI_NO_CHOICE);
    expect(habiChoiceFromRow({ model: null, color: null, face: null, chosen_at: "2026-12-30T05:00:00Z" })).toEqual({ look: HABI_STANDARD, name: "Habi", asked: true, chosenAt: "2026-12-30T05:00:00Z" });
    expect(HABI_SILENT).toEqual({ look: HABI_STANDARD, name: "Habi", asked: true, chosenAt: null });
  });

  it("„Surprinde-mă” alege numai din listă", () => {
    expect(randomHabiLook(() => 0)).toEqual({ m: "cls", c: "aur", f: "d" });
    expect(randomHabiLook(() => 0.999)).toEqual({ m: "ast", c: "gri", f: "l" });
  });
});

describe("serverul primește numai valori din listă, pentru utilizatorul conectat", () => {
  it("o valoare din afara listei este refuzată", () => {
    expect(habiSaveSchema.safeParse({ kind: "look", look: CAT, first: true }).success).toBe(true);
    expect(habiSaveSchema.safeParse({ kind: "standard" }).success).toBe(true);
    expect(habiSaveSchema.safeParse({ kind: "later" }).success).toBe(true);
    for (const look of [{ m: "dragon", c: "vio", f: "l" }, { m: "pis", c: "negru", f: "l" }, { m: "pis", c: "vio", f: "x" }, { m: "pis", c: "vio" }, { m: "pis", c: "vio", f: "l", size: "xl" }]) {
      expect(habiSaveSchema.safeParse({ kind: "look", look, first: false }).success).toBe(false);
    }
    expect(habiSaveSchema.safeParse({ kind: "altceva" }).success).toBe(false);
  });

  it("cererea nu poate numi alt utilizator", () => {
    for (const extra of [{ userId: "alt-utilizator" }, { user_id: "alt-utilizator" }]) {
      expect(habiSaveSchema.safeParse({ kind: "look", look: CAT, first: false, ...extra }).success).toBe(false);
      expect(habiSaveSchema.safeParse({ kind: "standard", ...extra }).success).toBe(false);
      expect(habiSaveSchema.safeParse({ kind: "later", ...extra }).success).toBe(false);
    }
  });

  /** O tabelă de probă care se poartă ca `user_habi_looks`: un rând pe utilizator, cu „nu suprascrie” la cerere. */
  function fakeDb() {
    const rows = new Map<string, Record<string, unknown>>();
    const calls: { row: Record<string, unknown>; options: { onConflict: string; ignoreDuplicates: boolean } }[] = [];
    const supabase = {
      from: (table: string) => {
        expect(table).toBe("user_habi_looks");
        return {
          upsert: async (row: Record<string, unknown>, options: { onConflict: string; ignoreDuplicates: boolean }) => {
            calls.push({ row, options });
            const key = String(row["user_id"]);
            if (!(options.ignoreDuplicates && rows.has(key))) rows.set(key, row);
            return { error: null };
          },
          select: () => ({ eq: (_column: string, value: string) => ({ maybeSingle: async () => ({ data: rows.get(value) ?? null, error: null }) }) }),
        };
      },
    };
    return { supabase: supabase as never, rows, calls };
  }

  it("scrie numai rândul utilizatorului din sesiune", async () => {
    const db = fakeDb();
    const choice = await saveHabiChoice(db.supabase, USER, { kind: "look", look: CAT, first: false }, new Date("2026-12-30T05:00:00Z"));
    expect(db.calls).toEqual([{ row: { user_id: USER, model: "pis", color: "vio", face: "l", chosen_at: "2026-12-30T05:00:00.000Z" }, options: { onConflict: "user_id", ignoreDuplicates: false } }]);
    expect(choice).toEqual({ look: CAT, name: "Habi", asked: true, chosenAt: "2026-12-30T05:00:00.000Z" });
    expect([...db.rows.keys()]).toEqual([USER]);
  });

  it("cu două file deschise, răspunsul din a doua filă nu înlocuiește alegerea din prima", async () => {
    const db = fakeDb();
    await saveHabiChoice(db.supabase, USER, { kind: "look", look: CAT, first: true });
    const second = await saveHabiChoice(db.supabase, USER, { kind: "later" });
    expect(second.look).toEqual(CAT);
    const third = await saveHabiChoice(db.supabase, USER, { kind: "look", look: { m: "blc", c: "cor", f: "d" }, first: true });
    expect(third.look).toEqual(CAT);
    // Din Profilul meu alegerea se schimbă oricând, iar „standard” o golește.
    expect((await saveHabiChoice(db.supabase, USER, { kind: "look", look: { m: "blc", c: "cor", f: "d" }, first: false })).look).toEqual({ m: "blc", c: "cor", f: "d" });
    expect(await saveHabiChoice(db.supabase, USER, { kind: "standard" })).toMatchObject({ look: HABI_STANDARD, asked: true });
  });

  it("o eroare a bazei de date nu trece drept alegere salvată", async () => {
    const supabase = { from: () => ({ upsert: async () => ({ error: { message: "proba" } }) }) } as never;
    await expect(saveHabiChoice(supabase, USER, { kind: "later" })).rejects.toThrow("Alegerea nu a putut fi salvată.");
  });
});

describe("ecranul „Alege-ți asistentul” apare o singură dată", () => {
  const base = { asked: false, answeredHere: false, assistantOn: true, assistantLoading: false, impersonating: false, hasAgency: true, pathname: "/app" };
  it("apare pe Acasă, cu asistentul pornit, utilizatorului care nu a răspuns încă", () => {
    expect(mustChooseHabi(base)).toBe(true);
    expect(mustChooseHabi({ ...base, pathname: "/app/" })).toBe(true);
  });
  it("nu mai apare după ce a răspuns: salvat, în această sesiune sau în altă filă", () => {
    expect(mustChooseHabi({ ...base, asked: true })).toBe(false);
    expect(mustChooseHabi({ ...base, answeredHere: true })).toBe(false);
  });
  it("nu apare cu asistentul oprit și nu clipește cât se încarcă setarea", () => {
    expect(mustChooseHabi({ ...base, assistantOn: false })).toBe(false);
    expect(mustChooseHabi({ ...base, assistantLoading: true })).toBe(false);
  });
  it("nu apare superadminului fără agenție și nici când intră în locul altcuiva", () => {
    expect(mustChooseHabi({ ...base, hasAgency: false })).toBe(false);
    expect(mustChooseHabi({ ...base, impersonating: true })).toBe(false);
  });
  it("nu întrerupe un link deschis direct", () => {
    for (const pathname of ["/app/properties", "/app/leads", "/app/settings", "/app/contracts/123"]) expect(mustChooseHabi({ ...base, pathname })).toBe(false);
  });

  it("„Așa îl vreau” salvează alegerea ca primă alegere și deschide Acasă", async () => {
    m.save.mockImplementation(async ({ data }: { data: HabiSaveInput }) => ({ look: data.kind === "look" ? data.look : HABI_STANDARD, asked: true, chosenAt: "2026-12-30T05:00:00Z" }));
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: HABI_NO_CHOICE });
    const done = vi.fn();
    await mount(<ChooseHabi userId={USER} onDone={done} />);
    expect(document.querySelector("h1")?.textContent).toBe("Alege-ți asistentul");
    await click(radio("Pisică"));
    await click(radio("Violet"));
    await click(radio("Deschisă"));
    await click(button("Așa îl vreau"));
    expect(m.save).toHaveBeenCalledTimes(1);
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: CAT, first: true, name: null } });
    expect(done).toHaveBeenCalledTimes(1);
    expect((client.getQueryData(currentUserQueryKey) as { habi: { look: HabiLook; asked: boolean } }).habi).toMatchObject({ look: CAT, asked: true });
  });

  it("„Îl aleg mai târziu”, închiderea și Escape păstrează standardul și nu mai întreabă", async () => {
    m.save.mockResolvedValue({ look: HABI_STANDARD, asked: true, chosenAt: null });
    for (const leave of [() => click(button("Îl aleg mai târziu")), () => click(document.querySelector('button[aria-label="Închide"]')), async () => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); }); await act(async () => { await Promise.resolve(); }); }]) {
      const done = vi.fn();
      m.save.mockClear();
      await mount(<ChooseHabi userId={USER} onDone={done} />);
      await click(radio("Coral"));
      await leave();
      expect(m.save).toHaveBeenCalledWith({ data: { kind: "later" } });
      expect(done).toHaveBeenCalledTimes(1);
      act(() => { for (const root of roots.splice(0)) root.unmount(); });
    }
  });

  it("o eroare la salvare nu blochează platforma și nu repetă întrebarea", async () => {
    m.save.mockRejectedValue(new Error("proba"));
    const done = vi.fn();
    await mount(<ChooseHabi userId={USER} onDone={done} />);
    expect(habiAnsweredLocally(USER)).toBe(false);
    await click(button("Așa îl vreau"));
    expect(done).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(HABI_SAVE_ERROR);
    expect(habiAnsweredLocally(USER)).toBe(true);
    expect(habiAnsweredLocally("alt-utilizator")).toBe(false);
  });
});

describe("desenul", () => {
  it("doi roboți diferiți pe aceeași pagină au fiecare gradientul lui", () => {
    const html = renderToStaticMarkup(<><Habi look={HABI_STANDARD} /><Habi look={CAT} full={false} /><Habi look={CAT} /></>);
    const page = document.createElement("div");
    page.innerHTML = html;
    const ids = [...page.querySelectorAll("linearGradient")].map((el) => el.id);
    expect(new Set(ids).size).toBe(3);
    const robots = [...page.querySelectorAll("svg")];
    robots.forEach((svg, index) => {
      const fills = [...svg.querySelectorAll("[fill^='url(']")].map((el) => el.getAttribute("fill"));
      expect(fills.length).toBeGreaterThan(0);
      for (const fill of fills) expect(fill).toBe(`url(#${ids[index]})`);
    });
    expect(robots[0]?.querySelector("stop")?.getAttribute("stop-color")).toBe(HABI_COLORS.aur.a);
    expect(robots[1]?.querySelector("stop")?.getAttribute("stop-color")).toBe(HABI_COLORS.vio.a);
    // Și două bucăți de pagină montate separat: culoarea face parte din numele gradientului.
    const one = renderToStaticMarkup(<Habi look={HABI_STANDARD} />).match(/linearGradient id="([^"]+)"/)?.[1];
    const other = renderToStaticMarkup(<Habi look={CAT} />).match(/linearGradient id="([^"]+)"/)?.[1];
    expect(one).not.toBe(other);
  });

  it("are varianta întreagă și cea doar cu capul, cu mărimile din model", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(<><Habi /><Habi full={false} /></>);
    const [full, head] = [...page.querySelectorAll("svg")];
    expect(full?.getAttribute("viewBox")).toBe("0 -8 130 160");
    expect(head?.getAttribute("viewBox")).toBe("2 -8 126 108");
    expect(full?.querySelector(".arm")).not.toBeNull();
    expect(head?.querySelector(".arm")).toBeNull();
    expect(full?.getAttribute("aria-hidden")).toBe("true");
  });

  it("stările: salută, așteaptă, se gândește cu trei puncte, bucuros", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(<><Habi state="hi" /><Habi state="idle" /><Habi state="think" /><Habi state="ok" /><Habi still /></>);
    expect([...page.querySelectorAll("svg")].map((svg) => svg.getAttribute("class"))).toEqual(["habi-svg s-hi", "habi-svg", "habi-svg s-think", "habi-svg s-ok", "habi-svg still"]);
    expect(page.querySelector(".s-think .think")?.querySelectorAll("circle")).toHaveLength(3);
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain(".habi-svg.s-think .eyes { display: none; }");
    expect(css).toContain(".habi-svg.s-think .think circle:nth-child(2) { animation-delay: .16s; }");
    expect(css).toContain(".habi-svg.s-hi .arm { animation: habi-wave .45s 6 alternate ease-in-out; }");
    expect(css).toContain(".habi-svg.s-ok .bob { animation: habi-jump .6s 2 ease-out; }");
  });

  it("cu „reducere mișcare” nu se mișcă nimic", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce) { .habi-svg, .habi-svg * { animation: none !important; transition: none !important; } }");
    expect(css).toContain(".habi-svg.still * { animation: none !important; }");
  });

  it("robotul vechi nu mai există", () => {
    expect(() => readFileSync("src/components/app/ai-bubble/AiRobot.tsx")).toThrow();
    expect(readFileSync("src/styles.css", "utf8")).not.toMatch(/\.ai-robot\b/);
  });
});

describe("Habi ales se vede numai în platformă", () => {
  it("platforma arată alegerea utilizatorului, iar fără alegere pe cel standard", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(<><HabiLookProvider look={CAT}><MyHabi full={false} /></HabiLookProvider><MyHabi /></>);
    const [chosen, standard] = [...page.querySelectorAll("svg")];
    expect([chosen?.getAttribute("data-model"), chosen?.getAttribute("data-color"), chosen?.getAttribute("data-face")]).toEqual(["pis", "vio", "l"]);
    expect([standard?.getAttribute("data-model"), standard?.getAttribute("data-color"), standard?.getAttribute("data-face")]).toEqual(["cls", "aur", "d"]);
  });

  it("site-ul public rămâne auriu, chiar și pentru un vizitator cu cont și cu altă alegere", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(<HabiLookProvider look={CAT}><HabiRobot /><HabiNote>AI-ul e inclus</HabiNote></HabiLookProvider>);
    const robots = [...page.querySelectorAll("svg")];
    expect(robots).toHaveLength(2);
    for (const svg of robots) expect([svg.getAttribute("data-model"), svg.getAttribute("data-color"), svg.getAttribute("data-face")]).toEqual(["cls", "aur", "d"]);
    // Site-ul nu citește alegerea: componentele lui nu ating nici contextul, nici utilizatorul.
    const source = readFileSync("src/components/marketing/Habi.tsx", "utf8");
    expect(source).not.toMatch(/habi-look-context|use-session|useHabiLook|MyHabi/);
    expect(source).toContain("look={HABI_STANDARD}");
  });

  it("alegerea nu ajunge în date publice, în API-ul pentru parteneri sau la telefon", () => {
    for (const file of ["src/routes/api/public/mobile/me.ts", "src/lib/public-profiles.server.ts", "src/lib/agency-public-data.ts"]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/user_habi_looks|habi-look/);
    }
  });
});

describe("„Asistentul meu” din Profilul meu", () => {
  it("o schimbare nesalvată rămâne în previzualizare; după salvare se vede peste tot", async () => {
    m.save.mockImplementation(async ({ data }: { data: HabiSaveInput }) => ({ look: data.kind === "look" ? data.look : HABI_STANDARD, asked: true, chosenAt: "2026-12-30T05:00:00Z" }));
    client.setQueryData(currentUserQueryKey, { userId: USER, habi: { look: HABI_STANDARD, asked: true, chosenAt: null } });
    function Page() {
      const [look, setLook] = React.useState(HABI_STANDARD);
      React.useEffect(() => client.getQueryCache().subscribe(() => setLook((client.getQueryData(currentUserQueryKey) as { habi: { look: HabiLook } }).habi.look)), []);
      return <HabiLookProvider look={look}><span data-rest><MyHabi full={false} /></span><MyHabiSettings /></HabiLookProvider>;
    }
    await mount(<Page />);
    const rest = () => document.querySelector("[data-rest] svg")?.getAttribute("data-model");
    const name = () => document.querySelector('[data-testid="my-habi-look"]')?.textContent;
    expect(document.querySelector("#my-habi-title")?.textContent).toBe("Asistentul meu");
    expect(button("Salvat")?.disabled).toBe(true);
    await click(radio("Astronaut"));
    await click(radio("Verde"));
    expect(name()).toBe("Astronaut, verde");
    expect(rest()).toBe("cls");
    expect(m.save).not.toHaveBeenCalled();
    await click(button("Salvează"));
    expect(m.save).toHaveBeenCalledWith({ data: { kind: "look", look: { m: "ast", c: "ver", f: "d" }, first: false, name: null } });
    expect(rest()).toBe("ast");
    expect(button("Salvat")?.disabled).toBe(true);
    await click(button("Revino la Habi standard"));
    expect(name()).toBe("Clasic, auriu");
    expect(rest()).toBe("ast");
    await click(button("Salvează"));
    expect(m.save).toHaveBeenLastCalledWith({ data: { kind: "standard", name: null } });
    expect(rest()).toBe("cls");
  });

  it("opțiunile sunt grupuri de alegere, cu nume citite și folosibile din tastatură", async () => {
    await mount(<MyHabiSettings />);
    const groups = [...document.querySelectorAll('[role="radiogroup"]')];
    expect(groups.map((group) => document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent)).toEqual(["Modelul", "Culoarea: auriu", "Fața"]);
    expect(groups.map((group) => group.querySelectorAll('[role="radio"]').length)).toEqual([6, 8, 2]);
    expect([...groups[1]!.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute("aria-label"))).toEqual(["Auriu", "Violet", "Albastru", "Turcoaz", "Verde", "Coral", "Roz", "Grafit"]);
    for (const group of groups) expect(group.querySelectorAll('[role="radio"][tabindex="0"]')).toHaveLength(1);
    const gold = radio("Auriu")!;
    await act(async () => { gold.focus(); gold.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    expect(radio("Violet")?.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radio("Violet"));
    await act(async () => { radio("Violet")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    await act(async () => { radio("Auriu")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    expect(radio("Grafit")?.getAttribute("aria-checked")).toBe("true");
    // Culoarea aleasă se distinge și prin contur, nu doar prin nuanță.
    expect(readFileSync("src/styles.css", "utf8")).toContain('.habi-cl [aria-checked="true"] { box-shadow: 0 0 0 3px var(--hb2-b0), 0 0 0 6px var(--hb2-t); }');
  });

  it("lipsește cu asistentul oprit și când un superadmin lucrează în contul altcuiva", async () => {
    m.assistant = false;
    await mount(<MyHabiSection own />);
    expect(document.querySelector('[data-testid="my-habi"]')).toBeNull();
    m.assistant = true;
    await mount(<MyHabiSection own={false} />);
    expect(document.querySelector('[data-testid="my-habi"]')).toBeNull();
    await mount(<MyHabiSection own />);
    expect(document.querySelector('[data-testid="my-habi"]')).not.toBeNull();
  });
});
