import { describe, expect, it } from "vitest";

import { InboxCounts, ListNotificationsOutput, PortalDay } from "@/lib/api-schemas/mobile";

import { TO_SIGN_STATUSES, toSignCount, bucharestDay, portalDayGroups, portalDayKind, republishBatchId, type PortalDayRow, isPortalNotificationType, MOBILE_WHATSAPP_NOT_CONNECTED, NON_PORTAL_NOTIFICATION_FILTER, notificationKind, PORTAL_NOTIFICATION_PATTERN, notificationOpens, notificationWebUrl, toMobileThread, whatsappStatus, whatsappTarget } from "./mobile-inbox";

const ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const NOW = Date.parse("2026-12-20T10:00:00Z");
const view = (over: Record<string, unknown> = {}) => ({ userId: "u", provider: "web_gateway" as const, connected: true, phone: "+40722123456", lastInboundAt: null, unread: 2, messages: [], ...over });

describe("notificările pe telefon", () => {
  it("duc la ecranul potrivit din telefon", () => {
    expect(notificationOpens(`/app/properties/${ID}?tab=publishing`)).toEqual({ screen: "portals", id: ID });
    expect(notificationOpens(`/app/properties/${ID}`)).toEqual({ screen: "property", id: ID });
    expect(notificationOpens(`/app/requests/${ID}`)).toEqual({ screen: "request", id: ID });
    expect(notificationOpens("/app/leads")).toEqual({ screen: "leads", id: null });
    expect(notificationOpens(`/app/leads?lead=${ID}`)).toEqual({ screen: "lead", id: ID });
  });

  it("paginile fără ecran pe telefon se deschid pe site, niciodată spre alt domeniu", () => {
    expect(notificationOpens("/app/collaboration")).toBeNull();
    expect(notificationOpens(`/app/properties?republicare=${ID}`)).toBeNull();
    expect(notificationWebUrl("https://crm.example/", "/app/collaboration")).toBe("https://crm.example/app/collaboration");
    expect(notificationWebUrl("https://crm.example", "//evil.example/x")).toBeNull();
    expect(notificationWebUrl("https://crm.example", "https://evil.example")).toBeNull();
    expect(notificationWebUrl("https://crm.example", null)).toBeNull();
  });

  it("grupează tipurile pentru pictogramă", () => {
    expect(notificationKind("lead")).toBe("lead");
    expect(notificationKind("active_match")).toBe("match");
    expect(notificationKind("portal_failure")).toBe("portal");
    expect(notificationKind("subscription")).toBe("other");
    expect(notificationKind(null)).toBe("other");
  });
});

describe("WhatsApp pe telefon", () => {
  it("prin cod QR agentul scrie oricând", () => {
    const t = toMobileThread(view(), NOW);
    expect(t).toMatchObject({ canWrite: true, notice: null, viaQr: true, unread: 2 });
  });

  it("conexiunea oficială scrie doar în fereastra de 24 de ore", () => {
    const inside = toMobileThread(view({ provider: "cloud_api", lastInboundAt: "2026-12-19T11:00:00Z" }), NOW);
    expect(inside.canWrite).toBe(true);
    const outside = toMobileThread(view({ provider: "cloud_api", lastInboundAt: "2026-12-19T09:00:00Z" }), NOW);
    expect(outside.canWrite).toBe(false);
    expect(outside.notice).toContain("Fereastra de 24 de ore a expirat");
  });

  it("fără conexiune sau fără număr nu se poate scrie", () => {
    expect(toMobileThread(view({ connected: false }), NOW)).toMatchObject({ canWrite: false, notice: MOBILE_WHATSAPP_NOT_CONNECTED });
    expect(toMobileThread(view({ phone: null }), NOW).canWrite).toBe(false);
  });

  it("mesajele păstrează sensul, starea și originea", () => {
    const t = toMobileThread(
      view({
        messages: [
          { id: "1", direction: "inbound", origin: "webhook", body: null, messageType: "image", templateName: null, status: "received", at: "2026-12-20T09:00:00+02:00", error: null },
          { id: "2", direction: "outbound", origin: "phone_app", body: "Bună", messageType: "text", templateName: null, status: "accepted", at: "x", error: null },
        ],
      }),
      NOW,
    );
    expect(t.messages[0]).toMatchObject({ mine: false, text: "[image]", at: "2026-12-20T07:00:00.000Z" });
    expect(t.messages[1]).toMatchObject({ mine: true, fromPhone: true, status: "sent", at: null });
  });

  it("stările și ținta", () => {
    expect(whatsappStatus("unknown")).toBe("sent");
    expect(whatsappStatus("failed")).toBe("failed");
    expect(whatsappTarget({ leadId: ID })).toEqual({ leadId: ID });
    expect(whatsappTarget({ phone: "0722 123 456" })).toEqual({ phone: "0722 123 456" });
  });
});

describe("ce înseamnă „de portal”", () => {
  const types = ["lead", "active_match", "portal", "portal_failure", "portal_republish_done", "support_ticket", null, undefined, ""];

  it("regula folosită de filtru dă același rezultat ca notificationKind", () => {
    // Filtrul din baza de date aplică tiparul cu `~`; aici îl aplicăm la fel, ca expresie regulată.
    const pattern = new RegExp(PORTAL_NOTIFICATION_PATTERN);
    for (const type of types) {
      const byKind = notificationKind(type) === "portal";
      expect(isPortalNotificationType(type)).toBe(byKind);
      expect(typeof type === "string" && pattern.test(type)).toBe(byKind);
    }
    expect(types.filter((type) => isPortalNotificationType(type))).toEqual(["portal", "portal_failure", "portal_republish_done"]);
  });

  it("un tip care doar seamănă nu este de portal", () => {
    for (const type of ["portals", "portalx_done", "my_portal", "Portal", " portal"]) {
      expect(isPortalNotificationType(type)).toBe(false);
      expect(notificationKind(type)).not.toBe("portal");
    }
  });

  it("filtrul celor care nu sunt de portal păstrează notificările fără tip și folosește același tipar", () => {
    expect(NON_PORTAL_NOTIFICATION_FILTER).toBe(`type.is.null,type.not.match."${PORTAL_NOTIFICATION_PATTERN}"`);
  });
});

describe("notificările de portal pe zile (PT1a)", () => {
  // 24 decembrie 2026, 12:00 în România (iarna, UTC+2).
  const PT_NOW = Date.parse("2026-12-24T10:00:00Z");
  const P1 = "11111111-1111-4111-8111-111111111111";
  const P2 = "22222222-2222-4222-8222-222222222222";
  const P3 = "33333333-3333-4333-8333-333333333333";
  const B1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const B2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const B3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  let seq = 0;
  const row = (over: Partial<PortalDayRow>): PortalDayRow => ({ id: `n${++seq}`, type: "portal_failure", link: null, read_at: "2026-12-24T09:00:00Z", created_at: "2026-12-24T08:00:00Z", portal_property_id: null, portal_key: null, ...over });
  const none = new Map<string, { succeeded: number; failed: number }>();

  it("schema: portalDays poate fi null, iar un grup are exact câmpurile stabilite", () => {
    const base = { notifications: [], hasMore: false, unread: 0, portal: null };
    expect(ListNotificationsOutput.parse({ ...base, portalDays: null }).portalDays).toBeNull();
    expect(ListNotificationsOutput.safeParse(base).success).toBe(false);
    expect(Object.keys(PortalDay.shape).sort()).toEqual(["at", "day", "errors", "kind", "listings", "portals", "unread"]);
    expect(PortalDay.shape.kind.options).toEqual(["failed", "republished", "published"]);
    const group = { day: "2026-12-24", kind: "failed", listings: 2, portals: null, errors: 0, at: "2026-12-24T08:00:00.000Z", unread: true };
    expect(ListNotificationsOutput.parse({ ...base, portalDays: [{ ...group, extra: 1 }] }).portalDays).toEqual([group]);
    expect(PortalDay.safeParse({ ...group, kind: "scheduled" }).success).toBe(false);
    expect(PortalDay.safeParse({ ...group, portals: undefined }).success).toBe(false);
    expect(PortalDay.safeParse({ ...group, day: "24.12.2026" }).success).toBe(false);
  });

  it("felul fiecărui tip; restul nu intră în niciun grup", () => {
    expect(["portal_failure", "portal_publish_error", "portal_schedule_failed"].map(portalDayKind)).toEqual(["failed", "failed", "failed"]);
    expect(portalDayKind("portal_republish_done")).toBe("republished");
    expect(portalDayKind("portal_published")).toBe("published");
    for (const type of ["portal", "portal_info", "portal_schedule_executed", "portal_publish_done", "portal_activation_request", "lead", null]) expect(portalDayKind(type)).toBeNull();
  });

  it("două zile, trei feluri, anunțuri repetate numărate o dată", () => {
    const reports = new Map([[B1, { succeeded: 80, failed: 0 }]]);
    const groups = portalDayGroups(
      [
        row({ portal_property_id: P1, portal_key: "storia", created_at: "2026-12-24T08:00:00Z", read_at: null }),
        row({ portal_property_id: P1, portal_key: "imobiliare", created_at: "2026-12-24T07:00:00Z" }),
        row({ portal_property_id: P2, portal_key: "storia", created_at: "2026-12-24T06:00:00Z" }),
        row({ type: "portal_published", link: `/app/properties/${P3}?tab=publishing`, portal_key: "housera", created_at: "2026-12-24T05:00:00Z" }),
        row({ type: "portal_republish_done", link: `/app/properties?republicare=${B1}`, created_at: "2026-12-23T09:00:00Z" }),
        row({ portal_property_id: P3, portal_key: "storia", created_at: "2026-12-23T08:00:00Z" }),
        row({ type: "portal_info", portal_property_id: P1, portal_key: "storia" }),
        row({ type: "portal_schedule_executed", link: `/app/properties/${P1}` }),
        row({ type: "portal", link: `/app/properties/${P1}` }),
        row({ type: "lead", link: "/app/leads" }),
      ],
      reports,
      PT_NOW,
    );
    expect(groups).toEqual([
      { day: "2026-12-24", kind: "failed", listings: 2, portals: 2, errors: 0, at: "2026-12-24T08:00:00.000Z", unread: true },
      { day: "2026-12-24", kind: "published", listings: 1, portals: 1, errors: 0, at: "2026-12-24T05:00:00.000Z", unread: false },
      { day: "2026-12-23", kind: "republished", listings: 80, portals: null, errors: 0, at: "2026-12-23T09:00:00.000Z", unread: false },
      { day: "2026-12-23", kind: "failed", listings: 1, portals: 1, errors: 0, at: "2026-12-23T08:00:00.000Z", unread: false },
    ]);
    expect(portalDayGroups([row({ portal_property_id: P1, portal_key: "storia", read_at: null }), row({ type: "portal_published", portal_property_id: P2, portal_key: "housera" })], none, PT_NOW, { unreadOnly: true }).map((g) => g.kind)).toEqual(["failed"]);
  });

  it("portal_failure fără anunț nu intră; anunțul vine din coloană, apoi din link", () => {
    expect(portalDayGroups([row({ link: "/app/settings?tab=portals", portal_key: "storia", read_at: null })], none, PT_NOW)).toEqual([]);
    const groups = portalDayGroups(
      [
        row({ link: "/app/settings?tab=portals", portal_key: "storia", read_at: null }),
        row({ link: `/app/properties/${P1}?tab=publishing`, portal_key: "storia" }),
        row({ portal_property_id: P1.toUpperCase(), link: `/app/properties/${P2}`, portal_key: "storia" }),
      ],
      none,
      PT_NOW,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ kind: "failed", listings: 1, portals: 1, unread: false });
  });

  it("portal_key lipsă la o notificare face portals null", () => {
    const groups = portalDayGroups([row({ portal_property_id: P1, portal_key: "storia" }), row({ type: "portal_schedule_failed", link: `/app/properties/${P2}` })], none, PT_NOW);
    expect(groups).toEqual([expect.objectContaining({ kind: "failed", listings: 2, portals: null })]);
  });

  it("două republicări în aceeași zi se adună, cu erori; fără raport citit nu intră", () => {
    const link = (id: string) => `/app/properties?republicare=${id}`;
    const reports = new Map([[B1, { succeeded: 516, failed: 5 }], [B2, { succeeded: 80, failed: 2 }]]);
    const rows = [
      row({ type: "portal_republish_done", link: link(B1), created_at: "2026-12-24T06:00:00Z" }),
      row({ type: "portal_republish_done", link: link(B2), created_at: "2026-12-24T09:00:00Z", read_at: null }),
      row({ type: "portal_republish_done", link: link(B1), created_at: "2026-12-24T06:30:00Z" }),
      row({ type: "portal_republish_done", link: link(B3), created_at: "2026-12-24T09:30:00Z" }),
      row({ type: "portal_republish_done", link: "/app/properties", created_at: "2026-12-24T09:40:00Z" }),
    ];
    expect(portalDayGroups(rows, reports, PT_NOW)).toEqual([{ day: "2026-12-24", kind: "republished", listings: 596, portals: null, errors: 7, at: "2026-12-24T09:00:00.000Z", unread: true }]);
    expect(portalDayGroups(rows, none, PT_NOW)).toEqual([]);
    expect(republishBatchId(link(B1.toUpperCase()))).toBe(B1);
    expect(republishBatchId(`/app/leads?republicare=${B1}`)).toBeNull();
    expect(republishBatchId("/app/properties?republicare=x")).toBeNull();
  });

  it("23:30 și 00:30 ora României sunt zile diferite", () => {
    expect(bucharestDay("2026-12-22T21:30:00Z")).toBe("2026-12-22");
    expect(bucharestDay("2026-12-22T22:30:00Z")).toBe("2026-12-23");
    expect(bucharestDay("2026-07-01T21:30:00Z")).toBe("2026-07-02");
    expect(bucharestDay("nu e dată")).toBeNull();
    const groups = portalDayGroups([row({ portal_property_id: P1, portal_key: "storia", created_at: "2026-12-22T21:30:00Z" }), row({ portal_property_id: P1, portal_key: "storia", created_at: "2026-12-22T22:30:00Z" })], none, PT_NOW);
    expect(groups.map((g) => [g.day, g.listings])).toEqual([["2026-12-23", 1], ["2026-12-22", 1]]);
  });

  it("doar ultimele 7 zile din România și cel mult 14 grupuri, cele mai noi întâi", () => {
    const rows: PortalDayRow[] = [];
    const reports = new Map<string, { succeeded: number; failed: number }>();
    for (let d = 0; d < 9; d++) {
      const at = (hour: number) => new Date(PT_NOW - d * 86_400_000 - hour * 3_600_000).toISOString();
      const batch = `dddddddd-dddd-4ddd-8ddd-00000000000${d}`;
      reports.set(batch, { succeeded: 10, failed: 0 });
      rows.push(row({ portal_property_id: P1, portal_key: "storia", created_at: at(1) }));
      rows.push(row({ type: "portal_published", portal_property_id: P2, portal_key: "housera", created_at: at(2) }));
      rows.push(row({ type: "portal_republish_done", link: `/app/properties?republicare=${batch}`, created_at: at(3) }));
    }
    const all = portalDayGroups(rows, reports, PT_NOW);
    expect(all).toHaveLength(14);
    expect(all[0]).toMatchObject({ day: "2026-12-24", kind: "failed" });
    expect(all[13]).toMatchObject({ day: "2026-12-20", kind: "published" });
    expect([...new Set(all.map((g) => g.day))]).toEqual(["2026-12-24", "2026-12-23", "2026-12-22", "2026-12-21", "2026-12-20"]);
    const failed = portalDayGroups(rows.filter((r) => r.type === "portal_failure"), reports, PT_NOW);
    expect(failed.map((g) => g.day)).toEqual(["2026-12-24", "2026-12-23", "2026-12-22", "2026-12-21", "2026-12-20", "2026-12-19", "2026-12-18"]);
    expect(portalDayGroups(rows.filter((r) => r.type === "portal_failure"), reports, PT_NOW, { incompleteDay: "2026-12-21" }).map((g) => g.day)).toEqual(["2026-12-24", "2026-12-23", "2026-12-22"]);
  });
});

describe("cifra „de semnat” de pe Acasă", () => {
  const OLD = { notifications: 2, whatsapp: 0, whatsappConnected: false, newLeads: 4, oldestNewLeadAt: null, newMatches: 1 };

  it("numără contractele trimise la semnat și nesemnate complet", async () => {
    expect([...TO_SIGN_STATUSES]).toEqual(["pending_signature", "partially_signed"]);
    expect(await toSignCount(() => Promise.resolve({ count: 3, error: null }))).toBe(3);
    expect(await toSignCount(() => Promise.resolve({ count: 0, error: null }))).toBe(0);
  });

  it("o eroare lasă cifra nespusă, nu zero", async () => {
    expect(await toSignCount(() => Promise.resolve({ count: null, error: { message: "permission denied" } }))).toBeUndefined();
    expect(await toSignCount(() => Promise.resolve({ count: null, error: null }))).toBeUndefined();
    expect(await toSignCount(() => Promise.reject(new Error("timeout")))).toBeUndefined();
    expect(await toSignCount(() => { throw new Error("sincron"); })).toBeUndefined();
  });

  it("câmpul este opțional: răspunsul vechi rămâne valid, iar cel nou îl poartă", () => {
    expect(InboxCounts.parse(OLD)).toEqual(OLD);
    expect(InboxCounts.parse({ ...OLD, toSign: 2 })).toEqual({ ...OLD, toSign: 2 });
    expect(InboxCounts.safeParse({ ...OLD, toSign: "2" }).success).toBe(false);
  });
});
