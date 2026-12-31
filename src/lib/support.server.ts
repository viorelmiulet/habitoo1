/**
 * Nucleele tichetelor de suport, aceleași pentru site și pentru aplicația de telefon.
 *
 * Reguli de vizibilitate (aplicate atât în RLS, cât și aici):
 *  - un agent vede DOAR tichetele deschise de el;
 *  - un administrator de agenție vede toate tichetele agenției lui;
 *  - Superadminul vede tot, inclusiv notițele interne.
 */
import { saidRefusal } from "@/lib/said-refusal";
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_IMAGE_BUCKET,
  SUPPORT_IMAGE_FOLDER,
  SUPPORT_IMAGE_MAX_BYTES,
  SUPPORT_IMAGE_MISSING,
  SUPPORT_IMAGE_TOO_BIG,
  SUPPORT_IMAGES_MAX,
  SUPPORT_IMAGES_TOO_MANY,
  SUPPORT_STATUS_LABELS,
  supportImageOf,
  supportImagePath,
  type SupportCategory,
  type SupportStatus,
  type SupportTicketDetail,
  type SupportTicketRow,
} from "@/lib/support";

export const TICKET_GONE = "Tichetul nu există sau nu îți este accesibil.";
export const TICKET_CLOSED = "Tichetul este închis. Deschide un tichet nou.";

export type SupportContext = {
  supabase: {
    rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  userId: string;
};

export async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function isSuperadmin(context: SupportContext): Promise<boolean> {
  const { data } = await context.supabase.rpc("is_superadmin");
  return data === true;
}

export async function requireSuperadmin(context: SupportContext): Promise<void> {
  if (!(await isSuperadmin(context))) {
    throw new Error("Acces refuzat: doar Superadmin poate administra tichetele de suport.");
  }
}

export type Actor = {
  userId: string;
  organizationId: string | null;
  isOrgAdmin: boolean;
  isSuperadmin: boolean;
};

export async function loadActor(context: SupportContext): Promise<Actor> {
  const admin = await loadAdmin();
  const [superadmin, orgAdmin, profile] = await Promise.all([
    isSuperadmin(context),
    context.supabase.rpc("is_org_admin").then((r) => r.data === true),
    admin.from("profiles").select("organization_id").eq("id", context.userId).maybeSingle(),
  ]);
  return {
    userId: context.userId,
    organizationId: (profile.data?.organization_id as string | null) ?? null,
    isOrgAdmin: orgAdmin,
    isSuperadmin: superadmin,
  };
}

export type TicketDbRow = {
  id: string;
  subject: string;
  category: string;
  status: string;
  created_at: string;
  last_message_at: string;
  last_reply_by_staff: boolean;
  created_by: string;
  organization_id: string | null;
  context_path?: string | null;
};

export async function decorate(
  rows: TicketDbRow[],
  admin: Awaited<ReturnType<typeof loadAdmin>>,
): Promise<SupportTicketRow[]> {
  if (rows.length === 0) return [];
  const userIds = Array.from(new Set(rows.map((r) => r.created_by)));
  const orgIds = Array.from(
    new Set(rows.map((r) => r.organization_id).filter(Boolean)),
  ) as string[];
  const ticketIds = rows.map((r) => r.id);

  const [{ data: profiles }, { data: orgs }, { data: messages }] = await Promise.all([
    admin.from("profiles").select("id, full_name").in("id", userIds),
    orgIds.length
      ? admin.from("organizations").select("id, name").in("id", orgIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    admin.from("support_ticket_messages").select("ticket_id").in("ticket_id", ticketIds),
  ]);

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name as string]));
  const orgById = new Map((orgs ?? []).map((o) => [o.id, o.name as string]));
  const counts = new Map<string, number>();
  for (const m of (messages ?? []) as { ticket_id: string }[]) {
    counts.set(m.ticket_id, (counts.get(m.ticket_id) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    category: r.category,
    status: r.status as SupportStatus,
    createdAt: r.created_at,
    lastMessageAt: r.last_message_at,
    lastReplyByStaff: r.last_reply_by_staff,
    createdByName: nameById.get(r.created_by) ?? null,
    organizationId: r.organization_id,
    organizationName: r.organization_id ? (orgById.get(r.organization_id) ?? null) : null,
    messageCount: counts.get(r.id) ?? 0,
  }));
}

export const TICKET_COLUMNS =
  "id, subject, category, status, created_at, last_message_at, last_reply_by_staff, created_by, organization_id, context_path";

type Admin = Awaited<ReturnType<typeof loadAdmin>>;
const DUPLICATE = "23505";

/** Tichetele proprii (agent) sau ale întregii agenții (agency_admin). */
export async function listMyTicketsCore(context: SupportContext): Promise<SupportTicketRow[]> {
  const actor = await loadActor(context);
  const admin = await loadAdmin();

  let query = admin
    .from("support_tickets")
    .select(TICKET_COLUMNS)
    .order("last_message_at", { ascending: false })
    .limit(200);
  if (actor.isOrgAdmin && actor.organizationId) {
    query = query.eq("organization_id", actor.organizationId);
  } else {
    query = query.eq("created_by", actor.userId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return decorate((data ?? []) as unknown as TicketDbRow[], admin);
}

/* ------------------------------ imagini atașate ------------------------------ */

type StoredImage = { name: string; size: number };

/** Fișierele din dosarul unui tichet, cu mărimea lor. */
async function ticketFiles(admin: Admin, ticketId: string): Promise<StoredImage[]> {
  const { data, error } = await admin.storage.from(SUPPORT_IMAGE_BUCKET).list(`${SUPPORT_IMAGE_FOLDER}/${ticketId.toLowerCase()}`, { limit: 1000 });
  if (error) throw new Error(error.message);
  return (data ?? []).map((file) => ({ name: file.name, size: Number((file.metadata as { size?: unknown } | null)?.size ?? 0) }));
}

/**
 * Verifică imaginile anunțate ale unui mesaj înainte ca mesajul să fie salvat: toate au ajuns și niciuna nu e prea mare.
 * O imagine prea mare este ștearsă și mesajul nu pleacă.
 */
export async function checkTicketImages(admin: Admin, ticketId: string, messageId: string, count: number): Promise<void> {
  if (count <= 0) return;
  if (count > SUPPORT_IMAGES_MAX) throw saidRefusal(SUPPORT_IMAGES_TOO_MANY, 422);
  const files = await ticketFiles(admin, ticketId);
  const mine = new Map<number, StoredImage>();
  for (const file of files) {
    const image = supportImageOf(file.name);
    if (image && image.messageId === messageId.toLowerCase()) mine.set(image.index, file);
  }
  const tooBig = [...mine.entries()].filter(([index, file]) => index < count && file.size > SUPPORT_IMAGE_MAX_BYTES);
  if (tooBig.length > 0) {
    await admin.storage.from(SUPPORT_IMAGE_BUCKET).remove(tooBig.map(([index]) => supportImagePath(ticketId, messageId, index)));
    throw saidRefusal(SUPPORT_IMAGE_TOO_BIG, 422);
  }
  for (let index = 0; index < count; index += 1) if (!mine.has(index)) throw saidRefusal(SUPPORT_IMAGE_MISSING, 422);
}

/** Adresele temporare ale imaginilor unui fir, pe mesaj; fișierele fără mesaj salvat nu apar. */
async function ticketImageUrls(admin: Admin, ticketId: string, messageIds: string[]): Promise<Map<string, string[]>> {
  const known = new Set(messageIds.map((id) => id.toLowerCase()));
  const found = (await ticketFiles(admin, ticketId))
    .map((file) => supportImageOf(file.name))
    .filter((image): image is { messageId: string; index: number } => image !== null && known.has(image.messageId))
    .sort((a, b) => a.index - b.index);
  const byMessage = new Map<string, string[]>();
  if (found.length === 0) return byMessage;
  const paths = found.map((image) => supportImagePath(ticketId, image.messageId, image.index));
  const { data, error } = await admin.storage.from(SUPPORT_IMAGE_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw new Error(error.message);
  found.forEach((image, i) => {
    const url = data?.[i]?.signedUrl;
    if (url) byMessage.set(image.messageId, [...(byMessage.get(image.messageId) ?? []), url]);
  });
  return byMessage;
}

/**
 * Adresa la care telefonul trimite o imagine pentru un mesaj încă netrimis. La un tichet existent, doar cine îl poate
 * vedea și cât timp nu e închis; un mesaj deja salvat nu mai primește imagini.
 */
export async function startTicketImageCore(context: SupportContext, input: { ticketId: string; messageId: string; index: number }): Promise<{ uploadUrl: string }> {
  if (input.index < 0 || input.index >= SUPPORT_IMAGES_MAX) throw saidRefusal(SUPPORT_IMAGES_TOO_MANY, 422);
  const actor = await loadActor(context);
  const admin = await loadAdmin();
  const { data: existing } = await admin.from("support_tickets").select("id").eq("id", input.ticketId).maybeSingle();
  if (existing) {
    const ticket = await loadTicketForActor(input.ticketId, actor, admin);
    if (ticket.status === "closed") throw saidRefusal(TICKET_CLOSED);
  }
  const { data: sent } = await admin.from("support_ticket_messages").select("id").eq("id", input.messageId).maybeSingle();
  if (sent) throw saidRefusal("Mesajul a fost deja trimis.");
  const { data, error } = await admin.storage
    .from(SUPPORT_IMAGE_BUCKET)
    .createSignedUploadUrl(supportImagePath(input.ticketId, input.messageId, input.index), { upsert: true });
  if (error || !data) throw new Error(error?.message ?? "Adresa de încărcare nu a putut fi pregătită.");
  return { uploadUrl: data.signedUrl };
}

/* --------------------------------- tichet nou -------------------------------- */

/**
 * Deschide un tichet nou, cu primul mesaj din fir. `id` și `images` vin doar de la telefon: același `id` trimis a doua
 * oară întoarce tichetul deja deschis, fără altă notificare și fără alt email.
 */
export async function createTicketCore(
  context: SupportContext,
  data: { subject: string; body: string; category: SupportCategory; contextPath?: string | undefined },
  /** `skipEmail` (IP5): tichetul unui cont demonstrativ nu trimite e-mail în căsuța platformei. */
  extra: { id?: string; images?: number; skipEmail?: boolean } = {},
): Promise<{ ok: true; ticketId: string; repeated: boolean }> {
  const actor = await loadActor(context);
  const admin = await loadAdmin();
  if (extra.id) {
    const { data: earlier } = await admin.from("support_tickets").select("id,created_by").eq("id", extra.id).maybeSingle();
    if (earlier) return repeatedTicket(admin, earlier as { id: string; created_by: string }, actor, data.body);
    await checkTicketImages(admin, extra.id, extra.id, extra.images ?? 0);
  }

  const { data: ticket, error } = await admin
    .from("support_tickets")
    .insert({
      ...(extra.id ? { id: extra.id } : {}),
      organization_id: actor.organizationId,
      created_by: actor.userId,
      subject: data.subject,
      category: data.category,
      status: "open",
      context_path: data.contextPath ?? null,
      last_message_at: new Date().toISOString(),
      last_reply_by_staff: false,
    } as never)
    .select("id")
    .maybeSingle();
  if (error) {
    if (extra.id && (error as { code?: string }).code === DUPLICATE) {
      const { data: earlier } = await admin.from("support_tickets").select("id,created_by").eq("id", extra.id).maybeSingle();
      if (earlier) return repeatedTicket(admin, earlier as { id: string; created_by: string }, actor, data.body);
    }
    throw new Error(error.message);
  }
  const ticketId = (ticket as { id: string } | null)?.id;
  if (!ticketId) throw new Error("Tichetul nu a putut fi creat.");

  await admin.from("support_ticket_messages").insert({
    ...(extra.id ? { id: extra.id } : {}),
    ticket_id: ticketId,
    sender_id: actor.userId,
    is_staff: false,
    is_internal_note: false,
    body: data.body,
  } as never);

  const [{ data: org }, { data: profile }] = await Promise.all([
    actor.organizationId
      ? admin.from("organizations").select("name").eq("id", actor.organizationId).maybeSingle()
      : Promise.resolve({ data: null as { name: string } | null }),
    admin.from("profiles").select("full_name").eq("id", actor.userId).maybeSingle(),
  ]);

  const { data: supers } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", "superadmin");
  const uniqueSupers = Array.from(new Set((supers ?? []).map((r) => r.user_id)));
  if (uniqueSupers.length > 0) {
    await admin.from("notifications").insert(
      uniqueSupers.map((userId) => ({
        organization_id: null,
        user_id: userId,
        type: "support_ticket",
        title: `Tichet nou: ${data.subject}`,
        body: `${profile?.full_name ?? "Un utilizator"}${org?.name ? ` (${org.name})` : ""} a deschis un tichet — ${SUPPORT_CATEGORY_LABELS[data.category]}.`,
        link: "/superadmin/support",
        created_by: actor.userId,
      })) as never,
    );
  }

  // Email în căsuța platformei; nu aruncă și nu schimbă rezultatul: tichetul e deja salvat.
  if (extra.skipEmail !== true) {
    const { notifySupportTicketCreated } = await import("@/lib/support-ticket-email.server");
    await notifySupportTicketCreated(ticketId);
  }

  return { ok: true as const, ticketId, repeated: false };
}

/** Cererea repetată a aceluiași om: tichetul rămâne unul; primul mesaj se completează dacă prima încercare s-a oprit înaintea lui. */
async function repeatedTicket(admin: Admin, earlier: { id: string; created_by: string }, actor: Actor, body: string) {
  if (earlier.created_by !== actor.userId) throw saidRefusal(TICKET_GONE, 404);
  await admin.from("support_ticket_messages").insert({
    id: earlier.id,
    ticket_id: earlier.id,
    sender_id: actor.userId,
    is_staff: false,
    is_internal_note: false,
    body,
  } as never);
  return { ok: true as const, ticketId: earlier.id, repeated: true };
}

export async function loadTicketForActor(
  ticketId: string,
  actor: Actor,
  admin: Awaited<ReturnType<typeof loadAdmin>>,
): Promise<TicketDbRow> {
  const { data, error } = await admin
    .from("support_tickets")
    .select(TICKET_COLUMNS)
    .eq("id", ticketId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const ticket = data as unknown as TicketDbRow | null;
  if (!ticket) throw saidRefusal(TICKET_GONE, 404);

  if (!actor.isSuperadmin) {
    const sameOrg = !!actor.organizationId && ticket.organization_id === actor.organizationId;
    const allowed = ticket.created_by === actor.userId || (actor.isOrgAdmin && sameOrg);
    if (!allowed) throw saidRefusal(TICKET_GONE, 404);
  }
  return ticket;
}

/** Firul complet al unui tichet. Notițele interne apar doar Superadminului. */
export async function getTicketCore(context: SupportContext, data: { ticketId: string }): Promise<SupportTicketDetail> {
    const actor = await loadActor(context);
    const admin = await loadAdmin();
    const ticket = await loadTicketForActor(data.ticketId, actor, admin);

    let msgQuery = admin
      .from("support_ticket_messages")
      .select("id, body, created_at, is_staff, is_internal_note, sender_id")
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: true });
    if (!actor.isSuperadmin) msgQuery = msgQuery.eq("is_internal_note", false);

    const { data: messages, error } = await msgQuery;
    if (error) throw new Error(error.message);

    const rows = (messages ?? []) as unknown as {
      id: string;
      body: string;
      created_at: string;
      is_staff: boolean;
      is_internal_note: boolean;
      sender_id: string | null;
    }[];
    const senderIds = Array.from(new Set(rows.map((m) => m.sender_id).filter(Boolean))) as string[];
    const { data: profiles } = senderIds.length
      ? await admin.from("profiles").select("id, full_name").in("id", senderIds)
      : { data: [] as { id: string; full_name: string }[] };
    const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name as string]));

    const [head] = await decorate([ticket], admin);
    if (!head) throw saidRefusal(TICKET_GONE, 404);
    const images = await ticketImageUrls(admin, ticket.id, rows.map((m) => m.id));

    return {
      ...head,
      contextPath: ticket.context_path ?? null,
      canReply: ticket.status !== "closed",
      messages: rows.map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.created_at,
        isStaff: m.is_staff,
        isInternalNote: m.is_internal_note,
        senderName: m.sender_id ? (nameById.get(m.sender_id) ?? null) : "Suport Habitoo",
        mine: m.sender_id === actor.userId,
        ...(images.has(m.id.toLowerCase()) ? { images: images.get(m.id.toLowerCase()) ?? [] } : {}),
      })),
    };
}

export async function appendMessage(
  admin: Awaited<ReturnType<typeof loadAdmin>>,
  ticket: TicketDbRow,
  input: { senderId: string; body: string; isStaff: boolean; isInternalNote: boolean; id?: string },
): Promise<string | null> {
  const { data: message, error } = await admin.from("support_ticket_messages").insert({
    ...(input.id ? { id: input.id } : {}),
    ticket_id: ticket.id,
    sender_id: input.senderId,
    is_staff: input.isStaff,
    is_internal_note: input.isInternalNote,
    body: input.body,
  } as never).select("id").maybeSingle();
  // Același mesaj trimis a doua oară (doar telefonul trimite un id): nimic nu se mai scrie.
  if (error && input.id && (error as { code?: string }).code === DUPLICATE) return null;
  if (error) throw new Error(error.message);

  if (!input.isInternalNote) {
    await admin
      .from("support_tickets")
      .update({
        last_message_at: new Date().toISOString(),
        last_reply_by_staff: input.isStaff,
        ...(input.isStaff ? {} : { status: ticket.status === "resolved" ? "open" : ticket.status }),
      } as never)
      .eq("id", ticket.id);
  }
  return (message as { id: string } | null)?.id ?? null;
}

/**
 * Răspuns al utilizatorului pe un tichet propriu / al agenției. `id` și `images` vin doar de la telefon: același `id`
 * trimis a doua oară nu adaugă al doilea mesaj și nu trimite alt email.
 */
export async function replyTicketCore(
  context: SupportContext,
  data: { ticketId: string; body: string },
  extra: { id?: string; images?: number } = {},
): Promise<{ ok: true; repeated: boolean }> {
  const actor = await loadActor(context);
  const admin = await loadAdmin();
  const ticket = await loadTicketForActor(data.ticketId, actor, admin);
  if (extra.id) {
    const { data: earlier } = await admin.from("support_ticket_messages").select("id,ticket_id,sender_id").eq("id", extra.id).maybeSingle();
    const sent = earlier as { ticket_id: string; sender_id: string | null } | null;
    if (sent) {
      if (sent.ticket_id !== ticket.id || sent.sender_id !== actor.userId) throw saidRefusal(TICKET_GONE, 404);
      return { ok: true as const, repeated: true };
    }
  }
  if (ticket.status === "closed")
    throw saidRefusal(TICKET_CLOSED);
  if (extra.id) await checkTicketImages(admin, ticket.id, extra.id, extra.images ?? 0);

  const messageId = await appendMessage(admin, ticket, {
    senderId: actor.userId,
    body: data.body,
    // Un răspuns al Superadminului pe firul unui tichet este tratat ca răspuns de suport.
    isStaff: actor.isSuperadmin,
    isInternalNote: false,
    ...(extra.id ? { id: extra.id } : {}),
  });
  // Email în căsuța platformei doar la răspunsul utilizatorului; nu aruncă: răspunsul e deja salvat.
  if (!actor.isSuperadmin && messageId) {
    const { notifySupportTicketReply } = await import("@/lib/support-ticket-email.server");
    await notifySupportTicketReply(messageId);
  }
  return { ok: true as const, repeated: messageId === null && Boolean(extra.id) };
}

/* ---------------------------------- Superadmin --------------------------------- */

export type AllTicketsFilter = {
  status: SupportStatus | "unresolved" | "all" | "done";
  organizationId?: string | undefined;
  category?: string | undefined;
  search?: string | undefined;
};

/**
 * Lista completă a tichetelor din platformă, cu filtre (doar Superadmin). Fără `page`, primele 300, ca pe site; cu
 * `page`, o pagină (telefonul). `done` = rezolvate și închise.
 */
export async function listAllTicketsCore(context: SupportContext, data: AllTicketsFilter, page?: { offset: number; limit: number }): Promise<SupportTicketRow[]> {
  await requireSuperadmin(context);
  const admin = await loadAdmin();

  let query = admin.from("support_tickets").select(TICKET_COLUMNS).order("last_message_at", { ascending: false });
  query = page ? query.order("id", { ascending: false }).range(page.offset, page.offset + page.limit - 1) : query.limit(300);
  if (data.status === "unresolved") query = query.in("status", ["open", "in_progress"]);
  else if (data.status === "done") query = query.in("status", ["resolved", "closed"]);
  else if (data.status !== "all") query = query.eq("status", data.status);
  if (data.organizationId) query = query.eq("organization_id", data.organizationId);
  if (data.category) query = query.eq("category", data.category);
  if (data.search) {
    const term = data.search.replace(/[%,()]/g, " ").trim();
    if (term) query = query.ilike("subject", `%${term}%`);
  }

  const { data: rows, error } = await query;
  if (error) throw new Error(error.message);
  return decorate((rows ?? []) as unknown as TicketDbRow[], admin);
}

async function loadTicketForStaff(admin: Admin, ticketId: string): Promise<TicketDbRow> {
  const { data: raw } = await admin.from("support_tickets").select(TICKET_COLUMNS).eq("id", ticketId).maybeSingle();
  const ticket = raw as unknown as TicketDbRow | null;
  if (!ticket) throw new Error("Tichetul nu există.");
  return ticket;
}

/**
 * Răspuns de suport sau notiță internă (doar Superadmin). `id` vine doar de la telefon: același `id` trimis a doua
 * oară nu adaugă al doilea mesaj și nu mai anunță utilizatorul.
 */
export async function staffReplyCore(
  context: SupportContext,
  data: { ticketId: string; body: string; isInternalNote: boolean },
  extra: { id?: string } = {},
): Promise<{ ok: true; repeated: boolean }> {
  await requireSuperadmin(context);
  const admin = await loadAdmin();
  const ticket = await loadTicketForStaff(admin, data.ticketId);
  if (extra.id) {
    const { data: earlier } = await admin.from("support_ticket_messages").select("id,ticket_id,sender_id").eq("id", extra.id).maybeSingle();
    const sent = earlier as { ticket_id: string; sender_id: string | null } | null;
    if (sent) {
      if (sent.ticket_id !== ticket.id || sent.sender_id !== context.userId) throw saidRefusal(TICKET_GONE, 404);
      return { ok: true as const, repeated: true };
    }
  }

  const messageId = await appendMessage(admin, ticket, {
    senderId: context.userId,
    body: data.body,
    isStaff: true,
    isInternalNote: data.isInternalNote,
    ...(extra.id ? { id: extra.id } : {}),
  });
  if (messageId === null && extra.id) return { ok: true as const, repeated: true };

  if (!data.isInternalNote) {
    await admin.from("notifications").insert({
      organization_id: ticket.organization_id,
      user_id: ticket.created_by,
      type: "support_ticket",
      title: "Răspuns la tichetul tău de suport",
      body: `Suportul Habitoo a răspuns la „${ticket.subject}”.`,
      link: `/app/support?ticket=${ticket.id}`,
      created_by: context.userId,
    } as never);
    if (ticket.status === "open") {
      await admin
        .from("support_tickets")
        .update({ status: "in_progress" } as never)
        .eq("id", ticket.id);
    }
  }

  return { ok: true as const, repeated: false };
}

/** Schimbă statusul unui tichet (doar Superadmin) + notificare + audit. Același status nu schimbă și nu anunță nimic. */
export async function setTicketStatusCore(context: SupportContext, data: { ticketId: string; status: SupportStatus }): Promise<{ ok: true; changed: boolean }> {
  await requireSuperadmin(context);
  const admin = await loadAdmin();
  const ticket = await loadTicketForStaff(admin, data.ticketId);
  if (ticket.status === data.status) return { ok: true as const, changed: false };

  const resolved = data.status === "resolved" || data.status === "closed";
  const { error } = await admin
    .from("support_tickets")
    .update({
      status: data.status,
      resolved_at: resolved ? new Date().toISOString() : null,
      resolved_by: resolved ? context.userId : null,
    } as never)
    .eq("id", ticket.id);
  if (error) throw new Error(error.message);

  await admin.from("notifications").insert({
    organization_id: ticket.organization_id,
    user_id: ticket.created_by,
    type: "support_ticket",
    title: `Tichet ${SUPPORT_STATUS_LABELS[data.status].toLowerCase()}`,
    body: `Statusul tichetului „${ticket.subject}” a fost schimbat în „${SUPPORT_STATUS_LABELS[data.status]}”.`,
    link: `/app/support?ticket=${ticket.id}`,
    created_by: context.userId,
  } as never);

  await admin.from("audit_logs").insert({
    organization_id: ticket.organization_id,
    actor_id: context.userId,
    action: "support_ticket.status_changed",
    entity: "support_tickets",
    entity_id: ticket.id,
    old_values: { status: ticket.status },
    new_values: { status: data.status, changed_at: new Date().toISOString() },
    created_by: context.userId,
  } as never);

  return { ok: true as const, changed: true };
}
