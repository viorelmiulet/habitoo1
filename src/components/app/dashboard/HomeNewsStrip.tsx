/**
 * Rândul subțire de deasupra calculatorului (AC2): cel mai nou anunț necitit publicat din SuperAdmin → „Noutăți”.
 * Se poate deschide; la deschidere este marcat citit, dar rămâne pe ecran până la „Închide”. Fără anunț necitit,
 * rândul nu există. Citirile folosesc drepturile utilizatorului (doar anunțurile publicate, doar citirile lui).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Megaphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type News = { id: string; title: string; body: string; link_url: string | null; published_at: string | null };
export const HOME_NEWS_KEY = ["home", "habitoo-news"] as const;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" }) : "");

/** Cel mai nou anunț necitit; lista vine deja cu cele mai noi întâi. */
export function newestUnread<T extends { id: string }>(news: readonly T[], read: ReadonlySet<string>): T | undefined {
  return news.find((item) => !read.has(item.id));
}

export function HomeNewsStrip({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<News | null>(null);
  const { data } = useQuery({
    queryKey: HOME_NEWS_KEY,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data: news, error } = await supabase.from("habitoo_news").select("id, title, body, link_url, published_at").eq("published", true).order("published_at", { ascending: false }).order("id", { ascending: false }).limit(5);
      if (error) throw error;
      const ids = (news ?? []).map((item) => item.id);
      const { data: reads, error: readsError } = ids.length ? await supabase.from("habitoo_news_reads").select("news_id").in("news_id", ids) : { data: [], error: null };
      // Fără lista de citiri nu știm ce e necitit: nu arătăm nimic, în loc să readucem anunțuri deja citite.
      if (readsError) throw readsError;
      return { userId: auth.user?.id ?? null, news: (news ?? []) as News[], read: new Set((reads ?? []).map((row) => row.news_id)) };
    },
  });
  const item = opened ?? (data ? newestUnread(data.news, data.read) : undefined);
  if (!item) return null;
  const isOpen = opened?.id === item.id;

  async function open(news: News) {
    setOpened(news);
    if (!data?.userId || data.read.has(news.id)) return;
    await supabase.from("habitoo_news_reads").upsert({ user_id: data.userId, news_id: news.id }, { ignoreDuplicates: true });
    void queryClient.invalidateQueries({ queryKey: HOME_NEWS_KEY });
  }

  return (
    <section className={cn("hb-strip min-w-0", className)} data-testid="home-news-strip" aria-label="Noutate Habitoo">
      <button
        type="button"
        onClick={() => (isOpen ? setOpened(null) : void open(item))}
        aria-expanded={isOpen}
        className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[22px] px-5 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        <span className="grid size-7 place-items-center rounded-lg bg-gold-tint text-gold-dark">
          <Megaphone className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">
            <span className="text-muted-foreground">Noutate: </span>
            {item.title}
          </span>
        </span>
        <span className="shrink-0 text-xs font-medium text-gold-dark">{isOpen ? "Închide" : "Deschide"}</span>
      </button>
      {isOpen ? (
        <div className="px-5 pb-4 pl-[3.75rem] text-sm" data-testid="home-news-body">
          <p className="text-xs text-muted-foreground">{day(item.published_at)}</p>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{item.body}</p>
          {item.link_url ? (
            <a href={item.link_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-gold-dark hover:underline">
              Află mai multe <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
