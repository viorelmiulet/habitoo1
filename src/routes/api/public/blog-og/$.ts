// Imaginea de distribuire (PNG 1200×630) a unui articol publicat fără copertă aleasă în cod.
// Dacă imaginea salvată lipsește, redirecționează către imaginea gata făcută a articolului sau, în lipsa ei, a blogului.
import { createFileRoute } from "@tanstack/react-router";
import { blogShareFallbackUrl } from "@/lib/blog-share-image";
import { blogStaticShareImage } from "@/lib/marketing/blog-covers";

export const Route = createFileRoute("/api/public/blog-og/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const m = /^([0-9a-f-]{36})\.png$/.exec(params._splat ?? "");
        if (!m) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: post } = await supabaseAdmin
          .from("blog_posts")
          .select("id,slug")
          .eq("id", m[1]!)
          .eq("status", "published")
          .lte("published_at", new Date().toISOString())
          .maybeSingle();
        if (!post) return new Response("Not found", { status: 404 });
        const { data } = await supabaseAdmin.storage.from("blog-media").download(`og/${post.id}.png`);
        if (!data) {
          // Fără imagine salvată: cea gata făcută a articolului, dacă are una; altfel imaginea blogului.
          const ready = blogStaticShareImage(post.slug);
          const site = new URL(blogShareFallbackUrl("https://www.habitoo.ro")).origin;
          return new Response(null, { status: 302, headers: { location: ready ? `${site}${ready}` : blogShareFallbackUrl("https://www.habitoo.ro") } });
        }
        return new Response(data, {
          headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400, s-maxage=86400" },
        });
      },
    },
  },
});
