import { describe, expect, it } from "vitest";

import { isPortalNotificationType, MOBILE_WHATSAPP_NOT_CONNECTED, NON_PORTAL_NOTIFICATION_FILTER, notificationKind, PORTAL_NOTIFICATION_PATTERN, notificationOpens, notificationWebUrl, toMobileThread, whatsappStatus, whatsappTarget } from "./mobile-inbox";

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
