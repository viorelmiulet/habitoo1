import { describe, expect, test } from "bun:test";

import type { Conversation, Notice } from "./inbox";
import {
  chatNotices,
  entryRows,
  nextNoticeOffset,
  noticeDayTitle,
  noticeEntries,
  noticeIcon,
  noticeLeadId,
  noticeRows,
  noticesFor,
  noticeTime,
  noticeTone,
  portalAfterRead,
  portalSummary,
  unreadNoticesLabel,
  unreadTabCount,
} from "./notices";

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

describe("mesajele WhatsApp printre notificări", () => {
  const time = (hour: number, minute: number, day = 23) => new Date(2026, 11, day, hour, minute).toISOString();
  const chat = (name: string, over: Partial<Conversation> = {}): Conversation => ({
    phone: "+40755550101",
    name,
    waName: null,
    contactId: null,
    leadId: null,
    lastAt: time(22, 5),
    unread: 1,
    lastText: "Putem muta vizionarea la 17:00?",
    lastMine: false,
    lastStatus: "sent",
    ...over,
  });

  test("doar conversațiile cu ceva necitit de la client, cele mai noi întâi", () => {
    const chats = chatNotices([
      chat("Citit", { unread: 0 }),
      chat("Elena Dobre", { contactId: "c1", lastAt: time(22, 5) }),
      chat("Ultimul e al meu", { lastMine: true }),
      chat("Mihai Stan", { leadId: "l1", lastAt: time(22, 18), phone: "+40755550106" }),
      chat("Fără oră", { lastAt: null }),
    ]);
    expect(chats.map((c) => [c.id, c.name])).toEqual([
      ["chat-l1", "Mihai Stan"],
      ["chat-c1", "Elena Dobre"],
    ]);
    expect(chats[1]).toMatchObject({ text: "Putem muta vizionarea la 17:00?", contactId: "c1", leadId: null, phone: "+40755550101" });
  });

  test("fiecare conversație stă înaintea primei notificări mai vechi decât ea; „Portaluri” nu are conversații", () => {
    const notices = [notice("lead", { createdAt: time(22, 18) }), notice("potrivire", { kind: "match", createdAt: time(21, 30) }), notice("ieri", { kind: "activity", read: true, createdAt: time(8, 0, 22) })];
    const chats = chatNotices([chat("Elena Dobre", { contactId: "c1", lastAt: time(22, 5) }), chat("Vechi", { contactId: "c2", lastAt: time(7, 0, 21) })]);
    const keys = (tab: "main" | "unread" | "portal") => noticeEntries(tab, notices, chats).map((e) => (e.type === "notice" ? e.notice.id : e.chat.id));
    expect(keys("main")).toEqual(["lead", "chat-c1", "potrivire", "ieri", "chat-c2"]);
    expect(keys("unread")).toEqual(["lead", "chat-c1", "potrivire", "ieri", "chat-c2"]);
    expect(keys("portal")).toEqual(["lead", "potrivire", "ieri"]);
    expect(noticeEntries("main", [], chats).map((e) => e.type)).toEqual(["chat", "chat"]);
  });

  test("rândurile poartă eticheta zilei și pentru conversații", () => {
    const rows = entryRows(noticeEntries("main", [notice("lead", { createdAt: time(22, 18) })], chatNotices([chat("Elena Dobre", { contactId: "c1", lastAt: time(20, 0, 22) })])), NOW);
    expect(rows.map((row) => (row.type === "day" ? row.title : `${row.type}:${row.key}:${row.first}`))).toEqual(["Azi", "notice:lead:true", "Ieri", "chat:chat-c1:true"]);
  });

  test("numărul de lângă „Necitite” le cuprinde", () => {
    expect(unreadTabCount(14, { total: 40, unread: 12 }, 1)).toBe("3");
    expect(unreadTabCount(12, { total: 40, unread: 12 }, 2)).toBe("2");
    expect(unreadTabCount(3, null, 2)).toBeNull();
  });
});

test("ora unei notificări, ca în model", () => {
  const now = new Date(2026, 11, 23, 10, 50);
  const t = (hour: number, minute: number, day = 23) => new Date(2026, 11, day, hour, minute).toISOString();
  expect(noticeTime(t(10, 50), now)).toBe("acum");
  expect(noticeTime(t(10, 38), now)).toBe("acum 12 min");
  expect(noticeTime(t(9, 51), now)).toBe("acum 59 min");
  expect(noticeTime(t(9, 50), now)).toBe("acum o oră");
  expect(noticeTime(t(8, 51), now)).toBe("acum o oră");
  expect(noticeTime(t(8, 0), now)).toBe("08:00");
  expect(noticeTime(t(21, 10, 22), now)).toBe("ieri, 21:10");
  expect(noticeTime(t(8, 0, 20), now)).toBe("08:00");
  expect(noticeTime("nu e o dată", now)).toBe("");
});

test("butoanele Sună și WhatsApp apar doar pe un lead nou, necitit, care deschide fișa lui", () => {
  const opens = { screen: "lead" as const, id: "l1" };
  expect(noticeLeadId(notice("a", { opens }))).toBe("l1");
  expect(noticeLeadId(notice("b", { opens, read: true }))).toBeNull();
  expect(noticeLeadId(notice("c", { opens, kind: "match" }))).toBeNull();
  expect(noticeLeadId(notice("d", { opens: { screen: "leads", id: null } }))).toBeNull();
  expect(noticeLeadId(notice("e"))).toBeNull();
});
