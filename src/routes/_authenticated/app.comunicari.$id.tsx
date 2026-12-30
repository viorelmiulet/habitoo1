/** NL1 — textul complet al unei comunicări Habitoo, deschis din notificarea din CRM. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { appHead } from "@/components/app/app-head";
import { Button } from "@/components/ui/button";
import { announcementArticleHtml, announcementButton, announcementContentFromRow, categoryLabel, formatBucharest } from "@/lib/announcements/content";

export const Route = createFileRoute("/_authenticated/app/comunicari/$id")({
  head: () => appHead("Habitoo CRM — mesaj de la Habitoo"),
  component: AnnouncementPage,
});

type Row = { category: string; subject: string; body: string; button_label: string | null; button_url: string | null; sent_at: string | null; cover_path?: string | null; cover_alt?: string | null; materials?: unknown; sections?: unknown };

function AnnouncementPage() {
  const { id } = Route.useParams();
  const q = useQuery({
    queryKey: ["announcement", id],
    queryFn: async () => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { data, error } = await supabase.rpc("agency_announcement_for_me", { _id: id });
      if (error) throw error;
      return (data as Row | null) ?? null;
    },
  });
  if (q.isLoading) return <InlineLoading />;
  if (q.error) return <QueryError error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data;
  if (!a) return <div className="space-y-4"><PageHeader title="Mesaj indisponibil" backTo="/app" backLabel="Acasă" /><p className="text-sm text-muted-foreground">Acest mesaj nu există sau nu îți este adresat.</p></div>;
  const content = announcementContentFromRow(a);
  const button = announcementButton(content);
  // Fișierele se citesc de la adresa curentă a aplicației; pagina apare doar după încărcarea din browser.
  const mediaBase = typeof window === "undefined" ? undefined : window.location.origin;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={a.subject} eyebrow={`${categoryLabel(a.category)} · Habitoo`} description={a.sent_at ? formatBucharest(a.sent_at) : undefined} backTo="/app" backLabel="Acasă" />
      {/* Textul este scăpat integral; doar titluri, liste, bold, linkuri http(s), imaginile, materialele și secțiunile comunicării sunt produse. */}
      <article className="rounded-xl border border-border bg-card p-6 text-foreground" dangerouslySetInnerHTML={{ __html: announcementArticleHtml(content, { inheritColors: true, mediaBase }) }} />
      {button ? <Button asChild><a href={button.url} target="_blank" rel="noopener noreferrer">{button.label}<ExternalLink className="size-4" /></a></Button> : null}
    </div>
  );
}
