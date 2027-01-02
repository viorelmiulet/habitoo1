import { publicRead } from "@/lib/public-read";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blogCoverUrl, type BlogPost } from "@/lib/blog";
import { BLOG_ROW_FIELDS as rowFields, blogPostInput, mapBlogPost as mapPost } from "@/lib/blog-admin";

function publicClient() {
  return createClient<Database>(process.env['SUPABASE_URL']!, process.env['SUPABASE_PUBLISHABLE_KEY']!, { auth: { storage: undefined, persistSession: false, autoRefreshToken: false } });
}


export const listPublishedBlogPosts = createServerFn({ method: "GET" }).handler(async () => {
  return publicRead("blog_posts list", async () => {
    const db = publicClient();
    const { data, error } = await db.from("blog_posts").select(rowFields).eq("status", "published").lte("published_at", new Date().toISOString()).order("published_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => mapPost(row as Record<string, unknown>));
  }, [] as BlogPost[]);
});

export const getPublishedBlogPost = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string().min(1).max(180) }).parse(data))
  .handler(async ({ data }) => {
    const db = publicClient();
    const row = await publicRead("blog_posts article", async () => {
      const { data: found, error } = await db.from("blog_posts").select(rowFields).eq("slug", data.slug).eq("status", "published").lte("published_at", new Date().toISOString()).maybeSingle();
      if (error) throw new Error(error.message);
      return found;
    }, null);
    if (!row) return null;
    const { renderSafeBlogContent } = await import("@/lib/blog-content.server");
    const post = mapPost(row as Record<string, unknown>);
    const similar = await publicRead("blog_posts similar", async () => (await db.from("blog_posts").select(rowFields).eq("status", "published").lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }).order("id")).data, null);
    const candidates = (similar ?? []).map((item) => mapPost(item as Record<string, unknown>));
    const { relatedPosts } = await import("@/lib/marketing/blog-aeo");
    return { post: { ...post, contentHtml: renderSafeBlogContent(post.content) }, similar: relatedPosts(post, candidates, 3) };
  });

type AuthContext = { supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: { message: string } | null }> }; userId: string };
async function assertSuperadmin(context: AuthContext) { const { data, error } = await context.supabase.rpc("is_superadmin"); if (error || data !== true) throw new Error("Acces refuzat."); return context.userId; }

export const listAdminBlogPosts = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertSuperadmin(context as AuthContext);
  const { listAdminBlogPostsCore } = await import("@/lib/blog-admin.server");
  return listAdminBlogPostsCore();
});

export const getAdminBlogPost = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context as AuthContext);
    const { getAdminBlogPostCore } = await import("@/lib/blog-admin.server");
    return getAdminBlogPostCore(data.id);
  });

export const saveBlogPost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => blogPostInput.parse(data)).handler(async ({ data, context }) => {
  await assertSuperadmin(context as AuthContext);
  const { saveBlogPostCore } = await import("@/lib/blog-admin.server");
  return saveBlogPostCore(data);
});

export const deleteBlogPost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data)).handler(async ({ data, context }) => {
  await assertSuperadmin(context as AuthContext);
  const { deleteBlogPostCore } = await import("@/lib/blog-admin.server");
  return deleteBlogPostCore(data.id);
});

export const uploadBlogShareImage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid(), base64: z.string().max(4_000_000) }).parse(data)).handler(async ({ data, context }) => {
  await assertSuperadmin(context as AuthContext);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.storage.from("blog-media").upload(`og/${data.id}.png`, Buffer.from(data.base64, "base64"), { contentType: "image/png", upsert: true });
  if (error) throw new Error(error.message);
  return { ok: true as const };
});

export const uploadBlogImage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ name: z.string().max(180), contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/svg+xml"]), base64: z.string().max(11_000_000) }).parse(data)).handler(async ({ data, context }) => {
  await assertSuperadmin(context as AuthContext);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg" }[data.contentType];
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseAdmin.storage.from("blog-media").upload(path, Buffer.from(data.base64, "base64"), { contentType: data.contentType, upsert: false });
  if (error) throw new Error(error.message);
  return { path, url: blogCoverUrl(path) };
});
