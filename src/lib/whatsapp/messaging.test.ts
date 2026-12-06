import { describe, expect, it, vi } from "vitest";
import { parseWhatsappWebhook } from "./core";
import { whatsappMetaErrorMessage } from "./meta-errors";
import { WhatsappSendError, createWhatsappTemplate, loadOwnConnection, sendWhatsappTemplate, sendWhatsappText } from "./messaging.server";
import {
  WHATSAPP_NOT_CONNECTED_MESSAGE,
  WHATSAPP_WINDOW_EXPIRED_MESSAGE,
  buildTemplateCreateBody,
  isWithinWhatsappWindow,
  normalizeWhatsappPhone,
  whatsappTemplateInput,
} from "./templates";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const AGENT_A = "agent-a", AGENT_B = "agent-b";

type Row = Record<string, unknown>;
/** Bază de date minimă în memorie: filtre `eq`, ordonare ignorată, `maybeSingle`. */
function fakeDb(tables: Record<string, Row[]>) {
  const rpc = vi.fn(async (_name: string, _args: Row) => ({ data: "msg-1", error: null }));
  const upserts: Row[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      upsert: (row: Row) => {
        upserts.push(row);
        return { select: () => ({ single: async () => ({ data: { id: "t-new", ...row }, error: null }) }) };
      },
    };
    return q;
  };
  return { from, rpc, upserts };
}

const connection = { id: "conn-a", user_id: AGENT_A, organization_id: "org", waba_id: "111222333", phone_number_id: "999888777", business_token_enc: "enc", status: "connected" };
const inbound = (hoursAgo: number) => ({ connection_id: "conn-a", customer_phone: "+40722111222", direction: "inbound", wa_timestamp: new Date(NOW - hoursAgo * 3600_000).toISOString() });

function deps(response: unknown = { messages: [{ id: "wamid.NEW" }] }, status = 200) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(response), { status }));
  return { fetchMock, deps: { fetch: fetchMock as unknown as typeof fetch, decrypt: () => "TOKEN-A", now: () => NOW } };
}

describe("trimiterea unui mesaj text", () => {
  it("în fereastra de 24 de ore: trimite prin Cloud API cu tokenul agentului și salvează mesajul", async () => {
    const db = fakeDb({ whatsapp_connections: [connection], whatsapp_messages: [inbound(3)] });
    const d = deps();
    const out = await sendWhatsappText(db, { userId: AGENT_A, phone: "0722 111 222", text: "Bună ziua!" }, d.deps);
    expect(out.waMessageId).toBe("wamid.NEW");
    expect(d.fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = d.fetchMock.mock.calls[0]!;
    expect(url).toMatch(/graph\.facebook\.com\/v[\d.]+\/999888777\/messages$/);
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["authorization"]).toBe("Bearer TOKEN-A");
    expect(JSON.parse(String(init?.body))).toEqual({
      messaging_product: "whatsapp", recipient_type: "individual", to: "40722111222", type: "text", text: { preview_url: false, body: "Bună ziua!" },
    });
    expect(db.rpc).toHaveBeenCalledWith("whatsapp_record_outbound", expect.objectContaining({
      _user: AGENT_A, _wa_message_id: "wamid.NEW", _customer_phone: "+40722111222", _message_type: "text", _body: "Bună ziua!", _template_name: null,
    }));
  });

  it("în afara ferestrei: blocat înainte de orice apel către Meta", async () => {
    for (const messages of [[inbound(25)], []]) {
      const db = fakeDb({ whatsapp_connections: [connection], whatsapp_messages: messages });
      const d = deps();
      await expect(sendWhatsappText(db, { userId: AGENT_A, phone: "+40722111222", text: "Salut" }, d.deps)).rejects.toMatchObject({
        kind: "window_expired", message: WHATSAPP_WINDOW_EXPIRED_MESSAGE,
      });
      expect(d.fetchMock).not.toHaveBeenCalled();
      expect(db.rpc).not.toHaveBeenCalled();
    }
  });

  it("fereastra se numără exact 24 de ore de la ultimul mesaj al clientului", () => {
    const at = (h: number) => new Date(NOW - h * 3600_000).toISOString();
    expect(isWithinWhatsappWindow(at(23.99), NOW)).toBe(true);
    expect(isWithinWhatsappWindow(at(24), NOW)).toBe(false);
    expect(isWithinWhatsappWindow(null, NOW)).toBe(false);
  });

  it("agentul nu poate trimite de pe conexiunea altui agent", async () => {
    // Doar agentul A are conexiune; clientul i-a scris lui A acum o oră.
    const db = fakeDb({ whatsapp_connections: [connection], whatsapp_messages: [inbound(1)] });
    const d = deps();
    await expect(sendWhatsappText(db, { userId: AGENT_B, phone: "+40722111222", text: "Salut" }, d.deps)).rejects.toMatchObject({
      kind: "not_connected", message: WHATSAPP_NOT_CONNECTED_MESSAGE,
    });
    await expect(sendWhatsappTemplate(db, { userId: AGENT_B, phone: "+40722111222", templateId: "t1", variables: [] }, d.deps)).rejects.toMatchObject({ kind: "not_connected" });
    await expect(loadOwnConnection(db, AGENT_B, d.deps)).rejects.toBeInstanceOf(WhatsappSendError);
    expect(d.fetchMock).not.toHaveBeenCalled();
  });

  it("eroarea Meta ajunge la agent în română, cu codul erorii, fără textul Meta", async () => {
    const db = fakeDb({ whatsapp_connections: [connection], whatsapp_messages: [inbound(1)] });
    const d = deps({ error: { message: "(#131026) Message undeliverable secret-detail", code: 131026 } }, 400);
    const err = await sendWhatsappText(db, { userId: AGENT_A, phone: "+40722111222", text: "Salut" }, d.deps).catch((e) => e);
    expect(err.message).toBe("Număr invalid: clientul nu are WhatsApp pe acest număr sau nu poate primi mesajul. (cod 131026)");
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("mesajele pentru erorile frecvente includ codul", () => {
    expect(whatsappMetaErrorMessage({ code: 131047, subcode: null })).toBe("Fereastra de 24 de ore a expirat. Trimite un șablon aprobat. (cod 131047)");
    expect(whatsappMetaErrorMessage({ code: 132001, subcode: null })).toContain("Șablon neaprobat");
    expect(whatsappMetaErrorMessage({ code: 131042, subcode: null })).toContain("Lipsă metodă de plată");
    expect(whatsappMetaErrorMessage({ code: 100, subcode: 2388024 })).toBe("Există deja un șablon cu acest nume în limba română. (cod 100/2388024)");
    expect(whatsappMetaErrorMessage({ code: 999999, subcode: null })).toBe("WhatsApp a respins cererea. (cod 999999)");
  });
});

describe("șabloane", () => {
  const input = whatsappTemplateInput.parse({
    name: "confirmare_vizionare",
    category: "UTILITY",
    body: "Bună ziua, {{1}}! Vizionarea pentru {{2}} este confirmată. Vă așteptăm.",
    examples: ["Maria", "apartamentul din Floreasca"],
    footer: "Habitoo",
  });

  it("crearea trimite la Meta forma cerută de `POST /{waba_id}/message_templates`", async () => {
    expect(buildTemplateCreateBody(input)).toEqual({
      name: "confirmare_vizionare",
      language: "ro",
      category: "UTILITY",
      components: [
        { type: "BODY", text: "Bună ziua, {{1}}! Vizionarea pentru {{2}} este confirmată. Vă așteptăm.", example: { body_text: [["Maria", "apartamentul din Floreasca"]] } },
        { type: "FOOTER", text: "Habitoo" },
      ],
    });
    const db = fakeDb({ whatsapp_connections: [connection] });
    const d = deps({ id: "555666777", status: "PENDING", category: "UTILITY" });
    const view = await createWhatsappTemplate(db, AGENT_A, input, d.deps);
    const [url, init] = d.fetchMock.mock.calls[0]!;
    expect(url).toMatch(/\/111222333\/message_templates$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(buildTemplateCreateBody(input));
    expect(db.upserts[0]).toMatchObject({ user_id: AGENT_A, waba_id: "111222333", meta_template_id: "555666777", status: "pending", variable_count: 2, footer_text: "Habitoo" });
    expect(view).toMatchObject({ name: "confirmare_vizionare", status: "pending", variableCount: 2 });
  });

  it("validarea: nume doar cu litere mici și „_”, exemple pentru fiecare variabilă, variabile în ordine", () => {
    const base = { name: "oferta_noua", category: "MARKETING", body: "Salut, {{1}}! Avem o ofertă nouă pentru tine.", examples: ["Ana"] };
    expect(whatsappTemplateInput.safeParse(base).success).toBe(true);
    expect(whatsappTemplateInput.safeParse({ ...base, name: "Oferta Noua" }).success).toBe(false);
    expect(whatsappTemplateInput.safeParse({ ...base, examples: [] }).success).toBe(false);
    expect(whatsappTemplateInput.safeParse({ ...base, body: "Salut, {{2}}! Avem o ofertă nouă." }).success).toBe(false);
    expect(whatsappTemplateInput.safeParse({ ...base, category: "AUTHENTICATION" }).success).toBe(false);
  });

  it("trimiterea unui șablon aprobat merge și în afara ferestrei; unul neaprobat este blocat", async () => {
    const template = { id: "t1", connection_id: "conn-a", name: "confirmare_vizionare", language: "ro", status: "approved", body_text: "Bună ziua, {{1}}! Vizionarea pentru {{2}} este confirmată.", footer_text: null, variable_count: 2 };
    const db = fakeDb({ whatsapp_connections: [connection], whatsapp_messages: [inbound(72)], whatsapp_templates: [template] });
    const d = deps();
    await sendWhatsappTemplate(db, { userId: AGENT_A, phone: "+40722111222", templateId: "t1", variables: ["Maria", "apartament"] }, d.deps);
    expect(JSON.parse(String(d.fetchMock.mock.calls[0]![1]?.body))).toEqual({
      messaging_product: "whatsapp", recipient_type: "individual", to: "40722111222", type: "template",
      template: { name: "confirmare_vizionare", language: { code: "ro" }, components: [{ type: "body", parameters: [{ type: "text", text: "Maria" }, { type: "text", text: "apartament" }] }] },
    });
    expect(db.rpc).toHaveBeenCalledWith("whatsapp_record_outbound", expect.objectContaining({
      _message_type: "template", _template_name: "confirmare_vizionare", _body: "Bună ziua, Maria! Vizionarea pentru apartament este confirmată.",
    }));

    const pending = fakeDb({ whatsapp_connections: [connection], whatsapp_templates: [{ ...template, status: "pending" }] });
    const d2 = deps();
    await expect(sendWhatsappTemplate(pending, { userId: AGENT_A, phone: "+40722111222", templateId: "t1", variables: ["a", "b"] }, d2.deps)).rejects.toMatchObject({ kind: "template_not_approved" });
    await expect(sendWhatsappTemplate(db, { userId: AGENT_A, phone: "+40722111222", templateId: "t1", variables: ["doar una"] }, d2.deps)).rejects.toMatchObject({ kind: "variables" });
    expect(d2.fetchMock).not.toHaveBeenCalled();
  });

  it("notificarea `message_template_status_update` este recunoscută", () => {
    const payload = { object: "whatsapp_business_account", entry: [{ id: "111222333", changes: [{ field: "message_template_status_update",
      value: { event: "REJECTED", message_template_id: 555666777, message_template_name: "confirmare_vizionare", message_template_language: "ro", reason: "INVALID_FORMAT" } }] }] };
    expect(parseWhatsappWebhook(payload)).toEqual([
      { kind: "template_status", wabaId: "111222333", templateId: "555666777", name: "confirmare_vizionare", language: "ro", event: "REJECTED", reason: "INVALID_FORMAT" },
    ]);
  });
});

describe("numere de telefon", () => {
  it("numerele românești fără prefix primesc +40", () => {
    expect(normalizeWhatsappPhone("0722 111 222")).toBe("+40722111222");
    expect(normalizeWhatsappPhone("+40 722 111 222")).toBe("+40722111222");
    expect(normalizeWhatsappPhone("0040722111222")).toBe("+40722111222");
    expect(normalizeWhatsappPhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizeWhatsappPhone("123")).toBeNull();
  });
});
