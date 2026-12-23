import { describe, expect, it } from "bun:test";

import { badgeText, type Conversation, NO_COUNTS, findConversations, inboxTime, messageTime, noticeRoute, sentLabel, splitName, threadTarget } from "./inbox";

const conv = (over: Partial<Conversation>): Conversation => ({ phone: "+40722123456", name: "Ștefan Țăranu", waName: null, contactId: null, leadId: null, lastAt: null, unread: 0, lastText: "", lastMine: false, lastStatus: "sent", ...over });
const NOW = new Date(2026, 11, 20, 10, 0);

describe("inbox", () => {
  it("fără date, nimic nu așteaptă", () => {
    expect(NO_COUNTS.newLeads).toBe(0);
    expect(NO_COUNTS.oldestNewLeadAt).toBeNull();
    expect(NO_COUNTS.newMatches).toBe(0);
    expect(NO_COUNTS).toMatchObject({ notifications: 0, whatsapp: 0, whatsappConnected: false });
  });

  it("caută după nume fără diacritice sau după cifrele numărului", () => {
    const list = [conv({}), conv({ phone: "+40755550101", name: "+40755550101", waName: "Ioana" })];
    expect(findConversations(list, "stefan tar")).toHaveLength(1);
    expect(findConversations(list, "ioana")[0]?.phone).toBe("+40755550101");
    expect(findConversations(list, "0755 55")).toHaveLength(1);
    expect(findConversations(list, " ")).toHaveLength(2);
  });

  it("arată ora azi și ziua altfel", () => {
    expect(inboxTime(new Date(2026, 11, 20, 9, 5).toISOString(), NOW)).toBe("09:05");
    expect(inboxTime(new Date(2026, 11, 18, 9, 5).toISOString(), NOW)).toBe("18.12");
    expect(messageTime(new Date(2026, 11, 18, 9, 5).toISOString(), NOW)).toBe("18.12, 09:05");
    expect(inboxTime(null, NOW)).toBe("");
  });

  it("starea mesajului are cuvintele de pe site", () => {
    expect(sentLabel("pending", true)).toBe("Se trimite…");
    expect(sentLabel("failed", true)).toBe("Eșuat");
    expect(sentLabel("failed", false)).toBe("Netrimis");
    expect(sentLabel("__unknown__" as never, false)).toBe("Trimis");
  });

  it("notificarea deschide ecranul ei sau nimic", () => {
    expect(noticeRoute({ screen: "portals", id: "a" })).toEqual({ pathname: "/property-portals", params: { id: "a" } });
    expect(noticeRoute({ screen: "leads", id: null })).toEqual({ pathname: "/leads" });
    expect(noticeRoute({ screen: "property", id: null })).toBeNull();
    expect(noticeRoute(null)).toBeNull();
  });

  it("ținta conversației, numele și insigna", () => {
    expect(threadTarget({ leadId: "x", phone: "1" })).toEqual({ leadId: "x" });
    expect(threadTarget({})).toBeNull();
    expect(splitName("Viorel Popescu Ion")).toEqual({ first: "Viorel", last: "Popescu Ion" });
    expect(badgeText(0)).toBeNull();
    expect(badgeText(12)).toBe("9+");
  });
});
