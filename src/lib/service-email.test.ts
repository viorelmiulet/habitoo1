/**
 * ML1 — funcția comună de trimitere prin Lovable Emails, cu serviciul simulat: niciun e-mail real nu pleacă.
 * Numai date inventate.
 */
import { describe, expect, it, vi } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  SERVICE_EMAIL_FROM_ADDRESS, SERVICE_EMAIL_MESSAGES, SERVICE_EMAIL_SENDER_DOMAIN, sendServiceEmailCore, serviceEmailKey, serviceTextToHtml,
  type ServiceEmail, type ServiceEmailPayload,
} from "./service-email";
import { OWNER_PDF_ATTACH_MAX_BYTES, sendOwnerReportEmail } from "./owner-reports/deps.server";
import { OWNER_PDF_ATTACHED, ownerBodyWithPdfLink } from "./owner-reports/run.server";

const NOW = Date.parse("2027-01-04T08:00:00Z");
const mail = (over: Partial<ServiceEmail> = {}): ServiceEmail => ({
  to: "Client@Example.com", subject: "Ofertă: Apartament inventat", text: "Bună ziua,\n\nOferta: https://exemplu.test/oferta/abc.\n\nAna\nAgenția Exemplu",
  fromName: "Ana Exemplu", replyTo: "ana@example.com", key: "44444444-4444-4444-8444-444444444444", label: "client-offer", ...over,
});
const refusal = (status: number, code: string | null = null, retryAfterSeconds: number | null = null, retryable = false) =>
  Object.assign(new Error("refuz"), { status, code, retryAfterSeconds, retryable });
/** Serviciul simulat: ține minte cheile primite, ca o reluare cu aceeași cheie să nu trimită a doua oară. */
function service(answers: (unknown | ((p: ServiceEmailPayload) => unknown))[] = []) {
  const calls: ServiceEmailPayload[] = [];
  const delivered = new Set<string>();
  const send = vi.fn(async (p: ServiceEmailPayload) => {
    calls.push(p);
    const next = answers.shift();
    const a = typeof next === "function" ? (next as (p: ServiceEmailPayload) => unknown)(p) : next;
    if (a instanceof Error) throw a;
    delivered.add(p.idempotency_key);
    return (a as { status?: string; send_at?: string } | undefined) ?? {};
  });
  return { send, calls, delivered, deps: { configured: true, send, now: () => NOW } };
}

describe("trimiterea", () => {
  it("păstrează expeditorul, Reply-To, subiectul și conținutul; adresa este a platformei", async () => {
    const s = service();
    expect(await sendServiceEmailCore(mail(), s.deps)).toEqual({ ok: true, status: "sent" });
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toMatchObject({
      to: "client@example.com", from: { name: "Ana Exemplu", address: SERVICE_EMAIL_FROM_ADDRESS }, sender_domain: SERVICE_EMAIL_SENDER_DOMAIN,
      reply_to: "ana@example.com", subject: "Ofertă: Apartament inventat", text: mail().text, purpose: "transactional", label: "client-offer",
      idempotency_key: "44444444-4444-4444-8444-444444444444",
    });
    expect(s.calls[0]!.html).toBe('<p>Bună ziua,</p><p>Oferta: <a href="https://exemplu.test/oferta/abc">https://exemplu.test/oferta/abc</a>.</p><p>Ana<br>Agenția Exemplu</p>');
    expect(s.calls[0]).not.toHaveProperty("send_at");
    expect(s.calls[0]).not.toHaveProperty("attachments");
  });
  it("folosește aceleași domenii ca e-mailurile de cont și de contract", () => {
    const helper = readFileSync("src/lib/email-templates/send-email.ts", "utf8");
    expect(helper).toContain(`SENDER_DOMAIN = "${SERVICE_EMAIL_SENDER_DOMAIN}"`);
    expect(helper).toContain(`FROM_DOMAIN = "${SERVICE_EMAIL_FROM_ADDRESS.split("@")[1]}"`);
  });
  it("textul devine HTML fără marcaj străin", () => {
    expect(serviceTextToHtml('<script>x</script> & "y"')).toBe("<p>&lt;script&gt;x&lt;/script&gt; &amp; &quot;y&quot;</p>");
    expect(serviceTextToHtml("a\nb\n\nc")).toBe("<p>a<br>b</p><p>c</p>");
  });
  it("numele expeditorului nu poate rupe antetul, iar fără nume apare platforma", async () => {
    const s = service();
    await sendServiceEmailCore(mail({ fromName: 'Ana "X" <rau@example.com>\r\nBcc: altcineva@example.com' }), s.deps);
    await sendServiceEmailCore(mail({ fromName: null, key: "alta-cheie" }), s.deps);
    expect(s.calls[0]!.from.name).not.toMatch(/[<>"\r\n]/);
    expect(s.calls[1]!.from).toEqual({ name: "Habitoo CRM", address: SERVICE_EMAIL_FROM_ADDRESS });
  });
  it("cheia rămâne aceeași la reluare și nu poartă adrese", async () => {
    expect(await serviceEmailKey("storia-message:abc-1")).toBe("storia-message:abc-1");
    const hashed = await serviceEmailKey("lead ana@example.com / mesaj 1");
    expect(hashed).toMatch(/^k-[a-f0-9]{64}$/);
    expect(await serviceEmailKey("lead ana@example.com / mesaj 1")).toBe(hashed);
    expect(await serviceEmailKey("lead ana@example.com / mesaj 2")).not.toBe(hashed);
  });
  it("fără cheia platformei sau cu date nevalide nu pleacă nicio cerere", async () => {
    const s = service();
    expect(await sendServiceEmailCore(mail(), { ...s.deps, configured: false })).toEqual({ ok: false, status: "not_configured", message: SERVICE_EMAIL_MESSAGES.notConfigured });
    for (const bad of [mail({ to: "fara-adresa" }), mail({ subject: " " }), mail({ text: "" }), mail({ key: "" }), mail({ replyTo: "nu-e-adresa" })]) {
      expect(await sendServiceEmailCore(bad, s.deps)).toMatchObject({ ok: false, status: "invalid" });
    }
    expect(s.send).not.toHaveBeenCalled();
  });
});

describe("destinatarul dezabonat sau blocat", () => {
  it("este tratat ca atare, cu mesaj clar, fără altă încercare", async () => {
    const s = service([refusal(403, "recipient_suppressed")]);
    const r = await sendServiceEmailCore(mail(), s.deps);
    expect(r).toEqual({ ok: false, status: "blocked", message: SERVICE_EMAIL_MESSAGES.blocked });
    expect(r.ok ? "" : r.message).toContain("s-a dezabonat sau adresa lui este blocată");
    expect(s.send).toHaveBeenCalledTimes(1);
  });
});

describe("limita pe oră", () => {
  it("e-mailul rămâne la serviciu și pleacă mai târziu, cu aceeași cheie", async () => {
    const s = service([refusal(429, null, 900), (p: ServiceEmailPayload) => ({ status: "scheduled", send_at: p.send_at })]);
    const r = await sendServiceEmailCore(mail(), s.deps);
    expect(r).toMatchObject({ ok: true, status: "scheduled", message: SERVICE_EMAIL_MESSAGES.scheduled });
    expect(s.calls).toHaveLength(2);
    expect(s.calls[1]!.idempotency_key).toBe(s.calls[0]!.idempotency_key);
    expect(s.calls[1]!.send_at).toBe(new Date(NOW + 930_000).toISOString());
    expect({ ...s.calls[1], send_at: undefined }).toEqual({ ...s.calls[0], send_at: undefined });
    expect(s.delivered.size).toBe(1);
  });
  it("fără durată de la serviciu, așteaptă cel puțin un minut", async () => {
    const s = service([refusal(429)]);
    await sendServiceEmailCore(mail(), s.deps);
    expect(s.calls[1]!.send_at).toBe(new Date(NOW + 90_000).toISOString());
  });
  it("dacă serviciul nu îl poate ține, este eșec cu durata de așteptare, nu reușită; reluarea trimite o singură dată", async () => {
    const s = service([refusal(429, null, 1200), refusal(429, null, 1200)]);
    const r = await sendServiceEmailCore(mail(), s.deps);
    expect(r).toEqual({ ok: false, status: "rate_limited", retryAfterSeconds: 1200, message: SERVICE_EMAIL_MESSAGES.rateLimited(20) });
    expect(s.delivered.size).toBe(0);
    expect(await sendServiceEmailCore(mail(), s.deps)).toEqual({ ok: true, status: "sent" });
    expect(new Set(s.calls.map((c) => c.idempotency_key)).size).toBe(1);
    expect(s.delivered.size).toBe(1);
  });
});

describe("eșecul nu apare ca reușită", () => {
  it.each([
    ["serviciu oprit", refusal(403, "emails_disabled"), "failed", SERVICE_EMAIL_MESSAGES.disabled],
    ["domeniu neverificat", refusal(403, "domain_not_verified"), "failed", SERVICE_EMAIL_MESSAGES.disabled],
    ["cerere nevalidă", refusal(400), "invalid", SERVICE_EMAIL_MESSAGES.invalid],
    ["cheie refuzată", refusal(401), "failed", SERVICE_EMAIL_MESSAGES.failed],
    ["eroare a serviciului", refusal(503), "unavailable", SERVICE_EMAIL_MESSAGES.unavailable],
    ["legătură întreruptă", new Error("fetch failed"), "unavailable", SERVICE_EMAIL_MESSAGES.unavailable],
  ] as const)("%s", async (_name, error, status, message) => {
    const s = service([error]);
    expect(await sendServiceEmailCore(mail(), s.deps)).toEqual({ ok: false, status, message });
    expect(s.send).toHaveBeenCalledTimes(1);
  });
  it("jurnalul nu poartă adrese, subiecte sau texte", async () => {
    const lines: string[] = [];
    const s = service([refusal(403, "recipient_suppressed"), new Error("fetch failed")]);
    const deps = { ...s.deps, log: (event: string, fields: Record<string, unknown>) => void lines.push(`${event} ${JSON.stringify(fields)}`) };
    await sendServiceEmailCore(mail(), deps); await sendServiceEmailCore(mail(), deps);
    expect(lines).toHaveLength(2);
    expect(lines.join(" ")).not.toMatch(/example\.com|Apartament|Ana|Bună/);
  });
});

describe("raportul către proprietar (singurul e-mail cu atașament)", () => {
  const body = { text: `Bună ziua,\n\n${OWNER_PDF_ATTACHED}\n\nAna`, html: `<p>Bună ziua,</p><p>${OWNER_PDF_ATTACHED}</p><p>Ana</p>` };
  const m = (bytes = 1200) => ({ to: "proprietar@example.com", replyTo: "ana@example.com", subject: "Actualizare despre apartamentul inventat", ...body, attachment: { filename: "raport-2027-01-04.pdf", data: new Uint8Array(bytes) }, sendKey: "owner-report-r1" });
  const LINK = "https://exemplu.test/semnat/raport.pdf?token=inventat";
  it("pleacă cu PDF-ul atașat, cu Reply-To al agentului și cheia raportului", async () => {
    const send = vi.fn(async (_x: ServiceEmail) => ({ ok: true as const, status: "sent" as const }));
    const pdfLink = vi.fn(async () => LINK);
    expect(await sendOwnerReportEmail(m(), { send, pdfLink })).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({ to: "proprietar@example.com", replyTo: "ana@example.com", key: "owner-report-r1", label: "owner-report", text: body.text, html: body.html });
    expect(send.mock.calls[0]![0].attachments).toEqual([{ filename: "raport-2027-01-04.pdf", contentType: "application/pdf", data: expect.any(Uint8Array) }]);
    expect(pdfLink).not.toHaveBeenCalled();
  });
  it("dacă serviciul nu primește fișierul, pleacă un link privat cu durată limitată, cu aceeași cheie", async () => {
    const send = vi.fn(async (x: ServiceEmail) => (x.attachments ? { ok: false as const, status: "attachment_refused" as const, message: "refuz" } : { ok: true as const, status: "sent" as const }));
    const r = await sendOwnerReportEmail(m(), { send, pdfLink: async () => LINK });
    expect(r).toEqual({ ok: true, note: "PDF-ul a fost trimis ca link privat, valabil 30 de zile." });
    expect(send).toHaveBeenCalledTimes(2);
    const second = send.mock.calls[1]![0];
    expect(second.attachments).toBeUndefined();
    expect(second.key).toBe("owner-report-r1");
    expect(second.text).toContain(`(link valabil 30 de zile): ${LINK}`);
    expect(second.text).not.toContain("este atașat");
    expect(second.html).toContain(`<a href="${LINK.replace("&", "&amp;")}">`);
    expect(second.html).not.toContain("este atașat");
  });
  it("un PDF prea mare pleacă direct ca link", async () => {
    const send = vi.fn(async (_x: ServiceEmail) => ({ ok: true as const, status: "sent" as const }));
    const r = await sendOwnerReportEmail(m(OWNER_PDF_ATTACH_MAX_BYTES + 1), { send, pdfLink: async () => LINK });
    expect(r.ok).toBe(true); expect(r.note).toContain("link privat");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0].attachments).toBeUndefined();
  });
  it("destinatar blocat, limită sau link imposibil: eșec cu motivul, niciodată reușită", async () => {
    const blocked = await sendOwnerReportEmail(m(), { send: async () => ({ ok: false, status: "blocked", message: SERVICE_EMAIL_MESSAGES.blocked }), pdfLink: async () => LINK });
    expect(blocked).toEqual({ ok: false, error: SERVICE_EMAIL_MESSAGES.blocked });
    const noLink = await sendOwnerReportEmail(m(), { send: async () => ({ ok: false, status: "attachment_refused", message: "refuz" }), pdfLink: async () => null });
    expect(noLink.ok).toBe(false);
    const held = await sendOwnerReportEmail(m(), { send: async () => ({ ok: true, status: "scheduled", sendAt: "2027-01-04T09:00:00.000Z", message: SERVICE_EMAIL_MESSAGES.scheduled }), pdfLink: async () => LINK });
    expect(held).toEqual({ ok: true, note: SERVICE_EMAIL_MESSAGES.scheduled });
  });
  it("linkul înlocuiește numai propoziția despre atașament", () => {
    const linked = ownerBodyWithPdfLink(body, LINK);
    expect(linked.text.startsWith("Bună ziua,\n\nRaportul complet, în format PDF, poate fi descărcat de aici")).toBe(true);
    expect(linked.text.endsWith("Vă stăm la dispoziție pentru orice întrebare.\n\nAna")).toBe(true);
  });
});

describe("renunțarea la Mailgun", () => {
  const files = execSync("git ls-files src expo/app expo/lib expo/components scripts", { encoding: "utf8" }).split("\n").filter(Boolean);
  // Singurele locuri îngăduite: protecția testelor (care refuză și adresele vechiului serviciu), regulile scrise și fișierele generate.
  const allowed = (f: string) => /(^|\/)AGENTS\.md$/.test(f) || f.startsWith("src/test/block-real-email") || f === "src/lib/service-email.test.ts"
    || f === "src/integrations/supabase/types.ts" || f === "expo/lib/api-contract.json" || /\.(png|jpg|jpeg|webp|ico|woff2?|ttf|mp3|mp4|pdf)$/.test(f);
  it("nu mai există nicio referință activă în cod", () => {
    const hits = files.filter((f) => !allowed(f)).filter((f) => { try { return /mailgun/i.test(readFileSync(f, "utf8")); } catch { return false; } });
    expect(hits).toEqual([]);
  });
  it("modulul, webhook-urile și testul de conexiune au dispărut", () => {
    expect(files.filter((f) => /mailgun/i.test(f))).toEqual([]);
    expect(readFileSync("src/routeTree.gen.ts", "utf8")).not.toMatch(/mailgun/i);
  });
  it("cererile către portaluri pleacă numai prin Gmail, iar e-mailurile mutate prin funcția comună", () => {
    const key = readFileSync("src/lib/portals/imospot-key-request.server.ts", "utf8");
    expect(key).toContain("sendWorkspaceGmail"); expect(key).not.toContain("service-email");
    for (const f of ["src/lib/offer-client.functions.ts", "src/lib/owner-reports/deps.server.ts", "src/lib/portals/storia/messages.server.ts", "src/lib/portals/storia/recovery.server.ts"]) {
      expect(readFileSync(f, "utf8"), f).toContain("service-email.server");
    }
    // Housera folosește aceeași notificare ca Storia.
    expect(readFileSync("src/lib/portals/housera/notify.server.ts", "utf8")).toContain("notifyAgentOfStoriaMessage");
    // Oferta către colaborator nu a fost mutată: nu mai are canal de e-mail.
    expect(readFileSync("src/lib/neutral-offer.functions.ts", "utf8")).not.toMatch(/service-email|sendEmail/);
  });
});
