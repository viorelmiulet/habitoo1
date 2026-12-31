// BF1 — regula ciornei de bife, fără interfață.
import { describe, expect, it } from "vitest";
import {
  EMPTY_TICK_DRAFT, acceptTicks, clearTick, dropSentTicks, idleSentTicks, reconcileTicks, releaseTicks, setTick, tickValue, tickView,
  type TickDraft,
} from "./tick-draft";
import { PORTAL_WITHDRAW_ON_PUBLISH, portalWithdrawPending } from "./portal-tick";

const empty: TickDraft<boolean> = EMPTY_TICK_DRAFT;

describe("BF1 — ciorna bifelor", () => {
  it("o debifare rămâne oricâte recitiri ar aduce valoarea veche de pe server", () => {
    let s = setTick(empty, "portal-a", false);
    for (const at of [10, 20, 30, 40]) s = reconcileTicks(s, { "portal-a": true, "portal-b": false }, at);
    expect(tickValue(s, "portal-a", true)).toBe(false);
    expect(tickValue(s, "portal-b", false)).toBe(false);
    expect(tickView(s)).toEqual({ "portal-a": false });
  });

  it("iese din ciornă când serverul are aceeași valoare sau când agentul o anulează", () => {
    const s = setTick(empty, "portal-a", false);
    expect(reconcileTicks(s, { "portal-a": false }, 10)).toEqual(EMPTY_TICK_DRAFT);
    expect(clearTick(s, "portal-a")).toEqual(EMPTY_TICK_DRAFT);
    // Apoi serverul se schimbă singur: cardul îl urmează, ciorna veche nu reînvie.
    expect(tickValue(reconcileTicks(s, { "portal-a": false }, 10), "portal-a", true)).toBe(true);
  });

  it("recitirea fără nicio schimbare întoarce aceeași stare (fără redări în buclă)", () => {
    const s = setTick(empty, "portal-a", false);
    expect(reconcileTicks(s, { "portal-a": true }, 10)).toBe(s);
    expect(setTick(s, "portal-a", false)).toBe(s);
  });

  it("trimisă și acceptată: iese din ciornă, dar rămâne pe ecran până o confirmă lista", () => {
    let s = acceptTicks(setTick(empty, "portal-a", false), { "portal-a": false }, 100);
    expect(s.draft).toEqual({});
    // Lista vine încă veche, cât rulează operațiunea: bifa veche nu apare nicio clipă.
    s = reconcileTicks(s, { "portal-a": true }, 150);
    expect(tickValue(s, "portal-a", true)).toBe(false);
    expect(idleSentTicks(s, 160, new Set(["portal-a"]))).toEqual([]);
    // Operațiunea s-a încheiat; lista de dinainte nu înlocuiește bifa, cea de după da.
    expect(idleSentTicks(s, 170, new Set())).toEqual(["portal-a"]);
    s = releaseTicks(s, ["portal-a"], 180);
    expect(tickValue(reconcileTicks(s, { "portal-a": true }, 175), "portal-a", true)).toBe(false);
    expect(reconcileTicks(s, { "portal-a": true }, 190)).toEqual(EMPTY_TICK_DRAFT);
  });

  it("confirmarea din listă scoate imediat valoarea trimisă", () => {
    const s = acceptTicks(setTick(empty, "portal-a", true), { "portal-a": true }, 100);
    expect(reconcileTicks(s, { "portal-a": true }, 101)).toEqual(EMPTY_TICK_DRAFT);
  });

  it("o citire a cozii făcută înaintea trimiterii nu eliberează nimic", () => {
    const s = acceptTicks(empty, { "portal-a": false }, 100);
    expect(idleSentTicks(s, 90, new Set())).toEqual([]);
    expect(idleSentTicks(acceptTicks(empty, { "portal-a": false }, Number.POSITIVE_INFINITY), 10_000, new Set())).toEqual([]);
  });

  it("refuzul lasă schimbarea în ciornă; bifa schimbată între timp de agent nu se pierde", () => {
    const s = setTick(empty, "portal-a", false);
    expect(acceptTicks(s, {}, 100)).toBe(s);
    const changed = acceptTicks(setTick(s, "portal-a", true), { "portal-a": false }, 100);
    expect(tickValue(changed, "portal-a", false)).toBe(true);
  });

  it("valoarea trimisă direct dispare la refuz și cardul revine la server", () => {
    const s = acceptTicks(empty, { "portal-a": true }, Number.POSITIVE_INFINITY);
    expect(tickValue(s, "portal-a", false)).toBe(true);
    expect(tickValue(dropSentTicks(s, ["portal-a"]), "portal-a", false)).toBe(false);
  });

  it("o citire atinge numai cheile ei", () => {
    const s = acceptTicks(setTick(empty as TickDraft<boolean | string>, "collabTerms", "doar cu agentul"), { fb: true }, 100, true);
    const after = reconcileTicks(s, { site: false }, 500);
    expect(after).toBe(s);
    expect(reconcileTicks(s, { fb: false }, 500).sent).toEqual({});
  });

  it("portal debifat și încă publicat: textul retragerii", () => {
    expect(PORTAL_WITHDRAW_ON_PUBLISH).toBe("Se retrage la următoarea apăsare pe „Publică”.");
    expect(portalWithdrawPending({ selected: true, value: false, state: "published" })).toBe(true);
    expect(portalWithdrawPending({ selected: true, value: false, state: "in_feed" })).toBe(true);
    expect(portalWithdrawPending({ selected: true, value: true, state: "published" })).toBe(false);
    expect(portalWithdrawPending({ selected: false, value: false, state: "withdrawn" })).toBe(false);
    expect(portalWithdrawPending({ selected: true, value: false, state: "error" })).toBe(false);
  });
});
