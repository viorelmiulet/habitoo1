// LD1 — mesajele Storia pe unitățile și paginile ansamblurilor. Persoane și ansambluri fictive, bază simulată în
// memorie care, ca baza reală, refuză `onConflict` pe coloanele unui index unic parțial. Fără rețea și fără emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn(async (_input: unknown) => undefined);
vi.mock("@/lib/mailgun.server", () => ({ sendEmail }));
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

type Row = Record<string, unknown>;

/** Indexurile unice parțiale ale bazei reale: `ON CONFLICT` pe coloanele lor este refuzat (42P10). */
const PARTIAL_UNIQUE: Record<string, string[]> = {
  portal_unmatched_messages: ["portal", "external_message_id"],
  portal_messages: ["portal", "organization_id", "external_message_id"],
};
const NO_CONSTRAINT = {
  code: "42P10",
  message: "there is no unique or exclusion constraint matching the ON CONFLICT specification",
};

function fakeDb(seed: Record<string, Row[]>, broken: Record<string, Row> = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(seed)) tables[k] = v.map((r) => ({ ...r }));
  let seq = 0;
  const rows = (t: string) => (tables[t] ??= []);
  const like = (v: unknown, pattern: string) => {
    const re = new RegExp(
      "^" + pattern.split("%").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
      "i",
    );
    return typeof v === "string" && re.test(v);
  };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "upsert" = "select";
    let payload: Row | null = null;
    let conflict: string | null = null;
    let lim = Infinity;
    const run = () => {
      if (broken[table] && op !== "select") return { data: null, error: broken[table] };
      if (op === "insert" || op === "upsert") {
        const partial = PARTIAL_UNIQUE[table];
        if (op === "upsert" && conflict && partial && conflict.split(",").map((c) => c.trim()).join() === partial.join())
          return { data: null, error: NO_CONSTRAINT };
        const row: Row = { id: `${table}-${++seq}`, ...payload! };
        if (partial && row["external_message_id"] != null && rows(table).some((r) => partial.every((c) => r[c] === row[c])))
          return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint "${table}_key"`, details: `Key = (${String(row["sender_name"])})` } };
        if (rows(table).some((r) => r["id"] === row["id"]))
          return op === "upsert" ? { data: null, error: null } : { data: null, error: { code: "23505", message: "duplicate key" } };
        rows(table).push(row);
        return { data: [row], error: null };
      }
      const hit = rows(table).filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        hit.forEach((r) => Object.assign(r, payload));
        return { data: hit, error: null };
      }
      return { data: hit.slice(0, lim), error: null };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      insert: (r: Row) => ((op = "insert"), (payload = r), api),
      upsert: (r: Row, o?: { onConflict?: string }) => ((op = "upsert"), (payload = r), (conflict = o?.onConflict ?? null), api),
      update: (r: Row) => ((op = "update"), (payload = r), api),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), api),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), api),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), api),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), api),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), api),
      ilike: (k: string, p: string) => (filters.push((r) => like(r[k], p)), api),
      or: (expr: string) => {
        const parts = expr.split(",").map((p) => {
          const [k, , ...rest] = p.split(".");
          return { k: k!, p: rest.join(".") };
        });
        filters.push((r) => parts.some(({ k, p }) => like(r[k], p)));
        return api;
      },
      not: (k: string, o: string, v: unknown) => {
        if (o === "is") filters.push((r) => (r[k] ?? null) !== v);
        else filters.push((r) => !String(v).slice(1, -1).split(",").includes(String(r[k])));
        return api;
      },
      order: () => api,
      limit: (n: number) => ((lim = n), api),
      maybeSingle: async () => {
        const res = run();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      single: async () => {
        const res = run();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      then: (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve(run()).then(ok, bad),
    };
    return api;
  };
  return { admin: { from, rpc: async () => ({ data: null, error: null }) } as never, tables };
}

const ORG = "org-fictiv";
const OTHER = "org-alta";
const P_UNIT = "11111111-1111-4111-8111-111111111111";
const P_GONE = "22222222-2222-4222-8222-222222222222";
const P_MOVED = "33333333-3333-4333-8333-333333333333";
const P_PLAIN = "44444444-4444-4444-8444-444444444444";
const U_SALE = "aaaaaaa1-0000-4000-8000-000000000001";
const U_RENT = "aaaaaaa1-0000-4000-8000-000000000002";
const U_GONE = "aaaaaaa1-0000-4000-8000-000000000003";
const U_MOVED = "aaaaaaa1-0000-4000-8000-000000000004";
const U_PLAIN = "aaaaaaa1-0000-4000-8000-000000000005";
const U_DEV = "bbbbbbb1-0000-4000-8000-000000000001";
const U_DEV_FREE = "bbbbbbb1-0000-4000-8000-000000000002";
const U_DEV_OFF = "bbbbbbb1-0000-4000-8000-000000000003";
const UNKNOWN = "cccccccc-0000-4000-8000-000000000009";
const CLIENT = "Persoana Fictiva";
const CLIENT_MAIL = "persoana@example.test";
const TEXT = "Text fictiv de la client";

function world(unitStatus = "published", broken: Record<string, Row> = {}) {
  return fakeDb(
    {
      properties: [
        { id: P_UNIT, organization_id: ORG, assigned_to: "agent-unitate", title: "Unitate A12", deleted_at: null },
        { id: P_GONE, organization_id: ORG, assigned_to: "agent-unitate", title: "Unitate ștearsă", deleted_at: "2026-11-01T00:00:00Z" },
        { id: P_MOVED, organization_id: OTHER, assigned_to: "agent-alt", title: "Unitate mutată", deleted_at: null },
        { id: P_PLAIN, organization_id: ORG, assigned_to: "agent-obisnuit", title: "Apartament obișnuit", deleted_at: null },
      ],
      portal_listings: [
        { organization_id: ORG, property_id: P_PLAIN, portal: "storia", external_id: `SALE:${U_PLAIN}`, public_url: null },
      ],
      storia_development_units: [
        { id: "u1", property_id: P_UNIT, organization_id: ORG, transaction_kind: "sale", external_uuid: U_SALE, status: unitStatus, public_url: "https://www.storia.ro/ro/oferta/unitate-a12-IDINUx.html" },
        { id: "u2", property_id: P_UNIT, organization_id: ORG, transaction_kind: "rent", external_uuid: U_RENT, status: unitStatus, public_url: null },
        { id: "u3", property_id: P_GONE, organization_id: ORG, transaction_kind: "sale", external_uuid: U_GONE, status: "published", public_url: null },
        { id: "u4", property_id: P_MOVED, organization_id: ORG, transaction_kind: "sale", external_uuid: U_MOVED, status: "published", public_url: null },
      ],
      development_portal_publications: [
        { id: "d1", development_id: "dev-1", organization_id: ORG, portal: "storia", external_uuid: U_DEV, status: "published" },
        { id: "d2", development_id: "dev-2", organization_id: ORG, portal: "storia", external_uuid: U_DEV_FREE, status: "published" },
        { id: "d3", development_id: "dev-3", organization_id: ORG, portal: "storia", external_uuid: U_DEV_OFF, status: "expired" },
        { id: "d4", development_id: "dev-1", organization_id: ORG, portal: "housera", external_uuid: UNKNOWN, status: "published" },
      ],
      developments: [
        { id: "dev-1", organization_id: ORG, name: "Ansamblul Fictiv Nord", assigned_to: "agent-ansamblu", deleted_at: null },
        { id: "dev-2", organization_id: ORG, name: "Ansamblul Fictiv Sud", assigned_to: null, deleted_at: null },
        { id: "dev-3", organization_id: ORG, name: "Ansamblul Fictiv Est", assigned_to: "agent-plecat", deleted_at: null },
      ],
      profiles: [
        { id: "agent-ansamblu", organization_id: ORG, is_active: true, email: "agent@example.test" },
        { id: "agent-plecat", organization_id: ORG, is_active: false, email: null },
        { id: "admin-inactiv", organization_id: ORG, is_active: false, email: null },
        { id: "admin-zeta", organization_id: ORG, is_active: true, email: null },
      ],
      user_roles: [
        { user_id: "super-1", role: "superadmin", organization_id: null },
        { user_id: "admin-inactiv", role: "agency_admin", organization_id: ORG },
        { user_id: "admin-zeta", role: "agency_admin", organization_id: ORG },
        { user_id: "admin-alt", role: "agency_admin", organization_id: OTHER },
      ],
    },
    broken,
  );
}

let msg = 1000;
function payload(uuid: string, over: Record<string, unknown> = {}) {
  const id = (over["id"] as number | undefined) ?? ++msg;
  return {
    flow: "incoming_message",
    event_type: "incoming_message_success",
    object_id: uuid,
    transaction_id: `tx-${id}`,
    data: {
      conversation_id: `conv-${uuid}`,
      id,
      uuid,
      message: TEXT,
      sender_name: CLIENT,
      sender_email: CLIENT_MAIL,
      created_at: "2026-12-20T10:00:00+0200",
      ...over,
    },
  };
}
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
        expect(tables["storia_development_units"]!.every((u) => u["status"] === status || u["id"] === "u3" || u["id"] === "u4")).toBe(true);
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

describe("mesaj pe pagina ansamblului", () => {
  it("cu agent activ: lead fără proprietate, cu numele ansamblului în notă și în notificare", async () => {
    const { admin, tables } = world();
    const res = await run(admin, payload(U_DEV));
    expect(res.note).toMatch(/lead nou/);
    const lead = tables["leads"]![0]!;
    expect(lead).toMatchObject({ organization_id: ORG, property_id: null, assigned_to: "agent-ansamblu" });
    expect(String(lead["notes"])).toContain("ansamblul „Ansamblul Fictiv Nord”");
    expect(tables["portal_messages"]![0]).toMatchObject({ property_id: null, lead_id: lead["id"] });
    const notice = tables["notifications"]!.find((n) => n["user_id"] === "agent-ansamblu")!;
    expect(notice["body"]).toContain("ansamblul „Ansamblul Fictiv Nord”");
    expect(tables["audit_logs"]![0]!["new_values"]).toMatchObject({ development_id: "dev-1", property_id: null });
    expect(String(tables["lead_events"]![0]!["note"])).toContain("Ansamblul Fictiv Nord");
  });

  it("al doilea mesaj în conversația ansamblului rămâne pe același lead", async () => {
    const { admin, tables } = world();
    await run(admin, payload(U_DEV));
    await run(admin, payload(U_DEV, { message: "Încă un text fictiv" }));
    expect(tables["leads"]).toHaveLength(1);
    expect(tables["notifications"]!.filter((n) => n["user_id"] === "agent-ansamblu")).toHaveLength(2);
  });

  it("fără agent: ajunge la administratorul activ al agenției", async () => {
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
