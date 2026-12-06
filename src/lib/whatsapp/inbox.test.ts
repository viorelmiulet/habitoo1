import { describe, expect, it } from "vitest";
import { filterWhatsappInbox, formatInboxTime, mapInboxRow, readCreatePrefill, splitContactName, whatsappCreatePrefill, whatsappInboxStatusLabel } from "./inbox";

const row = (over: Record<string, unknown> = {}) => ({
  phone: "+40758433114", last_at: "2026-12-06T10:00:00Z", unread: 1, wa_name: "Viorel", contact_id: null, contact_name: null,
  lead_id: null, lead_name: null, last_direction: "inbound", last_body: "Bună ziua", last_type: "text", last_status: "received", last_template: null, ...over,
});

describe("numele conversației", () => {
  it("contactul din CRM are prioritate, apoi lead-ul, apoi numele de la WhatsApp, apoi numărul", () => {
    expect(mapInboxRow(row({ contact_id: "c1", contact_name: "Ana Pop", lead_id: "l1", lead_name: "Ana lead" }))).toMatchObject({ name: "Ana Pop", nameSource: "contact", contactId: "c1", leadId: "l1" });
    expect(mapInboxRow(row({ lead_id: "l1", lead_name: "Ana lead" }))).toMatchObject({ name: "Ana lead", nameSource: "lead" });
    expect(mapInboxRow(row())).toMatchObject({ name: "Viorel", nameSource: "whatsapp", contactId: null, leadId: null });
    expect(mapInboxRow(row({ wa_name: "  " }))).toMatchObject({ name: "+40758433114", nameSource: "phone" });
    // contact fără nume completat: nu rămâne gol
    expect(mapInboxRow(row({ contact_id: "c1", contact_name: null })).name).toBe("Viorel");
  });

  it("ultimul mesaj: text, șablon sau tipul mesajului; starea doar pentru mesajele trimise", () => {
    expect(mapInboxRow(row()).last).toEqual({ direction: "inbound", text: "Bună ziua", status: "received" });
    expect(mapInboxRow(row({ last_body: null, last_type: "image" })).last.text).toBe("[image]");
    expect(mapInboxRow(row({ last_body: null, last_template: "confirmare" })).last.text).toBe("Șablon · confirmare");
    expect(whatsappInboxStatusLabel(mapInboxRow(row()), true)).toBeNull();
    const sent = (status: string) => mapInboxRow(row({ last_direction: "outbound", last_status: status }));
    expect(["pending", "sent", "delivered", "read"].map((s) => whatsappInboxStatusLabel(sent(s), true))).toEqual(["Se trimite…", "Trimis", "Livrat", "Citit"]);
    expect(whatsappInboxStatusLabel(sent("failed"), true)).toBe("Eșuat");
  });
});

describe("căutarea și precompletarea", () => {
  const list = [mapInboxRow(row()), mapInboxRow(row({ phone: "+40722111222", contact_id: "c1", contact_name: "Ștefan Țăran", wa_name: "Fane" }))];
  it("caută după nume fără diacritice, după numele de la WhatsApp și după cifrele numărului", () => {
    expect(filterWhatsappInbox(list, "stefan tar").map((c) => c.phone)).toEqual(["+40722111222"]);
    expect(filterWhatsappInbox(list, "fane").map((c) => c.phone)).toEqual(["+40722111222"]);
    expect(filterWhatsappInbox(list, "0758 433").map((c) => c.phone)).toEqual(["+40758433114"]);
    expect(filterWhatsappInbox(list, "0799").map((c) => c.phone)).toEqual([]);
    expect(filterWhatsappInbox(list, "758 433").map((c) => c.phone)).toEqual(["+40758433114"]);
    expect(filterWhatsappInbox(list, "  ")).toHaveLength(2);
  });

  it("„Creează contact / lead” trimite numărul și numele, iar formularul le citește", () => {
    expect(whatsappCreatePrefill({ phone: "+40758433114", waName: "Viorel" })).toEqual({ new: true, telefon: "+40758433114", nume: "Viorel" });
    expect(whatsappCreatePrefill({ phone: "+40758433114", waName: null })).toEqual({ new: true, telefon: "+40758433114" });
    expect(readCreatePrefill({ telefon: "+40758433114", nume: " Viorel Pop " })).toEqual({ telefon: "+40758433114", nume: "Viorel Pop" });
    expect(readCreatePrefill({ telefon: 40758433114 })).toEqual({ telefon: "40758433114" });
    expect(readCreatePrefill({ telefon: "<script>", nume: "" })).toEqual({});
    expect(splitContactName("Viorel Pop Ionescu")).toEqual({ first: "Viorel", last: "Pop Ionescu" });
    expect(splitContactName(undefined)).toEqual({ first: "", last: "" });
  });

  it("ora pentru azi, data pentru zilele anterioare", () => {
    const now = Date.parse("2026-12-06T18:00:00Z");
    expect(formatInboxTime("2026-12-06T10:05:00Z", now)).toBe("12:05");
    expect(formatInboxTime("2026-12-04T10:05:00Z", now)).toBe("04.12");
  });
});
