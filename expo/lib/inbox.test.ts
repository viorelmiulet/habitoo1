import { describe, expect, it } from "bun:test";

import { badgeText, NO_COUNTS, noticeRoute, splitName } from "./inbox";

describe("inbox", () => {
  it("fără date, nimic nu așteaptă", () => {
    expect(NO_COUNTS.newLeads).toBe(0);
    expect(NO_COUNTS.oldestNewLeadAt).toBeNull();
    expect(NO_COUNTS.newMatches).toBe(0);
    expect(NO_COUNTS).toMatchObject({ notifications: 0, whatsapp: 0, whatsappConnected: false });
  });

  it("notificarea deschide ecranul ei sau nimic", () => {
    expect(noticeRoute({ screen: "portals", id: "a" })).toEqual({ pathname: "/property-portals", params: { id: "a" } });
    expect(noticeRoute({ screen: "leads", id: null })).toEqual({ pathname: "/leads" });
    expect(noticeRoute({ screen: "property", id: null })).toBeNull();
    expect(noticeRoute(null)).toBeNull();
  });

  it("numele și insigna", () => {
    expect(splitName("Viorel Popescu Ion")).toEqual({ first: "Viorel", last: "Popescu Ion" });
    expect(badgeText(0)).toBeNull();
    expect(badgeText(12)).toBe("9+");
  });
});
