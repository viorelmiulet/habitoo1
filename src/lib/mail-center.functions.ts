/**
 * Mail Center — Superadmin server functions. ML1: read-only archive; nothing here sends or receives e-mail.
 *
 * Every function authorizes the caller through `is_superadmin()` BEFORE the
 * service-role client is loaded, so nothing privileged runs for a signed-in
 * agency user. The service-role client is imported inside the handler only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  attachmentUrl,
  countThreads,
  listMailboxes,
  listMessageEvents,
  listMessages,
  listThreads,
  readThread,
} from "@/lib/mail-center.server";
import { THREAD_STATUSES, markThreadRead, setThreadStatus } from "@/lib/mail-center-admin.server";
import { requireMailSuperadmin } from "@/lib/mail-authz.server";
import {
  PURGE_MAX_THREADS,
  previewPurge,
  purgeThreads,
  restoreThreads,
  trashThreads,
  trashedThreadIds,
} from "@/lib/mail-trash.server";

const admin = requireMailSuperadmin;

const uuid = z.string().uuid();

/* ------------------------------------------------------------------ */
/* Mailboxes                                                           */
/* ------------------------------------------------------------------ */



export const getMailboxes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context as never);
    return { mailboxes: await listMailboxes(db) };
  });


/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export const getThreads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        mailboxId: uuid.nullable().optional(),
        status: z.enum([...THREAD_STATUSES, "trash"]).default("open"),
        page: z.number().int().min(0).max(500).default(0),
        unreadOnly: z.boolean().optional(),
        hasAttachments: z.boolean().nullable().optional(),
        q: z.string().max(200).nullable().optional(),
        from: z.string().datetime().nullable().optional(),
        to: z.string().datetime().nullable().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    const filters = {
      mailboxId: data.mailboxId ?? null,
      status: data.status,
      ...(data.unreadOnly === undefined ? {} : { unreadOnly: data.unreadOnly }),
      hasAttachments: data.hasAttachments ?? null,
      q: data.q ?? null,
      from: data.from ?? null,
      to: data.to ?? null,
    };
    const [threads, total] = await Promise.all([
      listThreads(db, { ...filters, page: data.page }),
      countThreads(db, filters),
    ]);
    return { threads, total };
  });


export const getThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return readThread(db, data.threadId);
  });

export const getMailMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        mailboxId: uuid.nullable().optional(),
        direction: z.enum(["inbound", "outbound"]).optional(),
        status: z.enum(["draft", "queued", "sent", "received", "failed"]).optional(),
        page: z.number().int().min(0).max(500).default(0),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return {
      messages: await listMessages(db, {
        mailboxId: data.mailboxId ?? null,
        ...(data.direction ? { direction: data.direction } : {}),
        ...(data.status ? { status: data.status } : {}),
        page: data.page,
      }),
    };
  });

export const getMessageEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ messageId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return { events: await listMessageEvents(db, data.messageId) };
  });

export const getAttachmentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ attachmentId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return attachmentUrl(db, data.attachmentId);
  });

/* ------------------------------------------------------------------ */
/* Thread state                                                        */
/* ------------------------------------------------------------------ */

export const setMailThreadStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: uuid, status: z.enum(THREAD_STATUSES) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return setThreadStatus(db, data.threadId, data.status);
  });

/* ------------------------------------------------------------------ */
/* Trash (Coș)                                                         */
/* ------------------------------------------------------------------ */

const threadIdList = z.array(uuid).min(1).max(PURGE_MAX_THREADS);

export const trashMailThreads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadIds: threadIdList }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return trashThreads(db, data.threadIds);
  });

export const restoreMailThreads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadIds: threadIdList }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return restoreThreads(db, data.threadIds);
  });

/** Counts for the confirmation dialog; `all` = the whole trash (Golește coșul). */
export const previewMailPurge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        threadIds: z.array(uuid).max(PURGE_MAX_THREADS).optional(),
        all: z.boolean().optional(),
        mailboxId: uuid.nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    const ids = data.all
      ? await trashedThreadIds(db, data.mailboxId ?? null)
      : (data.threadIds ?? []);
    if (data.all && !ids.length) {
      return { ok: true, threads: 0, messages: 0, threadIds: [], error: null };
    }
    return previewPurge(db, ids);
  });

export const purgeMailThreads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadIds: threadIdList }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return purgeThreads(db, data.threadIds, context.userId);
  });

export const setMailThreadRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: uuid, read: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context as never);
    return markThreadRead(db, data.threadId, data.read);
  });
