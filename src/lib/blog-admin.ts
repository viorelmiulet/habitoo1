// Ce au în comun pagina SuperAdmin → Blog, salvarea de pe server și aplicația de telefon: coloanele citite, forma
// unui articol și regula de salvare. Fără importuri de server.
import { z } from "zod";

import { normalizeFaq, normalizeSummaryPoints } from "@/lib/marketing/blog-aeo";
import { BLOG_SUMMARY_POINTS_MAX, blogCoverUrl, type BlogPost } from "@/lib/blog";

export const BLOG_ROW_FIELDS = "id,slug,title,excerpt,content,cover_image_url,category,author_name,status,published_at,reading_minutes,seo_title,seo_description,faq,summary_points,created_at,updated_at";

export function mapBlogPost(row: Record<string, unknown>): BlogPost {
  return { ...(row as unknown as BlogPost), cover_image_url: blogCoverUrl((row["cover_image_url"] as string | null) ?? null), faq: normalizeFaq(row["faq"]), summary_points: normalizeSummaryPoints(row["summary_points"]) };
}

export const blogPostInput = z.object({ id: z.string().uuid().optional(), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug invalid.").max(180), title: z.string().trim().min(3).max(180), excerpt: z.string().trim().min(10).max(500), content: z.string().trim().min(50), cover_image_url: z.string().trim().max(1000).nullable(), category: z.string().trim().min(2).max(80), author_name: z.string().trim().min(2).max(100), status: z.enum(["draft", "published"]), published_at: z.string().datetime().nullable(), seo_title: z.string().trim().max(180).nullable(), seo_description: z.string().trim().max(320).nullable(), faq: z.array(z.object({ q: z.string().trim().min(3).max(300), a: z.string().trim().min(3).max(2000) })).max(20).optional(), summary_points: z.array(z.string().trim().min(3).max(240)).max(BLOG_SUMMARY_POINTS_MAX).optional() });
export type BlogPostSave = z.infer<typeof blogPostInput>;
