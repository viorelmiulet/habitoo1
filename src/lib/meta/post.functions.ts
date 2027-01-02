// Postare directă pe pagina de Facebook a agenției, din fila „Promovare”.
// Tokenurile paginilor rămân pe server; browserul primește doar id/nume pagină.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import type { MetaPostKind } from "./post-core";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ctx = { supabase: any; userId: string };

export type MetaPostingContext = {
  status: "none" | "connected" | "disconnected" | "expired";
  defaultPageId: string | null;
  pages: { pageId: string; name: string; pictureUrl: string | null }[];
  lastPost: { pageName: string | null; permalink: string | null; publishedAt: string | null } | null;
  instagram: { igUserId: string; username: string | null; pictureUrl: string | null }[];
  lastInstagramPost: { username: string | null; permalink: string | null; publishedAt: string | null } | null;
  agentPhone: string | null;
  /** Linkul public cu slug al ofertei; null când oferta nu este publică. */
  offerLink: string | null;
};

export async function roleOf(ctx: Ctx): Promise<"superadmin" | "agency_admin" | "agent" | null> {
  for (const r of ["superadmin", "agency_admin", "agent"] as const) {
    const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: r });
    if (data === true) return r;
  }
  return null;
}

export async function loadProperty(ctx: Ctx, propertyId: string) {
  const { data: p } = await ctx.supabase
    .from("properties")
    .select("id, organization_id, assigned_to, public_slug, publish_status, status, deleted_at, archived_at")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!p) throw new Error("Anunțul nu există sau nu ai acces la el.");
  return p as { id: string; organization_id: string; assigned_to: string | null; public_slug: string | null; publish_status: string | null; status: string | null; deleted_at: string | null; archived_at: string | null };
}

/** Linkul public cu slug al ofertei (aceeași regulă ca pagina ofertei) sau null. */
export async function offerLinkFor(ctx: Ctx, p: Awaited<ReturnType<typeof loadProperty>>): Promise<string | null> {
  const { data: org } = await ctx.supabase.from("organizations").select("public_hidden_by_admin").eq("id", p.organization_id).maybeSingle();
  const { offerShareUrl } = await import("@/lib/share");
  return offerShareUrl({ ...p, agencyHidden: org?.public_hidden_by_admin === true });
}

export const getMetaPostingContext = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<MetaPostingContext> => {
    setResponseHeader("Cache-Control", "no-store");
    return (await import("./post-handlers.server")).metaPostingContextFor(context as unknown as Ctx, data.propertyId);
  });

const PostInput = z.object({
  propertyId: z.string().uuid(),
  pageId: z.string().min(1).max(64),
  kind: z.enum(["photos", "poster", "video", "reel", "link"]),
  message: z.string().max(60000),
  photoIds: z.array(z.string().uuid()).max(10),
});

export const publishMetaPost = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => {
    if (!(d instanceof FormData)) throw new Error("Date invalide.");
    const file = d.get("file");
    const parsed = PostInput.parse({
      propertyId: d.get("propertyId"),
      pageId: d.get("pageId"),
      kind: d.get("kind"),
      message: d.get("message") ?? "",
      photoIds: JSON.parse(String(d.get("photoIds") ?? "[]")),
    });
    return { ...parsed, file: file instanceof Blob ? file : null, musicTrackId: d.get("musicTrackId") };
  })
  .handler(async ({ data, context }) => (await import("./post-handlers.server")).publishMetaPostFor(context as unknown as Ctx, data));

/** Poll only; never upload or finish again. Property visibility is checked on every read. */
export const getFacebookReelProgress = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => z.object({ propertyId: z.string().uuid(), postId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    await loadProperty(context as unknown as Ctx, data.propertyId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: row } = await db.from("meta_posts").select("status, error, permalink_url, page_name").eq("id", data.postId).eq("property_id", data.propertyId).eq("kind", "reel").maybeSingle();
    if (!row) throw new Error("Postarea nu există sau nu ai acces la ea.");
    return { status: row.status as string, error: row.error as string | null, permalink: row.permalink_url as string | null, pageName: row.page_name as string | null };
  });
