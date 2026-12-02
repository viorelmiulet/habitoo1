import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOMEZZ_ALLOCATION_NOT_KEPT, HOMEZZ_NO_ALLOCATION, activateHomezzAgent, buildHomezzAgentRoster, clearHomezzTokenCache,
  detectHomezzAllocationMode, getHomezzAgentToken, isValidHomezzPassword, loadHomezzContractPromotions,
  parseHomezzAllocationIndicator, syncHomezzAgentSlots, syncHomezzPromotionLimits, withHomezzAgentToken, type HomezzAgentDeps,
} from "./agents.server";
import { parseHomezzContractPromotions } from "./promotions";
import type { HomezzResult } from "./client";

const ok = (data: unknown): HomezzResult => ({ ok: true, status: 200, message: "OK", data, raw: "" });
const bad = (message: string): HomezzResult => ({ ok: false, kind: "action_error", status: 400, message, adError: null, retryable: false, raw: "" });

function deps(over: Partial<HomezzAgentDeps> = {}, agents: unknown[] = []) {
  const calls: { action: string; params: Record<string, unknown> }[] = [];
  const d: HomezzAgentDeps = {
    post: vi.fn(async (action, params) => {
      calls.push({ action, params });
      if (action === "agents") return ok(agents);
      if (action === "generate-token") return ok({ token: `tok-${calls.length}` });
      return ok({});
    }),
    agencyKey: async () => "SECRET-KEY",
    member: async () => ({ email: "Ana@x.ro", name: "Ana Pop", phone: "0722 111 222" }),
    allocation: async () => 5,
    link: vi.fn(async () => {}),
    audit: vi.fn(async () => {}),
    ...over,
  };
  return { d, calls };
}

beforeEach(() => clearHomezzTokenCache());

describe("activateHomezzAgent", () => {
  it("agent existent cu aceleași date → niciun edit", async () => {
    const { d, calls } = deps({}, [{ email: "ana@x.ro", name: "Ana Pop", phone: "0722111222", assigned_slots: 5 }]);
    const r = await activateHomezzAgent("o", "a", "u", { confirmed: true }, d);
    expect(r.action).toBe("unchanged");
    expect(calls.map((c) => c.action)).toEqual(["agents", "details-agency"]);
  });
  it("agent existent cu ads diferit → doar edit-agent", async () => {
    const { d, calls } = deps({}, [{ email: "ana@x.ro", name: "Ana Pop", phone: "0722111222", assigned_slots: 2 }]);
    await activateHomezzAgent("o", "a", "u", { confirmed: true }, d);
    expect(calls.map((c) => c.action)).toEqual(["agents", "details-agency", "edit-agent"]);
    expect(calls[2]!.params).toEqual({ key: "SECRET-KEY", email: "ana@x.ro", ads: 5 });
  });
  it("agent nou → add-agent cu parolă validă și acorduri", async () => {
    const { d, calls } = deps();
    const r = await activateHomezzAgent("o", "a", "u", { confirmed: true }, d);
    const add = calls.find((c) => c.action === "add-agent")!;
    expect(isValidHomezzPassword(String(add.params["password"]))).toBe(true);
    expect(String(add.params["password"])).toHaveLength(24);
    expect(add.params).toMatchObject({ ads: 5, terms_and_conditions: 1, privacy_policy: 1, hide_phone: 0, email: "ana@x.ro" });
    expect(JSON.stringify(r)).not.toContain(String(add.params["password"]));
    const auditArg = JSON.stringify((d.audit as ReturnType<typeof vi.fn>).mock.calls);
    expect(auditArg).not.toContain(String(add.params["password"]));
    expect(auditArg).not.toContain("SECRET-KEY");
    expect(d.link).toHaveBeenCalledWith("o", "u", "ana@x.ro");
  });
  it("fără alocare, în modul selectiv sau necunoscut → refuz fără add-agent/edit-agent", async () => {
    for (const agents of [[], [{ email: "alt@x.ro", assigned_slots: 3, remaining_slots: 1 }]]) {
      const { d, calls } = deps({ allocation: async () => null }, agents);
      await expect(activateHomezzAgent("o", "a", "u", { confirmed: true }, d)).rejects.toThrow(HOMEZZ_NO_ALLOCATION);
      expect(calls.some((c) => c.action === "add-agent" || c.action === "edit-agent")).toBe(false);
      expect(d.link).not.toHaveBeenCalled();
    }
  });
  it("activare automată (reactualizare): fără confirmare și fără alocare, add-agent cu ads 0 în modul necunoscut", async () => {
    const { d, calls } = deps({ allocation: async () => null });
    const r = await activateHomezzAgent("o", "a", "u", { confirmed: false, auto: true }, d);
    expect(r).toEqual({ action: "add-agent", email: "ana@x.ro" });
    expect(calls.find((c) => c.action === "add-agent")!.params).toMatchObject({ ads: 0, email: "ana@x.ro" });
    expect(d.link).toHaveBeenCalledWith("o", "u", "ana@x.ro");
  });
  it("activare automată: agent existent pe HomeZZ → doar legat, alocarea lui rămâne neatinsă", async () => {
    const { d, calls } = deps({ allocation: async () => null }, [{ email: "ana@x.ro", name: "Ana Pop", phone: "0722111222", assigned_slots: 0, remaining_slots: -3 }]);
    const r = await activateHomezzAgent("o", "a", "u", { confirmed: false, auto: true }, d);
    expect(r.action).toBe("unchanged");
    expect(calls.some((c) => c.action === "add-agent" || c.action === "edit-agent")).toBe(false);
    expect(d.link).toHaveBeenCalledWith("o", "u", "ana@x.ro");
  });
  it("activare automată în modul selectiv fără alocare → refuz, niciun agent creat", async () => {
    const { d, calls } = deps({ allocation: async () => null }, [{ email: "alt@x.ro", assigned_slots: 3, remaining_slots: 1 }]);
    await expect(activateHomezzAgent("o", "a", "u", { confirmed: false, auto: true }, d)).rejects.toThrow(HOMEZZ_NO_ALLOCATION);
    expect(calls.some((c) => c.action === "add-agent" || c.action === "edit-agent")).toBe(false);
    expect(d.link).not.toHaveBeenCalled();
  });
  it("fără confirmare → niciun apel", async () => {
    const { d, calls } = deps();
    await expect(activateHomezzAgent("o", "a", "u", { confirmed: false }, d)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("token agent", () => {
  it("memorat și reînnoit o singură dată la eroare de token", async () => {
    const log = vi.spyOn(console, "log"); const err = vi.spyOn(console, "error");
    const { d, calls } = deps();
    const t1 = await getHomezzAgentToken("o", "u", d);
    expect(await getHomezzAgentToken("o", "u", d)).toBe(t1);
    expect(calls.filter((c) => c.action === "generate-token")).toHaveLength(1);
    const run = vi.fn(async (t: string) => (t === t1 ? bad("Token expirat") : bad("Token expirat")));
    const r = await withHomezzAgentToken("o", "u", d, run);
    expect(run).toHaveBeenCalledTimes(2);
    expect(r.ok).toBe(false);
    expect(calls.filter((c) => c.action === "generate-token")).toHaveLength(2);
    const logged = JSON.stringify([...log.mock.calls, ...err.mock.calls]);
    expect(logged).not.toContain("tok-");
  });
});

describe("roster și contract HomeZZ", () => {
  const members = [
    { id: "active", full_name: "Agent activ", email: "activ@example.ro" },
    { id: "inactive", full_name: "Agent neactivat", email: "neactivat@example.ro" },
  ];
  const agent = (promotions: unknown) => ({
    email: "activ@example.ro", name: "Agent activ", phone: null, assignedSlots: 10, remainingSlots: 10, promotions,
  });

  it("agent activ fără promovări HomeZZ → patru tipuri cu zero; neactivat → fără promovări", () => {
    const roster = buildHomezzAgentRoster(members, [], { agents: [agent(null)], error: null }, null);
    expect(roster.members[0]!.promotions.map((p) => ({ id: p.id, total: p.total, remaining: p.remaining }))).toEqual([
      { id: 3, total: 0, remaining: 0 }, { id: 6, total: 0, remaining: 0 },
      { id: 9, total: 0, remaining: 0 }, { id: 7, total: 0, remaining: 0 },
    ]);
    expect(roster.members[1]!.active).toBe(false);
    expect(roster.members[1]!.promotions).toEqual([]);
  });

  it("agent activ cu un tip primit → valoarea este păstrată, celelalte sunt zero", () => {
    const roster = buildHomezzAgentRoster(members, [], {
      agents: [agent({ 6: { total: "2", remaining: 1, text: "Prima pagina" } })], error: null,
    }, null);
    expect(roster.members[0]!.promotions).toEqual([
      { id: 3, label: "Premium", total: 0, remaining: 0, text: null },
      { id: 6, label: "Prima Pagină", total: 2, remaining: 1, text: "Prima pagina" },
      { id: 9, label: "Top Listă", total: 0, remaining: 0, text: null },
      { id: 7, label: "Reînnoire instant", total: 0, remaining: 0, text: null },
    ]);
  });

  it("rezumatul citește total, allocated și remaining din contract.promos", async () => {
    const data = { contract: { promos: {
      3: { name: "Premium", total: "2", allocated: 0, remaining: 2 },
      6: { name: "Prima pagina", total: "2", allocated: 1, remaining: 1 },
      7: { name: "Reinnoire Instant", total: "2", allocated: 2, remaining: 0 },
      9: { name: "Top Lista", total: "2", allocated: 0, remaining: 2 },
    } } };
    expect(parseHomezzContractPromotions(data)).toEqual([
      { id: 3, label: "Premium", total: 2, allocated: 0, remaining: 2 },
      { id: 6, label: "Prima Pagină", total: 2, allocated: 1, remaining: 1 },
      { id: 9, label: "Top Listă", total: 2, allocated: 0, remaining: 2 },
      { id: 7, label: "Reînnoire instant", total: 2, allocated: 2, remaining: 0 },
    ]);
    const { d, calls } = deps();
    d.post = async (action, params) => { calls.push({ action, params }); return ok(data); };
    expect(await loadHomezzContractPromotions("o", d)).toEqual(parseHomezzContractPromotions(data));
    expect(calls).toEqual([{ action: "details-agency", params: { key: "SECRET-KEY" } }]);
  });

  it("rezumatul este null la refuz sau excepție, fără să blocheze rosterul", async () => {
    const refused = deps().d;
    refused.post = async () => bad("Contract indisponibil");
    expect(await loadHomezzContractPromotions("o", refused)).toBeNull();
    const thrown = deps().d;
    thrown.post = async () => { throw new Error("HomeZZ nu a răspuns"); };
    expect(await loadHomezzContractPromotions("o", thrown)).toBeNull();
  });
});

describe("alocare dinamică HomeZZ", () => {
  const a = (assignedSlots: number | null, remainingSlots: number | null, email = "x@x.ro") => ({ email, name: null, phone: null, assignedSlots, remainingSlots, promotions: null });
  /** Cont dinamic: `assigned_slots` 0 peste tot, `remaining_slots` negativ = anunțuri active. */
  const dynamicAgents = [
    { email: "principal@x.ro", name: "Cont principal", phone: "0700000000", assigned_slots: 0, remaining_slots: -5 },
    { email: "alt@x.ro", name: "Alt agent", phone: "0711111111", assigned_slots: 0, remaining_slots: 0 },
  ];

  it("detectarea modului: dinamic, selectiv, necunoscut", () => {
    expect(detectHomezzAllocationMode([a(0, -5), a(0, 0)])).toBe("dynamic");
    expect(detectHomezzAllocationMode([a(10, 8), a(0, 0)])).toBe("selective");
    expect(detectHomezzAllocationMode([a(3, -1)])).toBe("selective");
    expect(detectHomezzAllocationMode([])).toBe("unknown");
    expect(detectHomezzAllocationMode([a(0, 0), a(0, 0)])).toBe("unknown");
    expect(detectHomezzAllocationMode([a(null, -2)])).toBe("unknown");
  });

  it("indicatorul din details-agency are prioritate față de deducția din agents", () => {
    expect(detectHomezzAllocationMode([a(10, 8)], { contract: { allocation_type: "dynamic" } })).toBe("dynamic");
    expect(detectHomezzAllocationMode([a(0, -5)], { allocation: "Selectiva" })).toBe("selective");
    expect(detectHomezzAllocationMode([], { contract: { dynamic_allocation: 1 } })).toBe("dynamic");
    expect(parseHomezzAllocationIndicator({ contract: { slots: 10, package: "Basic" } })).toBeNull();
  });

  it("activare fără alocare: add-agent cu ads 0, fără HOMEZZ_NO_ALLOCATION", async () => {
    const { d, calls } = deps({ allocation: async () => null }, dynamicAgents);
    const r = await activateHomezzAgent("o", "a", "u", { confirmed: true }, d);
    expect(r).toEqual({ action: "add-agent", email: "ana@x.ro" });
    expect(calls.find((c) => c.action === "add-agent")!.params).toMatchObject({ ads: 0, email: "ana@x.ro", name: "Ana Pop" });
    expect(d.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "add-agent", ads: 0 }));
  });

  it("agent existent: edit-agent doar cu numele și telefonul schimbate, niciodată ads", async () => {
    const existing = [...dynamicAgents, { email: "ana@x.ro", name: "Ana Veche", phone: "0799999999", assigned_slots: 0, remaining_slots: -2 }];
    const { d, calls } = deps({ allocation: async () => 5 }, existing);
    await activateHomezzAgent("o", "a", "u", { confirmed: true }, d);
    expect(calls.find((c) => c.action === "edit-agent")!.params).toEqual({ key: "SECRET-KEY", email: "ana@x.ro", name: "Ana Pop", phone: "0722111222" });

    const same = deps({ allocation: async () => 5 }, [...dynamicAgents, { email: "ana@x.ro", name: "Ana Pop", phone: "0722111222", assigned_slots: 0, remaining_slots: -2 }]);
    expect((await activateHomezzAgent("o", "a", "u", { confirmed: true }, same.d)).action).toBe("unchanged");
    expect(same.calls.some((c) => c.action === "edit-agent")).toBe(false);
  });

  it("sloturile și promovările nu se trimit la HomeZZ și nu întorc erori", async () => {
    const { d, calls } = deps({ linkedEmail: async () => "alt@x.ro" }, dynamicAgents);
    expect(await syncHomezzAgentSlots("o", "u", 7, d)).toEqual({ sent: false, warning: null });
    expect(await syncHomezzPromotionLimits("o", "admin", [{ userId: "u", values: { "3": 2, "6": 1, "9": 4, "7": 5 } }], d)).toEqual([]);
    expect(calls.some((c) => c.action === "edit-agent")).toBe(false);
  });

  it("modul selectiv rămâne neschimbat: sloturile și promovările se trimit", async () => {
    const selective = [{ email: "alt@x.ro", name: "Alt agent", phone: null, assigned_slots: 4, remaining_slots: 2 }];
    const { d, calls } = deps({ linkedEmail: async () => "alt@x.ro" }, selective);
    expect(await syncHomezzAgentSlots("o", "u", 7, d)).toEqual({ sent: true, warning: null });
    expect(calls.find((c) => c.action === "edit-agent")!.params).toEqual({ key: "SECRET-KEY", email: "alt@x.ro", ads: 7 });
    const errors = await syncHomezzPromotionLimits("o", "admin", [{ userId: "u", values: { "3": 2 } }], d);
    // HomeZZ simulat nu reține vectorul, deci refuzul ajunge la agent ca până acum.
    expect(errors[0]!.message).toContain(HOMEZZ_ALLOCATION_NOT_KEPT);
    expect(calls.filter((c) => c.action === "edit-agent").at(-1)!.params["promotions"]).toEqual({ 3: 2, 6: 0, 9: 0, 7: 0 });
  });

  it("rosterul expune modul, anunțurile active și limita din contract", () => {
    const members = [{ id: "m1", full_name: "Cont principal", email: "principal@x.ro" }, { id: "m2", full_name: "Alt agent", email: "alt@x.ro" }];
    const remote = { agents: [a(0, -5, "principal@x.ro"), a(0, -2, "alt@x.ro"), a(0, 3, "extern@x.ro")], error: null };
    const roster = buildHomezzAgentRoster(members, [], remote, null, { contract: { slots: 10, slots_allocated: 0, slots_remaining: 3 } });
    expect(roster.allocationMode).toBe("dynamic");
    expect(roster.activeAds).toBe(7);
    expect(roster.contractSlots).toEqual({ total: 10, allocated: 0, remaining: 3 });
    expect(roster.members.map((m) => m.activeAds)).toEqual([5, 2]);
    expect(buildHomezzAgentRoster(members, [], { agents: [a(10, 8, "principal@x.ro")], error: null }, null).allocationMode).toBe("selective");
    expect(buildHomezzAgentRoster(members, [], { agents: [], error: "x" }, null)).toMatchObject({ allocationMode: "unknown", contractSlots: null });
  });
});
