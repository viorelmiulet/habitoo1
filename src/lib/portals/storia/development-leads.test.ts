// LD1 — mesajele Storia pe unitățile și paginile ansamblurilor. Persoane și ansambluri fictive, bază simulată în
// memorie care, ca baza reală, refuză `onConflict` pe coloanele unui index unic parțial. Fără rețea și fără emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn(async (_input: unknown) => ({ ok: true as const, status: "sent" as const }));
vi.mock("@/lib/service-email.server", () => ({ sendServiceEmail: (m: unknown) => sendEmail(m) }));
const holder: { admin: unknown } = { admin: null };
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return holder.admin;
  },
}));

import { portalErrorText } from "../error-text";
import { insertPortalMessageOnce } from "../portal-message-insert.server";
import { processStoriaMessage, processStoriaNotification, readEventShape } from "./leads.server";
import { STORIA_REPLY_NOTE } from "./reply-note";

import { CLIENT, CLIENT_MAIL, ORG, P_FREE, P_LEFT, U_FREE, U_LEFT, OTHER, P_PLAIN, P_UNIT, TEXT, UNKNOWN, U_DEV, U_DEV_FREE, U_DEV_OFF, U_GONE, U_MOVED, U_PLAIN, U_RENT, U_SALE, payload, world, type Row } from "./test-db";

const run = (admin: never, body: unknown) => processStoriaMessage(admin, readEventShape(body)!, null);

beforeEach(() => sendEmail.mockClear());

describe("baza simulată se poartă ca baza reală", () => {
  it("refuză onConflict pe un index unic parțial", async () => {
    const { admin } = world();
    const db = admin as unknown as { from: (t: string) => { upsert: (r: Row, o: Row) => { select: () => { maybeSingle: () => Promise<{ error: Row | null }> } } } };
    const a = await db.from("portal_unmatched_messages").upsert({ portal: "storia", external_message_id: "x" }, { onConflict: "portal,external_message_id", ignoreDuplicates: true }).select().maybeSingle();
    expect(a.error).toMatchObject({ code: "42P10" });
    const b = await db.from("portal_messages").upsert({ portal: "vdi", organization_id: ORG, external_message_id: "x" }, { onConflict: "portal,organization_id,external_message_id" }).select().maybeSingle();
    expect(b.error).toMatchObject({ code: "42P10" });
  });
});

describe("mesaj pe o unitate din contul de dezvoltator", () => {
  for (const status of ["published", "expired", "withdrawn"]) {
    for (const [kind, uuid] of [["vânzare", U_SALE], ["închiriere", U_RENT]] as const) {
      it(`unitate de ${kind}, ${status}: lead pe proprietatea unității, la agentul ei`, async () => {
        const { admin, tables } = world(status);
        const res = await run(admin, payload(uuid));
        expect(res).toMatchObject({ processed: true });
        expect(res.note).toMatch(/lead nou/);
        expect(tables["leads"]).toHaveLength(1);
        expect(tables["leads"]![0]).toMatchObject({ organization_id: ORG, property_id: P_UNIT, assigned_to: "agent-unitate", source: "Storia.ro" });
        expect(tables["portal_messages"]![0]).toMatchObject({ property_id: P_UNIT, portal: "storia", lead_id: tables["leads"]![0]!["id"] });
        expect(tables["notifications"]!.filter((n) => n["user_id"] === "agent-unitate")).toHaveLength(1);
        expect(tables["notifications"]![0]!["body"]).toContain("Unitate A12");
        expect(tables["portal_unmatched_messages"] ?? []).toHaveLength(0);
        // Nimic nu se scrie în tabelele publicării.
        expect(tables["storia_development_units"]!.filter((u) => u["property_id"] === P_UNIT).every((u) => u["status"] === status)).toBe(true);
      });
    }
  }

  it("al doilea mesaj în aceeași conversație merge pe același lead, iar notificarea repetată nu face nimic", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_SALE, { id: 1 }));
    const second = await run(admin, payload(U_SALE, { id: 2, message: "Al doilea text fictiv", sender_email: undefined }));
    expect(second.note).toMatch(/adăugat în conversația lead-ului/);
    expect(tables["leads"]).toHaveLength(1);
    expect(String(tables["leads"]![0]!["notes"])).toContain("Al doilea text fictiv");
    expect(tables["portal_messages"]).toHaveLength(2);
    expect(tables["portal_messages"]!.every((m) => m["lead_id"] === tables["leads"]![0]!["id"])).toBe(true);
    const notices = tables["notifications"]!.length;

    const again = await run(admin, payload(U_SALE, { id: 2, message: "Alt text, aceeași notificare", sender_email: undefined }));
    expect(again.note).toMatch(/deja înregistrat/);
    expect(tables["leads"]).toHaveLength(1);
    expect(tables["portal_messages"]).toHaveLength(2);
    expect(tables["notifications"]).toHaveLength(notices);
  });

  it("fără uuid cunoscut, unitatea se găsește după linkul public", async () => {
    const { admin, tables } = world("withdrawn");
    await run(admin, payload(UNKNOWN, { ad_id: 10678293 }));
    expect(tables["leads"]![0]).toMatchObject({ property_id: P_UNIT, assigned_to: "agent-unitate" });
  });
});

describe("unitate fără agent activ", () => {
  it("unitate fără agent: lead pe proprietate, la administratorul agenției", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_FREE));
    expect(tables["leads"]![0]).toMatchObject({ property_id: P_FREE, assigned_to: "admin-zeta" });
  });

  it("unitate cu agent inactiv: tot la administrator", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_LEFT));
    expect(tables["leads"]![0]).toMatchObject({ property_id: P_LEFT, assigned_to: "admin-zeta" });
  });
});

describe("mesaj pe pagina ansamblului", () => {
  it("cu agent al ansamblului: lead fără proprietate, la administratorul agenției, cu numele ansamblului în notă și în notificare", async () => {
    const { admin, tables } = world();
    const res = await run(admin, payload(U_DEV));
    expect(res.note).toMatch(/lead nou/);
    const lead = tables["leads"]![0]!;
    expect(lead).toMatchObject({ organization_id: ORG, property_id: null, assigned_to: "admin-zeta" });
    expect(String(lead["notes"])).toContain("ansamblul „Ansamblul Fictiv Nord”");
    expect(tables["portal_messages"]![0]).toMatchObject({ property_id: null, lead_id: lead["id"] });
    expect(tables["notifications"]!.some((n) => n["user_id"] === "agent-ansamblu")).toBe(false);
    const notice = tables["notifications"]!.find((n) => n["user_id"] === "admin-zeta")!;
    expect(notice["body"]).toContain("ansamblul „Ansamblul Fictiv Nord”");
    expect(tables["audit_logs"]![0]!["new_values"]).toMatchObject({ development_id: "dev-1", property_id: null });
    expect(String(tables["lead_events"]![0]!["note"])).toContain("Ansamblul Fictiv Nord");
  });

  it("al doilea mesaj în conversația ansamblului rămâne pe același lead", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_DEV));
    await run(admin, payload(U_DEV, { message: "Încă un text fictiv" }));
    expect(tables["leads"]).toHaveLength(1);
    expect(tables["notifications"]!.filter((n) => n["user_id"] === "admin-zeta")).toHaveLength(2);
  });

  it("fără agent al ansamblului: ajunge la administratorul activ al agenției", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_DEV_FREE));
    expect(tables["leads"]![0]).toMatchObject({ property_id: null, assigned_to: "admin-zeta" });
    expect(tables["notifications"]!.map((n) => n["user_id"])).toEqual(["admin-zeta"]);
  });

  it("cu agent inactiv și pagină expirată: tot la administratorul activ", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_DEV_OFF));
    expect(tables["leads"]![0]).toMatchObject({ assigned_to: "admin-zeta" });
    expect(String(tables["leads"]![0]!["notes"])).toContain("Ansamblul Fictiv Est");
  });

  it("uuid-ul unei pagini de pe alt portal nu este recunoscut", async () => {
    const { admin, tables } = world();
    await run(admin, payload(UNKNOWN));
    expect(tables["leads"] ?? []).toHaveLength(0);
    expect(tables["portal_unmatched_messages"]).toHaveLength(1);
  });
});

describe("mesaje care nu pot fi atribuite", () => {
  for (const [name, uuid] of [
    ["unitate a cărei proprietate ține de altă agenție", U_MOVED],
    ["proprietate ștearsă din CRM", U_GONE],
    ["anunț necunoscut", UNKNOWN],
  ] as const) {
    it(`${name}: salvat în lista de nepotriviri, de două ori fără dublură`, async () => {
      const { admin, tables } = world();
      const first = await run(admin, payload(uuid, { id: 77 }));
      expect(first).toMatchObject({ processed: true });
      expect(first.note).toMatch(/nepotrivit/);
      const second = await run(admin, payload(uuid, { id: 77 }));
      expect(second).toMatchObject({ processed: true });
      expect(second.note).toMatch(/deja păstrat/);
      expect(tables["portal_unmatched_messages"]).toHaveLength(1);
      expect(tables["portal_unmatched_messages"]![0]).toMatchObject({ portal: "storia", external_message_id: "77" });
      expect(tables["leads"] ?? []).toHaveLength(0);
      expect(tables["portal_messages"] ?? []).toHaveLength(0);
      expect(tables["notifications"]!.map((n) => n["user_id"])).toEqual(["super-1"]);
    });
  }
});

describe("anunț obișnuit", () => {
  it("se poartă ca până acum", async () => {
    const { admin, tables } = world();
    const res = await run(admin, payload(U_PLAIN));
    expect(res.note).toMatch(/lead nou/);
    const lead = tables["leads"]![0]!;
    expect(lead).toMatchObject({ property_id: P_PLAIN, assigned_to: "agent-obisnuit", source: "Storia.ro" });
    expect(lead["notes"]).toBe(`Mesaj Storia.ro (2026-12-20T10:00:00+0200):\n${TEXT}`);
    expect(tables["lead_events"]![0]!["note"]).toBe(`Lead creat din mesaj Storia.ro. ${TEXT}`);
    expect(tables["notifications"]![0]).toMatchObject({ user_id: "agent-obisnuit", title: "Lead nou din Storia.ro", body: `${CLIENT} a trimis un mesaj pentru „Apartament obișnuit”.` });
    expect(tables["audit_logs"]![0]!["new_values"]).toEqual({ property_id: P_PLAIN, transaction_id: expect.any(String), message_id: expect.any(String), assigned_to: "agent-obisnuit" });
  });
});

describe("erorile din jurnal", () => {
  it("arată mesajul și codul, fără datele clientului", async () => {
    const error = { code: "42501", message: "permission denied for table leads", details: `Failing row contains (${CLIENT}, ${CLIENT_MAIL})`, hint: TEXT };
    const { admin } = world("published", { leads: error });
    holder.admin = admin;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await processStoriaNotification({ eventId: null, parsed: payload(U_SALE) });
    const logged = JSON.stringify(spy.mock.calls);
    spy.mockRestore();
    expect(res).toEqual({ processed: false, note: "eroare la procesare: permission denied for table leads (cod 42501)" });
    for (const text of [res.note, logged]) {
      expect(text).not.toContain("[object Object]");
      for (const secret of [CLIENT, CLIENT_MAIL, TEXT]) expect(text).not.toContain(secret);
    }
    expect(logged).toContain("42501");
  });

  it("portalErrorText: obiect, Error, text și valori fără mesaj", () => {
    expect(portalErrorText({ message: "m", code: "23505", details: "d" })).toBe("m (cod 23505)");
    expect(portalErrorText(Object.assign(new Error("boom"), { code: "X1" }))).toBe("boom (cod X1)");
    expect(portalErrorText(new Error("simplu"))).toBe("simplu");
    expect(portalErrorText({ code: 500 })).toBe("eroare fără mesaj (cod 500)");
    expect(portalErrorText({})).toBe("eroare fără mesaj");
    expect(portalErrorText("text")).toBe("text");
    expect(portalErrorText(null)).toBe("eroare necunoscută");
  });
});

describe("alte portaluri cu același tipar", () => {
  it("mesajul VDI.ro se înregistrează o singură dată, fără onConflict pe indexul parțial", async () => {
    const { admin, tables } = world();
    const row = { organization_id: ORG, portal: "vdi", property_id: null, external_message_id: "m-1", sender_name: CLIENT, sender_email: null, sender_phone: null, body: TEXT, sent_at: "2026-12-20T08:00:00Z" };
    const first = await insertPortalMessageOnce(admin, row);
    expect(first).toMatchObject({ id: expect.any(String) });
    tables["portal_messages"]![0]!["lead_id"] = "lead-9";
    const second = await insertPortalMessageOnce(admin, row);
    expect(second).toMatchObject({ id: first!.id, lead_id: "lead-9" });
    expect(tables["portal_messages"]).toHaveLength(1);
    // Același id în altă agenție este alt mesaj.
    await insertPortalMessageOnce(admin, { ...row, organization_id: OTHER });
    expect(tables["portal_messages"]).toHaveLength(2);
  });
});

describe("răspunsul agentului", () => {
  it("ecranul spune că se răspunde prin telefon sau email", () => {
    expect(STORIA_REPLY_NOTE).toMatch(/telefon sau email/);
  });
});
