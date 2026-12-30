import net from "node:net";
import tls from "node:tls";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoRealEmailAttempts, RealEmailBlockedError, realEmailTarget, takeBlockedEmailAttempts } from "./block-real-email";

afterEach(() => { vi.unstubAllGlobals(); });

describe("blocarea emailurilor reale în teste", () => {
  it("este încărcată de fiecare configurare de teste din proiect", () => {
    const configs = ["vite.config.ts", ...readdirSync(".").filter(name => /^vitest.*\.config\.[cm]?[jt]s$/.test(name))];
    expect(configs.length).toBeGreaterThan(1);
    for (const file of configs) expect(readFileSync(file, "utf8"), file).toContain('setupFiles: ["./src/test/block-real-email.ts"]');
  });

  it.each([
    ["Mailgun", "https://api.eu.mailgun.net/v3/mg.example.org/messages"],
    ["Mailgun SUA", "https://api.mailgun.net/v3/mg.example.org/messages"],
    ["Gmail prin conector", "https://connector-gateway.lovable.dev/google_mail/gmail/v1/users/me/messages/send"],
    ["Gmail direct", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"],
    ["emailurile platformei", "https://api.lovable.dev/v1/messaging/email/send"],
    ["Resend", "https://api.resend.com/emails"],
  ])("refuză trimiterea prin %s și pică testul chiar dacă eroarea e înghițită", async (_name, url) => {
    await expect(fetch(url, { method: "POST", body: "{}" })).rejects.toBeInstanceOf(RealEmailBlockedError);
    // The sender may swallow the refusal; the hook that runs after every test still fails it.
    expect(() => assertNoRealEmailAttempts()).toThrow(/Trimitere reală de email blocată/);
    expect(takeBlockedEmailAttempts()).toEqual([]);
  });

  it("canalele reale din cod sunt toate acoperite", () => {
    const gmail = readFileSync("src/lib/gmail/gmail-workspace.server.ts", "utf8");
    const gateway = /GATEWAY_BASE_URL\s*=\s*"([^"]+)"/.exec(gmail)?.[1];
    const connector = /CONNECTOR_ID\s*=\s*"([^"]+)"/.exec(gmail)?.[1];
    expect(gateway && connector).toBeTruthy();
    expect(realEmailTarget(`${gateway}/${connector}/gmail/v1/users/me/messages/send`)).not.toBeNull();
    // ML1 — e-mailurile de serviciu pleacă prin Lovable Emails; adresa serviciului este și ea refuzată în teste.
    expect(readFileSync("src/lib/service-email.server.ts", "utf8")).toContain("@lovable.dev/email-js");
    expect(realEmailTarget("https://api.lovable.dev/v1/messaging/email/send")).not.toBeNull();
  });

  it("refuză conexiunile SMTP, simple și criptate", () => {
    for (const port of [25, 465, 587, 2525]) expect(() => net.connect({ host: "127.0.0.1", port }), String(port)).toThrow(RealEmailBlockedError);
    expect(() => net.connect(587, "127.0.0.1")).toThrow(RealEmailBlockedError);
    expect(() => tls.connect({ host: "127.0.0.1", port: 465 })).toThrow(RealEmailBlockedError);
    expect(takeBlockedEmailAttempts()).toHaveLength(6);
  });

  it("lasă să treacă trimiterile simulate și cererile care nu sunt email", async () => {
    const simulated = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", simulated);
    await fetch("https://api.eu.mailgun.net/v3/mg.example.org/messages", { method: "POST" });
    expect(simulated).toHaveBeenCalledTimes(1);
    expect(realEmailTarget("https://www.habitoo.ro/oferta/abc")).toBeNull();
    expect(realEmailTarget("https://connector-gateway.lovable.dev/slack/api/chat.postMessage")).toBeNull();
    expect(() => assertNoRealEmailAttempts()).not.toThrow();
  });
});
