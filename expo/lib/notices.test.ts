import { describe, expect, test } from "bun:test";

import type { Conversation, Notice } from "./inbox";
import {
  chatNotices,
  entryRows,
  nextNoticeOffset,
  noticeDayTitle,
  noticeDisplay,
  noticeEntries,
  noticeIcon,
  noticeLeadId,
  noticeRows,
  noticesFor,
  noticeTime,
  noticeTone,
  noticeToneIcon,
  NOTICE_TONE_LABEL,
  portalAfterRead,
  portalNotices,
  portalSummary,
  portalTabCount,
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

  test("conversațiile cu ceva necitit, cele mai noi întâi; cheia e numărul", () => {
    const chats = chatNotices([
      chat("Citit", { unread: 0 }),
      chat("Elena Dobre", { contactId: "c1", lastAt: time(22, 5) }),
      chat("Mihai Stan", { leadId: "l1", lastAt: time(22, 18), phone: "+40755550106" }),
      chat("Fără oră", { lastAt: null, phone: "+40755550109" }),
    ]);
    expect(chats.map((c) => [c.id, c.name])).toEqual([
      ["chat-+40755550106", "Mihai Stan"],
      ["chat-+40755550101", "Elena Dobre"],
    ]);
    expect(chats[1]).toMatchObject({ text: "Putem muta vizionarea la 17:00?", contactId: "c1", leadId: null, phone: "+40755550101" });
  });

  test("două numere ale aceluiași contact sunt două rânduri; ultimul mesaj al agentului nu e citat", () => {
    const chats = chatNotices([chat("Elena Dobre", { contactId: "c1", phone: "+40755550101" }), chat("Elena Dobre", { contactId: "c1", phone: "+40755550102", lastAt: time(21, 0), lastMine: true, lastText: "Revin eu." })]);
    expect(chats.map((c) => [c.id, c.text])).toEqual([
      ["chat-+40755550101", "Putem muta vizionarea la 17:00?"],
      ["chat-+40755550102", ""],
    ]);
  });

  test("fiecare conversație stă înaintea primei notificări mai vechi decât ea; „Portaluri” nu are conversații", () => {
    const notices = [notice("lead", { createdAt: time(22, 18) }), notice("potrivire", { kind: "match", createdAt: time(21, 30) }), notice("ieri", { kind: "activity", read: true, createdAt: time(8, 0, 22) })];
    const chats = chatNotices([chat("Elena Dobre", { phone: "c1", lastAt: time(22, 5) }), chat("Vechi", { phone: "c2", lastAt: time(7, 0, 21) })]);
    const keys = (tab: "main" | "unread" | "portal") => noticeEntries(tab, notices, chats).map((e) => (e.type === "notice" ? e.notice.id : e.type === "chat" ? e.chat.id : e.portal.id));
    expect(keys("main")).toEqual(["lead", "chat-c1", "potrivire", "ieri", "chat-c2"]);
    expect(keys("unread")).toEqual(["lead", "chat-c1", "potrivire", "ieri", "chat-c2"]);
    expect(keys("portal")).toEqual(["lead", "potrivire", "ieri"]);
    expect(noticeEntries("main", [], chats).map((e) => e.type)).toEqual(["chat", "chat"]);
  });

  test("rândurile poartă eticheta zilei și pentru conversații", () => {
    const rows = entryRows(noticeEntries("main", [notice("lead", { createdAt: time(22, 18) })], chatNotices([chat("Elena Dobre", { phone: "c1", lastAt: time(20, 0, 22) })])), NOW);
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

describe("portalurile, pe zile, printre notificări", () => {
  const time = (hour: number, minute: number, day = 22) => new Date(2026, 11, day, hour, minute).toISOString();
  const days = [
    { day: "2026-12-22", kind: "failed" as const, listings: 12, portals: 2, errors: 0, at: time(21, 10), unread: false },
    { day: "2026-12-22", kind: "republished" as const, listings: 24, portals: null, errors: 0, at: time(8, 0), unread: false },
  ];

  test("textele rândurilor: așezate ca în model, cu vorbele pe care le acoperă numărătoarea CRM-ului", () => {
    expect(portalNotices(days)).toEqual([
      { id: "portal-2026-12-22-failed", title: "12 anunțuri cu erori de publicare", body: "Pe 2 portaluri. Vezi ce lipsește.", at: time(21, 10), unread: false, failed: true },
      { id: "portal-2026-12-22-republished", title: "24 de republicări reușite", body: "Republicarea s-a încheiat.", at: time(8, 0), unread: false, failed: false },
    ]);
  });

  test("unul singur, portal necunoscut, publicate; grupurile goale sau de un fel necunoscut nu dau rând", () => {
    const one = portalNotices([
      { day: "2026-12-23", kind: "failed", listings: 1, portals: null, errors: 0, at: time(9, 0, 23), unread: true },
      { day: "2026-12-23", kind: "published", listings: 3, portals: 1, errors: 0, at: time(8, 0, 23), unread: false },
      { day: "2026-12-23", kind: "published", listings: 2, portals: null, errors: 0, at: time(7, 0, 23), unread: false },
      { day: "2026-12-23", kind: "republished", listings: 552, portals: null, errors: 3, at: time(6, 30, 23), unread: false },
      { day: "2026-12-23", kind: "failed", listings: 0, portals: 1, errors: 0, at: time(6, 0, 23), unread: false },
      { day: "2026-12-23", kind: "__unknown__", listings: 4, portals: 1, errors: 0, at: time(5, 0, 23), unread: false },
    ]);
    expect(one.map((row) => [row.title, row.body, row.unread])).toEqual([
      ["1 anunț cu erori de publicare", "Vezi ce lipsește.", true],
      ["3 anunțuri publicate", "Pe un portal.", false],
      ["2 anunțuri publicate", "Publicarea s-a încheiat.", false],
      ["552 de republicări reușite", "Republicarea s-a încheiat cu 3 erori.", false],
    ]);
    expect(portalNotices(null)).toEqual([]);
  });

  test("stau după oră printre notificări; pe „Necitite” doar cele necitite, pe „Portaluri” niciunul", () => {
    const notices = [notice("azi", { createdAt: time(9, 0, 23) }), notice("alaltaieri", { kind: "activity", read: true, createdAt: time(9, 0, 21) })];
    const portals = portalNotices([...days, { day: "2026-12-23", kind: "failed", listings: 1, portals: 1, errors: 0, at: time(10, 0, 23), unread: true }]);
    const keys = (tab: "main" | "unread" | "portal") => noticeEntries(tab, notices, [], portals).map((e) => (e.type === "notice" ? e.notice.id : e.type === "portal" ? e.portal.id : e.chat.id));
    expect(keys("main")).toEqual(["portal-2026-12-23-failed", "azi", "portal-2026-12-22-failed", "portal-2026-12-22-republished", "alaltaieri"]);
    expect(keys("unread")).toEqual(["portal-2026-12-23-failed", "azi", "alaltaieri"]);
    expect(keys("portal")).toEqual(["azi", "alaltaieri"]);
  });

  test("o republicare fără nicio reușită, dar cu erori, are rândul ei; fără nimic, niciunul", () => {
    const rows = portalNotices([
      { day: "2026-12-23", kind: "republished", listings: 0, portals: null, errors: 5, at: time(9, 0, 23), unread: true },
      { day: "2026-12-22", kind: "republished", listings: 0, portals: null, errors: 1, at: time(9, 0), unread: false },
      { day: "2026-12-21", kind: "republished", listings: 0, portals: null, errors: 0, at: time(9, 0, 21), unread: false },
      { day: "2026-12-21", kind: "published", listings: 0, portals: 1, errors: 0, at: time(8, 0, 21), unread: false },
    ]);
    expect(rows).toEqual([
      { id: "portal-2026-12-23-republished", title: "Nicio republicare reușită", body: "Republicarea s-a încheiat cu 5 erori.", at: time(9, 0, 23), unread: true, failed: true },
      { id: "portal-2026-12-22-republished", title: "Nicio republicare reușită", body: "Republicarea s-a încheiat cu o eroare.", at: time(9, 0), unread: false, failed: true },
    ]);
  });

  test("numărul de lângă „Portaluri”: necititele de pe portaluri, când rândurile pe zile țin locul cardului de sus", () => {
    expect(portalTabCount({ total: 40, unread: 12 }, days)).toBe("12");
    expect(portalTabCount({ total: 40, unread: 1 }, [])).toBe("1");
    expect(portalTabCount({ total: 40, unread: 0 }, days)).toBeNull();
    expect(portalTabCount({ total: 400, unread: 190 }, days)).toBe("99+");
    // an older server keeps the summary row, which carries the count
    expect(portalTabCount({ total: 40, unread: 12 }, null)).toBeNull();
    expect(portalTabCount({ total: 40, unread: 12 }, undefined)).toBeNull();
    expect(portalTabCount(null, days)).toBeNull();
    expect(portalTabCount(undefined, days)).toBeNull();
  });

  test("cu rândurile pe zile de la server, cardul „Portaluri” de sus nu mai apare", () => {
    expect(portalSummary("main", { total: 5, unread: 2 }, days)).toBeNull();
    expect(portalSummary("main", { total: 5, unread: 2 }, [])).toBeNull();
    expect(portalSummary("main", { total: 5, unread: 2 }, null)).not.toBeNull();
    expect(portalSummary("main", { total: 5, unread: 2 })).not.toBeNull();
  });
});

describe("titlul scurt, detaliul și tonul unei notificări (NT1)", () => {
  const long = notice("n", { kind: "portal", title: "Anunțul „Garsonieră „de lux” pentru investiție | Comision 0%: mutare imediată” este publicat pe Housera" });
  test("se arată ce trimite CRM-ul, iar textul salvat rămâne neatins", () => {
    const sent = { ...long, display: { title: "Publicat pe Housera", detail: "Garsonieră „de lux” pentru investiție | Comision 0%: mutare imediată", tone: "success" as const } };
    expect(noticeDisplay(sent)).toEqual({ title: "Publicat pe Housera", detail: "Garsonieră „de lux” pentru investiție | Comision 0%: mutare imediată", tone: "success" });
    expect(sent.title).toBe(long.title);
  });
  test("un server mai vechi, fără câmp: titlul și textul întregi, ton neutru", () => {
    expect(noticeDisplay(long)).toEqual({ title: long.title, detail: null, tone: "neutral" });
    expect(noticeDisplay(notice("v", { title: "Lead nou", body: "  Mesaj  " }))).toEqual({ title: "Lead nou", detail: "Mesaj", tone: "neutral" });
  });
  test("titlu gol sau ton necunoscut de la server: nimic nu se pierde", () => {
    expect(noticeDisplay({ ...long, body: "Text", display: { title: "  ", detail: null, tone: "info" } })).toEqual({ title: long.title, detail: "Text", tone: "neutral" });
    expect(noticeDisplay({ ...long, display: { title: "Ceva nou", detail: " ", tone: "__unknown__" } }).tone).toBe("neutral");
    expect(noticeDisplay({ ...long, display: { title: "Ceva nou", detail: " ", tone: "__unknown__" } }).detail).toBeNull();
  });
  test("tonul se vede și din forma pictogramei și se spune în cuvinte", () => {
    expect(noticeToneIcon("success", "portal")).toBe("checkcircle");
    expect(noticeToneIcon("error", "portal")).toBe("alert");
    expect(noticeToneIcon("info", "portal")).toBe("info");
    expect(noticeToneIcon("info", "match")).toBe("sparkles");
    expect(noticeToneIcon("info", "lead")).toBe("userplus");
    expect(noticeToneIcon("neutral", "portal")).toBe("globe");
    expect(NOTICE_TONE_LABEL).toMatchObject({ success: "Reușită", error: "Eroare", info: "Informare" });
  });
});
