import { afterEach, expect, it, vi } from "vitest";
import { withOwnerListingsTimeout } from "./owner-listings-timeout";

afterEach(() => vi.useRealTimers());

it("stops waiting exactly at 15 seconds, not before", async () => {
  vi.useFakeTimers();
  let settled = false;
  const result = withOwnerListingsTimeout(new Promise<never>(() => {}));
  const check = expect(result).rejects.toThrow("15 secunde");
  void result.catch(() => { settled = true; });
  await vi.advanceTimersByTimeAsync(14_999);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await check;
  expect(settled).toBe(true);
});

it("preserves errors and clears the deadline on success/failure", async () => {
  vi.useFakeTimers();
  await expect(withOwnerListingsTimeout(Promise.resolve(42))).resolves.toBe(42);
  await expect(withOwnerListingsTimeout(Promise.reject(new Error("Eroare de încărcare")))).rejects.toThrow("Eroare de încărcare");
  expect(vi.getTimerCount()).toBe(0);
});