import { describe, expect, it } from "vitest";
import { supportTicketEmail } from "./support-ticket-email";

/** Toate datele sunt fictive. */
const NOTE = "Răspunsul trimis prin email ajunge direct la utilizator și nu apare în tichet.";
const ticket = { id: "t-1", subject: "Nu pot publica un anunț", category: "data_import", contextPath: "/app/properties", createdAt: "2026-12-24T20:14:00Z", agencyName: "Agenția Exemplu" };
const user = { name: "Persoană Exemplu", email: "utilizator@example.test" };
const values = (rows: { label: string; value: string }[]) => Object.fromEntries(rows.map((r) => [r.label, r.value]));

describe("conținutul emailurilor de suport", () => {
  it("tichet nou: subiect, rânduri, text întreg, link, `replyTo`, cheie", () => {
    const body = `Prima linie.\n\n${"x".repeat(4000)}\nUltima linie.`;
    const email = supportTicketEmail({ ticket, user, body });
    expect(email.data.subject).toBe("Tichet nou: Nu pot publica un anunț – Agenția Exemplu");
    expect(email.data.rows.map((r) => r.label)).toEqual(["Agenție", "Utilizator", "Categorie", "Pagina de unde a fost deschis", "Deschis la"]);
    expect(values(email.data.rows)).toEqual({
      "Agenție": "Agenția Exemplu",
      "Utilizator": "Persoană Exemplu (utilizator@example.test)",
      "Categorie": "Date, import și portaluri",
      "Pagina de unde a fost deschis": "/app/properties",
      "Deschis la": "24.12.2026, 22:14",
    });
    expect(email.data.note).toBe(body);
    expect(email.data.actionLabel).toBe("Deschide în Suport");
    expect(email.data.actionUrl).toBe("https://crm.habitoo.ro/superadmin/support");
    expect(email.data.actionNote).toBe(NOTE);
    expect(email.replyTo).toBe("utilizator@example.test");
    expect(email.idempotencyKey).toBe("support-ticket-t-1");
  });

  it("răspunsul utilizatorului: alt subiect, aceleași rânduri, textul răspunsului, cheia pe mesaj", () => {
    const email = supportTicketEmail({ ticket, user, body: "Am încercat din nou.", replyMessageId: "m-7" });
    expect(email.data.subject).toBe("Răspuns la tichet: Nu pot publica un anunț – Agenția Exemplu");
    expect(email.data.rows).toEqual(supportTicketEmail({ ticket, user, body: "x" }).data.rows);
    expect(email.data.note).toBe("Am încercat din nou.");
    expect(email.data.actionLabel).toBe("Deschide în Suport");
    expect(email.data.actionUrl).toBe("https://crm.habitoo.ro/superadmin/support");
    expect(email.data.actionNote).toBe(NOTE);
    expect(email.replyTo).toBe("utilizator@example.test");
    expect(email.idempotencyKey).toBe("support-ticket-reply-m-7");
  });

  it("fără pagină nu există rândul ei; fără agenție și fără email", () => {
    const email = supportTicketEmail({ ticket: { ...ticket, contextPath: null, agencyName: null }, user: { name: "Persoană Exemplu", email: null }, body: "Text de test." });
    expect(email.data.subject).toBe("Tichet nou: Nu pot publica un anunț – Fără agenție");
    expect(email.data.rows.map((r) => r.label)).toEqual(["Agenție", "Utilizator", "Categorie", "Deschis la"]);
    expect(email.replyTo).toBeNull();
  });
});
