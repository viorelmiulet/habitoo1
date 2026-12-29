// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/app/ai/LeadAiAssist", () => ({ LeadAiBadges: ({ info }: { info?: { draft: string | null } }) => (info?.draft ? <span data-ai>AI: răspuns pregătit</span> : null) }));
vi.mock("@/components/app/UserAvatar", () => ({ UserAvatar: () => <i data-avatar /> }));
vi.mock("@/components/app/PortalLogo", () => ({ PortalLogo: () => <i data-logo /> }));
vi.mock("@/components/app/LeadStageTable", () => ({ portalKeyOf: (source: string | null) => (source === "Portal A" ? "portal-a" : null) }));

import type { Tables } from "@/integrations/supabase/types";
import { leadStageLabels, leadStages } from "@/lib/labels";
import { LEAD_STAGE_COLORS, leadWish, stageChangeAction } from "@/lib/lead-pipeline";
import { LeadBoard } from "./LeadBoard";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Lead = Tables<"leads">;
const day = 86_400_000;
// Date inventate.
const lead = (id: string, name: string, stage: Lead["stage"], extra: Partial<Lead> = {}) =>
  ({ id, name, stage, created_at: new Date(Date.now() - day).toISOString(), last_interaction_at: null, assigned_to: "a1", source: "Portal A", campaign: null, phone: null, email: null, property_id: null, notes: null, value: null, next_followup_at: null, ...extra }) as Lead;
const seed: Lead[] = [
  lead("1", "Client Unu", "new", { property_id: "p1", value: 1000 }),
  lead("2", "Client Doi", "new", { notes: "\n  Caută două camere  \nal doilea rând", source: null, created_at: new Date(Date.now() - 30 * day).toISOString() }),
  lead("3", "Client Trei", "viewing", { assigned_to: null, next_followup_at: new Date(Date.now() - 2 * day).toISOString() }),
];
const calls = { open: vi.fn(), edit: vi.fn(), del: vi.fn(), move: vi.fn() };

function Host() {
  const [leads, setLeads] = useState(seed);
  return (
    <LeadBoard
      stages={[...leadStages]}
      leads={leads}
      onMove={(l, stage) => {
        calls.move(l.id, stage);
        // Aceeași regulă ca în pagină: „Pierdut” cere întâi motivul, aceeași etapă nu face nimic.
        if (stageChangeAction(l.stage, stage) === "move") setLeads((all) => all.map((x) => (x.id === l.id ? { ...x, stage } : x)));
      }}
      aiInfo={new Map([["1", { intent: null, request_created: false, draft: "Bună ziua", proposed: 0, score: null, scoreReason: null }]])}
      propertyTitle={(id) => (id === "p1" ? "Apartament de probă" : undefined)}
      agentName={(id) => (id === "a1" ? "Agent De Probă" : null)}
      canDelete={(l) => l.id !== "2"}
      onOpen={calls.open}
      onEdit={calls.edit}
      onDelete={calls.del}
    />
  );
}

let cleanup: (() => void) | null = null;
afterEach(() => { cleanup?.(); cleanup = null; vi.clearAllMocks(); });
function render() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<Host />));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  return host;
}
const column = (host: HTMLElement, stage: string) => host.querySelector<HTMLElement>(`section[data-stage='${stage}']`) as HTMLElement;
const card = (host: HTMLElement, id: string) => host.querySelector<HTMLElement>(`[data-lead-card='${id}']`) as HTMLElement;
const fire = (el: Element, type: string) => act(() => { el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); });

describe("tabla de lead-uri pe etape (WB3)", () => {
  it("are câte o coloană pentru fiecare etapă reală, cu culoarea și numărul ei", () => {
    const host = render();
    const sections = [...host.querySelectorAll<HTMLElement>(".hb-kb > section")];
    expect(sections.map((s) => s.dataset["stage"])).toEqual([...leadStages]);
    for (const s of sections) {
      const stage = s.dataset["stage"] as string;
      expect(s.style.getPropertyValue("--k")).toBe(LEAD_STAGE_COLORS[stage]);
      expect(s.querySelector("h2")?.firstChild?.textContent).toBe(leadStageLabels[stage]);
    }
    expect(new Set(Object.values(LEAD_STAGE_COLORS)).size).toBe(leadStages.length);
    expect(column(host, "new").querySelector("h2 span")?.textContent).toBe("2");
    expect(column(host, "viewing").querySelector("h2 span")?.textContent).toBe("1");
    expect(column(host, "offer").querySelector("h2 span")?.textContent).toBe("0");
    expect(column(host, "offer").textContent).toContain("Trage un lead aici");
  });

  it("cardul arată numele, ce caută și sursa, plus tot ce avea cardul vechi", () => {
    const host = render();
    const first = card(host, "1");
    expect(first.querySelector("b")?.textContent).toBe("Client Unu");
    expect(first.querySelector("small")?.textContent).toBe("Apartament de probă");
    expect(first.querySelector(".hb-tag")?.textContent).toBe("Portal A");
    expect(first.querySelector(".hb-tag [data-logo]")).not.toBeNull();
    expect(first.textContent).toContain("Agent De Probă");
    expect(first.querySelector("[data-ai]")).not.toBeNull();
    expect(first.textContent).toMatch(/1\.000/);
    const second = card(host, "2");
    expect(second.querySelector("small")?.textContent).toBe("Caută două camere");
    expect(second.querySelector(".hb-tag")?.textContent).toBe("sursă necunoscută");
    expect(second.textContent).toContain("stagnat");
    const third = card(host, "3");
    expect(third.textContent).toContain("Neasignat");
    expect(third.textContent).toContain("Follow-up:");
    expect(leadWish({ property_id: null, notes: "   " }, () => undefined)).toBeNull();
  });

  it("deschiderea fișei, editarea și ștergerea lucrează ca pe cardul vechi", () => {
    const host = render();
    act(() => card(host, "1").click());
    expect(calls.open).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
    act(() => card(host, "1").querySelector<HTMLElement>("button[aria-label='Editează']")?.click());
    expect(calls.edit).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
    act(() => card(host, "1").querySelector<HTMLElement>("button[aria-label='Șterge lead-ul Client Unu']")?.click());
    expect(calls.del).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
    expect(calls.open).toHaveBeenCalledTimes(1);
    expect(card(host, "2").querySelector("button[aria-label^='Șterge']")).toBeNull();
  });

  it("un lead tras în altă coloană își schimbă etapa și numerele se actualizează", () => {
    const host = render();
    fire(card(host, "1"), "dragstart");
    fire(column(host, "contacted"), "dragover");
    expect(column(host, "contacted").hasAttribute("data-drop")).toBe(true);
    fire(column(host, "contacted"), "drop");
    expect(calls.move).toHaveBeenCalledWith("1", "contacted");
    expect(column(host, "contacted").contains(card(host, "1"))).toBe(true);
    expect(column(host, "new").querySelector("h2 span")?.textContent).toBe("1");
    expect(column(host, "contacted").querySelector("h2 span")?.textContent).toBe("1");
    expect(column(host, "contacted").hasAttribute("data-drop")).toBe(false);
  });

  it("mutarea la „Pierdut” cere întâi motivul, iar o lăsare fără card tras nu mută nimic", () => {
    const host = render();
    fire(column(host, "offer"), "drop");
    expect(calls.move).not.toHaveBeenCalled();
    fire(card(host, "3"), "dragstart");
    fire(column(host, "lost"), "drop");
    expect(calls.move).toHaveBeenCalledWith("3", "lost");
    expect(stageChangeAction("viewing", "lost")).toBe("ask-lost-reason");
    expect(column(host, "viewing").contains(card(host, "3"))).toBe(true);
  });
});
