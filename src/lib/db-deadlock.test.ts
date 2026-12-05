import { describe, expect, it, vi } from "vitest";
import { DEADLOCK_BUSY_MESSAGE, DEADLOCK_MAX_RETRIES, deadlockRetryDelayMs, isDeadlockError, withDeadlockRetry } from "./db-deadlock";

const deadlock = { code: "40P01", message: "deadlock detected" };
const quiet = { sleep: async () => undefined, random: () => 0.5 };

describe("reîncercarea la blocaj reciproc (40P01)", () => {
  it("recunoaște eroarea după cod sau după mesaj", () => {
    expect(isDeadlockError(deadlock)).toBe(true);
    expect(isDeadlockError(new Error("deadlock detected"))).toBe(true);
    expect(isDeadlockError({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isDeadlockError(null)).toBe(false);
  });

  it("reușește la a doua încercare când prima întoarce 40P01", async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ data: null, error: deadlock })
      .mockResolvedValueOnce({ data: ["storia"], error: null });
    const sleep = vi.fn(async () => undefined);
    const out = await withDeadlockRetry(run, { sleep, random: () => 0.5 });
    expect(out).toEqual({ data: ["storia"], error: null });
    expect(run).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("reîncearcă și eroarea aruncată", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("deadlock detected")).mockResolvedValueOnce("ok");
    await expect(withDeadlockRetry(run, quiet)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("după 3 reîncercări eșuate arată mesajul în română, nu eroarea bazei de date", async () => {
    const run = vi.fn().mockResolvedValue({ data: null, error: deadlock });
    await expect(withDeadlockRetry(run, quiet)).rejects.toThrow(DEADLOCK_BUSY_MESSAGE);
    expect(DEADLOCK_BUSY_MESSAGE).toBe("Anunțul se actualizează deja pe portaluri. Încearcă din nou peste câteva secunde.");
    expect(run).toHaveBeenCalledTimes(1 + DEADLOCK_MAX_RETRIES);
    expect(DEADLOCK_MAX_RETRIES).toBe(3);
  });

  it("alte erori trec neschimbate, fără reîncercare", async () => {
    const other = { data: null, error: { code: "23505", message: "duplicate key" } };
    const run = vi.fn().mockResolvedValue(other);
    await expect(withDeadlockRetry(run, quiet)).resolves.toBe(other);
    expect(run).toHaveBeenCalledTimes(1);
    const thrown = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(withDeadlockRetry(thrown, quiet)).rejects.toThrow("boom");
    expect(thrown).toHaveBeenCalledTimes(1);
  });

  it("pauza este scurtă, aleatorie și crește cu încercarea", () => {
    expect(deadlockRetryDelayMs(1, () => 0)).toBe(80);
    expect(deadlockRetryDelayMs(1, () => 1)).toBe(330);
    expect(deadlockRetryDelayMs(3, () => 1)).toBeLessThan(1000);
    expect(deadlockRetryDelayMs(1, () => 0.2)).not.toBe(deadlockRetryDelayMs(1, () => 0.8));
  });
});
