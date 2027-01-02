// Nucleul postării pe pagina de Facebook: aceleași reguli pentru site (`post.functions.ts`) și aplicația de telefon.
// Tokenurile paginilor rămân pe server.
import { loadProperty, offerLinkFor, roleOf, type Ctx, type MetaPostingContext } from "./post.functions";
import type { MetaPostKind } from "./post-core";

export type MetaPostData = {
  propertyId: string;
  pageId: string;
  kind: "photos" | "poster" | "video" | "reel" | "link";
  message: string;
  photoIds: string[];
  file: Blob | null;
  musicTrackId?: unknown;
};

export async function metaPostingContextFor(ctx: Ctx, propertyId: string): Promise<MetaPostingContext> {
  const p = await loadProperty(ctx, propertyId);
  const offerLink = await offerLinkFor(ctx, p);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const [{ data: conn }, { data: pages }, { data: posts }, { data: igs }, { data: igPosts }, { data: agent }] = await Promise.all([
    db.from("meta_connections").select("status, default_page_id").eq("organization_id", p.organization_id).maybeSingle(),
    db.from("meta_pages").select("page_id, name, picture_url").eq("organization_id", p.organization_id).order("name"),
    db
      .from("meta_posts")
      .select("page_name, permalink_url, published_at")
      .eq("property_id", p.id)
      .eq("platform", "facebook")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(1),
    db.from("meta_instagram_accounts").select("ig_user_id, username, picture_url").eq("organization_id", p.organization_id).order("username"),
    db
      .from("meta_posts")
      .select("page_name, permalink_url, published_at")
      .eq("property_id", p.id)
      .eq("platform", "instagram")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(1),
    p.assigned_to ? db.from("profiles").select("phone").eq("id", p.assigned_to).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const lastIg = igPosts?.[0];
  const last = posts?.[0];
  return {
    status: conn?.status ?? "none",
    defaultPageId: conn?.default_page_id ?? null,
    pages: conn?.status === "connected"
      ? ((pages ?? []) as { page_id: string; name: string; picture_url: string | null }[]).map((x) => ({ pageId: x.page_id, name: x.name, pictureUrl: x.picture_url }))
      : [],
    lastPost: last ? { pageName: last.page_name, permalink: last.permalink_url, publishedAt: last.published_at } : null,
    instagram: conn?.status === "connected"
      ? ((igs ?? []) as { ig_user_id: string; username: string | null; picture_url: string | null }[]).map((x) => ({ igUserId: x.ig_user_id, username: x.username, pictureUrl: x.picture_url }))
      : [],
    lastInstagramPost: lastIg ? { username: lastIg.page_name, permalink: lastIg.permalink_url, publishedAt: lastIg.published_at } : null,
    agentPhone: (agent as { phone: string | null } | null)?.phone ?? null,
    offerLink,
  };
}

export async function publishMetaPostFor(ctx: Ctx, data: MetaPostData) {
  const core = await import("./post-core");
  const p = await loadProperty(ctx, data.propertyId);
  if (!core.canPostForProperty({ role: await roleOf(ctx), userId: ctx.userId, assignedTo: p.assigned_to })) {
    throw new Error("Poți posta doar pentru proprietățile tale.");
  }
  // IP4: agenția demonstrativă nu postează nimic în afara platformei.
  await (await import("@/lib/review-demo.server")).assertReviewDemoAllows(p.organization_id, "publish");
  const offerLink = await offerLinkFor(ctx, p);
  if (!offerLink) throw new Error("Oferta nu este publică.");
  const kind = data.kind as MetaPostKind;
  if ((kind === "poster" || kind === "video" || kind === "reel") && !data.file) throw new Error(kind === "poster" ? "Creează întâi posterul." : "Creează întâi video-ul.");
  if ((kind === "video" || kind === "reel") && data.file && data.file.size > core.META_VIDEO_MAX_BYTES) throw new Error("Video-ul depășește 100 MB. Generează un video mai scurt.");
  if (kind === "reel" && data.file) {
    const info = await (await import("./reel-video")).inspectReelVideo(data.file);
    const error = core.reelVideoError(info, data.file);
    if (error) throw new Error(error);
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const { data: conn } = await db.from("meta_connections").select("id, status").eq("organization_id", p.organization_id).maybeSingle();
  if (!conn || conn.status !== "connected") throw new Error(core.META_RECONNECT_MESSAGE + ".");
  const { data: page } = await db
    .from("meta_pages")
    .select("page_id, name, page_token_enc")
    .eq("organization_id", p.organization_id)
    .eq("page_id", data.pageId)
    .maybeSingle();
  if (!page?.page_token_enc) throw new Error("Pagina nu aparține conexiunii agenției.");

  let photoUrls: string[] = [];
  if (kind === "photos") {
    const { data: imgs } = await db
      .from("property_images")
      .select("id")
      .eq("property_id", p.id)
      .eq("include_in_publish", true)
      .eq("is_confidential", false)
      .in("id", data.photoIds);
    const ok = new Set(((imgs ?? []) as { id: string }[]).map((i) => i.id));
    photoUrls = data.photoIds.filter((id) => ok.has(id)).map((id) => `https://crm.habitoo.ro/api/public/sites/v1/media/${id}.jpg`);
  }

  const { decryptPortalCredential } = await import("@/lib/portals/crypto.server");
  const token = decryptPortalCredential(page.page_token_enc);
  if (!token) throw new Error(core.META_RECONNECT_MESSAGE + ".");

  const { data: row, error: insertError } = await db
    .from("meta_posts")
    .insert({ organization_id: p.organization_id, property_id: p.id, page_id: page.page_id, page_name: page.name, kind, status: "pending", posted_by: ctx.userId, music_track_id: kind === "video" || kind === "reel" ? (await import("@/lib/video-music")).cleanTrackId(data.musicTrackId) : null })
    .select("id")
    .single();
  if (insertError || !row?.id) throw new Error("Postarea nu a putut fi înregistrată. Încearcă din nou.");

  const { publishToMetaPage } = await import("./post.server");
  try {
    if (kind === "reel" && data.file) {
      const { publishFacebookReel } = await import("./reel.server");
      const res = await publishFacebookReel({ pageId: page.page_id, pageToken: token, message: core.withOfferLink(data.message, offerLink), file: data.file,
        onSubmitted: async (videoId) => {
          const { error } = await db.from("meta_posts").update({ container_id: videoId, post_id: videoId, processing_until: new Date(Date.now() + 24 * 3600000).toISOString() }).eq("id", row.id);
          if (error) throw new Error("Reel-ul nu a putut fi înregistrat.");
        },
      });
      if (res.status === "processing") {
        await db.from("meta_posts").update({ status: "processing" }).eq("id", row.id);
        return { ok: true as const, processing: true as const, permalink: null, pageName: page.name as string, publishedAt: null, postRecordId: row.id as string };
      }
      const { markFacebookReelPublished } = await import("./reel-finalize.server");
      const now = await markFacebookReelPublished(db, { ...row, organization_id: p.organization_id, property_id: p.id, posted_by: ctx.userId, page_name: page.name }, res);
      return { ok: true as const, permalink: res.permalink, pageName: page.name as string, publishedAt: now };
    }
    const res = await publishToMetaPage({
      pageId: page.page_id,
      pageToken: token,
      kind,
      message: core.withOfferLink(data.message, offerLink),
      link: offerLink,
      photoUrls,
      file: data.file,
      fileName: kind === "video" ? "video.mp4" : "poster.png",
    });
    const now = new Date().toISOString();
    await db.from("meta_posts").update({ status: "published", post_id: res.postId, permalink_url: res.permalink, published_at: now }).eq("id", row?.id);
    await db.from("audit_logs").insert({
      organization_id: p.organization_id,
      actor_id: ctx.userId,
      action: `Postat pe Facebook (${page.name})`,
      entity: "property",
      entity_id: p.id,
      new_values: { kind, permalink: res.permalink },
    });
    return { ok: true as const, permalink: res.permalink, pageName: page.name as string, publishedAt: now };
  } catch (e) {
    const err = e instanceof core.MetaPostError ? e : new core.MetaPostError("rejected", "Postarea nu a reușit. Încearcă din nou.");
    await db.from("meta_posts").update({ status: "failed", error: err.message, error_code: err.code ?? null, error_message_raw: err.raw ?? null }).eq("id", row?.id);
    if (err.kind === "expired") {
      await db.from("meta_connections").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", conn.id);
    }
    return { ok: false as const, error: err.message, kind: err.kind };
  }
}
