import { describe, expect, it } from "vitest";
import { homezzPost, type HomezzParams, type HomezzResult } from "./client";
import { formatHomezzDate, homezzPromotionButtons, parseHomezzCheckPromotions, parseHomezzMyAds, HOMEZZ_PROMOTION_UNKNOWN } from "./promotions";
import { applyHomezzPromoPatches, homezzNoPromotionsNotice, loadHomezzPromotions, promoteHomezzAd, stopHomezzPromotion, type HomezzPromoDeps } from "./promotions.server";
import { HOMEZZ_ALLOCATION_NOT_KEPT, setHomezzAgentPromotions, syncHomezzAgentSlots, type HomezzAgentDeps } from "./agents.server";
import { encodeHomezzForm } from "./client";

const KEY = "SECRET-KEY-77", TOKEN = "SECRET-TOKEN-88";
type Reply = (params: HomezzParams) => Response | "timeout";

function world(replies: Record<string, Reply>) {
  const calls: { action: string; params: HomezzParams }[] = [];
  const logs: unknown[] = [];
  const usage: number[] = [];
  let offers: unknown[] = [{ transaction: "sale", internal_id: "13761", agent_email: "a@x.ro", deleted: false }];
  const json = (code: number, data: unknown, message = "ok") => new Response(JSON.stringify({ meta: { code, message }, data }), { status: code === 200 ? 200 : code });
  const transport = async (url: string, init: RequestInit) => {
    const action = url.split("/").pop()!;
    const params = Object.fromEntries(new URLSearchParams(String(init.body)));
    calls.push({ action, params });
    const r = replies[action];
    const out = r ? r(params) : json(200, {});
    if (out === "timeout") { const e = new Error("timeout"); e.name = "TimeoutError"; throw e; }
    return out;
  };
  const deps: HomezzPromoDeps = {
    now: () => new Date("2026-11-24T20:00:00Z"),
    post: (a, p) => homezzPost(a, p, transport),
    agencyKey: async () => KEY,
    withToken: async (_o, _e, run) => run(TOKEN),
    loadListing: async () => ({ id: "PL", status: "published", portal_offers: offers }),
    savePromoState: async (_id, patches) => { offers = applyHomezzPromoPatches(offers, patches); },
    log: async (e) => { logs.push(e); },
    logRead: async (e) => { logs.push({ operation: "promotions_read", ...e }); },
    logMyAds: async (e) => { logs.push({ operation: "promotions_read", ...e }); },
    recordUsage: async (e) => { usage.push(e.delta); },
  };
  return {
    deps, calls, logs, usage, json, count: (a: string) => calls.filter((c) => c.action === a).length,
    offers: () => offers as Record<string, unknown>[], setOffers: (o: unknown[]) => { offers = o; },
  };
}
const okJson = (data: unknown) => new Response(JSON.stringify({ meta: { code: 200, message: "ok" }, data }), { status: 200 });

describe("HomeZZ promovări pe anunț", () => {
  it("butoane active doar pentru tipurile disponibile (inclusiv cele oprite)", () => {
    const av = parseHomezzCheckPromotions({ promotions: { 3: { remaining: 2, text: "Premium" } }, cancelled_promotions: [{ promotion_id: 9 }] });
    const b = homezzPromotionButtons(av);
    expect(b.filter((x) => x.enabled).map((x) => x.label)).toEqual(["Premium", "Top Listă"]);
    expect(b.find((x) => x.id === 6)!.enabled).toBe(false);
  });

  it("starea citită cel mult o dată pe minut", async () => {
    const w = world({ "my-ads": () => okJson({ internal_id: "13761", promotion_id: 3, start_date: "2026-11-20", end_date: "2026-12-20" }), "check-promotions": () => okJson({ promotions: { 6: 1 } }) });
    const r = await loadHomezzPromotions(w.deps, "o", "p");
    expect(r![0]!.active!.label).toBe("Premium");
    await loadHomezzPromotions(w.deps, "o", "p");
    expect(w.count("my-ads")).toBe(1);
  });

  it("fără confirmare → niciun apel", async () => {
    const w = world({});
    await expect(promoteHomezzAd(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 3, confirmed: false })).rejects.toThrow();
    await expect(stopHomezzPromotion(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 3, confirmed: false })).rejects.toThrow();
    expect(w.calls).toEqual([]);
  });

  it("promote trimis o singură dată; la timeout urmează my-ads cu starea reală", async () => {
    const w = world({ promote: () => "timeout", "my-ads": () => okJson({ internal_id: "13761", promotion_id: 3 }), "check-promotions": () => okJson({ promotions: {} }) });
    const r = await promoteHomezzAd(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 3, confirmed: true });
    expect(w.count("promote")).toBe(1);
    expect(w.count("my-ads")).toBeGreaterThanOrEqual(1);
    expect(r.message).toContain("Premium activă");
  });

  it("timeout și my-ads ilizibil → mesajul de incertitudine", async () => {
    const w = world({ promote: () => "timeout", "my-ads": () => "timeout", "check-promotions": () => "timeout" });
    const r = await promoteHomezzAd(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 7, confirmed: true });
    expect(w.count("promote")).toBe(1);
    expect(r.message).toBe(HOMEZZ_PROMOTION_UNKNOWN);
  });

  it("oprire cu new_internal_id=0 și jurnal cu mesajul exact, fără token și cheie", async () => {
    const w = world({ "replace-ad-promotion": (p) => new Response(JSON.stringify({ meta: { code: 400, message: `Promovare inexistenta key=${p["key"]}` }, data: {} }), { status: 400 }), "promote": () => new Response(JSON.stringify({ meta: { code: 400, message: "Nu mai aveti promovari" }, data: {} }), { status: 400 }) });
    const r = await stopHomezzPromotion(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 3, confirmed: true });
    const call = w.calls.find((c) => c.action === "replace-ad-promotion")!;
    expect(call.params).toMatchObject({ old_internal_id: "13761", new_internal_id: "0", promotion_id: "3" });
    expect(r.ok).toBe(false);
    await promoteHomezzAd(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 3, confirmed: true });
    const logged = JSON.stringify(w.logs);
    expect(logged).toContain("Nu mai aveti promovari");
    expect(logged).toContain("promote_stop");
    expect(logged).not.toContain(KEY);
    expect(logged).not.toContain(TOKEN);
  });
});

describe("HomeZZ promovări pe anunț — erori vizibile", () => {
  const bad = (message: string) => new Response(JSON.stringify({ meta: { code: 400, message }, data: {} }), { status: 400 });

  it("refuzul HomeZZ la citire ajunge în card cu agentul și mesajul exact, și în jurnal", async () => {
    const w = world({ "my-ads": () => okJson({ internal_id: "13761" }), "check-promotions": () => bad("Agent inexistent") });
    const r = await loadHomezzPromotions(w.deps, "o", "p");
    expect(r).toHaveLength(1);
    expect(r![0]!.error).toBe("HomeZZ a refuzat citirea promovărilor (check-promotions) pentru agentul a@x.ro: Agent inexistent");
    expect(r![0]!.buttons.every((b) => !b.enabled)).toBe(true);
    expect(w.logs.filter((l) => !("response" in (l as object)))).toEqual([{ operation: "promotions_read", organizationId: "o", propertyId: "p", externalId: "13761", message: r![0]!.error }]);
    expect(JSON.stringify(w.logs)).not.toContain(TOKEN);
    // În același minut eroarea rămâne afișată, fără o nouă citire.
    const again = await loadHomezzPromotions(w.deps, "o", "p");
    expect(again![0]!.error).toBe(r![0]!.error);
    expect(w.count("check-promotions")).toBe(1);
  });

  it("token imposibil de obținut → mesaj cu agentul și motivul", async () => {
    const w = world({});
    w.deps.withToken = async () => { throw new Error("Email inexistent"); };
    const r = await loadHomezzPromotions(w.deps, "o", "p");
    expect(r![0]!.error).toBe("Tokenul HomeZZ al agentului a@x.ro nu a putut fi obținut: Email inexistent");
  });

  it("agent fără promovări disponibile → mesajul cu emailul și locul alocării", async () => {
    const w = world({ "my-ads": () => okJson({ internal_id: "13761" }), "check-promotions": () => okJson({ promotions: {} }) });
    const r = await loadHomezzPromotions(w.deps, "o", "p");
    expect(r![0]!.error).toBeNull();
    expect(r![0]!.notice).toBe("Agentul a@x.ro nu are promovări HomeZZ disponibile. Alocă-le din Portaluri → HomeZZ → Agenți HomeZZ.");
    expect(homezzNoPromotionsNotice("a@x.ro")).toBe(r![0]!.notice);
    const some = world({ "my-ads": () => okJson({ internal_id: "13761" }), "check-promotions": () => okJson({ promotions: { 3: 1 } }) });
    expect((await loadHomezzPromotions(some.deps, "o", "p"))![0]!.notice).toBeNull();
  });

  it("după republicare, prima deschidere citește imediat", async () => {
    const w = world({ "my-ads": () => okJson({ internal_id: "13761" }), "check-promotions": () => okJson({ promotions: { 3: 1 } }) });
    // Ca HB-1649: ofertă publicată, fără nicio citire salvată.
    expect(w.offers()[0]!["promo_checked_at"]).toBeUndefined();
    await loadHomezzPromotions(w.deps, "o", "p");
    expect(w.count("check-promotions")).toBe(1);
    expect(w.offers()[0]!["promo_checked_at"]).toBe("2026-11-24T20:00:00.000Z");
    // O citire mai veche decât publicarea (cu 10 secunde în urmă) nu se refolosește.
    w.setOffers([{ ...w.offers()[0]!, promo_checked_at: "2026-11-24T19:59:50.000Z", published_at: "2026-11-24T19:59:55.000Z" }]);
    await loadHomezzPromotions(w.deps, "o", "p");
    expect(w.count("check-promotions")).toBe(2);
  });

  it("salvarea stării atinge doar câmpurile promo_*, nu rescrie oferta", () => {
    const current = [{ internal_id: "13761", url: "https://homezz.ro/nou.html", photos_hash: "h2" }];
    const next = applyHomezzPromoPatches(current, [{ internalId: "13761", checkedAt: "T", state: null, error: "E" }]);
    expect(next).toEqual([{ internal_id: "13761", url: "https://homezz.ro/nou.html", photos_hash: "h2", promo_checked_at: "T", promo_state: null, promo_error: "E" }]);
  });
});

describe("HomeZZ promovări și sloturi per agent", () => {
  const ok: HomezzResult = { ok: true, status: 200, message: "", data: {}, raw: "" };
  function agentDeps(linked: string | null) {
    const posts: { action: string; params: HomezzParams }[] = [];
    const deps: HomezzAgentDeps = {
      post: async (action, params) => { posts.push({ action, params }); return ok; },
      agencyKey: async () => KEY, member: async () => null, allocation: async () => null,
      link: async () => undefined, audit: async () => undefined,
      linkedEmail: async () => linked, auditPromotions: async () => undefined,
    };
    return { deps, posts };
  }

  /** HomeZZ simulat: `edit-agent` înlocuiește tot vectorul (tipurile netrimise devin 0), ca în realitate. */
  function allocationWorld(start: Record<string, number>, opts: { keep?: boolean; editFails?: boolean } = {}) {
    let stored = { ...start };
    const posts: { action: string; params: HomezzParams }[] = [];
    const logs: Record<string, unknown>[] = [];
    const audits: Record<string, number>[] = [];
    const deps: HomezzAgentDeps = {
      post: async (action, params) => {
        posts.push({ action, params });
        if (action === "agents") {
          return { ok: true, status: 200, message: "", raw: "", data: [{ email: "a@x.ro", promotions: Object.fromEntries(Object.entries(stored).map(([id, total]) => [id, { total, remaining: total }])) }] };
        }
        if (opts.editFails) return { ok: false, kind: "action_error", status: 400, message: "Depasire contract", adError: null, retryable: false, raw: '{"meta":{"code":400,"message":"Depasire contract"}}' };
        if (opts.keep !== false) stored = { ...(params["promotions"] as Record<string, number>) };
        return { ok: true, status: 200, message: "Successfully modified", data: {}, raw: '{"meta":{"code":200,"message":"Successfully modified"}}' };
      },
      agencyKey: async () => KEY, member: async () => null, allocation: async () => null,
      link: async () => undefined, audit: async () => undefined,
      linkedEmail: async () => "a@x.ro",
      auditPromotions: async (e) => { audits.push(e.promotions); },
      logPromotions: async (e) => { logs.push(e); },
    };
    return { deps, posts, logs, audits, stored: () => stored };
  }

  it("salvarea trimite vectorul complet: valorile curente plus cea modificată", async () => {
    const w = allocationWorld({ 3: 2, 6: 1, 9: 4 });
    const r = await setHomezzAgentPromotions("o", "admin", "u1", { 7: 5 }, w.deps);
    const edits = w.posts.filter((p) => p.action === "edit-agent");
    expect(edits).toHaveLength(1);
    expect(edits[0]!.params["promotions"]).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
    const form = encodeHomezzForm(edits[0]!.params);
    for (const part of ["promotions%5B3%5D=2", "promotions%5B6%5D=1", "promotions%5B9%5D=4", "promotions%5B7%5D=5"]) expect(form).toContain(part);
    // Celelalte tipuri nu ajung pe 0.
    expect(w.stored()).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
    expect(r.promotions).toEqual({ 3: 2, 6: 1, 9: 4, 7: 5 });
    expect(w.audits).toEqual([{ 3: 2, 6: 1, 9: 4, 7: 5 }]);
    // Ordinea: citire, salvare, recitire.
    expect(w.posts.map((p) => p.action)).toEqual(["agents", "edit-agent", "agents"]);
  });

  it("toate tipurile dintr-o singură salvare → un singur edit-agent", async () => {
    const w = allocationWorld({});
    await setHomezzAgentPromotions("o", "admin", "u1", { 3: 2, 6: 2, 9: 2, 7: 2 }, w.deps);
    expect(w.posts.filter((p) => p.action === "edit-agent")).toHaveLength(1);
    expect(w.stored()).toEqual({ 3: 2, 6: 2, 9: 2, 7: 2 });
  });

  it("nepotrivire după recitire → „HomeZZ nu a reținut alocarea” cu răspunsul exact", async () => {
    const w = allocationWorld({ 3: 2 }, { keep: false });
    const error = await setHomezzAgentPromotions("o", "admin", "u1", { 7: 5 }, w.deps).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain(HOMEZZ_ALLOCATION_NOT_KEPT);
    expect(message).toContain("Trimis: Premium 2, Prima Pagină 0, Top Listă 0, Reînnoire instant 5");
    expect(message).toContain("HomeZZ arată: Premium 2, Prima Pagină 0, Top Listă 0, Reînnoire instant 0");
    expect(message).toContain('{"meta":{"code":200,"message":"Successfully modified"}}');
    expect(w.audits).toEqual([]);
    expect(w.logs.at(-1)).toMatchObject({ success: false });
  });

  it("fiecare edit-agent se jurnalizează cu parametrii și răspunsul, fără cheie", async () => {
    const w = allocationWorld({ 3: 2 });
    await setHomezzAgentPromotions("o", "admin", "u1", { 6: 1 }, w.deps);
    expect(w.logs).toHaveLength(1);
    expect(w.logs[0]).toMatchObject({
      organizationId: "o", actorId: "admin", email: "a@x.ro", success: true, httpStatus: 200,
      response: { action: "edit-agent", params: { email: "a@x.ro", promotions: { 3: 2, 6: 1, 9: 0, 7: 0 } }, body: '{"meta":{"code":200,"message":"Successfully modified"}}' },
    });
    const refused = allocationWorld({ 3: 2 }, { editFails: true });
    await expect(setHomezzAgentPromotions("o", "admin", "u1", { 6: 99 }, refused.deps)).rejects.toThrow("Depasire contract");
    expect(refused.logs).toHaveLength(1);
    expect(refused.logs[0]).toMatchObject({ success: false, message: "Depasire contract", httpStatus: 400 });
    expect(JSON.stringify([...w.logs, ...refused.logs])).not.toContain(KEY);
  });

  it("schimbarea sloturilor → edit-agent cu ads doar pentru agenți activați", async () => {
    const on = agentDeps("a@x.ro");
    expect((await syncHomezzAgentSlots("o", "u1", 7, on.deps)).sent).toBe(true);
    expect(on.posts.find((p) => p.action === "edit-agent")).toMatchObject({ params: { email: "a@x.ro", ads: 7 } });
    const off = agentDeps(null);
    expect((await syncHomezzAgentSlots("o", "u2", 7, off.deps)).sent).toBe(false);
    expect(off.posts).toEqual([]);
  });

  it("eșec HomeZZ la sloturi → avertisment, fără excepție", async () => {
    const a = agentDeps("a@x.ro");
    a.deps.post = async () => ({ ok: false, kind: "action_error", status: 400, message: "Depasire contract", adError: null, retryable: false, raw: "" });
    const r = await syncHomezzAgentSlots("o", "u1", 99, a.deps);
    expect(r.warning).toContain("Depasire contract");
  });
});

describe("HomeZZ my-ads: mai multe promovări active", () => {
  // Forma reală a răspunsului `my-ads` (anunțul 16501).
  const real = {
    suceess: true,
    ads: [{
      internal_id: "16501", homezz_url: "https://homezz.ro/anunt-4316423", ljm_url: "https://example.invalid/anunt-1",
      promotion: [
        { id: 3, start: "2026-11-30 09:41:37", end: "2026-12-27 23:59:59" },
        { id: 6, start: "2026-11-30 09:41:40", end: "2026-12-27 23:59:59" },
        { id: 9, start: "2026-11-30 09:41:43", end: "2026-12-27 23:59:59" },
      ],
      deleted: false,
    }],
  };

  it("parserul întoarce toate promovările active, cu tipul și perioada fiecăreia", () => {
    const ad = parseHomezzMyAds(real, "16501");
    expect(ad.found).toBe(true);
    expect(ad.deleted).toBe(false);
    expect(ad.actives).toEqual([
      { promotionId: 3, label: "Premium", startDate: "2026-11-30 09:41:37", endDate: "2026-12-27 23:59:59" },
      { promotionId: 6, label: "Prima Pagină", startDate: "2026-11-30 09:41:40", endDate: "2026-12-27 23:59:59" },
      { promotionId: 9, label: "Top Listă", startDate: "2026-11-30 09:41:43", endDate: "2026-12-27 23:59:59" },
    ]);
    expect(ad.active).toEqual(ad.actives[0]);
    expect(formatHomezzDate("2026-11-30 09:41:37")).toBe("30.11.2026 09:41");
  });

  it("fără promovări, alt anunț sau forma veche", () => {
    expect(parseHomezzMyAds({ ads: [{ internal_id: "16501", promotion: [], deleted: false }] }, "16501").actives).toEqual([]);
    expect(parseHomezzMyAds(real, "99999")).toEqual({ found: false, deleted: false, active: null, actives: [] });
    // Dintre mai multe anunțuri se alege cel cerut.
    const two = { ads: [{ internal_id: "1", promotion: [{ id: 7 }] }, ...real.ads] };
    expect(parseHomezzMyAds(two, "16501").actives.map((a) => a.promotionId)).toEqual([3, 6, 9]);
    expect(parseHomezzMyAds({ internal_id: "13761", promotion_id: 3, start_date: "2026-11-20", end_date: "2026-12-20" }, "13761").actives)
      .toEqual([{ promotionId: 3, label: "Premium", startDate: "2026-11-20", endDate: "2026-12-20" }]);
  });

  it("cardul primește toate promovările active, iar răspunsul brut my-ads se jurnalizează fără token", async () => {
    const w = world({ "my-ads": () => okJson({ ...real, ads: [{ ...real.ads[0]!, internal_id: "13761" }] }), "check-promotions": () => okJson({ promotions: [], cancelled_promotions: [] }) });
    const r = await loadHomezzPromotions(w.deps, "o", "p");
    expect(r![0]!.actives.map((a) => a.label)).toEqual(["Premium", "Prima Pagină", "Top Listă"]);
    const logged = w.logs.find((l) => (l as { response?: { action?: string } }).response?.action === "my-ads") as { success: boolean; externalId: string; response: { body: string } };
    expect(logged.success).toBe(true);
    expect(logged.externalId).toBe("13761");
    expect(logged.response.body).toContain('"promotion":[{"id":3');
    expect(JSON.stringify(w.logs)).not.toContain(TOKEN);
    // O stare salvată înainte de `actives` se citește în continuare.
    w.setOffers([{ transaction: "sale", internal_id: "13761", agent_email: "a@x.ro", deleted: false, promo_checked_at: "2026-11-24T19:59:30Z", promo_state: { active: { promotionId: 6, label: "Prima Pagină", startDate: null, endDate: null }, available: {} } }]);
    expect((await loadHomezzPromotions(w.deps, "o", "p"))![0]!.actives.map((a) => a.promotionId)).toEqual([6]);
  });

  it("retragerea unui tip trimite replace-ad-promotion cu new_internal_id=0 pentru acel tip și scade cu unu folosite", async () => {
    const w = world({ "replace-ad-promotion": () => okJson({}) });
    const r = await stopHomezzPromotion(w.deps, { organizationId: "o", propertyId: "p", internalId: "13761", promotionId: 9, confirmed: true });
    expect(r.ok).toBe(true);
    expect(w.calls.filter((c) => c.action === "replace-ad-promotion").map((c) => c.params)).toEqual([expect.objectContaining({ old_internal_id: "13761", new_internal_id: "0", promotion_id: "9" })]);
    expect(w.usage).toEqual([-1]);
  });
});
