// @vitest-environment jsdom
/** LH1 — formularul lead-ului: lista „Agent”, confirmarea predării și legarea în pagina reală. */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { LeadHandoffDialog } from "./LeadHandoffDialog";
import { leadAgentChoices, leadHandoffConfirmText, leadHandoffDoneText, leadHandoffTarget } from "@/lib/lead-pipeline";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const AGENTS = [
  { id: "admin", full_name: "Admin Popescu", is_active: true },
  { id: "ana", full_name: "Ana Ionescu", is_active: true },
  { id: "bogdan", full_name: "Bogdan Radu", is_active: true },
  { id: "plecat", full_name: "Coleg Inactiv", is_active: false },
];
const nameOf = (id: string) => AGENTS.find((a) => a.id === id)?.full_name ?? "coleg";

/** Aceleași piese ca în formularul din pagina Lead-uri: lista „Agent”, salvarea și confirmarea. */
function Form({ userId, isAdmin, assignedTo, saved }: { userId: string; isAdmin: boolean; assignedTo: string; saved: (string | null)[] }) {
  const [value, setValue] = useState(assignedTo);
  const [confirm, setConfirm] = useState<string | null>(null);
  const choices = leadAgentChoices(AGENTS, { isAdmin, userId, assignedTo: value });
  const target = leadHandoffTarget({ editing: true, isAdmin, userId, assignedTo: value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (target) setConfirm(target); else saved.push(null); }}>
      <select aria-label="Agent" value={choices.value} onChange={(e) => setValue(e.target.value === "none" ? "" : e.target.value)}>
        {choices.allowUnassigned ? <option value="none">Neasignat</option> : null}
        {choices.options.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
      </select>
      <button type="submit">Salvează lead-ul</button>
      <LeadHandoffDialog name={confirm ? nameOf(confirm) : null} onCancel={() => setConfirm(null)}
        onConfirm={() => { saved.push(confirm); setConfirm(null); }} />
    </form>
  );
}

let root: Root | null = null;
const mount = async (node: React.ReactNode) => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(node); });
};
const options = () => [...document.querySelectorAll("option")].map((o) => o.textContent);
const pick = (id: string) => act(async () => {
  const select = document.querySelector("select")!;
  select.value = id;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});
const submit = () => act(async () => { document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(); });
const dialog = () => document.querySelector('[role="alertdialog"]');
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label)!;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });

describe("LH1 — formularul lead-ului", () => {
  it("agent: fără „Neasignat”, fără colegi inactivi; alegerea unui coleg cere confirmare înainte de salvare", async () => {
    const saved: (string | null)[] = [];
    await mount(<Form userId="ana" isAdmin={false} assignedTo="ana" saved={saved} />);
    expect(options()).toEqual(["Admin Popescu", "Ana Ionescu", "Bogdan Radu"]);
    await pick("bogdan");
    await submit();
    expect(dialog()?.textContent).toContain("Predai lead-ul către Bogdan Radu? După predare nu îl vei mai vedea.");
    expect(saved).toEqual([]);
    await act(async () => { button("Renunță").click(); });
    expect(dialog()).toBeNull();
    expect(saved).toEqual([]);
    await submit();
    await act(async () => { button("Predă lead-ul").click(); });
    expect(saved).toEqual(["bogdan"]);
    expect(dialog()).toBeNull();
  });

  it("agent: salvarea fără schimbarea agentului nu cere confirmare", async () => {
    const saved: (string | null)[] = [];
    await mount(<Form userId="ana" isAdmin={false} assignedTo="ana" saved={saved} />);
    await submit();
    expect(dialog()).toBeNull();
    expect(saved).toEqual([null]);
  });

  it("admin: vede „Neasignat”, nu vede colegii inactivi și schimbă agentul fără confirmare", async () => {
    const saved: (string | null)[] = [];
    await mount(<Form userId="admin" isAdmin assignedTo="ana" saved={saved} />);
    expect(options()).toEqual(["Neasignat", "Admin Popescu", "Ana Ionescu", "Bogdan Radu"]);
    await pick("bogdan");
    await submit();
    expect(dialog()).toBeNull();
    expect(saved).toEqual([null]);
  });

  it("regulile: predare doar la editare, de către agent, către altcineva", () => {
    const base = { editing: true, isAdmin: false, userId: "ana", assignedTo: "bogdan" };
    expect(leadHandoffTarget(base)).toBe("bogdan");
    expect(leadHandoffTarget({ ...base, editing: false })).toBeNull();
    expect(leadHandoffTarget({ ...base, isAdmin: true })).toBeNull();
    expect(leadHandoffTarget({ ...base, assignedTo: "ana" })).toBeNull();
    expect(leadHandoffTarget({ ...base, assignedTo: "" })).toBeNull();
    expect(leadHandoffTarget({ ...base, userId: null })).toBeNull();
    expect(leadAgentChoices(AGENTS, { isAdmin: false, userId: "ana", assignedTo: "" }).value).toBe("ana");
    expect(leadAgentChoices(AGENTS, { isAdmin: true, userId: "admin", assignedTo: "" }).value).toBe("none");
    expect(leadHandoffConfirmText("Ana")).toBe("Predai lead-ul către Ana? După predare nu îl vei mai vedea.");
    expect(leadHandoffDoneText("Ana")).toBe("Lead predat către Ana.");
  });

  it("pagina reală folosește aceleași piese: salvare cu agentul neschimbat, apoi `handoff_lead`", () => {
    const page = readFileSync("src/routes/_authenticated/app.leads.tsx", "utf8");
    expect(page).toContain('.select("id,full_name,is_active")');
    expect(page).toContain("agentChoices.allowUnassigned ? <SelectItem value=\"none\">Neasignat</SelectItem> : null");
    expect(page).toContain("agentChoices.options.map(");
    expect(page).toContain("if (handoffTarget) setHandoffConfirm(handoffTarget);");
    expect(page).toContain("assigned_to: handoffTo && editing ? editing.assigned_to :");
    const update = page.indexOf('.update(payload as never)');
    const rpc = page.indexOf('supabase.rpc("handoff_lead", { p_lead_id: editing.id, p_to_user: handoffTo })');
    expect(update).toBeGreaterThan(0);
    expect(rpc).toBeGreaterThan(update);
    expect(page).toContain("toast.success(leadHandoffDoneText(");
    expect(page).toContain("<LeadHandoffDialog");
  });
});
