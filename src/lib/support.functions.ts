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
import type { SupportTicketDetail, SupportTicketRow } from "@/lib/support";
import type { SupportContext } from "@/lib/support.server";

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
    return s.listAllTicketsCore(context as unknown as AuthContext, data);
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
    await s.staffReplyCore(context as unknown as AuthContext, data);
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
    await s.setTicketStatusCore(context as unknown as AuthContext, data);
    return { ok: true as const };
  });
