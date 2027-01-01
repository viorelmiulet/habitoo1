// @vitest-environment jsdom
// AC2 — anunțurile din SuperAdmin → „Noutăți” nu se pierd: cel mai nou anunț necitit apare ca rând subțire,
// se poate deschide, iar fără anunț necitit rândul nu există. Numai date inventate, fără rețea.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Row = { id: string; title: string; body: string; link_url: string | null; published_at: string; published: boolean };
const store = vi.hoisted(() => ({ news: [] as Row[], read: new Set<string>(), readsFail: false, writes: [] as { user_id: string; news_id: string }[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u-inventat" } } }) },
    from: (table: string) => {
      if (table === "habitoo_news") {
        const result = { data: store.news.filter((row) => row.published).sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 5), error: null };
        const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, order: () => chain, limit: async () => result };
        return chain;
      }
      return {
        select: () => ({ in: async () => (store.readsFail ? { data: null, error: { message: "eroare inventată" } } : { data: [...store.read].map((news_id) => ({ news_id })), error: null }) }),
        upsert: async (row: { user_id: string; news_id: string }) => {
          store.writes.push(row);
          store.read.add(row.news_id);
          return { error: null };
        },
      };
    },
  },
}));

import { HomeNewsStrip, newestUnread } from "./HomeNewsStrip";

let root: ReturnType<typeof createRoot> | null = null;
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
async function show() {
  if (root) act(() => root?.unmount());
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() => root?.render(<QueryClientProvider client={client}><HomeNewsStrip /></QueryClientProvider>));
  await settle();
}
const strip = () => document.querySelector<HTMLElement>('[data-testid="home-news-strip"]');
const row = (id: string, day: string, published = true): Row => ({ id, title: `Anunț inventat ${id}`, body: `Textul anunțului ${id}.`, link_url: id === "n3" ? "https://exemplu.test/noutate" : null, published_at: `${day}T08:00:00Z`, published });

beforeEach(() => {
  store.news = [row("n1", "2026-12-01"), row("n2", "2026-12-20"), row("n3", "2026-12-28"), row("n4", "2026-12-30", false)];
  store.read = new Set();
  store.readsFail = false;
  store.writes.length = 0;
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
});

describe("AC2 — rândul cu anunțul necitit", () => {
  it("apare cel mai nou anunț publicat și necitit, închis, ca un singur rând", async () => {
    await show();
    expect(strip()?.textContent).toContain("Noutate: Anunț inventat n3");
    expect(strip()?.textContent).not.toContain("n4");
    expect(strip()?.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-testid="home-news-body"]')).toBeNull();
    expect(document.querySelectorAll('[data-testid="home-news-strip"]')).toHaveLength(1);
    expect(store.writes).toEqual([]);
  });

  it("se deschide: textul și linkul apar, anunțul e marcat citit, dar rămâne pe ecran până la „Închide”", async () => {
    await show();
    act(() => strip()!.querySelector("button")!.click());
    await settle();
    expect(strip()?.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
    const body = document.querySelector('[data-testid="home-news-body"]')!;
    expect(body.textContent).toContain("Textul anunțului n3.");
    expect(body.textContent).toContain("28 decembrie 2026");
    expect(body.querySelector("a")?.getAttribute("href")).toBe("https://exemplu.test/noutate");
    expect(store.writes).toEqual([{ user_id: "u-inventat", news_id: "n3" }]);
    expect(strip()?.textContent).toContain("Anunț inventat n3");
    // La închidere dispare, iar locul îl ia următorul anunț necitit.
    act(() => strip()!.querySelector("button")!.click());
    await settle();
    expect(strip()?.textContent).toContain("Noutate: Anunț inventat n2");
    expect(strip()?.textContent).not.toContain("n3");
  });

  it("fără anunț necitit, rândul nu există; nici fără anunțuri publicate", async () => {
    store.read = new Set(["n1", "n2", "n3"]);
    await show();
    expect(strip()).toBeNull();
    store.news = [row("n4", "2026-12-30", false)];
    store.read = new Set();
    await show();
    expect(strip()).toBeNull();
  });

  it("după ce toate au fost citite și închise, rândul dispare", async () => {
    store.read = new Set(["n1", "n2"]);
    await show();
    act(() => strip()!.querySelector("button")!.click());
    await settle();
    act(() => strip()!.querySelector("button")!.click());
    await settle();
    expect(strip()).toBeNull();
  });

  it("dacă lista de citiri nu poate fi citită, nu readuce anunțuri deja citite: rândul lipsește", async () => {
    store.readsFail = true;
    await show();
    expect(strip()).toBeNull();
  });

  it("regula: primul din listă care nu e citit", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(newestUnread(list, new Set(["a"]))).toEqual({ id: "b" });
    expect(newestUnread(list, new Set(["a", "b", "c"]))).toBeUndefined();
    expect(newestUnread([], new Set())).toBeUndefined();
  });
});
