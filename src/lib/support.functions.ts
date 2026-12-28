/**
 * Sistem de suport / tichete.
 *
 * Reguli de vizibilitate (aplicate atât în RLS, cât și server-side, în `support.server.ts`):
 *  - un agent vede DOAR tichetele deschise de el;
 *  - un administrator de agenție vede toate tichetele agenției lui;
 *  - Superadminul vede tot, inclusiv notițele interne.
 *
 * Utilizatorii nu pot schimba statusul unui tichet și nu pot scrie notițe
 * interne: acele operațiuni există numai în funcțiile de Superadmin.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { SUPPORT_STATUS_LABELS, type SupportTicketDetail, type SupportTicketRow } from "@/lib/support";
import type { SupportContext, TicketDbRow } from "@/lib/support.server";

export { SUPPORT_CATEGORIES, SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_LABELS } from "@/lib/support";
export type { SupportCategory, SupportStatus, SupportTicketDetail, SupportTicketMessage, SupportTicketRow } from "@/lib/support";

type AuthContext = SupportContext;

/** Tichetele proprii (agent) sau ale întregii agenții (agency_admin). */
export const listMySupportTickets = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<SupportTicketRow[]> => {
    const { listMyTicketsCore } = await import("@/lib/support.server");
    return listMyTicketsCore(context as unknown as AuthContext);
  });

/** Deschide un tichet nou, cu primul mesaj din fir. */
export const createSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        subject: z.string().trim().min(4).max(160),
        body: z.string().trim().min(10).max(5000),
        category: z.enum([
          "technical",
          "billing",
          "feature_request",
          "data_import",
          "account_access",
          "other",
        ]),
        contextPath: z.string().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { createTicketCore } = await import("@/lib/support.server");
    const { ticketId } = await createTicketCore(context as unknown as AuthContext, data);
    return { ok: true as const, ticketId };
  });

/** Firul complet al unui tichet. Notițele interne apar doar Superadminului. */
export const getSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ ticketId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<SupportTicketDetail> => {
    const { getTicketCore } = await import("@/lib/support.server");
    return getTicketCore(context as unknown as AuthContext, data);
  });

/** Răspuns al utilizatorului pe un tichet propriu / al agenției. */
export const replyToSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ ticketId: z.string().uuid(), body: z.string().trim().min(2).max(5000) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { replyTicketCore } = await import("@/lib/support.server");
    await replyTicketCore(context as unknown as AuthContext, data);
    return { ok: true as const };
  });

/* ---------------------------------- Superadmin --------------------------------- */

/** Lista completă a tichetelor din platformă, cu filtre. */
export const listAllSupportTickets = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: z
          .enum(["open", "in_progress", "resolved", "closed", "unresolved", "all"])
          .default("unresolved"),
        organizationId: z.string().uuid().optional(),
        category: z.string().max(40).optional(),
        search: z.string().max(120).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<SupportTicketRow[]> => {
    const s = await import("@/lib/support.server");
    await s.requireSuperadmin(context as unknown as AuthContext);
    const admin = await s.loadAdmin();

    let query = admin
      .from("support_tickets")
      .select(s.TICKET_COLUMNS)
      .order("last_message_at", { ascending: false })
      .limit(300);
    if (data.status === "unresolved") query = query.in("status", ["open", "in_progress"]);
    else if (data.status !== "all") query = query.eq("status", data.status);
    if (data.organizationId) query = query.eq("organization_id", data.organizationId);
    if (data.category) query = query.eq("category", data.category);
    if (data.search) {
      const term = data.search.replace(/[%,()]/g, " ").trim();
      if (term) query = query.ilike("subject", `%${term}%`);
    }

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return s.decorate((rows ?? []) as unknown as TicketDbRow[], admin);
  });

/** Contorul de tichete nerezolvate, pentru badge-ul din sidebar-ul Superadmin. */
export const countUnresolvedSupportTickets = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<number> => {
    const s = await import("@/lib/support.server");
    if (!(await s.isSuperadmin(context as unknown as AuthContext))) return 0;
    const admin = await s.loadAdmin();
    const { count } = await admin
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"]);
    return count ?? 0;
  });

/** Răspuns de suport sau notiță internă (doar Superadmin). */
export const replySupportTicketAsStaff = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ticketId: z.string().uuid(),
        body: z.string().trim().min(2).max(5000),
        isInternalNote: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/lib/support.server");
    await s.requireSuperadmin(context as unknown as AuthContext);
    const ctx = context as unknown as AuthContext;
    const admin = await s.loadAdmin();

    const { data: raw } = await admin
      .from("support_tickets")
      .select(s.TICKET_COLUMNS)
      .eq("id", data.ticketId)
      .maybeSingle();
    const ticket = raw as unknown as TicketDbRow | null;
    if (!ticket) throw new Error("Tichetul nu există.");

    await s.appendMessage(admin, ticket, {
      senderId: ctx.userId,
      body: data.body,
      isStaff: true,
      isInternalNote: data.isInternalNote,
    });

    if (!data.isInternalNote) {
      await admin.from("notifications").insert({
        organization_id: ticket.organization_id,
        user_id: ticket.created_by,
        type: "support_ticket",
        title: "Răspuns la tichetul tău de suport",
        body: `Suportul Habitoo a răspuns la „${ticket.subject}”.`,
        link: `/app/support?ticket=${ticket.id}`,
        created_by: ctx.userId,
      } as never);
      if (ticket.status === "open") {
        await admin
          .from("support_tickets")
          .update({ status: "in_progress" } as never)
          .eq("id", ticket.id);
      }
    }

    return { ok: true as const };
  });

/** Schimbă statusul unui tichet (doar Superadmin) + audit. */
export const setSupportTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ticketId: z.string().uuid(),
        status: z.enum(["open", "in_progress", "resolved", "closed"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/lib/support.server");
    await s.requireSuperadmin(context as unknown as AuthContext);
    const ctx = context as unknown as AuthContext;
    const admin = await s.loadAdmin();

    const { data: raw } = await admin
      .from("support_tickets")
      .select(s.TICKET_COLUMNS)
      .eq("id", data.ticketId)
      .maybeSingle();
    const ticket = raw as unknown as TicketDbRow | null;
    if (!ticket) throw new Error("Tichetul nu există.");
    if (ticket.status === data.status) return { ok: true as const };

    const resolved = data.status === "resolved" || data.status === "closed";
    const { error } = await admin
      .from("support_tickets")
      .update({
        status: data.status,
        resolved_at: resolved ? new Date().toISOString() : null,
        resolved_by: resolved ? ctx.userId : null,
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
      created_by: ctx.userId,
    } as never);

    await admin.from("audit_logs").insert({
      organization_id: ticket.organization_id,
      actor_id: ctx.userId,
      action: "support_ticket.status_changed",
      entity: "support_tickets",
      entity_id: ticket.id,
      old_values: { status: ticket.status },
      new_values: { status: data.status, changed_at: new Date().toISOString() },
      created_by: ctx.userId,
    } as never);

    return { ok: true as const };
  });
