/** SuperAdmin → Newsletter: e-mailuri către agențiile cu cont Habitoo (NL1). Separat de modulul Outreach. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Megaphone, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { appHead } from "@/components/app/app-head";
import { Button } from "@/components/ui/button";
import { toastError } from "@/lib/errors";
import { ANNOUNCEMENTS_KEY, ANNOUNCEMENT_STATUS_LABELS, categoryLabel, formatBucharest } from "@/lib/announcements/content";

export const Route = createFileRoute("/_authenticated/superadmin/comunicari/")({
  head: () => appHead("Habitoo CRM — newsletter către agenții"),
  component: AnnouncementsPage,
});


function AnnouncementsPage() {
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ANNOUNCEMENTS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_list");
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: (query) => (query.state.data?.some((a) => a.status === "sending") ? 5000 : false),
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
  const when = (a: { status: string; scheduled_at: string | null; started_at: string | null; created_at: string }) =>
    a.status === "scheduled" ? `Programat: ${formatBucharest(a.scheduled_at)}`
      : a.status === "draft" ? `Creat: ${formatBucharest(a.created_at)}` : `Trimis: ${formatBucharest(a.started_at)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Newsletter"
        description="E-mailuri către agențiile cu cont Habitoo: versiuni noi, portaluri noi, sfaturi, mentenanță și anunțuri importante."
        actions={<Button onClick={() => create.mutate()} disabled={create.isPending}><Plus className="size-4" />Newsletter nou</Button>}
      />
      {q.isLoading ? <InlineLoading /> : q.error ? <QueryError error={q.error} onRetry={() => q.refetch()} /> : q.data?.length ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr><th className="p-3">Newsletter</th><th className="p-3">Stare</th><th className="p-3 text-right">Destinatari</th><th className="p-3 text-right">Trimise</th><th className="p-3 text-right">Eșuate</th></tr>
            </thead>
            <tbody>
              {q.data.map((a) => (
                <tr key={a.id} className="border-b border-border last:border-0 hover:bg-muted/40">
                  <td className="p-3">
                    <Link className="font-semibold text-primary underline-offset-4 hover:underline" to="/superadmin/comunicari/$id" params={{ id: a.id }}>
                      {a.subject.trim() || "Fără subiect"}
                    </Link>
                    <p className="mt-1 text-xs text-muted-foreground">{categoryLabel(a.category)} · {when(a)}</p>
                  </td>
                  <td className="p-3 whitespace-nowrap">{ANNOUNCEMENT_STATUS_LABELS[a.status] ?? a.status}</td>
                  <td className="p-3 text-right tabular-nums">{a.status === "draft" || a.status === "scheduled" ? "—" : a.total}</td>
                  <td className="p-3 text-right tabular-nums">{a.sent}</td>
                  <td className={`p-3 text-right tabular-nums ${a.failed ? "font-semibold text-destructive" : ""}`}>{a.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground"><Megaphone className="size-10" /><p>Niciun newsletter încă.</p></div>
      )}
    </div>
  );
}
