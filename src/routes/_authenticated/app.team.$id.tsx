import { DetailSkeleton } from "@/components/app/LoadingState";
import { StatValue } from "@/components/motion";
import { LoadingLines } from "@/components/app/LoadingState";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { getTeamOverview } from "@/lib/agency-team.functions";
import { appHead } from "@/components/app/app-head";
import { ShellLoading } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { UserAvatar } from "@/components/app/UserAvatar";
import { AgentPortfolioList, type AgentPortfolioProperty } from "@/components/app/AgentPortfolioList";
import { TeamMemberActions, teamQueryKey } from "@/components/app/team/TeamMemberActions";
import { Button } from "@/components/ui/button";
import { AgentDevelopmentPermissions } from "@/components/app/developments/DevelopmentPermissions";
import { formatDate } from "@/lib/format";
import { roleLabels } from "@/lib/labels";
import { normalizeRoMobile } from "@/lib/user-profile";

export const Route = createFileRoute("/_authenticated/app/team/$id")({
  head: () => { const title = "Habitoo CRM — profil agent"; const description = "Profilul colegului, portofoliul și acțiunile de management ale agenției."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: AgentDetailPage,
});

function AgentDetailPage() {
  const { id } = Route.useParams();
  const { data: user } = useCurrentUser();
  const fetchOverview = useServerFn(getTeamOverview);
  const isAdmin = user?.isAdmin ?? false;
  const orgId = user?.organization?.id;

  const team = useQuery({ queryKey: teamQueryKey, queryFn: () => fetchOverview(), enabled: isAdmin });

  const props = useQuery({
    queryKey: ["agency", "team", id, "properties", orgId],
    enabled: isAdmin && Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("id,title,reference,status,price,currency,rooms,surface,city,district,transaction_kind")
        .eq("organization_id", orgId as string)
        .eq("assigned_to", id)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []).map(
        (p): AgentPortfolioProperty => ({
          id: p.id,
          title: p.title,
          reference: p.reference,
          status: p.status,
          price: p.price,
          currency: p.currency,
          rooms: p.rooms,
          surface: p.surface,
          city: p.city,
          district: p.district,
          transactionKind: p.transaction_kind,
        }),
      );
    },
  });

  if (!isAdmin) {
    return (
      <div className="panel p-6 text-sm text-muted-foreground">
        Doar administratorul agenției poate vedea profilul agenților.
      </div>
    );
  }
  if (team.isLoading) return <DetailSkeleton />;

  const members = team.data?.members ?? [];
  const member = members.find((m) => m.id === id);

  if (!member) {
    return (
      <div className="panel space-y-3 p-6 text-sm">
        <p>Agentul nu a fost găsit în agenția ta.</p>
        <Button asChild variant="outline" size="sm">
          <Link to="/app/team">Înapoi la agenți</Link>
        </Button>
      </div>
    );
  }

  const list = props.data ?? [];
  const active = list.filter((p) => ["active", "reserved", "negotiation"].includes(p.status));
  const closed = list.filter((p) => ["sold", "rented"].includes(p.status));
  const noPhone = normalizeRoMobile(member.phone) === null;

  return (
    <div className="space-y-6">
      <Link
        to="/app/team"
        className="inline-flex h-10 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Agenți
      </Link>

      <section data-tour="team-profile" className="flex min-w-0 flex-col gap-5 rounded-[14px] border border-border bg-card p-4 sm:p-5 md:flex-row md:items-center">
        <UserAvatar name={member.full_name} path={member.avatar_url} className="size-20 text-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h1 className="truncate text-2xl font-semibold">{member.full_name}</h1>
            <p className="text-sm text-muted-foreground">
              {member.job_title || member.roles.map((r) => roleLabels[r] ?? r).join(" · ")} · în echipă din{" "}
              {formatDate(member.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {member.roles.map((r) => (
              <StatusBadge key={r} tone="primary">
                {roleLabels[r] ?? r}
              </StatusBadge>
            ))}
            <StatusBadge tone={member.is_active ? "success" : "neutral"} dot>
              {member.is_active ? "Activ" : "Inactiv"}
            </StatusBadge>
            {member.invited ? <StatusBadge tone="warning">Invitație trimisă</StatusBadge> : null}
            {noPhone ? <StatusBadge tone="warning">Fără telefon — nu poate publica</StatusBadge> : null}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {member.email ? (
              <a href={`mailto:${member.email}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-primary">
                <Mail className="size-4 shrink-0" />
                <span className="truncate">{member.email}</span>
              </a>
            ) : null}
            {member.phone ? (
              <a href={`tel:${member.phone}`} className="inline-flex items-center gap-1.5 hover:text-primary">
                <Phone className="size-4" /> {member.phone}
              </a>
            ) : null}
          </div>
        </div>
        <TeamMemberActions member={member} members={members} currentUserId={user?.userId} variant="buttons" />
      </section>

      <div data-tour="team-portfolio-stats" className="grid gap-3 sm:grid-cols-3">
        <Stat label="Anunțuri în lucru" value={props.isLoading ? null : active.length} />
        <Stat label="Vândute / închiriate" value={props.isLoading ? null : closed.length} />
        <Stat label="Total portofoliu" value={props.isLoading ? null : list.length} />
      </div>

      {member.roles.includes("agent") && !member.roles.includes("agency_admin") && !member.roles.includes("superadmin") ? (
        <AgentDevelopmentPermissions userId={member.id} />
      ) : null}

      <section data-tour="team-portfolio" className="overflow-hidden rounded-[14px] border border-border bg-card">
        <div className="border-b border-border px-4 py-3 sm:px-5">
          <h2 className="text-base font-bold">Portofoliu</h2>
        </div>
        {props.isLoading ? (
          <LoadingLines label="Se încarcă proprietățile…" className="p-5" />
        ) : props.error ? (
          <p className="m-4 rounded-[12px] bg-danger-tint p-4 text-sm text-destructive">{(props.error as Error).message}</p>
        ) : list.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">Agentul nu are proprietăți atribuite.</p>
        ) : (
          <AgentPortfolioList
            groups={[{ id: member.id, name: "Toate proprietățile", isActive: true, properties: list }]}
          />
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="lift rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums"><StatValue value={value ?? "—"} /></p>
    </div>
  );
}
