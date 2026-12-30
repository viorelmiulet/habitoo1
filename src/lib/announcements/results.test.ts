/**
 * NW4 — adresa butonului, evenimentele Mailgun legate de newsletter și e-mailul cu link numărat.
 * Mailgun și baza de date sunt simulate; nimic nu trimite e-mailuri. Numai date inventate.
 */
import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import { handleMailgunEvents } from "@/lib/mailgun-events.server";
import { hasOp, makeFakeDb } from "../../../tests/mail/fake-db";
import { announcementClickUrl, renderAnnouncementEmail, announcementSectionsText } from "./content";
import type { AnnouncementSection } from "./sections";
import {
  ANNOUNCEMENT_TRACKING, CLICK_HOME_URL, agenciesCount, announcementEventKind, deliveredOf, handleAnnouncementClick, isAutomatedClick,
  isSafeDestination, matchesResultFilter, orDash, type AgencyResult,
} from "./results";

const CODE = "ab".repeat(32);
const TOKEN = "cd".repeat(32);
const SAVED = "https://crm.habitoo.ro/app";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const SECTIONS: AnnouncementSection[] = [
  { type: "titlu", label: "Versiune nouă", title: "Exemplu 2.0 este aici", subtitle: "", habi: true },
  { type: "text", text: "Bună, {prenume},\n\nUn text inventat." },
  { type: "buton", label: "Vezi ce e nou", url: SAVED },
];
const content = { category: "features", subject: "Exemplu 2.0 este aici", body: announcementSectionsText(SECTIONS), sections: SECTIONS };

function click(query: string, init: { method?: string; ua?: string | null; headers?: Record<string, string> } = {}) {
  const calls: { code: string; index: number | null; count: boolean }[] = [];
  const headers = new Headers(init.headers ?? {});
  if (init.ua !== null) headers.set("user-agent", init.ua ?? BROWSER);
  const request = new Request(`https://www.habitoo.ro/api/public/announcements/click${query}`, { method: init.method ?? "GET", headers });
  const response = handleAnnouncementClick(request, {
    resolve: async (code, index, count) => { calls.push({ code, index, count }); return code === CODE ? SAVED : null; },
  });
  return { calls, response };
}

describe("apăsarea butonului", () => {
  it("un om care apasă este numărat și ajunge la linkul salvat", async () => {
    const { calls, response } = click(`?c=${CODE}&b=2`);
    const res = await response;
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(SAVED);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(calls).toEqual([{ code: CODE, index: 2, count: true }]);
  });
  it("HEAD și roboții recunoscuți primesc linkul, dar nu se numără", async () => {
    const cases: Parameters<typeof click>[1][] = [
      { method: "HEAD" },
      { ua: null },
      { ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
      { ua: "Mozilla/5.0 (Windows NT 10.0) Proofpoint URL Defense" },
      { ua: "Barracuda Sentinel (EE)" },
      { ua: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)" },
      { ua: "curl/8.5.0" },
      { ua: "python-requests/2.32" },
      { ua: BROWSER, headers: { "sec-purpose": "prefetch;prerender" } },
    ];
    for (const c of cases) {
      const { calls, response } = click(`?c=${CODE}&b=2`, c);
      const res = await response;
      expect(res.headers.get("location")).toBe(SAVED);
      expect(calls.map((x) => x.count)).toEqual([false]);
    }
    expect(isAutomatedClick({ method: "GET", headers: new Headers({ "user-agent": BROWSER }) })).toBe(false);
  });
  it("codul necunoscut sau greșit duce la pagina de start", async () => {
    for (const q of ["", "?c=", "?c=abc", `?c=${"zz".repeat(32)}`, `?c=${CODE.toUpperCase()}`]) {
      const { calls, response } = click(q);
      expect((await response).headers.get("location")).toBe(CLICK_HOME_URL);
      expect(calls).toEqual([]);
    }
    const unknown = click(`?c=${"ef".repeat(32)}&b=0`);
    expect((await unknown.response).headers.get("location")).toBe(CLICK_HOME_URL);
  });
  it("o adresă pusă în cerere nu schimbă destinația", async () => {
    const evil = encodeURIComponent("https://alt-site.example/fals");
    for (const q of [`?c=${CODE}&b=2&url=${evil}`, `?c=${CODE}&b=2&to=${evil}&redirect=${evil}&next=${evil}`, `?c=${CODE}&b=${evil}`, `?c=${CODE}&c=${evil}`]) {
      const { calls, response } = click(q);
      const res = await response;
      expect(res.headers.get("location")).toBe(SAVED);
      expect(JSON.stringify(calls)).not.toContain("alt-site");
    }
    // Fără cod valid, adresa din cerere duce tot la pagina de start.
    expect((await click(`?c=${evil}&url=${evil}`).response).headers.get("location")).toBe(CLICK_HOME_URL);
  });
  it("un link salvat care nu este https sigur sau o eroare a bazei de date duc la pagina de start", async () => {
    for (const bad of ["http://exemplu.ro", "javascript:alert(1)", "//alt-site.example", "https://user:parola@alt-site.example", "https://exemplu.ro/a b", null])
      expect(isSafeDestination(bad)).toBe(false);
    expect(isSafeDestination(SAVED)).toBe(true);
    const request = new Request(`https://www.habitoo.ro/api/public/announcements/click?c=${CODE}`, { headers: { "user-agent": BROWSER } });
    const res = await handleAnnouncementClick(request, { resolve: async () => { throw new Error("bază de date oprită"); } });
    expect(res.headers.get("location")).toBe(CLICK_HOME_URL);
  });
});

describe("e-mailul", () => {
  it("cu un cod de destinatar, butonul trece prin adresa noastră, fără destinație în ea", () => {
    const m = renderAnnouncementEmail(content, { token: TOKEN, clickCode: CODE, firstName: "Ana" });
    const url = announcementClickUrl(CODE, 2);
    expect(url).toBe(`https://www.habitoo.ro/api/public/announcements/click?c=${CODE}&b=2`);
    expect(m.html).toContain(`href="${url.replace("&", "&amp;")}"`);
    expect(m.text).toContain(`Vezi ce e nou: ${url}`);
    expect(m.html).not.toContain(`href="${SAVED}"`);
    expect(url).not.toContain("crm.habitoo.ro");
  });
  it("dezabonarea poartă codul newsletterului; fără cod, e-mailul rămâne cum era", () => {
    const m = renderAnnouncementEmail(content, { token: TOKEN, clickCode: CODE });
    expect(m.html).toContain(`/dezabonare-noutati/${TOKEN}?n=${CODE}`);
    expect(m.headers["List-Unsubscribe"]).toBe(`<https://www.habitoo.ro/api/public/announcements/unsubscribe?token=${TOKEN}&n=${CODE}>`);
    const plain = renderAnnouncementEmail(content, { token: TOKEN });
    expect(plain.html).toContain(`href="${SAVED}"`);
    expect(plain.html).not.toContain("/announcements/click");
    expect(plain.html).not.toContain("?n=");
    expect(renderAnnouncementEmail(content, { token: TOKEN, clickCode: "nu-e-cod" }).html).toBe(plain.html);
  });
  it("nu are pixel de urmărire, iar urmărirea Mailgun este oprită la trimitere", async () => {
    const m = renderAnnouncementEmail(content, { token: TOKEN, clickCode: CODE });
    expect(m.html).not.toMatch(/width="1"[^>]*height="1"|height="1"[^>]*width="1"|\/open\b|pixel/i);
    expect(ANNOUNCEMENT_TRACKING).toEqual({ opens: false, clicks: false });
    const sendEmail = vi.fn(async (_input: Record<string, unknown>) => ({ ok: true as const, providerMessageId: "m1@mg.example.test" }));
    vi.doMock("@/lib/mailgun.server", () => ({ sendEmail, getMailgunConfig: () => ({ defaultFrom: "noreply@mg.example.test" }) }));
    vi.doMock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
    const { sendAnnouncementMail } = await import("./worker.server");
    await sendAnnouncementMail({ fromName: "Habitoo", to: "admin@example.com", subject: m.subject, html: m.html, text: m.text, headers: m.headers });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0]![0]["tracking"]).toEqual({ opens: false, clicks: false });
    vi.doUnmock("@/lib/mailgun.server"); vi.doUnmock("@/integrations/supabase/client.server");
  });
});

/* ---- Evenimentele Mailgun ---- */
const KEY = "test-signing-key";
const NOW = 1_800_000_000;
let n = 0;
const sign = () => { const token = (++n).toString(16).padStart(50, "a"), ts = String(NOW); return { timestamp: ts, token, signature: createHmac("sha256", KEY).update(ts + token).digest("hex") }; };
const req = (data: Record<string, unknown>) => new Request("https://x/api/public/mailgun/events", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature: sign(), "event-data": data }),
});
const evt = (type: string, id: string, extra: Record<string, unknown> = {}) => ({ id, event: type, timestamp: NOW, message: { headers: { "message-id": "<nw-1@mg.example.test>" } }, ...extra });
/** Baza simulată: mesajul nu este în Mail Center; funcția newsletterului ține minte cheile deja văzute. */
function setup(opts: { mailCenter?: boolean; known?: boolean } = {}) {
  const seen = new Set<string>();
  const applied: string[] = [];
  const db = makeFakeDb({
    handler: (table, ops) => (table === "email_messages" && hasOp(ops, "select")
      ? { data: opts.mailCenter ? [{ id: "m1", delivery_status: null }] : [], error: null } : { data: null, error: null }),
    rpc: (name, args) => {
      if (name !== "agency_announcement_delivery_event") return { data: true, error: null };
      const a = args as { _event_key: string; _kind: string; _provider_id: string };
      if (opts.known === false) return { data: "unmatched", error: null };
      if (seen.has(a._event_key)) return { data: "duplicate", error: null };
      seen.add(a._event_key); applied.push(a._kind);
      return { data: a._kind, error: null };
    },
  });
  const send = async (data: Record<string, unknown>) => {
    const res = await handleMailgunEvents(req(data), { signingKey: KEY, getDb: async () => db, nowSeconds: NOW });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { db, send, applied, nw: () => db.rpcCalls.filter((c) => c.name === "agency_announcement_delivery_event").map((c) => c.args as Record<string, unknown>) };
}

describe("evenimentele Mailgun pentru newsletter", () => {
  it("numai rezultatele definitive contează", () => {
    expect(["delivered", "permanent_fail", "failed", "complained"].map(announcementEventKind)).toEqual(["delivered", "failed", "failed", "complained"]);
    expect(["accepted", "temporary_fail", "opened", "clicked", "unsubscribed", "altceva"].map(announcementEventKind)).toEqual([null, null, null, null, null, null]);
  });
  it("livrat, respins definitiv și plângerea de spam ajung la destinatar, prin identificatorul mesajului", async () => {
    const s = setup();
    expect((await s.send(evt("delivered", "e1"))).body).toMatchObject({ ok: true, matched: true, newsletter: true, applied: true });
    await s.send(evt("failed", "e2", { severity: "permanent" }));
    await s.send(evt("complained", "e3"));
    expect(s.applied).toEqual(["delivered", "failed", "complained"]);
    expect(s.nw()[0]).toMatchObject({ _provider_id: "nw-1@mg.example.test", _event_key: "e1", _kind: "delivered" });
    // Nimic nu se scrie în tabelele celorlalte e-mailuri.
    expect(s.db.calls.filter((c) => c.table !== "email_messages")).toEqual([]);
    expect(s.db.calls.some((c) => hasOp(c.ops, "update") || hasOp(c.ops, "upsert") || hasOp(c.ops, "insert"))).toBe(false);
  });
  it("un eveniment repetat primește 200 și nu se aplică a doua oară", async () => {
    const s = setup();
    await s.send(evt("delivered", "e1"));
    const again = await s.send(evt("delivered", "e1"));
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ newsletter: true, applied: false });
    expect(s.applied).toEqual(["delivered"]);
  });
  it("eșecul trecător, deschiderea și apăsarea Mailgun nu ajung la newsletter", async () => {
    const s = setup();
    for (const [type, extra] of [["failed", { severity: "temporary" }], ["opened", {}], ["clicked", {}], ["accepted", {}]] as const)
      expect((await s.send(evt(type, `x-${type}`, extra))).body).toMatchObject({ ok: true, matched: false });
    expect(s.nw()).toEqual([]);
  });
  it("un mesaj necunoscut nu scrie nimic, iar e-mailurile din Mail Center merg ca înainte", async () => {
    const unknown = setup({ known: false });
    expect((await unknown.send(evt("delivered", "e1"))).body).toMatchObject({ ok: true, matched: false });
    const mail = setup({ mailCenter: true });
    const res = await mail.send(evt("delivered", "e1"));
    expect(res.body).toMatchObject({ ok: true, matched: true, applied: true });
    expect(res.body["newsletter"]).toBeUndefined();
    expect(mail.nw()).toEqual([]);
    expect(mail.db.calls.some((c) => c.table === "email_events")).toBe(true);
  });
});

describe("afișarea", () => {
  it("datele care nu există se văd ca „–”, nu ca 0", () => {
    expect([orDash(null), orDash(undefined), orDash(0), orDash(5)]).toEqual(["–", "–", "0", "5"]);
    expect([deliveredOf(null, 13), deliveredOf(13, 13), deliveredOf(0, 13)]).toEqual(["–", "13 din 13", "0 din 13"]);
    expect([agenciesCount(null), agenciesCount(0), agenciesCount(1), agenciesCount(5), agenciesCount(20), agenciesCount(113)]).toEqual(["–", "0 agenții", "1 agenție", "5 agenții", "20 de agenții", "113 agenții"]);
  });
  it("filtrele paginii de rezultate", () => {
    const base: AgencyResult = { organization_id: "o", agency: "Agenția Exemplu", recipients: 1, accepted: 1, pending: 0, skipped: 0, failed: 0, delivered: 0, clicked: 0, clicked_at: null, unsubscribed: 0, complained: 0 };
    const rows = [{ ...base, delivered: 1, clicked: 1 }, { ...base, failed: 1 }, { ...base, delivered: 1, unsubscribed: 1 }, { ...base, delivered: null, clicked: null, unsubscribed: null }];
    const count = (f: Parameters<typeof matchesResultFilter>[1]) => rows.filter((r) => matchesResultFilter(r, f)).length;
    expect([count("all"), count("delivered"), count("clicked"), count("failed"), count("unsubscribed")]).toEqual([4, 2, 1, 1, 1]);
  });
});
