import { displayLocality } from "@/lib/locality-name";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Building2, CalendarClock, ChevronDown, History, Search, Users } from "lucide-react";

import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SubscriptionPicker } from "@/components/superadmin/SubscriptionPicker";
import { PageHeader } from "@/components/app/PageHeader";
import { ListSkeleton } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";
import { Input } from "@/components/ui/input";
import { appHead } from "@/components/app/app-head";
import { formatDate, formatDateTime } from "@/lib/format";
import { PLAN_LABELS, normalizePlan, planAgentLimit, seatLimitLabel } from "@/lib/plans";
import {
  SUBSCRIPTION_TERM_LABELS,
  subscriptionSummary,
  subscriptionTermLabel,
  type SubscriptionTerm,
} from "@/lib/subscription";

import {
  getAgencyOverview,
  type AgencyHistoryEntry,
  type AgencyOverviewRow,
  type AuditValues,
} from "@/lib/superadmin-agency-overview.functions";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { SummaryCard } from "@/components/superadmin/SuperadminUi";
import { orgStatusBadge } from "@/lib/superadmin-status";
import { AgencyLogo, useAgencyLogoUrls } from "@/components/superadmin/AgencyLogo";

export const Route = createFileRoute("/_authenticated/superadmin/stare-agentii")({
  head: () => appHead("Habitoo CRM — stare agenții"),
  component: AgencyOverviewPage,
});

const statusLabels: Record<string, string> = {
  active: "Activă",
  trial: "Trial",
  suspended: "Suspendată",
  pending_approval: "În așteptare",
  cancelled: "Anulată",
};

function statusTone(status: string, archived: boolean) {
  if (archived) return "neutral" as const;
  if (status === "active") return "success" as const;
  if (status === "suspended") return "danger" as const;
  if (status === "pending_approval") return "warning" as const;
  return "info" as const;
}

/** Eticheta lizibilă a unei acțiuni de audit legate de agenție. */
function actionLabel(entry: AgencyHistoryEntry): string {
  const planOf = (v: AuditValues) =>
    typeof v?.plan === "string" ? PLAN_LABELS[normalizePlan(v.plan)] : null;
  switch (entry.action) {
    case "organization.plan_changed": {
      const from = planOf(entry.oldValues);
      const to = planOf(entry.newValues);
      return from && to ? `Plan schimbat: ${from} → ${to}` : "Plan schimbat";
    }
    case "organization.subscription_set":
      return "Abonament setat";
    case "organization.subscription_renewed":
      return "Abonament reînnoit";
    case "organization.subscription_grace_started":
      return "Intrare în cele 5 zile de după expirare (regula veche)";
    case "organization.subscription_suspended":
      return "Suspendare la expirarea abonamentului";
    case "organization.archived":
      return "Agenție arhivată";
    case "organization.unarchived":
      return "Agenție dezarhivată";
    case "organization.approved":
      return "Agenție aprobată";
    case "organization.status_changed":
      return "Status schimbat";
    case "agency.created":
      return "Agenție creată";
    default:
      return entry.action;
  }
}

/** Detalii suplimentare din valorile jurnalizate (termen, expirare etc.). */
function actionDetails(entry: AgencyHistoryEntry): string | null {
  const v = entry.newValues;
  if (!v) return null;
  const parts: string[] = [];
  const term = typeof v.term === "string" ? v.term : v.subscription_term;
  if (typeof term === "string") parts.push(`termen ${subscriptionTermLabel(term)}`);
  const expires = typeof v.expires_at === "string" ? v.expires_at : v.subscription_expires_at;
  if (typeof expires === "string") parts.push(`expiră la ${formatDate(expires)}`);
  if (typeof v.reason === "string" && v.reason) parts.push(`motiv: ${v.reason}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}


function SubscriptionCell({ org }: { org: AgencyOverviewRow }) {
  const summary = subscriptionSummary({
    subscription_expires_at: org.subscriptionExpiresAt,
    subscription_grace_until: org.subscriptionGraceUntil ?? null,
    subscription_term: org.subscriptionTerm,
    is_trial: org.isTrial,
  });
  return (
    <div className="space-y-0.5">
      <div className="flex flex-wrap items-center gap-1">
        {summary.status === "unlimited" ? (
          <p className="text-sm text-muted-foreground">{summary.label}</p>
        ) : (
          <StatusBadge tone={summary.tone}>{summary.label}</StatusBadge>
        )}
        {org.isTrial ? <StatusBadge tone="warning">Perioadă de probă</StatusBadge> : null}
      </div>
      {summary.detail ? (
        <p className="text-xs text-muted-foreground">{summary.detail}</p>
      ) : null}
    </div>
  );
}


function AgencyOverviewPage() {
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getAgencyOverview);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  // Agenția pentru care este deschis dialogul de termen al abonamentului.
  const [subEditFor, setSubEditFor] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["superadmin", "agency-overview"],
    queryFn: () => fetchOverview({}),
  });

  // Termenul abonamentului: același RPC superadmin-only ca în pagina „Agenții”.
  const saveSubscription = useMutation({
    mutationFn: async ({ id, term }: { id: string; term: SubscriptionTerm | null }) => {
      const { error } = await supabase.rpc("set_organization_subscription", {
        _org: id,
        _term: term as string,
      });
      if (error) throw error;
    },
    onSuccess: (_r, vars) => {
      queryClient.invalidateQueries({ queryKey: ["superadmin", "agency-overview"] });
      queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      setSubEditFor(null);
      toast.success(
        vars.term
          ? `Termenul abonamentului a fost setat la ${SUBSCRIPTION_TERM_LABELS[vars.term]}.`
          : "Agenția rămâne fără termen (acces nelimitat).",
      );
    },
    onError: (e: Error) => toastError(e),
  });

  const rows = (data?.agencies ?? []).filter((o) =>
    q.trim() ? `${o.name} ${o.city ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()) : true,
  );
  const logoUrls = useAgencyLogoUrls((data?.agencies ?? []).map((org) => org.logoPath));

  return (
    <>
      <PageHeader
        title="Stare agenții"
        description="Planul, locurile ocupate și istoricul schimbărilor fiecărei agenții, dintr-o privire."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(() => {
          const all = data?.agencies ?? [];
          const sums = all.map((o) => subscriptionSummary({ subscription_expires_at: o.subscriptionExpiresAt, subscription_grace_until: o.subscriptionGraceUntil ?? null, subscription_term: o.subscriptionTerm, is_trial: o.isTrial }));
          return (<>
            <SummaryCard label="Active" value={isLoading ? "—" : all.filter((o) => o.status === "active" && !o.archivedAt).length} tone="success" />
            <SummaryCard label="În probă" value={isLoading ? "—" : all.filter((o) => o.isTrial).length} tone="primary" />
            <SummaryCard label="Expiră curând / în grație" value={isLoading ? "—" : sums.filter((s) => s.tone === "warning").length} tone="warning" />
            <SummaryCard label="Suspendate sau expirate" value={isLoading ? "—" : all.filter((o, i) => o.status === "suspended" || sums[i].tone === "danger").length} tone="danger" />
          </>);
        })()}
      </div>

      <div className="mb-4 flex items-center gap-4 rounded-[14px] border border-border bg-card p-4">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Caută agenție sau oraș…"
            className="pl-9"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-border bg-card">
        {isLoading ? (
          <ListSkeleton rows={5} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Building2} title="Nicio agenție găsită" />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((org) => {
              const limit = planAgentLimit(org.plan);
              const history = data?.historyByAgency[org.id] ?? [];
              const isOpen = expanded === org.id;
              return (
                <li key={org.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpanded(isOpen ? null : org.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpanded(isOpen ? null : org.id);
                      }
                    }}
                    aria-expanded={isOpen}
                    className="grid w-full cursor-pointer grid-cols-1 items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)_auto_auto_auto]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <AgencyLogo name={org.name} path={org.logoPath} urls={logoUrls} />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-medium">
                          <span className="truncate">{org.name}</span>
                          {(() => { const b = orgStatusBadge({ status: org.status, is_trial: org.isTrial, archived_at: org.archivedAt }); return <StatusBadge tone={b.tone}>{b.label}</StatusBadge>; })()}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {displayLocality(org.city) ?? "—"} · creată la {formatDate(org.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-sm">
                      <p className="font-medium">Plan {PLAN_LABELS[normalizePlan(org.plan)]}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Users className="size-3" aria-hidden />
                        {limit === null
                          ? `${org.seatsUsed} · fără limită`
                          : `${org.seatsUsed}/${seatLimitLabel(limit)} locuri`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <SubscriptionCell org={org} />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSubEditFor(org.id);
                        }}
                      >
                        <CalendarClock className="mr-1.5 size-4" />
                        Setează perioada
                      </Button>
                    </div>

                    <Link
                      to="/superadmin/agencies/$id"
                      params={{ id: org.id }}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex min-h-11 items-center text-sm font-medium text-gold-dark hover:underline"
                    >
                      Vezi agenția
                    </Link>
                    <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
                      <History className="size-3.5" aria-hidden />
                      {history.length} {history.length === 1 ? "schimbare" : "schimbări"}
                    </span>

                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        isOpen && "rotate-180",
                      )}
                      aria-hidden
                    />
                  </div>

                  <Dialog
                    open={subEditFor === org.id}
                    onOpenChange={(open) => setSubEditFor(open ? org.id : null)}
                  >
                    <DialogContent className="sm:max-w-md">
                      <DialogHeader>
                        <DialogTitle>Termenul abonamentului — {org.name}</DialogTitle>
                        <DialogDescription>
                          Data de expirare se calculează automat din momentul salvării.
                        </DialogDescription>
                      </DialogHeader>
                      <SubscriptionPicker
                        term={org.subscriptionTerm}
                        saving={saveSubscription.isPending}
                        onSave={(term) => saveSubscription.mutate({ id: org.id, term })}
                      />
                    </DialogContent>
                  </Dialog>

                  {isOpen ? (
                    <div className="border-t border-border bg-muted/30 px-4 py-3">
                      {history.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          Nicio schimbare înregistrată încă pentru această agenție.
                        </p>
                      ) : (
                        <ol className="space-y-2.5">
                          {history.map((h) => (
                            <li
                              key={h.id}
                              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm"
                            >
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {formatDateTime(h.createdAt)}
                              </span>
                              <span className="font-medium">{actionLabel(h)}</span>
                              {actionDetails(h) ? (
                                <span className="text-xs text-muted-foreground">
                                  {actionDetails(h)}
                                </span>
                              ) : null}
                              <span className="text-xs text-muted-foreground">
                                de {h.actorName ?? "Sistem"}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
