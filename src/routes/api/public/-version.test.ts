// V20 — verificarea de versiune de pe server: „2.0” se citește ca 2.0.0, iar aplicațiile 1.0.0 instalate merg mai departe.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Route } from "./version";

type Handler = (context: { request: Request }) => Promise<Response>;
const get = (Route.options as unknown as { server: { handlers: { GET: Handler } } }).server.handlers.GET;

async function check(appVersion: string | null, platform = "android") {
  const headers = new Headers({ "App-Platform": platform });
  if (appVersion !== null) headers.set("App-Version", appVersion);
  const response = await get({ request: new Request("https://example.test/api/public/version", { headers }) });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("V20 — /api/public/version", () => {
  it.each([
    ["2.0", "android"],
    ["2.0+1789278000", "android"],
    ["2.0.0", "android"],
    ["2.0", "ios"],
    // GP4: versiunea următoare, pe ambele platforme.
    ["2.0.4+1789278004", "android"],
    ["2.0.4", "ios"],
  ])("aplicația %s (%s) e primită, fără actualizare cerută", async (version, platform) => {
    expect(await check(version, platform)).toEqual({ status: 200, body: { allowed: true, updateAvailable: false } });
  });

  it.each([
    ["1.0.0", "android"],
    ["1.0.0+1789277724", "android"],
    ["1.0.0+1789277809", "android"],
    ["1.0.0+1", "ios"],
  ])("aplicația %s (%s) deja instalată merge mai departe, fără actualizare obligatorie", async (version, platform) => {
    const result = await check(version, platform);
    expect(result.status).toBe(200);
    expect(result.body["allowed"]).toBe(true);
  });

  it("o versiune fără ordine sau lipsă nu blochează", async () => {
    expect((await check("doi.zero")).status).toBe(200);
    expect((await check(null)).status).toBe(200);
  });

  it("nu există un prag minim care să oprească versiunea 1.0.0", () => {
    const floor = resolve(process.cwd(), "src/lib/lovable-api-floor.json");
    if (!existsSync(floor)) return;
    const entries = JSON.parse(readFileSync(floor, "utf8")) as Record<string, { min?: string }>;
    for (const [key, entry] of Object.entries(entries)) {
      const [major = 0, minor = 0, patch = 0] = (entry.min ?? "0").split(".").map(Number);
      expect(major * 1e6 + minor * 1e3 + patch, key).toBeLessThanOrEqual(1e6);
    }
  });

  it("versiunea din aplicația de telefon are forma pe care serverul o înțelege", () => {
    const config = JSON.parse(readFileSync(resolve(process.cwd(), "expo/app.json"), "utf8")) as { expo: { version: string } };
    expect(config.expo.version).toBe("2.0.4");
    expect(config.expo.version).toMatch(/^\d+(\.\d+){0,2}$/);
  });
});
