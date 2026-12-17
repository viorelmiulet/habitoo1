// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const session = vi.hoisted(() => ({ user: null as { userId: string; isAdmin: boolean } | null }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: session.user }) }));
const db = vi.hoisted(() => ({ calls: [] as { table: string; ors: string[] }[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const call = { table, ors: [] as string[] };
      db.calls.push(call);
      const self: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "in", "not", "gte", "lt", "order", "limit"]) self[m] = () => self;
      self["or"] = (filter: string) => { call.ors.push(filter); return self; };
      self["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(ok);
      return self;
    },
  },
}));

import { AgencyLeadsSwitch } from "./AgencyLeadsSwitch";
import { useAgencyLeadsView } from "@/hooks/use-agency-leads-view";
import { useHomeDashboard } from "@/hooks/use-home-dashboard";
import { clearAgencyLeadsView } from "@/lib/agency-leads-view";
import { clearAuthenticatedSession } from "@/lib/sign-out";
import { leadForDetail, leadMatchesFilters, leadViewScope } from "@/lib/lead-pipeline";

const lead = (id: string, name: string, assigned_to: string | null) => ({ id, name, phone: null, email: null, assigned_to, source: null, campaign: null });
const LEADS = [lead("l1", "Al adminului", "admin"), lead("l2", "Neasignat", null), lead("l3", "Al agentului", "agent")];

/** Aceleași piese ca în pagina Lead-uri: comutator, filtru Agent, text, listă și panoul deschis din link. */
function Page({ leadParam }: { leadParam?: string }) {
  const view = useAgencyLeadsView();
  const scope = leadViewScope(view, "all");
  const visible = LEADS.filter((l) => leadMatchesFilters(l, { ownView: scope.ownView, userId: session.user?.userId, agent: scope.agent, source: "all", campaign: "all", q: "" }));
  const detail = leadForDetail(LEADS, leadParam);
  return (
    <div>
      <AgencyLeadsSwitch view={view} />
      {scope.showAgentFilter ? <div data-agent-filter>Agent</div> : null}
      {scope.ownView ? <p data-hint>Vezi doar lead-urile tale.</p> : null}
      <ul>{visible.map((l) => <li key={l.id}>{l.name}</li>)}</ul>
      <span data-count>{visible.length}</span>
      {detail ? <aside data-detail>{detail.name}</aside> : null}
    </div>
  );
}

let root: Root | null = null;
let host: HTMLElement;
const mount = async (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(node); });
};
const names = () => [...host.querySelectorAll("li")].map((li) => li.textContent);
const toggle = () => host.querySelector<HTMLButtonElement>('[role="switch"]');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

beforeEach(() => { clearAgencyLeadsView(); sessionStorage.clear(); db.calls = []; });
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("LV1 — pagina Lead-uri", () => {
  it("admin: implicit doar lead-urile proprii și cele neasignate; comutatorul pornit le arată pe toate", async () => {
    session.user = { userId: "admin", isAdmin: true };
    await mount(<Page />);
    expect(toggle()?.getAttribute("aria-checked")).toBe("false");
    expect(toggle()?.getAttribute("aria-label")).toBe("Lead-urile agenției");
    expect(names()).toEqual(["Al adminului", "Neasignat"]);
    expect(host.querySelector("[data-count]")?.textContent).toBe("2");
    expect(host.querySelector("[data-agent-filter]")).toBeNull();
    expect(host.querySelector("[data-hint]")).not.toBeNull();

    await act(async () => { toggle()!.click(); });
    expect(toggle()?.getAttribute("aria-checked")).toBe("true");
    expect(names()).toEqual(["Al adminului", "Neasignat", "Al agentului"]);
    expect(host.querySelector("[data-agent-filter]")).not.toBeNull();
    expect(host.querySelector("[data-hint]")).toBeNull();
  });

  it("admin: `?lead=<id al altui agent>` deschide panoul fără să pornească comutatorul", async () => {
    session.user = { userId: "admin", isAdmin: true };
    await mount(<Page leadParam="l3" />);
    expect(host.querySelector("[data-detail]")?.textContent).toBe("Al agentului");
    expect(toggle()?.getAttribute("aria-checked")).toBe("false");
    expect(names()).toEqual(["Al adminului", "Neasignat"]);
  });

  it("agent: fără comutator, fără „Doar ale mele” și fără filtrul Agent", async () => {
    session.user = { userId: "agent", isAdmin: false };
    await mount(<Page />);
    expect(toggle()).toBeNull();
    expect(host.textContent).not.toContain("Doar ale mele");
    expect(host.textContent).not.toContain("Lead-urile agenției");
    expect(host.querySelector("[data-agent-filter]")).toBeNull();
    expect(host.querySelector("[data-hint]")).toBeNull();
  });

  it("pagina reală folosește aceleași piese și nu mai are „Doar ale mele” sau `onlyMine`", () => {
    const route = readFileSync("src/routes/_authenticated/app.leads.tsx", "utf8");
    expect(route).not.toContain("Doar ale mele");
    expect(route).not.toContain("onlyMine");
    expect(route).toContain("const leadsView = useAgencyLeadsView();");
    expect(route).toContain("<AgencyLeadsSwitch view={leadsView} />");
    expect(route).toContain("ownView: leadScope.ownView");
    expect(route).toContain("agent: leadScope.agent");
    expect(route).toContain("{leadScope.showAgentFilter ? (");
    expect(route).toContain("leadForDetail(leads, leadParam)");
    expect(route).toContain("Vezi doar lead-urile tale. Pornește «Lead-urile agenției» ca să le vezi și pe ale agenților.");
  });
});

describe("LV1 — useAgencyLeadsView", () => {
  let seen: ReturnType<typeof useAgencyLeadsView>;
  function Probe() { seen = useAgencyLeadsView(); return null; }

  it("implicit oprit; agentul nu poate comuta", async () => {
    session.user = { userId: "admin", isAdmin: true };
    await mount(<Probe />);
    expect(seen).toMatchObject({ canToggle: true, showAgency: false, ownUserId: "admin" });
    act(() => root!.unmount());
    root = null;

    session.user = { userId: "agent", isAdmin: false };
    await mount(<Probe />);
    expect(seen).toMatchObject({ canToggle: false, showAgency: false, ownUserId: null });
    await act(async () => { seen.setShowAgency(true); });
    expect(seen.showAgency).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it("starea unui utilizator nu se aplică altuia, nu ajunge în localStorage și dispare la deconectare", async () => {
    session.user = { userId: "admin", isAdmin: true };
    await mount(<Probe />);
    await act(async () => { seen.setShowAgency(true); });
    expect(seen.showAgency).toBe(true);
    expect(Object.keys(localStorage).filter((k) => k.includes("leadsAgencyView"))).toEqual([]);

    session.user = { userId: "alt-admin", isAdmin: true };
    await act(async () => { root!.render(<Probe />); });
    expect(seen).toMatchObject({ showAgency: false, ownUserId: "alt-admin" });

    session.user = { userId: "admin", isAdmin: true };
    await act(async () => { root!.render(<Probe />); });
    expect(seen.showAgency).toBe(true);

    const client = new QueryClient();
    await act(async () => {
      await clearAuthenticatedSession(Object.assign(client, {})).catch(() => undefined);
    });
    expect(seen.showAgency).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
});

describe("LV1 — Acasă", () => {
  function Home({ ownUserId, showAgency }: { ownUserId: string | null; showAgency: boolean }) {
    useHomeDashboard("o1", { showAgency, ownUserId });
    return null;
  }
  const leadCalls = () => db.calls.filter((c) => c.table === "leads");
  const render = async (props: Parameters<typeof Home>[0]) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mount(<QueryClientProvider client={client}><Home {...props} /></QueryClientProvider>);
    await settle();
    return client;
  };

  it("comutator oprit: totalul, „+N azi”, etapele și ultimele lead-uri se filtrează pe server", async () => {
    const client = await render({ ownUserId: "admin", showAgency: false });
    // „+N azi”, ultimele 5, cinci etape și totalul deschis.
    expect(leadCalls()).toHaveLength(8);
    expect(leadCalls().every((c) => c.ors.length === 1 && c.ors[0] === "assigned_to.eq.admin,assigned_to.is.null")).toBe(true);
    expect(db.calls.filter((c) => c.table !== "leads").every((c) => c.ors.length === 0)).toBe(true);
    expect(client.getQueryCache().getAll().map((q) => q.queryKey)).toEqual([["home-dashboard", "o1", false, "admin"]]);
  });

  it("comutator pornit sau agent: fără filtru în plus, cu altă cheie de interogare", async () => {
    const client = await render({ ownUserId: null, showAgency: true });
    expect(leadCalls()).toHaveLength(8);
    expect(leadCalls().every((c) => c.ors.length === 0)).toBe(true);
    expect(client.getQueryCache().getAll().map((q) => q.queryKey)).toEqual([["home-dashboard", "o1", true, null]]);
  });

  it("Acasă leagă comutatorul de aceeași stare", () => {
    const home = readFileSync("src/components/app/dashboard/HomeDashboard.tsx", "utf8");
    expect(home).toContain("const leadsView = useAgencyLeadsView();");
    expect(home).toContain("useHomeDashboard(organizationId, { showAgency: leadsView.showAgency, ownUserId: leadsView.ownUserId })");
    expect(home).toContain("<AgencyLeadsSwitch view={leadsView} />");
  });
});
