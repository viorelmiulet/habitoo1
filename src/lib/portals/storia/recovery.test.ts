// LD2 — recuperarea mesajelor Storia blocate. 95 de evenimente fictive într-o bază simulată în memorie; fără rețea,
// fără emailuri reale și fără niciun eveniment real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn(async (_input: { to: string; subject: string; text: string; key: string; label: string }) => ({ ok: true as const, status: "sent" as const }));
vi.mock("@/lib/service-email.server", () => ({ sendServiceEmail: (m: Parameters<typeof sendEmail>[0]) => sendEmail(m) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { announceStoriaRecovery, recoverStoriaBatch, requireStoriaRecoveryAccess, storiaBlockedSummary } from "./recovery.server";
import {
  STORIA_RECOVERY_DENIED, UNKNOWN_AGENCY, addRecoveryCounts, blockedPeriod, blockedSentence, emptyRecoveryCounts,
  recoveredTitle, type StoriaRecoveryCounts,
} from "./recovery";
import { ORG, P_FREE, P_UNIT, UNKNOWN, U_DEV, U_FREE, U_GONE, U_SALE, payload, world, type Row } from "./test-db";

const NOW = new Date("2026-12-28T18:00:00Z");
const PERSONS = 12;
const mail = (p: number) => `client${p}@example.test`;
const name = (p: number) => `Client Fictiv ${p}`;
const text = (i: number) => `Text fictiv numărul ${i}`;
const sentAt = (i: number) => new Date(Date.UTC(2026, 9, 10, 8) + i * 3_600_000).toISOString();
const targetOf = (p: number) => (p < 6 ? U_SALE : p < 9 ? U_FREE : U_DEV);

function events(): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < 95; i += 1) {
    const p = i % PERSONS;
    const uuid = i % 19 === 18 ? UNKNOWN : i % 19 === 17 ? U_GONE : targetOf(p);
    rows.push({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      portal: "storia",
      processed: false,
      signature_valid: true,
      attempts: 5,
      next_attempt_at: null,
      process_note: "eroare la procesare: [object Object]",
      received_at: sentAt(i),
      parsed_payload: payload(uuid, {
        id: 5000 + i, conversation_id: `conv-${p}-${uuid}`, message: text(i), sender_name: name(p), sender_email: mail(p), created_at: sentAt(i),
      }),
    });
  }
  return rows;
}

/** Evenimente care nu sunt „blocate”: reluarea automată încă lucrează, alt flux, deja procesat, semnătură invalidă. */
const OTHERS: Row[] = [
  { id: "x-retry", portal: "storia", processed: false, signature_valid: true, attempts: 2, next_attempt_at: "2026-12-28T19:00:00Z", received_at: sentAt(200), parsed_payload: payload(U_SALE, { id: 9001 }) },
  { id: "x-flow", portal: "storia", processed: false, signature_valid: true, attempts: 5, received_at: sentAt(201), parsed_payload: { flow: "publish_advert", data: {} } },
  { id: "x-done", portal: "storia", processed: true, signature_valid: true, attempts: 5, received_at: sentAt(202), parsed_payload: payload(U_SALE, { id: 9002 }) },
  { id: "x-sig", portal: "storia", processed: false, signature_valid: false, attempts: 5, received_at: sentAt(203), parsed_payload: payload(U_SALE, { id: 9003 }) },
];

function setup(broken: Record<string, Row> = {}) {
  const db = world("published", broken);
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  (db.admin as unknown as { rpc: unknown }).rpc = rpc;
  db.tables["portal_webhook_events"] = [...events(), ...OTHERS.map((r) => ({ ...r }))];
  db.tables["organizations"] = [{ id: ORG, name: "Agenția Fictivă" }];
  db.tables["profiles"]!.push({ id: "agent-altul", organization_id: ORG, is_active: true, email: "altul@example.test" });
  // Clientul 0 are deja un lead deschis pe aceeași unitate, la alt agent și în altă etapă.
  db.tables["leads"] = [{
    id: "lead-vechi", organization_id: ORG, property_id: P_UNIT, name: name(0), email: mail(0), source: "Storia.ro", stage: "viewing",
    assigned_to: "agent-altul", notes: "Notă veche", last_interaction_at: "2026-12-01T10:00:00.000Z", created_at: "2026-09-01T10:00:00.000Z", deleted_at: null,
  }];
  return { ...db, rpc };
}

/** O apăsare a butonului: grupuri unul după altul, până la capăt, la întrerupere sau la „ocupat”. */
async function press(admin: never, stopAfter = Infinity) {
  let counts: StoriaRecoveryCounts = emptyRecoveryCounts();
  const skip: string[] = [];
  let batches = 0;
  let announced = 0;
  for (;;) {
    if (batches >= stopAfter) return { counts, batches, announced, state: "interrupted" as const };
    const batch = await recoverStoriaBatch(admin, { skip, now: NOW });
    if (batch.busy) return { counts, batches, announced, state: "busy" as const };
    batches += 1;
    counts = addRecoveryCounts(counts, batch.counts);
    skip.push(...batch.failedIds);
    announced = batch.announced;
    if (batch.done) return { counts, batches, announced, state: "done" as const };
  }
}

const blockedLeft = (tables: Record<string, Row[]>) =>
  tables["portal_webhook_events"]!.filter((e) => !e["processed"] && e["attempts"] === 5 && e["signature_valid"] === true && (e["parsed_payload"] as { flow?: string }).flow === "incoming_message").length;

beforeEach(() => sendEmail.mockClear());

describe("cardul: numerele mesajelor blocate", () => {
  it("câte sunt, de la câte persoane, din ce perioadă și câte pe fiecare agenție", async () => {
    const { admin } = setup();
    const summary = await storiaBlockedSummary(admin);
    expect(summary).toEqual({
      count: 95, persons: PERSONS, from: sentAt(0), to: sentAt(94),
      agencies: [{ name: "Agenția Fictivă", count: 90 }, { name: UNKNOWN_AGENCY, count: 5 }],
    });
    expect(blockedPeriod(summary)).toBe("10.10.2026 – 14.10.2026");
    expect(blockedSentence(summary)).toBe("95 de mesaje de la 12 persoane, din perioada 10.10.2026 – 14.10.2026.");
    expect(JSON.stringify(summary)).not.toMatch(/Client Fictiv|example\.test|Text fictiv/);
  });

  it("fără mesaje blocate nu rămâne nimic de arătat", async () => {
    const { admin, tables } = setup();
    tables["portal_webhook_events"] = OTHERS.map((r) => ({ ...r }));
    expect(await storiaBlockedSummary(admin)).toEqual({ count: 0, persons: 0, from: null, to: null, agencies: [] });
  });
});

describe("recuperarea", () => {
  it("întreruptă la jumătate și reluată: toate mesajele, fără dubluri, în ordinea primirii", async () => {
    const { admin, tables, rpc } = setup();
    const first = await press(admin, 10);
    expect(first).toMatchObject({ state: "interrupted", batches: 10 });
    expect(blockedLeft(tables)).toBe(45);
    // Primele 50 în ordinea primirii, nimic anunțat încă.
    expect(tables["portal_webhook_events"]!.filter((e) => e["processed"] && String(e["id"]).startsWith("0000")).map((e) => e["received_at"])).toEqual(events().slice(0, 50).map((e) => e["received_at"]));
    expect(tables["notifications"]!.filter((n) => n["type"] === "lead")).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();

    const second = await press(admin);
    expect(second.state).toBe("done");
    const total = addRecoveryCounts(first.counts, second.counts);
    expect(total).toEqual({ created: 11, added: 74, unmatched: 10, duplicates: 0, failed: 0 });
    expect(blockedLeft(tables)).toBe(0);

    // Un lead pe client; clientul 0 rămâne pe lead-ul lui vechi.
    expect(tables["leads"]).toHaveLength(12);
    const ids = tables["portal_messages"]!.map((m) => m["external_message_id"]);
    expect(ids).toHaveLength(85);
    expect(new Set(ids).size).toBe(85);
    expect(tables["portal_unmatched_messages"]).toHaveLength(10);
    expect(tables["portal_messages"]!.every((m) => m["lead_id"])).toBe(true);

    // Evenimentele din afara recuperării rămân neatinse, iar reluarea automată nu este rearmată.
    for (const other of OTHERS) expect(tables["portal_webhook_events"]!.find((e) => e["id"] === other["id"])).toEqual(other);
    expect(rpc).not.toHaveBeenCalled();
    const notes = tables["portal_webhook_events"]!.filter((e) => String(e["id"]).startsWith("0000")).map((e) => String(e["process_note"]));
    expect(notes.every((n) => n.startsWith("recuperat din Storia · "))).toBe(true);
    expect(notes.join("\n")).not.toMatch(/Client Fictiv|example\.test|Text fictiv/);
  });

  it("lead-ul, mesajul și istoricul poartă data reală, iar nota spune când a fost recuperat", async () => {
    const { admin, tables } = setup();
    await press(admin);
    const lead = tables["leads"]!.find((l) => l["email"] === mail(1))!;
    expect(lead).toMatchObject({ created_at: sentAt(1), property_id: P_UNIT, assigned_to: "agent-unitate", stage: "new" });
    expect(String(lead["notes"])).toContain("Recuperat din Storia pe 28.12.2026");
    expect(String(lead["notes"])).toContain(`Mesaj Storia.ro (${sentAt(1)})`);
    const mine = tables["portal_messages"]!.filter((m) => m["lead_id"] === lead["id"]);
    expect(mine.map((m) => m["sent_at"]).sort()).toEqual(events().filter((_, i) => i % PERSONS === 1 && i % 19 < 17).map((e) => e["received_at"]).sort());
    const history = tables["lead_events"]!.filter((e) => e["lead_id"] === lead["id"]);
    expect(history.map((e) => e["created_at"]).sort()).toEqual(mine.map((m) => m["sent_at"]).sort());
    // Data ultimei interacțiuni este a ultimului mesaj, nu a recuperării.
    expect(lead["last_interaction_at"]).toBe(mine.map((m) => String(m["sent_at"])).sort().at(-1));

    // Unitatea fără agent și pagina ansamblului ajung la administrator.
    expect(tables["leads"]!.find((l) => l["email"] === mail(6))).toMatchObject({ property_id: P_FREE, assigned_to: "admin-zeta" });
    expect(tables["leads"]!.find((l) => l["email"] === mail(9))).toMatchObject({ property_id: null, assigned_to: "admin-zeta" });
  });

  it("lead-ul existent al aceluiași client primește mesajele fără să i se schimbe etapa, agentul sau data mai nouă", async () => {
    const { admin, tables } = setup();
    await press(admin);
    const old = tables["leads"]!.find((l) => l["id"] === "lead-vechi")!;
    expect(old).toMatchObject({ stage: "viewing", assigned_to: "agent-altul", last_interaction_at: "2026-12-01T10:00:00.000Z", created_at: "2026-09-01T10:00:00.000Z" });
    expect(String(old["notes"])).toContain("Notă veche");
    expect(String(old["notes"])).toContain(text(0));
    const history = tables["lead_events"]!.filter((e) => e["lead_id"] === "lead-vechi");
    expect(history.length).toBeGreaterThan(1);
    expect(history.every((e) => e["to_stage"] === "viewing")).toBe(true);
    expect(tables["leads"]!.filter((l) => l["email"] === mail(0))).toHaveLength(1);
  });

  it("un singur email și o singură notificare pentru fiecare agent sau administrator, nimic către clienți", async () => {
    const { admin, tables } = setup();
    const done = await press(admin);
    expect(done.announced).toBe(3);
    const notices = tables["notifications"]!.filter((n) => n["type"] === "lead");
    expect(notices.map((n) => [n["user_id"], n["title"]]).sort()).toEqual([
      ["admin-zeta", "Ai 6 lead-uri recuperate din Storia"],
      ["agent-altul", "Ai 1 lead recuperat din Storia"],
      ["agent-unitate", "Ai 5 lead-uri recuperate din Storia"],
    ]);
    expect(notices.every((n) => n["link"] === "/app/leads")).toBe(true);
    const admins = String(notices.find((n) => n["user_id"] === "admin-zeta")!["body"]);
    expect(admins).toContain(`${name(6)} — Unitate fără agent — 10.10.2026`);
    expect(admins).toContain(`${name(9)} — Ansamblul „Ansamblul Fictiv Nord” — 10.10.2026`);
    expect(admins).toMatch(/mesaje\)/);
    // Nicio notificare pe mesaj.
    expect(tables["notifications"]!.some((n) => /Lead nou|Mesaj nou/.test(String(n["title"])))).toBe(false);

    expect(sendEmail).toHaveBeenCalledTimes(3);
    const sent = sendEmail.mock.calls.map((c) => c[0]);
    expect(sent.map((m) => m.to).sort()).toEqual(["admin@example.test", "altul@example.test", "unitate@example.test"]);
    for (const m of sent) {
      expect(m.subject).toMatch(/^Ai \d+ lead(-uri)? recuperat/);
      expect(m.text).toContain("/app/leads");
      expect(m.text).not.toMatch(/client\d+@example\.test|Text fictiv/);
      expect(m.key).toMatch(/^storia-recovery:/);
      expect(m.label).toBe("portal-leads-recovered");
    }
    expect(sent.flatMap((m) => m.to).some((to) => /^client/.test(to))).toBe(false);
  });

  it("apăsare dublă: a doua cerere este refuzată cât timp prima lucrează, iar o apăsare după final nu mai face nimic", async () => {
    const { admin, tables } = setup();
    const [a, b] = await Promise.all([press(admin), press(admin)]);
    expect([a.state, b.state].sort()).toEqual(["busy", "done"]);
    expect(tables["leads"]).toHaveLength(12);
    expect(tables["portal_messages"]).toHaveLength(85);
    expect(tables["portal_unmatched_messages"]).toHaveLength(10);
    expect(tables["notifications"]!.filter((n) => n["type"] === "lead")).toHaveLength(3);
    expect(sendEmail).toHaveBeenCalledTimes(3);

    const again = await press(admin);
    expect(again).toMatchObject({ state: "done", announced: 0, counts: emptyRecoveryCounts() });
    expect(tables["leads"]).toHaveLength(12);
    expect(tables["notifications"]!.filter((n) => n["type"] === "lead")).toHaveLength(3);
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it("două anunțuri simultane nu trimit de două ori", async () => {
    const { admin, tables } = setup();
    await press(admin, 10);
    const [x, y] = await Promise.all([announceStoriaRecovery(admin), announceStoriaRecovery(admin)]);
    expect([x, y].sort()).toEqual([0, 3]);
    expect(tables["notifications"]!.filter((n) => n["type"] === "lead")).toHaveLength(3);
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it("mesajele nereușite rămân blocate, cu eroarea reală în notă, și se recuperează la următoarea apăsare", async () => {
    const broken: Record<string, Row> = { leads: { code: "42501", message: "permission denied for table leads", details: `(${name(1)}, ${mail(1)})` } };
    const { admin, tables, rpc } = setup(broken);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const first = await press(admin);
    const logged = JSON.stringify(spy.mock.calls);
    spy.mockRestore();
    expect(first.state).toBe("done");
    expect(first.counts).toMatchObject({ created: 0, unmatched: 10 });
    expect(first.counts.failed).toBeGreaterThan(0);
    expect(first.counts.failed + first.counts.added + first.counts.duplicates).toBe(85);
    const failed = tables["portal_webhook_events"]!.filter((e) => String(e["process_note"]).startsWith("recuperare nereușită"));
    expect(failed).toHaveLength(first.counts.failed);
    expect(failed.every((e) => e["processed"] === false && e["attempts"] === 5 && e["next_attempt_at"] === null)).toBe(true);
    expect(String(failed[0]!["process_note"])).toBe("recuperare nereușită: permission denied for table leads (cod 42501)");
    expect(logged).not.toMatch(/Client Fictiv|example\.test|Text fictiv|object Object/);
    expect(rpc).not.toHaveBeenCalled();

    delete broken["leads"];
    const second = await press(admin);
    expect(second.state).toBe("done");
    expect(second.counts.failed).toBe(0);
    expect(blockedLeft(tables)).toBe(0);
    expect(tables["leads"]).toHaveLength(12);
    expect(new Set(tables["portal_messages"]!.map((m) => m["external_message_id"])).size).toBe(tables["portal_messages"]!.length);
  });
});

describe("cine poate recupera", () => {
  const as = (superadmin: boolean | null) => ({ rpc: async () => ({ data: superadmin }) });
  it("utilizatorul obișnuit și administratorul de agenție sunt refuzați pe server", async () => {
    await expect(requireStoriaRecoveryAccess(as(false))).rejects.toThrow(STORIA_RECOVERY_DENIED);
    await expect(requireStoriaRecoveryAccess(as(null))).rejects.toThrow(STORIA_RECOVERY_DENIED);
  });
  it("superadministratorul trece", async () => {
    await expect(requireStoriaRecoveryAccess(as(true))).resolves.toBeUndefined();
  });
});

describe("textele", () => {
  it("acordul numeralelor în titlul rezumatului", () => {
    expect(recoveredTitle(1)).toBe("Ai 1 lead recuperat din Storia");
    expect(recoveredTitle(5)).toBe("Ai 5 lead-uri recuperate din Storia");
    expect(recoveredTitle(24)).toBe("Ai 24 de lead-uri recuperate din Storia");
  });
});
