// @vitest-environment jsdom
// AC1 — „Notița zilei” în locul graficului de pe Acasă: stare goală cu sugestie, adăugare, editare, golire
// și înălțime fixă, cu derulare în interior. Numai date inventate, fără rețea.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const store = vi.hoisted(() => ({ content: null as string | null, writes: [] as { user_id: string; content: string }[], fail: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u-inventat" } } }) },
    from: (table: string) => {
      if (table !== "user_notes") throw new Error(`tabel neașteptat: ${table}`);
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: store.content === null ? null : { content: store.content } }) }) }),
        upsert: async (row: { user_id: string; content: string }) => {
          if (store.fail) return { error: { message: "eroare inventată" } };
          store.writes.push({ user_id: row.user_id, content: row.content });
          store.content = row.content;
          return { error: null };
        },
      };
    },
  },
}));

import { DailyNoteCard, notePromptFor } from "./DailyNoteCard";

let root: ReturnType<typeof createRoot> | null = null;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
async function show(frame = true) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<DailyNoteCard frame={frame} />));
  await settle();
}
const area = () => document.querySelector<HTMLTextAreaElement>("textarea")!;
function type(value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(area(), value);
    area().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const leave = async () => {
  act(() => { area().dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  await settle();
};
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label)!;

beforeEach(() => { store.content = null; store.writes.length = 0; store.fail = false; });
afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
});

describe("AC1 — „Notița zilei” pe locul graficului", () => {
  it("fără notiță: stare goală cu sugestia zilei, iar „+ Adaugă notiță” deschide câmpul și salvează ce scrii", async () => {
    await show();
    const card = document.querySelector<HTMLElement>('[data-testid="home-note"]')!;
    expect(card.textContent).toContain("Nicio notiță încă.");
    expect(card.textContent).toContain(`Sugestie: ${notePromptFor(new Date())}`);
    expect(document.querySelector("textarea")).toBeNull();
    act(() => button("+ Adaugă notiță").click());
    expect(area().getAttribute("placeholder")).toBe(notePromptFor(new Date()));
    type("Sun un client inventat la 10.");
    await leave();
    expect(store.writes).toEqual([{ user_id: "u-inventat", content: "Sun un client inventat la 10." }]);
    expect(card.textContent).toContain("Salvat");
  });

  it("notița existentă apare și se poate edita; aceeași valoare nu se scrie de două ori", async () => {
    store.content = "Notiță veche inventată";
    await show();
    expect(area().value).toBe("Notiță veche inventată");
    await leave();
    expect(store.writes).toEqual([]);
    type("Notiță veche inventată, completată");
    await leave();
    await leave();
    expect(store.writes).toEqual([{ user_id: "u-inventat", content: "Notiță veche inventată, completată" }]);
  });

  it("salvarea automată pleacă la 2 secunde după ultima literă, iar o salvare eșuată se vede", async () => {
    store.content = "A";
    await show();
    vi.useFakeTimers();
    try {
      type("AB");
      type("ABC");
      await act(async () => { await vi.advanceTimersByTimeAsync(1999); });
      expect(store.writes).toEqual([]);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(store.writes.map((write) => write.content)).toEqual(["ABC"]);
      store.fail = true;
      type("ABCD");
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(document.querySelector('[data-testid="home-note"]')?.textContent).toContain("Nu s-a salvat");
      expect(store.content).toBe("ABC");
    } finally {
      vi.useRealTimers();
    }
  });

  it("„Golește” cere confirmare și abia apoi șterge textul", async () => {
    store.content = "De șters, inventat";
    await show();
    act(() => button("Golește").click());
    expect(document.body.textContent).toContain("Golești notița?");
    expect(store.writes).toEqual([]);
    act(() => [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((b) => b.textContent === "Golește")!.click());
    await settle();
    expect(store.writes).toEqual([{ user_id: "u-inventat", content: "" }]);
    expect(document.querySelector('[data-testid="home-note"]')?.textContent).toContain("Nicio notiță încă.");
  });

  it("o notiță lungă nu mărește cardul: înălțime fixă, cât fostul grafic, cu derulare în interiorul câmpului", async () => {
    const long = Array.from({ length: 80 }, (_, i) => `Rând inventat ${i + 1}`).join("\n");
    store.content = long;
    await show();
    const body = document.querySelector<HTMLElement>("[data-note-body]")!;
    expect(body.className).toBe("hb-nt");
    expect(area().value).toBe(long);
    // Câmpul ocupă locul rămas în card și își derulează singur textul; nu se poate trage mai mare.
    expect(area().className).toContain("min-h-0 flex-1 resize-none overflow-y-auto");
    expect(area().maxLength).toBe(2000);
    const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toContain(".hb-nt { display: flex; height: 170px; min-height: 0; flex-direction: column; }");
    expect(css).toContain(".hb-ch { display: grid; height: 170px;");
    // Cât se încarcă și în starea goală, corpul are aceeași înălțime.
    store.content = null;
    await show();
    expect(document.querySelector<HTMLElement>("[data-note-body]")?.className).toBe("hb-nt");
  });

  it("fără `frame` cardul vechi rămâne neschimbat, pentru alte locuri", async () => {
    store.content = "x";
    await show(false);
    expect(document.querySelector('[data-testid="home-note"]')).toBeNull();
    expect(document.querySelector("[data-note-body]")?.className).toBe("");
    expect(area().className).toContain("resize-none");
    expect(area().className).not.toContain("flex-1");
  });
});
