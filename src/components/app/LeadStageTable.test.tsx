// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import type { LeadAiBadgeInfo } from "@/components/app/ai/LeadAiAssist";
import { leadMatchesFilters, pipelineLayout, type LeadFilters, type LeadSort } from "@/lib/lead-pipeline";
import { LeadStageTable } from "./LeadStageTable";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Lead = Tables<"leads">;
const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
const lead = (id: string, name: string, stage: Lead["stage"], daysAgo: number, extra: Partial<Lead> = {}) =>
  ({ id, name, stage, created_at: iso(daysAgo), last_interaction_at: null, assigned_to: "a1", source: "Storia", campaign: null, phone: null, email: null, property_id: null, ...extra }) as Lead;
const leads: Lead[] = [
  lead("1", "Bogdan Pop", "new", 5, { property_id: "p1" }),
  lead("2", "Ana Ionescu", "new", 0, { assigned_to: "a2", source: "OLX", campaign: "toamna" }),
  lead("3", "Carmen Dinu", "new", 2, { assigned_to: null }),
  lead("4", "Dan Contactat", "contacted", 1),
];
const ai = new Map<string, LeadAiBadgeInfo>([
  ["1", { intent: "viewing", request_created: false, draft: "Bună ziua", proposed: 0, score: 82, scoreReason: "buget clar" }],
  ["3", { intent: "other", request_created: true, draft: null, proposed: 1, score: 35, scoreReason: null }],
]);
const calls = { open: vi.fn(), edit: vi.fn(), del: vi.fn() };
const noFilters: LeadFilters = { ownView: false, userId: "a1", agent: "all", source: "all", campaign: "all", q: "" };

/** Aceeași alegere ca în pagină: o etapă → tabel, altfel kanban. */
function Host({ stage, filters = noFilters, compact = false }: { stage: string; filters?: LeadFilters; compact?: boolean }) {
  const [sort, setSort] = useState<LeadSort>("date");
  const visible = leads.filter((l) => leadMatchesFilters(l, filters));
  if (pipelineLayout(stage) === "board") return <div data-testid="kanban">{visible.length}</div>;
  return (
    <LeadStageTable
      leads={visible.filter((l) => l.stage === stage)}
      stageLabel="Nou"
      sort={sort}
      onSortChange={setSort}
      compact={compact}
      aiInfo={ai}
      propertyTitle={(id) => (id === "p1" ? "Apartament 3 camere Floreasca" : undefined)}
      agentName={(id) => (id === "a1" ? "Maria Agent" : id === "a2" ? "Ion Agent" : null)}
      canDelete={(l) => l.id !== "2"}
      onOpen={calls.open}
      onEdit={calls.edit}
      onDelete={calls.del}
    />
  );
}

let root: ReturnType<typeof createRoot> | null = null;
function render(props: Parameters<typeof Host>[0]) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() => root?.render(<QueryClientProvider client={client}><Host {...props} /></QueryClientProvider>));
  return host;
}
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.clearAllMocks(); });
const names = (host: HTMLElement) => [...host.querySelectorAll("[data-lead-row]")].map((r) => r.querySelector("button")?.textContent);
const cells = (host: HTMLElement, id: string) => [...host.querySelectorAll(`[data-lead-row="${id}"] td`)].map((c) => c.textContent?.trim());
const clickHeader = (host: HTMLElement, label: string) => {
  const button = [...host.querySelectorAll("th button")].find((b) => b.textContent?.trim() === label);
  if (!button) throw new Error(`Antet lipsă: ${label}`);
  act(() => (button as HTMLButtonElement).click());
};

describe("Pipeline lead-uri — tabelul unei etape", () => {
  it("cu o singură etapă arată tabelul cu toate lead-urile etapei și coloanele cerute", () => {
    const host = render({ stage: "new" });
    expect(host.querySelector("[data-testid=kanban]")).toBeNull();
    expect(host.querySelector('[data-lead-stage-view="table"]')).not.toBeNull();
    expect([...host.querySelectorAll("th")].map((h) => h.textContent?.trim())).toEqual(["Nume", "Proprietate", "Sursă", "Stare AI", "Scor AI", "Intenție", "Agent", "Dată", "Acțiuni"]);
    expect(names(host)).toEqual(["Ana Ionescu", "Carmen Dinu", "Bogdan Pop"]);
    expect(cells(host, "1").slice(0, 8)).toEqual(["Bogdan Pop", "Apartament 3 camere Floreasca", "Storia", "AI: răspuns pregătit", "82/100", "vrea vizionare", expect.stringContaining("Maria Agent"), "acum 5 zile"]);
    expect(cells(host, "2").slice(1, 8)).toEqual(["—", "OLX", "—", "—", "—", expect.stringContaining("Ion Agent"), "azi"]);
    expect(cells(host, "3").slice(3, 7)).toEqual(["AI: cerere extrasă", "35/100", "—", expect.stringContaining("Neasignat")]);
  });

  it("cu „Toate etapele” rămâne kanbanul", () => {
    const host = render({ stage: "" });
    expect(host.querySelector("[data-testid=kanban]")?.textContent).toBe("4");
    expect(host.querySelector("[data-lead-stage-view]")).toBeNull();
  });

  it("sortează după dată, scor AI și nume din antet", () => {
    const host = render({ stage: "new" });
    expect(host.querySelector('th[aria-sort="descending"]')?.textContent?.trim()).toBe("Dată");
    clickHeader(host, "Scor AI");
    expect(names(host)).toEqual(["Bogdan Pop", "Carmen Dinu", "Ana Ionescu"]);
    clickHeader(host, "Nume");
    expect(names(host)).toEqual(["Ana Ionescu", "Bogdan Pop", "Carmen Dinu"]);
    expect(host.querySelector('th[aria-sort="ascending"]')?.textContent?.trim()).toBe("Nume");
    clickHeader(host, "Nume");
    expect(names(host)).toEqual(["Carmen Dinu", "Bogdan Pop", "Ana Ionescu"]);
    clickHeader(host, "Dată");
    clickHeader(host, "Dată");
    expect(names(host)).toEqual(["Bogdan Pop", "Carmen Dinu", "Ana Ionescu"]);
  });

  it("filtrele de sus se aplică și tabelului", () => {
    expect(names(render({ stage: "new", filters: { ...noFilters, q: "ana" } }))).toEqual(["Ana Ionescu"]);
    expect(names(render({ stage: "new", filters: { ...noFilters, ownView: true } }))).toEqual(["Carmen Dinu", "Bogdan Pop"]);
    expect(names(render({ stage: "new", filters: { ...noFilters, agent: "a2", source: "OLX", campaign: "toamna" } }))).toEqual(["Ana Ionescu"]);
    const empty = render({ stage: "new", filters: { ...noFilters, source: "Publi24" } });
    expect(empty.querySelector('[data-lead-stage-view="empty"]')?.textContent).toContain("Nimic în „Nou”");
  });

  it("click pe rând deschide lead-ul; editarea și ștergerea nu îl deschid", () => {
    const host = render({ stage: "new" });
    act(() => host.querySelector<HTMLElement>('[data-lead-row="1"] td:nth-child(2)')?.click());
    expect(calls.open).toHaveBeenCalledTimes(1);
    expect(calls.open.mock.calls[0]?.[0]).toMatchObject({ id: "1" });
    act(() => host.querySelector<HTMLElement>('[data-lead-row="1"] td button')?.click());
    expect(calls.open).toHaveBeenCalledTimes(2);
    act(() => host.querySelector<HTMLElement>('[aria-label="Editează lead-ul Bogdan Pop"]')?.click());
    act(() => host.querySelector<HTMLElement>('[aria-label="Șterge lead-ul Bogdan Pop"]')?.click());
    expect(calls.edit).toHaveBeenCalledTimes(1);
    expect(calls.del).toHaveBeenCalledTimes(1);
    expect(calls.open).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[aria-label="Șterge lead-ul Ana Ionescu"]')).toBeNull();
  });

  it("pe telefon arată carduri compacte, nu tabel, cu aceleași lead-uri și acțiuni", () => {
    const host = render({ stage: "new", compact: true });
    expect(host.querySelector("table")).toBeNull();
    expect(host.querySelector('[data-lead-stage-view="cards"]')).not.toBeNull();
    expect(names(host)).toEqual(["Ana Ionescu", "Carmen Dinu", "Bogdan Pop"]);
    const card = host.querySelector<HTMLElement>('[data-lead-row="1"]');
    expect(card?.textContent).toContain("Apartament 3 camere Floreasca");
    expect(card?.textContent).toContain("AI: răspuns pregătit");
    expect(card?.textContent).toContain("vrea vizionare");
    act(() => card?.click());
    expect(calls.open).toHaveBeenCalledTimes(1);
    act(() => host.querySelector<HTMLElement>('[aria-label="Editează lead-ul Bogdan Pop"]')?.click());
    expect(calls.open).toHaveBeenCalledTimes(1);
  });
});
