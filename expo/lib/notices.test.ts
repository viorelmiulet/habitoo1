import { describe, expect, test } from "bun:test";

import type { Notice } from "./inbox";
import { nextNoticeOffset, noticeDayTitle, noticeIcon, noticeRows, noticesFor, noticeTone, portalAfterRead, portalSummary, unreadNoticesLabel, unreadTabCount } from "./notices";

const NOW = new Date(2026, 11, 23, 22, 30);
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour, 0).toISOString();
const notice = (id: string, over: Partial<Notice> = {}): Notice => ({ id, kind: "lead", title: id, body: null, createdAt: at(23), read: false, opens: null, webUrl: null, ...over });

const LIST = [
  notice("lead-nou"),
  notice("portal-nou", { kind: "portal" }),
  notice("potrivire-citita", { kind: "match", read: true }),
  notice("portal-citit", { kind: "portal", read: true }),
  notice("alta", { kind: "other" }),
];
const ids = (list: Notice[]) => list.map((n) => n.id);

describe("filtrul pe segment", () => {
  test("„Toate” fără portaluri", () => {
    expect(ids(noticesFor("main", LIST))).toEqual(["lead-nou", "potrivire-citita", "alta"]);
  });
  test("„Necitite” doar necitite și fără portaluri", () => {
    expect(ids(noticesFor("unread", LIST))).toEqual(["lead-nou", "alta"]);
  });
  test("„Portaluri” doar portaluri", () => {
    expect(ids(noticesFor("portal", LIST))).toEqual(["portal-nou", "portal-citit"]);
  });
});

describe("gruparea pe zile", () => {
  test("„Azi”, „Ieri”, apoi data", () => {
    expect(noticeDayTitle(at(23, 0), NOW)).toBe("Azi");
    expect(noticeDayTitle(at(22, 23), NOW)).toBe("Ieri");
    expect(noticeDayTitle(at(21), NOW)).toBe("luni, 21 decembrie");
    expect(noticeDayTitle(new Date(2026, 10, 30, 9).toISOString(), NOW)).toBe("luni, 30 noiembrie");
  });
  test("un titlu înaintea fiecărei zile; ordinea notificărilor se păstrează", () => {
    const list = [notice("a", { createdAt: at(23, 21) }), notice("b", { createdAt: at(23, 8) }), notice("c", { createdAt: at(22, 18) }), notice("d", { createdAt: at(21, 9) }), notice("e", { createdAt: at(21, 8) })];
    const rows = noticeRows(list, NOW);
    expect(rows.map((row) => (row.type === "day" ? row.title : row.notice.id))).toEqual(["Azi", "a", "b", "Ieri", "c", "luni, 21 decembrie", "d", "e"]);
    expect(rows.flatMap((row) => (row.type === "notice" ? [row.first] : []))).toEqual([true, false, true, true, false]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    expect(noticeRows([], NOW)).toEqual([]);
  });
});

describe("rândul-rezumat „Portaluri”", () => {
  test("textul pentru 0, 1, 2, 19, 20 și 101 necitite", () => {
    expect([0, 1, 2, 19, 20, 101].map(unreadNoticesLabel)).toEqual([
      "nicio notificare nouă",
      "o notificare necitită",
      "2 notificări necitite",
      "19 notificări necitite",
      "20 de notificări necitite",
      "101 notificări necitite",
    ]);
  });
  test("în „Toate” apare când există notificări de portal, cu punct doar la necitite", () => {
    expect(portalSummary("main", { total: 14, unread: 12 })).toEqual({ title: "Portaluri", subtitle: "12 notificări necitite", unread: true });
    expect(portalSummary("main", { total: 14, unread: 0 })).toEqual({ title: "Portaluri", subtitle: "nicio notificare nouă", unread: false });
  });
  test("în „Necitite” apare doar când sunt necitite", () => {
    expect(portalSummary("unread", { total: 14, unread: 1 })).toEqual({ title: "Portaluri", subtitle: "o notificare necitită", unread: true });
    expect(portalSummary("unread", { total: 14, unread: 0 })).toBeNull();
  });
  test("fără rând când `portal` lipsește, are `total` 0 sau pe segmentul „Portaluri”", () => {
    expect(portalSummary("main", null)).toBeNull();
    expect(portalSummary("main", undefined)).toBeNull();
    expect(portalSummary("unread", null)).toBeNull();
    expect(portalSummary("main", { total: 0, unread: 0 })).toBeNull();
    expect(portalSummary("portal", { total: 14, unread: 3 })).toBeNull();
  });
  test("scade cu unu la deschiderea unei notificări de portal necitite; „toate citite” îl duce la zero", () => {
    const portal = { total: 14, unread: 3 };
    expect(portalAfterRead(portal, { kind: "portal", read: false })).toEqual({ total: 14, unread: 2 });
    expect(portalAfterRead(portal, { kind: "portal", read: true })).toEqual(portal);
    expect(portalAfterRead(portal, { kind: "lead", read: false })).toEqual(portal);
    expect(portalAfterRead({ total: 1, unread: 0 }, { kind: "portal", read: false })).toEqual({ total: 1, unread: 0 });
    expect(portalAfterRead(portal)).toEqual({ total: 14, unread: 0 });
    expect(portalAfterRead(null)).toBeNull();
  });
});

test("nuanța cercului: lead arămiu, potrivire turcoaz, restul ca înainte", () => {
  expect(noticeTone("lead")).toBe("copper");
  expect(noticeTone("match")).toBe("teal");
  for (const kind of ["activity", "portal", "other"] as const) expect(noticeTone(kind)).toBeNull();
});

describe("poziția paginii următoare", () => {
  const loaded = Array.from({ length: 50 }, (_, i) => notice(`n${i}`, { read: i < 3 }));
  test("pe „Necitite”, doar cele încă necitite", () => {
    expect(nextNoticeOffset("unread", loaded)).toBe(47);
  });
  test("pe „Toate” și pe „Portaluri”, toate cele încărcate, oricâte ar fi citite", () => {
    expect(nextNoticeOffset("main", loaded)).toBe(50);
    expect(nextNoticeOffset("portal", loaded)).toBe(50);
    expect(nextNoticeOffset("main", loaded.map((n) => ({ ...n, read: true })))).toBe(50);
  });
  test("lista goală dă 0", () => {
    for (const tab of ["main", "unread", "portal"] as const) expect(nextNoticeOffset(tab, [])).toBe(0);
  });
});

test("fiecare fel de notificare are pictograma lui", () => {
  expect((["lead", "match", "activity", "portal", "other"] as const).map(noticeIcon)).toEqual(["userplus", "sparkles", "calendar", "globe", "bell"]);
});

test("numărul de lângă „Necitite”: necititele fără cele de portal; nimic la zero sau fără numărătorile de portal", () => {
  expect(unreadTabCount(15, { total: 40, unread: 12 })).toBe("3");
  expect(unreadTabCount(12, { total: 40, unread: 12 })).toBeNull();
  expect(unreadTabCount(5, { total: 40, unread: 9 })).toBeNull();
  expect(unreadTabCount(3, null)).toBeNull();
  expect(unreadTabCount(undefined, { total: 0, unread: 0 })).toBeNull();
  expect(unreadTabCount(1500, { total: 0, unread: 0 })).toBe("999+");
});
