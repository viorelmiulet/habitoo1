// HA1 — o salvare eșuată nu mai este ignorată: se înregistrează, iar actualizările se reîncearcă o dată.
import { beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ insert: async (row: Record<string, unknown>) => { audit.rows.push(row); return { error: null }; } }) },
}));

import { savedOrReported } from "./saved";

const ORG = "00000000-0000-4000-8000-000000000001";
beforeEach(() => { audit.rows.length = 0; vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("HA1: salvări verificate", () => {
  it("o salvare reușită nu înregistrează nimic", async () => {
    expect(await savedOrReported("test.ok", async () => ({ error: null }), { organizationId: ORG })).toBe(true);
    expect(await savedOrReported("test.fara_rezultat", async () => undefined)).toBe(true);
    expect(audit.rows).toEqual([]);
  });

  it("o inserare eșuată nu se repetă și ajunge în jurnal", async () => {
    const run = vi.fn(async () => ({ error: { message: "eroare inventată" } }));
    expect(await savedOrReported("test.insert", run, { organizationId: ORG })).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
    expect(audit.rows).toEqual([expect.objectContaining({ organization_id: ORG, action: "ai.storage.failed", new_values: { what: "test.insert", error: "eroare inventată" } })]);
  });

  it("o actualizare se reîncearcă o dată; dacă a doua reușește, nu rămâne nicio eroare", async () => {
    const run = vi.fn().mockResolvedValueOnce({ error: { message: "blocaj inventat" } }).mockResolvedValueOnce({ error: null });
    expect(await savedOrReported("test.update", run, { organizationId: ORG, retry: true })).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect(audit.rows).toEqual([]);
  });

  it("o excepție nu ajunge la apelant", async () => {
    expect(await savedOrReported("test.throw", async () => { throw new Error("cădere inventată"); })).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
