/**
 * LD2 — recuperarea mesajelor Storia rămase neprocesate după cele 5 încercări ale reluării automate.
 *
 * Pornește numai din butonul SuperAdmin. Fiecare mesaj trece prin `processStoriaMessage`, aceeași funcție ca
 * mesajele noi, cu varianta de recuperare: data reală a mesajului, fără notificare și fără email pe mesaj.
 * Nu atinge coada de reluare și nicio sarcină programată. Starea stă în `portal_webhook_events.process_note`
 * (ce s-a recuperat și ce a fost deja anunțat) și într-o rezervare scurtă din `platform_settings`.
 */
import { CRM_URL } from "@/lib/host";
import { portalErrorText } from "../error-text";
import { storiaNotificationId } from "./advert-errors";
import {
  processStoriaMessage,
  readEventShape,
  readMessagePayload,
  type StoriaRecoveryOutcome,
} from "./leads.server";
import { STORIA_MAX_ATTEMPTS } from "./notifications.server";
import {
  STORIA_RECOVERY_BATCH,
  STORIA_RECOVERY_DENIED,
  UNKNOWN_AGENCY,
  emptyRecoveryCounts,
  recoveredTitle,
  recoveryDay,
  type StoriaBlockedSummary,
  type StoriaRecoveryBatch,
} from "./recovery";

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
type EventRow = { id: string; received_at: string; parsed_payload: unknown; process_note?: string | null };

const NOTE = "recuperat din Storia";
const PENDING = `${NOTE} · de anunțat`;
const KIND_NOTE = { new: "lead nou", added: "mesaj adăugat" } as const;
const LEASE_KEY = "storia_recovery_lease";
const LEASE_MS = 90_000;
const FREE = "1970-01-01T00:00:00.000Z";

/** Verificarea de pe server: numai superadministratorul. */
export async function requireStoriaRecoveryAccess(supabase: {
  rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null }>;
}): Promise<void> {
  const { data } = await supabase.rpc("is_superadmin");
  if (data !== true) throw new Error(STORIA_RECOVERY_DENIED);
}

/** Mesajele blocate: semnătură validă, neprocesate, cu toate încercările automate consumate. */
function blocked(admin: Admin) {
  return admin
    .from("portal_webhook_events")
    .select("id, received_at, parsed_payload")
    .eq("portal", "storia")
    .eq("processed", false)
    .eq("signature_valid", true)
    .eq("parsed_payload->>flow", "incoming_message")
    .gte("attempts", STORIA_MAX_ATTEMPTS);
}

export async function storiaBlockedSummary(admin: Admin): Promise<StoriaBlockedSummary> {
  const { data, error } = await blocked(admin)
    .order("received_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1000);
  if (error) throw new Error("Mesajele blocate nu au putut fi citite.");
  const rows = (data ?? []) as EventRow[];
  if (!rows.length) return { count: 0, persons: 0, from: null, to: null, agencies: [] };

  const persons = new Set<string>();
  const uuids: (string | null)[] = [];
  rows.forEach((row, index) => {
    const shape = readEventShape(row.parsed_payload);
    const m = shape ? readMessagePayload(shape) : null;
    // Cheia rămâne în memorie; din ea iese doar un număr.
    persons.add((m?.email ?? m?.phone ?? m?.senderName ?? `necunoscut-${index}`).toLowerCase());
    uuids.push(shape?.advertUuid ?? null);
  });

  // Agenția fiecărui mesaj, din unitățile și paginile de ansamblu ale contului de dezvoltator (citiri grupate).
  const known = Array.from(new Set(uuids.filter((u): u is string => Boolean(u))));
  const orgOf = new Map<string, string>();
  for (let i = 0; i < known.length; i += 200) {
    const part = known.slice(i, i + 200);
    const [units, pages] = await Promise.all([
      admin.from("storia_development_units").select("external_uuid, organization_id").in("external_uuid", part),
      admin.from("development_portal_publications").select("external_uuid, organization_id").eq("portal", "storia").in("external_uuid", part),
    ]);
    for (const r of [...(units.data ?? []), ...(pages.data ?? [])])
      if (r.external_uuid) orgOf.set(r.external_uuid.toLowerCase(), r.organization_id);
  }
  const perOrg = new Map<string | null, number>();
  for (const uuid of uuids) {
    const org = uuid ? (orgOf.get(uuid) ?? null) : null;
    perOrg.set(org, (perOrg.get(org) ?? 0) + 1);
  }
  const orgIds = Array.from(perOrg.keys()).filter((k): k is string => Boolean(k));
  const names = new Map<string, string>();
  if (orgIds.length) {
    const { data: orgs } = await admin.from("organizations").select("id, name").in("id", orgIds);
    for (const o of orgs ?? []) names.set(o.id, o.name);
  }
  const agencies = Array.from(perOrg.entries())
    .map(([org, count]) => ({ name: org ? (names.get(org) ?? UNKNOWN_AGENCY) : UNKNOWN_AGENCY, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ro"));

  return { count: rows.length, persons: persons.size, from: rows[0]!.received_at, to: rows[rows.length - 1]!.received_at, agencies };
}

/** O singură recuperare odată: rezervare scurtă, luată printr-o actualizare condiționată. */
async function acquireLease(admin: Admin, nowMs: number): Promise<boolean> {
  const seed = await admin.from("platform_settings").insert({ key: LEASE_KEY, value: { until: FREE } as never });
  if (seed.error && seed.error.code !== "23505") throw seed.error;
  const { data, error } = await admin
    .from("platform_settings")
    .update({ value: { until: new Date(nowMs + LEASE_MS).toISOString() } as never, updated_at: new Date(nowMs).toISOString() })
    .eq("key", LEASE_KEY)
    .lt("value->>until", new Date(nowMs).toISOString())
    .select("key");
  if (error) throw error;
  return (data ?? []).length > 0;
}

async function releaseLease(admin: Admin): Promise<void> {
  await admin.from("platform_settings").update({ value: { until: FREE } as never }).eq("key", LEASE_KEY);
}

export async function recoverStoriaBatch(
  admin: Admin,
  input: { skip?: string[]; size?: number; now?: Date },
): Promise<StoriaRecoveryBatch> {
  const now = input.now ?? new Date();
  const size = Math.max(1, Math.min(input.size ?? STORIA_RECOVERY_BATCH, 10));
  if (!(await acquireLease(admin, now.getTime()))) return { busy: true };
  try {
    // În ordinea primirii. Cele reușite nu mai sunt blocate, deci se sar doar cele nereușite în această rulare.
    const skip = new Set(input.skip ?? []);
    const { data, error } = await blocked(admin)
      .order("received_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(size + skip.size + 1);
    if (error) throw new Error("Mesajele blocate nu au putut fi citite.");
    const pending = ((data ?? []) as EventRow[]).filter((r) => !skip.has(r.id));
    const rows = pending.slice(0, size);
    const counts = emptyRecoveryCounts();
    const failedIds: string[] = [];
    const on = recoveryDay(now.toISOString());

    for (const row of rows) {
      let outcome: StoriaRecoveryOutcome | null = null;
      let failure: string | null = null;
      try {
        const shape = readEventShape(row.parsed_payload);
        if (!shape) failure = "payload gol sau non-JSON";
        else {
          const result = await processStoriaMessage(admin, shape, row.id, { on, report: (o) => (outcome = o) });
          if (!result.processed || !outcome) failure = result.note;
        }
      } catch (error) {
        failure = portalErrorText(error);
        console.error(`[storia] recuperarea unui mesaj a eșuat: ${failure}`);
      }
      const stamp = { last_attempt_at: now.toISOString(), next_attempt_at: null };
      const done = outcome as StoriaRecoveryOutcome | null;
      if (failure || !done) {
        counts.failed += 1;
        failedIds.push(row.id);
        // Rămâne blocat: o apăsare ulterioară îl încearcă din nou. Coada de reluare nu este rearmată.
        await admin
          .from("portal_webhook_events")
          .update({ ...stamp, process_note: `recuperare nereușită: ${failure ?? "rezultat necunoscut"}`.slice(0, 500) })
          .eq("id", row.id)
          .eq("processed", false);
      } else if (done.kind === "new" || done.kind === "added") {
        counts[done.kind === "new" ? "created" : "added"] += 1;
        // Scris necondiționat: dacă o altă cerere a marcat între timp evenimentul ca dublură, lead-ul tot se anunță.
        await admin
          .from("portal_webhook_events")
          .update({
            ...stamp,
            processed: true,
            process_note: `${PENDING} · ${KIND_NOTE[done.kind]} · ${done.leadId} · ${done.label}`.slice(0, 500),
          })
          .eq("id", row.id);
      } else {
        counts[done.kind === "unmatched" ? "unmatched" : "duplicates"] += 1;
        await admin
          .from("portal_webhook_events")
          .update({
            ...stamp,
            processed: true,
            process_note: `${NOTE} · ${done.kind === "unmatched" ? "nepotrivit" : "deja înregistrat"}`,
          })
          .eq("id", row.id)
          .eq("processed", false);
      }
    }

    const finished = pending.length <= size;
    const announced = finished ? await announceStoriaRecovery(admin) : 0;
    return { busy: false, counts, failedIds, done: finished, announced };
  } finally {
    await releaseLease(admin);
  }
}

type Recovered = { eventId: string; kind: keyof typeof KIND_NOTE; leadId: string; label: string; sentAt: string };

function parseRecovered(row: EventRow): Recovered | null {
  const parts = (row.process_note ?? "").split(" · ");
  if (parts[0] !== NOTE || parts[1] !== "de anunțat" || !parts[3]) return null;
  const kind = parts[2] === KIND_NOTE.new ? "new" : parts[2] === KIND_NOTE.added ? "added" : null;
  if (!kind) return null;
  const shape = readEventShape(row.parsed_payload);
  const sent = shape ? readMessagePayload(shape).sentAt : null;
  const sentAt = sent && Number.isFinite(Date.parse(sent)) ? sent : row.received_at;
  return { eventId: row.id, kind, leadId: parts[3], label: parts.slice(4).join(" · ") || "—", sentAt };
}

/**
 * Rezumatul de la final: un singur email și o singură notificare pentru fiecare agent sau administrator.
 * Evenimentele se revendică prin schimbarea notei, deci două cereri simultane nu anunță de două ori.
 */
export async function announceStoriaRecovery(admin: Admin): Promise<number> {
  const { data } = await admin
    .from("portal_webhook_events")
    .select("id, received_at, parsed_payload, process_note")
    .eq("portal", "storia")
    .eq("processed", true)
    .like("process_note", `${PENDING}%`)
    .order("received_at", { ascending: true })
    .limit(1000);
  const found = ((data ?? []) as EventRow[]).map(parseRecovered).filter((r): r is Recovered => r !== null);
  if (!found.length) return 0;

  const claimed = new Set<string>();
  for (const kind of ["new", "added"] as const) {
    const ids = found.filter((r) => r.kind === kind).map((r) => r.eventId);
    for (let i = 0; i < ids.length; i += 200) {
      const { data: rows } = await admin
        .from("portal_webhook_events")
        .update({ process_note: `${NOTE} · anunțat · ${KIND_NOTE[kind]}` })
        .in("id", ids.slice(i, i + 200))
        .like("process_note", `${PENDING} · ${KIND_NOTE[kind]}%`)
        .select("id");
      for (const r of rows ?? []) claimed.add(r.id);
    }
  }
  const mine = found.filter((r) => claimed.has(r.eventId));
  if (!mine.length) return 0;

  const leadIds = Array.from(new Set(mine.map((r) => r.leadId)));
  const leads = new Map<string, { id: string; name: string | null; assigned_to: string | null; organization_id: string }>();
  for (let i = 0; i < leadIds.length; i += 200) {
    const { data: rows } = await admin
      .from("leads")
      .select("id, name, assigned_to, organization_id")
      .in("id", leadIds.slice(i, i + 200))
      .is("deleted_at", null);
    for (const l of rows ?? []) leads.set(l.id, l);
  }

  // Un rând pe lead: clientul, proprietatea sau ansamblul, data primului mesaj și câte mesaje a avut.
  type Line = { leadId: string; client: string; label: string; sentAt: string; messages: number; org: string };
  const perUser = new Map<string, Map<string, Line>>();
  for (const r of mine) {
    const lead = leads.get(r.leadId);
    if (!lead?.assigned_to) continue;
    const lines = perUser.get(lead.assigned_to) ?? new Map<string, Line>();
    perUser.set(lead.assigned_to, lines);
    const line = lines.get(lead.id);
    if (line) {
      line.messages += 1;
      if (r.sentAt < line.sentAt) line.sentAt = r.sentAt;
    } else lines.set(lead.id, { leadId: lead.id, client: lead.name ?? "Contact Storia", label: r.label, sentAt: r.sentAt, messages: 1, org: lead.organization_id });
  }

  let announced = 0;
  for (const [userId, lines] of perUser) {
    const list = Array.from(lines.values()).sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.leadId.localeCompare(b.leadId));
    const title = recoveredTitle(list.length);
    const text = list.map(
      (l) => `${l.client} — ${l.label} — ${recoveryDay(l.sentAt)}${l.messages > 1 ? ` (${l.messages} mesaje)` : ""}`,
    );
    const shown: string[] = [];
    for (const row of text) {
      if (shown.join("\n").length + row.length > 800) break;
      shown.push(row);
    }
    const rest = text.length - shown.length;
    const id = await storiaNotificationId(["storia-recovery", userId, ...list.map((l) => l.leadId).sort()]);
    await admin.from("notifications").upsert(
      {
        id,
        organization_id: list[0]!.org,
        user_id: userId,
        type: "lead",
        title,
        body: [...shown, rest > 0 ? `… și încă ${rest}` : null].filter(Boolean).join("\n"),
        link: "/app/leads",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    announced += 1;
    try {
      const { data: profile } = await admin.from("profiles").select("email, is_active").eq("id", userId).maybeSingle();
      if (!profile?.email || profile.is_active === false) continue;
      // ML1 — prin funcția comună (Lovable Emails); un refuz se scrie în jurnal, notificarea din CRM rămâne.
      const { sendServiceEmail } = await import("@/lib/service-email.server");
      const sent = await sendServiceEmail({
        to: profile.email,
        subject: title,
        text: `${title}:\n\n${text.join("\n")}\n\nDeschide lead-urile în Habitoo CRM: ${CRM_URL}/app/leads`,
        key: `storia-recovery:${id}`,
        label: "portal-leads-recovered",
      });
      if (!sent.ok) console.error(`[storia] emailul cu lead-urile recuperate nu a plecat: ${sent.status}`);
    } catch (error) {
      console.error(`[storia] emailul cu lead-urile recuperate a eșuat: ${portalErrorText(error)}`);
    }
  }
  return announced;
}
