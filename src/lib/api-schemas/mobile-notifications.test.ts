import { describe, expect, it } from "vitest";

import { ListNotificationsInput, ListNotificationsOutput } from "@/lib/api-schemas/mobile";

const notification = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "lead" as const,
  title: "Lead nou",
  body: null,
  createdAt: "2026-12-23T10:00:00.000Z",
  read: false,
  opens: null,
  webUrl: null,
};

describe("lista de notificări a telefonului", () => {
  it("filtrul acceptă doar cele trei valori și poate lipsi", () => {
    for (const filter of ["main", "unread", "portal"]) expect(ListNotificationsInput.parse({ filter })).toEqual({ filter });
    expect(ListNotificationsInput.parse({})).toEqual({});
    expect(ListNotificationsInput.parse({ offset: 30 })).toEqual({ offset: 30 });
    for (const filter of ["all", "read", "", null, 1]) expect(ListNotificationsInput.safeParse({ filter }).success).toBe(false);
  });

  it("rezumatul de portal poate fi null sau două numere", () => {
    const page = { notifications: [notification], hasMore: false, unread: 4, portalDays: null };
    expect(ListNotificationsOutput.parse({ ...page, portal: null }).portal).toBeNull();
    expect(ListNotificationsOutput.parse({ ...page, portal: { total: 14, unread: 3 } }).portal).toEqual({ total: 14, unread: 3 });
    expect(ListNotificationsOutput.safeParse({ ...page, portal: { total: 14 } }).success).toBe(false);
    expect(ListNotificationsOutput.safeParse({ ...page, portal: { total: "14", unread: 3 } }).success).toBe(false);
  });

  it("câmpurile vechi rămân", () => {
    expect(Object.keys(ListNotificationsOutput.shape)).toEqual(["notifications", "hasMore", "unread", "portal", "portalDays"]);
    expect(Object.keys(ListNotificationsInput.shape)).toEqual(["offset", "filter"]);
  });
});
