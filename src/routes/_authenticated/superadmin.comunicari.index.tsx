/** SuperAdmin → Newsletter: e-mailuri către agențiile cu cont Habitoo (NL1). Separat de modulul Outreach. */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { appHead } from "@/components/app/app-head";
import { Button } from "@/components/ui/button";
import { toastError } from "@/lib/errors";
import { ANNOUNCEMENTS_KEY } from "@/lib/announcements/content";
import { NewsletterList, NewsletterStats, type NewsletterListRow, type NewsletterOverview } from "@/components/app/newsletter/NewsletterResults";

export const Route = createFileRoute("/_authenticated/superadmin/comunicari/")({
  head: () => appHead("Habitoo CRM — newsletter către agenții"),
  component: AnnouncementsPage,
});


function AnnouncementsPage() {
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ANNOUNCEMENTS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_results_list");
      if (error) throw error;
      // NW6 — de ce stă trimiterea, pentru starea din listă; dacă nu se poate citi, lista se vede fără ea.
      const held = await supabase.from("agency_announcements").select("id, send_hold").not("send_hold", "is", null);
      const holds = new Map((held.data ?? []).map((h) => [h.id, h.send_hold]));
      return ((data ?? []) as NewsletterListRow[]).map((a) => ({ ...a, hold: holds.get(a.id) ?? null }));
    },
    refetchInterval: (query) => (query.state.data?.some((a) => a.status === "sending") ? 5000 : false),
  });
  // NW4 — cele trei cifre de sus; dacă nu se pot citi, rămân „–”, iar lista se vede în continuare.
  const overview = useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, "overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_overview");
      if (error) throw error;
      return data as unknown as NewsletterOverview;
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("agency_announcements")
        .insert({ category: "features", created_by: auth.user?.id ?? null }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => navigate({ to: "/superadmin/comunicari/$id", params: { id } }),
    onError: (e) => toastError(e),
  });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Newsletter"
        description="E-mailuri către agențiile cu cont Habitoo: versiuni noi, portaluri noi, sfaturi, mentenanță și anunțuri importante."
        actions={<Button onClick={() => create.mutate()} disabled={create.isPending}><Plus className="size-4" />Newsletter nou</Button>}
      />
      <NewsletterStats overview={overview.data} />
      {q.isLoading ? <InlineLoading /> : q.error ? <QueryError error={q.error} onRetry={() => q.refetch()} /> : <NewsletterList rows={q.data ?? []} />}
    </div>
  );
}
