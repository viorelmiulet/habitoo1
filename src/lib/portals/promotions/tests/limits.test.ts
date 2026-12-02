/**
 * Limite de promovări pe portal: totalul agenției, alocarea pe agent, poarta
 * dinaintea promovării și contorul „folosite”. Fără apeluri reale: HomeZZ și
 * baza de date sunt duble în memorie.
 */
import { describe, expect, it } from "vitest";

import { homezzPost, type HomezzParams } from "@/lib/portals/homezz/client";
import { HOMEZZ_AGENT_NOT_ACTIVATED, HOMEZZ_ALLOCATION_NOT_KEPT, syncHomezzPromotionLimits, type HomezzAgentDeps } from "@/lib/portals/homezz/agents.server";
import { loadHomezzPromotions, promoteHomezzAd, stopHomezzPromotion, type HomezzPromoDeps } from "@/lib/portals/homezz/promotions.server";
import { checkPromotionLimit, promotionLimitTypes, promotionUsageMode, validatePromotionLimits } from "../limits";
import { ensurePromotionWithinLimit, promotionLimitStatus, recordPromotionUsage, type PromotionLimitDeps, type PromotionLimitRow } from "../limits.server";

const HOMEZZ_TYPES = promotionLimitTypes({ id: "homezz" });

describe("tipurile administrate", () => {
  it("HomeZZ are cele patru tipuri, portalurile cu bifă au „Promovat”, Storia și Imobiliare.ro nu intră în tabel", () => {
    expect(HOMEZZ_TYPES.map((t) => t.label)).toEqual(["Premium", "Prima Pagină", "Top Listă", "Reînnoire instant"]);
    expect(promotionLimitTypes({ id: "romimo", supports_promoted_flag: true })).toEqual([{ key: "promoted", label: "Promovat" }]);
    expect(promotionLimitTypes({ id: "imopedia", supports_promoted_flag: true })).toHaveLength(1);
    expect(promotionLimitTypes({ id: "storia" })).toEqual([]);
    expect(promotionLimitTypes({ id: "imobiliare_ro" })).toEqual([]);
    expect(promotionLimitTypes({ id: "vrexa" })).toEqual([]);
    expect(promotionUsageMode("homezz")).toBe("counter");
    expect(promotionUsageMode("romimo")).toBe("occupancy");
  });
});

describe("validarea tabelului", () => {
  const agents = (a: number | null, b: number | null) => [{ name: "Ana", values: { "3": a } }, { name: "Bogdan", values: { "3": b } }];

  it("totalul agenției nu poate depăși contractul portalului", () => {
    const errors = validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 5 }, contract: { "3": 4 }, agents: [] });
    expect(errors).toEqual(["Premium: totalul agenției (5) nu poate depăși contractul portalului (4)."]);
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 4 }, contract: { "3": 4 }, agents: [] })).toEqual([]);
    // Fără contract raportat, totalul nu are plafon de la portal.
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 500 }, contract: null, agents: [] })).toEqual([]);
  });

  it("suma alocărilor pe agenți nu poate depăși totalul agenției", () => {
    const errors = validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 4 }, agents: agents(3, 2) });
    expect(errors).toEqual(["Premium: suma alocărilor pe agenți (5) nu poate depăși totalul agenției (4)."]);
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 4 }, agents: agents(3, 1) })).toEqual([]);
    // Alocare goală = nelimitat: nu intră în sumă.
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": 4 }, agents: agents(4, null) })).toEqual([]);
  });

  it("total nelimitat: suma alocărilor rămâne sub contract; valorile negative sunt respinse", () => {
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": null }, contract: { "3": 4 }, agents: agents(3, 2) }))
      .toEqual(["Premium: suma alocărilor pe agenți (5) nu poate depăși contractul portalului (4)."]);
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": null }, agents: agents(300, 200) })).toEqual([]);
    expect(validatePromotionLimits({ types: HOMEZZ_TYPES, totals: { "3": -1 }, agents: [] })).toHaveLength(1);
  });
});

/** Baza de date în memorie: aceleași tabele ca alocarea existentă. */
function limitWorld(init: { totals?: Record<string, number | null>; rows?: PromotionLimitRow[]; promoted?: Record<string, string> } = {}) {
  const rows: PromotionLimitRow[] = (init.rows ?? []).map((r) => ({ ...r }));
  const responsible: Record<string, { userId: string | null; name: string | null }> = {
    p: { userId: "ana", name: "Ana Pop" }, p2: { userId: "ana", name: "Ana Pop" }, q: { userId: "bogdan", name: "Bogdan Ilie" },
  };
  const promoted = { ...(init.promoted ?? {}) };
  const deps: PromotionLimitDeps = {
    totals: async () => new Map(Object.entries(init.totals ?? {})),
    allocations: async () => rows.map((r) => ({ ...r })),
    responsible: async (_org, propertyId) => responsible[propertyId] ?? { userId: null, name: null },
    promotedByAgent: async (_org, _portal, except) => {
      const out = new Map<string, number>();
      for (const [propertyId, userId] of Object.entries(promoted)) if (propertyId !== except) out.set(userId, (out.get(userId) ?? 0) + 1);
      return out;
    },
    addUsage: async (e) => {
      const row = rows.find((r) => r.serviceKey === e.serviceKey && r.userId === e.userId);
      if (row) row.used = Math.max(row.used + e.delta, 0);
      else rows.push({ serviceKey: e.serviceKey, userId: e.userId, amount: null, used: Math.max(e.delta, 0) });
    },
  };
  const used = (userId: string, serviceKey = "3") => rows.find((r) => r.userId === userId && r.serviceKey === serviceKey)?.used ?? 0;
  return { deps, rows, used };
}
const gate = (deps: PromotionLimitDeps, propertyId = "p", portal: { key: string; name: string; service: string; label: string } = { key: "homezz", name: "HomeZZ", service: "3", label: "Premium" }) =>
  ensurePromotionWithinLimit(deps, { organizationId: "o", propertyId, portalKey: portal.key, portalName: portal.name, serviceKey: portal.service, typeLabel: portal.label });

describe("poarta dinaintea promovării", () => {
  it("limita agentului responsabil atinsă → mesajul cu numele, tipul și portalul", async () => {
    const w = limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 2, used: 2 }] });
    expect(await gate(w.deps)).toBe("Agentul Ana Pop a folosit toate promovările Premium alocate pe HomeZZ.");
    // Alt agent și alt tip nu sunt afectate.
    expect(await gate(w.deps, "q")).toBeNull();
    expect(await ensurePromotionWithinLimit(w.deps, { organizationId: "o", propertyId: "p", portalKey: "homezz", portalName: "HomeZZ", serviceKey: "6", typeLabel: "Prima Pagină" })).toBeNull();
  });

  it("sub limită și fără limită (NULL = nelimitat) promovarea trece", async () => {
    expect(await gate(limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 2, used: 1 }] }).deps)).toBeNull();
    expect(await gate(limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: null, used: 40 }] }).deps)).toBeNull();
    expect(await gate(limitWorld().deps)).toBeNull();
  });

  it("agent nelimitat, dar totalul agenției atins → blocat", async () => {
    const w = limitWorld({ totals: { "3": 3 }, rows: [{ serviceKey: "3", userId: "bogdan", amount: null, used: 3 }] });
    expect(await gate(w.deps)).toBe("Agenția a folosit toate promovările Premium alocate pe HomeZZ.");
  });

  it("portal cu bifa „Promovat”: se numără anunțurile promovate ale agentului, fără cel curent", async () => {
    const romimo = { key: "romimo", name: "Romimo.ro", service: "promoted", label: "Promovat" };
    const full = limitWorld({ rows: [{ serviceKey: "promoted", userId: "ana", amount: 1, used: 0 }], promoted: { p2: "ana" } });
    expect(await gate(full.deps, "p", romimo)).toBe("Agentul Ana Pop a folosit toate promovările Promovat alocate pe Romimo.ro.");
    const own = limitWorld({ rows: [{ serviceKey: "promoted", userId: "ana", amount: 1, used: 0 }], promoted: { p: "ana" } });
    expect(await gate(own.deps, "p", romimo)).toBeNull();
    // La bifă nu există contor: „folosite” = anunțurile promovate acum.
    await recordPromotionUsage(own.deps, { organizationId: "o", propertyId: "p", portalKey: "romimo", serviceKey: "promoted", delta: 1 });
    expect(own.used("ana", "promoted")).toBe(0);
  });

  it("regula pură: consumul zero nu e blocat niciodată", () => {
    expect(checkPromotionLimit({ agentName: "Ana", typeLabel: "Premium", portalName: "HomeZZ", allocation: 0, agentUsed: 0, agencyTotal: 0, agencyUsed: 0, consumes: 0 })).toBeNull();
    expect(checkPromotionLimit({ agentName: "Ana", typeLabel: "Premium", portalName: "HomeZZ", allocation: 0, agentUsed: 0, agencyTotal: null, agencyUsed: 0 }))
      .toBe("Agentul Ana a folosit toate promovările Premium alocate pe HomeZZ.");
  });
});

/** HomeZZ simulat pentru promovarea pe anunț, legat de limitele din memorie. */
function homezzWorld(limits: ReturnType<typeof limitWorld>, promote: "ok" | "refused" | "timeout") {
  const calls: string[] = [];
  const json = (code: number, data: unknown, message = "ok") => new Response(JSON.stringify({ meta: { code, message }, data }), { status: code === 200 ? 200 : code });
  const transport = async (url: string) => {
    const action = url.split("/").pop()!;
    calls.push(action);
    if (action === "promote" || action === "replace-ad-promotion") {
      if (promote === "timeout") { const e = new Error("timeout"); e.name = "TimeoutError"; throw e; }
      if (promote === "refused") return json(400, {}, "Nu mai ai promovări disponibile");
    }
    return json(200, {});
  };
  const deps: HomezzPromoDeps = {
    now: () => new Date("2026-11-30T07:00:00Z"),
    post: (a, p) => homezzPost(a, p, transport),
    agencyKey: async () => "KEY", withToken: async (_o, _e, run) => run("TOKEN"),
    loadListing: async () => ({ id: "PL", status: "published", portal_offers: [{ transaction: "sale", internal_id: "16491", agent_email: "a@x.ro", deleted: false }] }),
    savePromoState: async () => undefined, log: async () => undefined,
    checkLimit: (e) => gate(limits.deps, e.propertyId, { key: "homezz", name: "HomeZZ", service: String(e.promotionId), label: "Premium" }),
    recordUsage: (e) => recordPromotionUsage(limits.deps, { organizationId: e.organizationId, propertyId: e.propertyId, portalKey: "homezz", serviceKey: String(e.promotionId), delta: e.delta }),
  };
  return { deps, calls };
}
const promoInput = { organizationId: "o", propertyId: "p", internalId: "16491", promotionId: 3, confirmed: true };

describe("promovarea HomeZZ respectă limita", () => {
  it("la limită promovarea e blocată înainte de orice apel către HomeZZ", async () => {
    const limits = limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 1, used: 1 }] });
    const w = homezzWorld(limits, "ok");
    const r = await promoteHomezzAd(w.deps, promoInput);
    expect(r).toEqual({ ok: false, message: "Agentul Ana Pop a folosit toate promovările Premium alocate pe HomeZZ.", active: undefined });
    expect(w.calls).not.toContain("promote");
    expect(limits.used("ana")).toBe(1);
  });

  it("numărul de promovări folosite crește doar la succesul confirmat de HomeZZ", async () => {
    const limits = limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 2, used: 0 }] });
    for (const outcome of ["refused", "timeout"] as const) {
      const failed = await promoteHomezzAd(homezzWorld(limits, outcome).deps, promoInput);
      expect(failed.ok).toBe(false);
      expect(limits.used("ana")).toBe(0);
    }
    expect((await promoteHomezzAd(homezzWorld(limits, "ok").deps, promoInput)).ok).toBe(true);
    expect(limits.used("ana")).toBe(1);
    expect((await promoteHomezzAd(homezzWorld(limits, "ok").deps, promoInput)).ok).toBe(true);
    expect(limits.used("ana")).toBe(2);
    // A treia este blocată: alocarea de 2 e folosită.
    const third = homezzWorld(limits, "ok");
    expect((await promoteHomezzAd(third.deps, promoInput)).ok).toBe(false);
    expect(third.calls).not.toContain("promote");
    expect(limits.used("ana")).toBe(2);
  });

  it("oprirea confirmată eliberează o promovare; oprirea refuzată nu", async () => {
    const limits = limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 2, used: 2 }] });
    await stopHomezzPromotion(homezzWorld(limits, "refused").deps, promoInput);
    expect(limits.used("ana")).toBe(2);
    await stopHomezzPromotion(homezzWorld(limits, "ok").deps, promoInput);
    expect(limits.used("ana")).toBe(1);
  });
});

/** HomeZZ simulat pentru `edit-agent`: înlocuiește tot vectorul, ca în realitate. */
function allocationWorld(start: Record<string, number>, opts: { keep?: boolean; linked?: string | null } = {}) {
  let stored = { ...start };
  const posts: { action: string; params: HomezzParams }[] = [];
  const deps: HomezzAgentDeps = {
    post: async (action, params) => {
      posts.push({ action, params });
      if (action === "agents") {
        return { ok: true, status: 200, message: "", raw: "", data: [{ email: "a@x.ro", promotions: Object.fromEntries(Object.entries(stored).map(([id, total]) => [id, { total, remaining: total }])) }] };
      }
      if (action === "details-agency") return { ok: true, status: 200, message: "", raw: "", data: {} };
      if (opts.keep !== false) stored = { ...(params["promotions"] as Record<string, number>) };
      return { ok: true, status: 200, message: "Successfully modified", data: {}, raw: '{"meta":{"code":200,"message":"Successfully modified"}}' };
    },
    agencyKey: async () => "SECRET-KEY", member: async () => null, allocation: async () => null,
    link: async () => undefined, audit: async () => undefined,
    linkedEmail: async () => (opts.linked === undefined ? "a@x.ro" : opts.linked),
    auditPromotions: async () => undefined, logPromotions: async () => undefined,
  };
  const edits = () => posts.filter((p) => p.action === "edit-agent");
  return { deps, posts, edits, stored: () => stored };
}

describe("salvarea trimite alocarea la HomeZZ", () => {
  it("vectorul complet: toate cele patru tipuri într-un singur edit-agent", async () => {
    const w = allocationWorld({ 3: 0, 6: 0, 9: 0, 7: 0 });
    const errors = await syncHomezzPromotionLimits("o", "admin", [{ userId: "ana", values: { "3": 2, "6": 1, "9": 4, "7": 5 } }], w.deps);
    expect(errors).toEqual([]);
    expect(w.edits()).toHaveLength(1);
    expect(w.edits()[0]!.params["promotions"]).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
    expect(w.edits()[0]!.params["email"]).toBe("a@x.ro");
    expect(w.stored()).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
  });

  it("tipurile nelimitate în Habitoo păstrează valoarea curentă de la HomeZZ, nu ajung pe 0", async () => {
    const w = allocationWorld({ 3: 2, 6: 1, 9: 4, 7: 0 });
    await syncHomezzPromotionLimits("o", "admin", [{ userId: "ana", values: { "3": null, "6": null, "9": null, "7": 5 } }], w.deps);
    expect(w.edits()[0]!.params["promotions"]).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
  });

  it("HomeZZ nu reține alocarea → mesajul exact pe agent, fără excepție", async () => {
    const w = allocationWorld({ 3: 0, 6: 0, 9: 0, 7: 0 }, { keep: false });
    const errors = await syncHomezzPromotionLimits("o", "admin", [{ userId: "ana", values: { "3": 2, "6": 0, "9": 0, "7": 0 } }], w.deps);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.userId).toBe("ana");
    expect(errors[0]!.message).toContain(HOMEZZ_ALLOCATION_NOT_KEPT);
    expect(errors[0]!.message).toContain("Successfully modified");
    expect(errors[0]!.message).not.toContain("SECRET-KEY");
  });

  it("aceleași valori ca la HomeZZ → nimic retrimis; agent neactivat → mesaj, fără edit-agent", async () => {
    const same = allocationWorld({ 3: 2, 6: 1, 9: 4, 7: 5 });
    expect(await syncHomezzPromotionLimits("o", "admin", [{ userId: "ana", values: { "3": 2, "6": 1, "9": 4, "7": 5 } }], same.deps)).toEqual([]);
    expect(same.edits()).toHaveLength(0);
    const inactive = allocationWorld({}, { linked: null });
    expect(await syncHomezzPromotionLimits("o", "admin", [{ userId: "ana", values: { "3": 2 } }, { userId: "bogdan", values: { "3": null } }], inactive.deps))
      .toEqual([{ userId: "ana", message: HOMEZZ_AGENT_NOT_ACTIVATED }]);
    expect(inactive.edits()).toHaveLength(0);
  });
});

describe("cardul HomeZZ: cele patru tipuri cu limita Habitoo și ce raportează HomeZZ", () => {
  const status = (limits: ReturnType<typeof limitWorld>) => () => promotionLimitStatus(limits.deps, {
    organizationId: "o", propertyId: "p", portalKey: "homezz", portalName: "HomeZZ", types: HOMEZZ_TYPES,
  });

  it("tipurile apar mereu, și când HomeZZ raportează 0; limita atinsă vine cu mesajul ei", async () => {
    const limits = limitWorld({ totals: { "6": 5 }, rows: [
      { serviceKey: "3", userId: "ana", amount: 2, used: 2 }, { serviceKey: "9", userId: "ana", amount: 3, used: 1 },
      { serviceKey: "6", userId: "bogdan", amount: null, used: 4 },
    ] });
    const w = homezzWorld(limits, "ok");
    const offers = await loadHomezzPromotions({ ...w.deps, limitStatus: status(limits) }, "o", "p");
    expect(offers![0]!.types).toEqual([
      { id: 3, label: "Premium", homezzRemaining: 0, habitooRemaining: 0, blocked: "Agentul Ana Pop a folosit toate promovările Premium alocate pe HomeZZ." },
      // Agent nelimitat: rămâne ce a mai rămas din totalul agenției.
      { id: 6, label: "Prima Pagină", homezzRemaining: 0, habitooRemaining: 1, blocked: null },
      { id: 9, label: "Top Listă", homezzRemaining: 0, habitooRemaining: 2, blocked: null },
      { id: 7, label: "Reînnoire instant", homezzRemaining: 0, habitooRemaining: null, blocked: null },
    ]);
  });

  it("după un succes confirmat, „rămase” din limita Habitoo scade cu unu", async () => {
    const limits = limitWorld({ rows: [{ serviceKey: "3", userId: "ana", amount: 2, used: 0 }] });
    expect((await status(limits)())["3"]).toEqual({ remaining: 2, blocked: null });
    await promoteHomezzAd(homezzWorld(limits, "ok").deps, promoInput);
    expect((await status(limits)())["3"]).toEqual({ remaining: 1, blocked: null });
    await promoteHomezzAd(homezzWorld(limits, "refused").deps, promoInput);
    expect((await status(limits)())["3"]).toEqual({ remaining: 1, blocked: null });
  });

  it("refuzul HomeZZ se întoarce cu textul exact și se scrie în jurnal", async () => {
    const limits = limitWorld();
    const w = homezzWorld(limits, "refused");
    const logs: { operation: string; success: boolean; message: string | null }[] = [];
    const r = await promoteHomezzAd({ ...w.deps, log: async (e) => { logs.push(e); } }, promoInput);
    expect(r.ok).toBe(false);
    expect(r.message).toBe("Nu mai ai promovări disponibile");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ operation: "promote", success: false, message: "Nu mai ai promovări disponibile" });
    expect(w.calls.filter((a) => a === "promote")).toHaveLength(1);
  });
});
