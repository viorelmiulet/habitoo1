import { describe, expect, it } from "vitest";

import { InboxCounts } from "@/lib/api-schemas/mobile";

const old = { notifications: 2, whatsapp: 1, whatsappConnected: true };

describe("InboxCounts", () => {
  it("acceptă numărătorile pentru „Te așteaptă”", () => {
    const value = { ...old, newLeads: 3, oldestNewLeadAt: "2026-12-23T08:15:00.000Z", newMatches: 4 };
    expect(InboxCounts.parse(value)).toEqual(value);
  });

  it("cel mai vechi lead nou poate lipsi", () => {
    const parsed = InboxCounts.parse({ ...old, newLeads: 0, oldestNewLeadAt: null, newMatches: 0 });
    expect(parsed.oldestNewLeadAt).toBeNull();
  });

  it("păstrează câmpurile vechi și cere o dată ISO", () => {
    expect(Object.keys(InboxCounts.shape).slice(0, 3)).toEqual(["notifications", "whatsapp", "whatsappConnected"]);
    expect(InboxCounts.safeParse({ ...old, newLeads: 1, oldestNewLeadAt: "ieri", newMatches: 0 }).success).toBe(false);
    expect(InboxCounts.safeParse(old).success).toBe(false);
  });
});
