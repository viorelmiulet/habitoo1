import { describe, expect, it, vi } from "vitest";
import { render } from "@react-email/render";
import { createElement } from "react";
import { TEMPLATES } from "./email-templates/registry";
import { platformRequestText, replyAddress, sendPlatformRequestEmail, type PlatformRequestEmailData } from "./platform-request-email";

const data: PlatformRequestEmailData = {
  subject: "Cerere de test: Agenția Exemplu",
  heading: "Cerere nouă",
  rows: [{ label: "Agenție", value: "Agenția Exemplu" }, { label: "CUI", value: "00000000" }],
  note: "Un text al solicitantului",
  actionLabel: "Vezi cererea",
  actionUrl: "https://crm.habitoo.ro/superadmin/agencies",
};
const delivery = { to: "inbox@example.test", idempotencyKey: "cerere-1", replyTo: "solicitant@example.test" };

describe("emailul „cerere către platformă”", () => {
  it("șablonul înregistrat arată titlul, rândurile, textul și butonul", async () => {
    const entry = TEMPLATES["platform-request"]!;
    expect(typeof entry.subject === "function" ? entry.subject(data) : entry.subject).toBe(data.subject);
    const html = await render(createElement(entry.component, data));
    for (const text of ["Cerere nouă", "Agenție", "Agenția Exemplu", "CUI", "00000000", "Un text al solicitantului", "Vezi cererea"]) expect(html).toContain(text);
    expect(html).toContain('href="https://crm.habitoo.ro/superadmin/agencies"');
    expect(platformRequestText(data)).toBe("Cerere de test: Agenția Exemplu\n\nAgenție: Agenția Exemplu\nCUI: 00000000\n\nUn text al solicitantului\n\nVezi cererea: https://crm.habitoo.ro/superadmin/agencies");
  });

  it("o trimitere reușită se înregistrează cu ora, destinatarul și subiectul", async () => {
    const send = vi.fn().mockResolvedValue({ sent: true });
    const save = vi.fn();
    const result = await sendPlatformRequestEmail(data, delivery, { send, save, now: () => "2026-12-24T20:14:00.000Z" });
    expect(send).toHaveBeenCalledExactlyOnceWith(data, delivery);
    expect(result).toEqual({ status: "sent", sentAt: "2026-12-24T20:14:00.000Z", to: "inbox@example.test", subject: data.subject });
    expect(save).toHaveBeenCalledExactlyOnceWith(result);
  });

  it("o trimitere eșuată se înregistrează ca `failed` și nu aruncă", async () => {
    const save = vi.fn();
    const result = await sendPlatformRequestEmail(data, delivery, { send: async () => { throw new Error("furnizor"); }, save, now: () => "acum" });
    expect(result).toEqual({ status: "failed", sentAt: null, to: "inbox@example.test", subject: data.subject });
    expect(save).toHaveBeenCalledExactlyOnceWith(result);
  });

  it("un destinatar blocat se înregistrează ca `suppressed`, fără o a doua încercare", async () => {
    const send = vi.fn().mockResolvedValue({ sent: false });
    const result = await sendPlatformRequestEmail(data, delivery, { send, save: async () => {}, now: () => "acum" });
    expect(result.status).toBe("suppressed");
    expect(result.sentAt).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("nici dovada care nu se poate scrie nu aruncă", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await sendPlatformRequestEmail(data, delivery, { send: async () => ({ sent: true }), save: async () => { throw new Error("bază"); }, now: () => "acum" });
    expect(result.status).toBe("sent");
    error.mockRestore();
  });

  it("`replyTo` e doar o adresă întreagă", () => {
    expect(replyAddress(" solicitant@example.test ")).toBe("solicitant@example.test");
    for (const bad of [null, undefined, "", "fără-adresă", "a@b", "a b@example.test", "a@example.test, b@example.test"]) expect(replyAddress(bad)).toBeNull();
  });
});

describe("propoziția de sub buton", () => {
  const note = "Răspunsul trimis prin email ajunge direct la utilizator și nu apare în tichet.";
  it("apare după buton, în email și în textul simplu; fără ea, emailul rămâne ca înainte", async () => {
    const entry = TEMPLATES["platform-request"]!;
    const html = await render(createElement(entry.component, { ...data, actionNote: note }));
    expect(html).toContain(note);
    expect(html.indexOf(note)).toBeGreaterThan(html.indexOf("Vezi cererea"));
    expect(platformRequestText({ ...data, actionNote: note }).endsWith(`Vezi cererea: https://crm.habitoo.ro/superadmin/agencies\n\n${note}`)).toBe(true);
    expect(await render(createElement(entry.component, data))).not.toContain(note);
  });
});
