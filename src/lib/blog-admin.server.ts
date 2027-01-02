// Administrarea blogului, pentru pagina SuperAdmin → Blog și pentru aplicația de telefon: aceleași citiri și aceeași
// salvare. Cine cheamă a verificat deja că utilizatorul este superadmin; clientul privilegiat se încarcă abia aici.
import type { BlogPost } from "@/lib/blog";
import { calculateReadingMinutes } from "@/lib/blog";
import { BLOG_ROW_FIELDS, mapBlogPost, type BlogPostSave } from "@/lib/blog-admin";

export async function listAdminBlogPostsCore(): Promise<BlogPost[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("blog_posts").select(BLOG_ROW_FIELDS).order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapBlogPost(row as Record<string, unknown>));
}

export async function getAdminBlogPostCore(id: string): Promise<(BlogPost & { contentHtml: string }) | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row, error } = await supabaseAdmin.from("blog_posts").select(BLOG_ROW_FIELDS).eq("id", id).maybeSingle();
  if (error || !row) return null;
  const { renderSafeBlogContent } = await import("@/lib/blog-content.server");
  const post = mapBlogPost(row as Record<string, unknown>);
  return { ...post, contentHtml: renderSafeBlogContent(post.content) };
}

export async function saveBlogPostCore(data: BlogPostSave): Promise<BlogPost> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const payload = { ...data, id: undefined, published_at: data.status === "published" ? (data.published_at ?? new Date().toISOString()) : data.published_at, reading_minutes: calculateReadingMinutes(data.content) };
  const existing = await supabaseAdmin.from("blog_posts").select("id").eq("slug", data.slug).neq("id", data.id ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
  if (existing.data) throw new Error("Slug-ul este deja folosit de alt articol.");
  const query = data.id ? supabaseAdmin.from("blog_posts").update(payload).eq("id", data.id) : supabaseAdmin.from("blog_posts").insert(payload);
  const { data: row, error } = await query.select(BLOG_ROW_FIELDS).single();
  if (error) throw new Error(error.message);
  if (row.status === "published" && row.published_at && new Date(row.published_at).getTime() <= Date.now()) {
    const { runAfterResponse } = await import("@/lib/after-response");
    runAfterResponse(async () => {
      const { notifyIndexNow } = await import("@/lib/marketing/indexnow.server");
      await notifyIndexNow([{ url: `https://www.habitoo.ro/blog/${row.slug}`, revision: row.updated_at }]);
    });
  }
  return mapBlogPost(row as Record<string, unknown>);
}

export async function deleteBlogPostCore(id: string): Promise<{ ok: true }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("blog_posts").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}
