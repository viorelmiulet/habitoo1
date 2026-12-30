/** NW1 — secțiunile newsletterului: reguli, limite, `{prenume}`, redarea 2.0 și comunicările vechi neschimbate. */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
  ANNOUNCEMENT_REPLY_TO, NEWSLETTER_REPLY_HINT, announcementArticleHtml, announcementButton, announcementContentFromRow, announcementErrors,
  announcementMediaPaths, announcementSectionsText, renderAnnouncementEmail, unsubscribePageUrl,
} from "./content";
import {
  SECTION_ICONS, SECTION_LIMITS, announcementSectionErrors, firstNameOf, parseAnnouncementSections, withFirstName, type AnnouncementSection,
} from "./sections";
import { runAnnouncementWorker, type ClaimedRecipient } from "./worker";
import { sendAnnouncementTestCore } from "./test-send";

const ID = "11111111-2222-4333-8444-555555555555";
const TOKEN = "ab".repeat(32);
const IMG = `${ID}/${"a".repeat(32)}-plan.png`;
const PDF = { path: `${ID}/${"b".repeat(32)}-ghid.pdf`, name: "Ghid exemplu.pdf", mime: "application/pdf", size: 120_000 };
const SECTIONS: AnnouncementSection[] = [
  { type: "titlu", label: "Funcții noi", title: "Exemplu 2.0 este aici", subtitle: "Am refăcut platforma.", habi: true },
  { type: "text", text: "### Bună, {prenume},\n\nIată ce găsești **nou** [aici](https://example.com/nou):" },
  { type: "lista", rows: [{ icon: "hom", title: "Design nou", text: "Ecrane mai simple." }, { icon: "obi", title: "Top acțiuni", text: "" }] },
  { type: "imagine", path: IMG, alt: "Planul exemplu" },
  { type: "fisiere", files: [PDF] },
  { type: "buton", label: "Vezi ce e nou", url: "https://example.com/app" },
];
const base = { category: "features", subject: "Exemplu 2.0 este aici", body: announcementSectionsText(SECTIONS), sections: SECTIONS };
const OLD = { category: "features", subject: "Portal nou: Exemplu.ro", body: "## Ce e nou\n\nAm integrat **Exemplu.ro**.\n\n- publicare\n- retragere", buttonLabel: "Deschide", buttonUrl: "https://example.com/app" };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("regulile secțiunilor", () => {
  it("acceptă fiecare tip și îl redă în email, în textul simplu și în pagina din CRM", () => {
    expect(announcementSectionErrors(SECTIONS, ID)).toEqual([]);
    expect(announcementErrors(base)).toEqual([]);
    const m = renderAnnouncementEmail(base, { token: TOKEN, firstName: "Ana Exemplu" });
    expect(m.html).toContain(">Funcții noi</p>");
    expect(m.html).toContain(">Exemplu 2.0 este aici</h1>");
    expect(m.html).toContain("/assets/newsletter/habi.png");
    expect(m.html).toContain(">Bună, Ana,</h3>");
    expect(m.html).toContain('href="https://example.com/nou"');
    expect(m.html).toContain("/assets/newsletter/icon-hom.png");
    expect(m.html).toContain(`/api/public/announcements/media/${IMG}" alt="Planul exemplu"`);
    expect(m.html).toContain(`${PDF.path}?download=1`);
    expect(m.html).toContain('href="https://example.com/app"');
    expect(m.html).toContain(NEWSLETTER_REPLY_HINT);
    expect(m.html).toContain(unsubscribePageUrl(TOKEN));
    expect(m.html).toContain(">2.0</span>");
    expect(m.text).toContain("Bună, Ana,");
    expect(m.text).toContain("- Design nou: Ecrane mai simple.");
    expect(m.text).toContain("Vezi ce e nou: https://example.com/app");
    const page = announcementArticleHtml(base, { inheritColors: true, mediaBase: "http://localhost" });
    expect(page).toContain(">Exemplu 2.0 este aici</h2>");
    expect(page).toContain("http://localhost/assets/newsletter/icon-obi.png");
    expect(page).not.toContain("{prenume}");
    expect(announcementButton(base)).toBeNull();
    expect(announcementMediaPaths(base).sort()).toEqual([IMG, PDF.path].sort());
  });

  it("emailul e pe tabele, cu stiluri în linie, culoare simplă sub degrade și fără SVG", () => {
    const { html } = renderAnnouncementEmail(base, { token: TOKEN });
    expect(html).not.toMatch(/<svg|\.svg|<script|<div/i);
    expect(html).toContain('width="600"');
    expect(html).toMatch(/bgcolor="#E0B562" style="background-color:#E0B562;background-image:linear-gradient/);
    expect(html).toContain("font-family:Onest,Arial");
    expect(html).toContain("/api/public/announcements/font) format");
    expect(html).toContain("prefers-color-scheme:dark");
    for (const img of html.match(/<img [^>]+>/g) ?? []) {
      expect(img).toMatch(/alt="[^"]+"/);
      expect(img).toMatch(/\.png"|announcements\/media\//);
    }
  });

  it("mesajele de serviciu cu secțiuni nu au dezabonare", () => {
    const m = renderAnnouncementEmail({ ...base, category: "important" }, { token: TOKEN });
    expect(m.html).not.toContain("dezabon");
    expect(m.html).not.toContain("Dezabon");
    expect(m.headers).toEqual({});
  });

  it("scapă orice HTML periculos, inclusiv în prenume", () => {
    const evil = '<script>alert(1)</script><img src=x onerror="a">';
    const s: AnnouncementSection[] = [
      { type: "titlu", label: evil.slice(0, 30), title: evil, subtitle: evil, habi: false },
      { type: "text", text: `${evil} [x](javascript:alert(1)) {prenume}` },
      { type: "lista", rows: [{ icon: "hom", title: evil, text: evil }] },
      { type: "buton", label: evil.slice(0, 50), url: 'https://example.com/"><script>' },
    ];
    expect(announcementSectionErrors(s)).toEqual(["Secțiunea 4 (Buton): linkul trebuie să înceapă cu https://."]);
    const ok = s.slice(0, 3);
    for (const html of [renderAnnouncementEmail({ ...base, sections: ok }, { firstName: "<b>Ana</b>" }).html, announcementArticleHtml({ ...base, sections: ok }, { firstName: '"><script>' })]) {
      expect(html).not.toContain("<script");
      expect(html).not.toContain("onerror=\"a\"");
      expect(html).not.toContain('href="javascript');
      expect(html).not.toContain("<b>");
    }
    expect(firstNameOf("<b>Ana</b> Exemplu")).toBe("bAnab");
    expect(firstNameOf("  Ana-Maria  Exemplu")).toBe("Ana-Maria");
    expect(firstNameOf("123 !!!")).toBeNull();
  });

  it("`{prenume}`: cu prenume îl pune, fără prenume rândul devine „Bună,”", () => {
    expect(withFirstName("Bună, {prenume},", "Ana Exemplu")).toBe("Bună, Ana,");
    expect(withFirstName("Bună, {prenume},", null)).toBe("Bună,");
    expect(withFirstName("Bună, {prenume},", "   ")).toBe("Bună,");
    expect(withFirstName("Bună {prenume}!", "")).toBe("Bună!");
    expect(withFirstName("{prenume}, iată noutățile", null)).toBe("iată noutățile");
    const none = renderAnnouncementEmail(base);
    expect(none.html).toContain(">Bună,</h3>");
    expect(none.html).not.toContain("{prenume}");
    expect(none.text).toContain("Bună,\n");
    expect(none.text).not.toContain("Bună, ,");
  });

  it("respinge ce depășește limitele", () => {
    const L = SECTION_LIMITS;
    const bad = (s: unknown[]) => announcementSectionErrors(s, ID).length;
    expect(bad(Array.from({ length: L.sections + 1 }, () => ({ type: "text", text: "x" })))).toBe(1);
    expect(bad([{ type: "text", text: "x" }, { type: "titlu", title: "Al doilea" }])).toBe(1);
    expect(bad([{ type: "titlu", title: "x".repeat(L.title + 1) }])).toBe(1);
    expect(bad([{ type: "titlu", title: "ok", label: "x".repeat(L.label + 1) }])).toBe(1);
    expect(bad([{ type: "titlu", title: "ok", subtitle: "x".repeat(L.subtitle + 1) }])).toBe(1);
    expect(bad([{ type: "text", text: "" }])).toBe(1);
    expect(bad([{ type: "text", text: "x".repeat(L.text + 1) }])).toBe(1);
    expect(bad([{ type: "text", text: `![poză](${IMG})` }])).toBe(1);
    expect(bad([{ type: "imagine", path: IMG, alt: " " }])).toBe(1);
    expect(bad([{ type: "imagine", path: "https://example.com/x.png", alt: "x" }])).toBe(1);
    expect(bad([{ type: "imagine", path: IMG.replace(ID, "99999999-2222-4333-8444-555555555555"), alt: "x" }])).toBe(1);
    expect(bad([{ type: "lista", rows: [] }])).toBe(1);
    expect(bad([{ type: "lista", rows: Array.from({ length: L.rows + 1 }, () => ({ icon: "hom", title: "x" })) }])).toBe(1);
    expect(bad([{ type: "lista", rows: [{ icon: "necunoscut", title: "x" }] }])).toBe(1);
    expect(bad([{ type: "lista", rows: [{ icon: "hom", title: "" }] }])).toBe(1);
    expect(bad([{ type: "buton", label: "x", url: "http://example.com" }])).toBe(1);
    expect(bad([{ type: "buton", label: "x".repeat(L.buttonLabel + 1), url: "https://example.com" }])).toBe(1);
    expect(bad([{ type: "fisiere", files: [] }])).toBe(1);
    expect(bad([{ type: "fisiere", files: [{ ...PDF, size: 16 * 1024 * 1024 }] }])).toBe(1);
    expect(bad([{ type: "video" }])).toBe(1);
    expect(announcementSectionErrors({})).toEqual(["Secțiunile nu au forma așteptată."]);
    // O listă cu o greșeală nu se redă deloc: rămâne textul comunicării.
    expect(parseAnnouncementSections([{ type: "text", text: "ok" }, { type: "video" }])).toEqual([]);
  });

  it("verificarea din baza de date are aceleași iconițe și limite, iar imaginile există ca PNG", () => {
    const sql = readFileSync("drizzle/migrations/0465_nw1_announcement_sections.sql", "utf8");
    const icons = /icons constant text\[\] := ARRAY\[([^\]]+)\]/.exec(sql)?.[1]?.replace(/'/g, "").split(",");
    expect(icons).toEqual(SECTION_ICONS);
    const L = SECTION_LIMITS;
    for (const s of [`jsonb_array_length(_s) > ${L.sections}`, `e->'title', 1, ${L.title}`, `e->'label', 0, ${L.label}`, `e->'subtitle', 0, ${L.subtitle}`, `e->'text', 1, ${L.text}`,
      `e->'alt', 1, ${L.alt}`, `BETWEEN 1 AND ${L.rows}`, `r->'title', 1, ${L.rowTitle}`, `r->'text', 0, ${L.rowText}`, `e->'label', 1, ${L.buttonLabel}`, `<= ${L.url}`, `BETWEEN 1 AND ${L.files}`])
      expect(sql).toContain(s);
    for (const f of ["habi.png", ...SECTION_ICONS.map((k) => `icon-${k}.png`)]) expect(existsSync(`public/assets/newsletter/${f}`)).toBe(true);
  });
});

describe("comunicările fără secțiuni", () => {
  it("se redau identic cu înainte de NW1", () => {
    // Amprentele redării dinaintea secțiunilor, calculate pe versiunea publicată a `content.ts`.
    const row = announcementContentFromRow({ category: OLD.category, subject: OLD.subject, body: OLD.body, button_label: OLD.buttonLabel, button_url: OLD.buttonUrl, sections: [] });
    const mail = renderAnnouncementEmail(row, { token: TOKEN, firstName: "Ana" });
    expect(sha(mail.html)).toBe("7aa6cbef212afccb0e96eec917b320f09ad07c1eddd46ca4b581de32d6142691");
    expect(sha(mail.text)).toBe("6f9a8b6c84f275f3c7b1a699d6e468d9ef65ee4e871bfe2fc1f17167259a5f9d");
    expect(sha(announcementArticleHtml(row, { inheritColors: true }))).toBe("4fe5eeb74fa93c62953f823f9477b116789d9b0c036413344edc4ba124f6cfa5");
    expect(announcementButton(row)).toEqual({ label: "Deschide", url: "https://example.com/app" });
    expect(announcementErrors(OLD)).toEqual([]);
  });
});

describe("trimiterea (Mailgun simulat)", () => {
  it("lucrătorul pune prenumele destinatarului și păstrează dezabonarea", async () => {
    const sent: { to: string; html: string; headers: Record<string, string> }[] = [];
    const queue: ClaimedRecipient[] = [
      { recipient_id: "r1", announcement_id: ID, email: "ana@example.com", token: TOKEN, category: "features", subject: base.subject, body: base.body, button_label: null, button_url: null, sections: SECTIONS, full_name: "Ana Exemplu" },
      { recipient_id: "r2", announcement_id: ID, email: "fara@example.com", token: TOKEN, category: "features", subject: base.subject, body: base.body, button_label: null, button_url: null, sections: SECTIONS, full_name: null },
    ];
    const run = await runAnnouncementWorker({
      hold: async () => {},
      claim: async () => queue.shift() ?? null,
      send: async (m) => { sent.push(m); return { ok: true, providerMessageId: null }; },
      result: async () => {}, sleep: async () => {}, now: () => 0,
    });
    expect(run.sent).toBe(2);
    expect(sent[0]!.html).toContain(">Bună, Ana,</h3>");
    expect(sent[1]!.html).toContain(">Bună,</h3>");
    expect(sent[0]!.headers["List-Unsubscribe"]).toContain(TOKEN);
  });

  it("testul verifică secțiunile pe server și nu pleacă dacă sunt greșite", async () => {
    const ctx = { supabase: { rpc: () => Promise.resolve({ data: true, error: null }) }, claims: { email: "super@example.com" } };
    const send = async (m: { html: string }) => { mails.push(m.html); return { ok: true }; };
    const mails: string[] = [];
    const bad = await sendAnnouncementTestCore({ ...base, sections: [{ type: "buton", label: "x", url: "http://example.com" }] }, ctx, send);
    expect(bad).toEqual({ ok: false, error: "Secțiunea 1 (Buton): linkul trebuie să înceapă cu https://." });
    expect(mails).toHaveLength(0);
    expect(await sendAnnouncementTestCore(base, ctx, send, "Sofia Exemplu")).toEqual({ ok: true, to: "super@example.com" });
    expect(mails[0]).toContain(">Bună, Sofia,</h3>");
  });

  it("răspunsurile ajung la contact@habitoo.ro", () => {
    expect(ANNOUNCEMENT_REPLY_TO).toBe("contact@habitoo.ro");
    // NW6 — trimiterea a trecut pe Gmail-ul platformei; adresa de răspuns se pune în `gmail-send.ts`.
    expect(readFileSync("src/lib/announcements/gmail-send.ts", "utf8")).toContain("replyTo: ANNOUNCEMENT_REPLY_TO");
  });
});
