import { REGISTRATION_REQUESTS_HASH } from "@/components/app/AppSidebar";
import { CIF_LABEL, orgPrintedCui } from "@/lib/company-vat";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Building2, Check, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { RegistrationRequestDetails } from "@/components/superadmin/RegistrationRequestDetails";
import { getRegistrationRequestDetails } from "@/lib/registration-request-details.functions";
import { useRegistrationRequestActions } from "@/components/superadmin/AgencyAdminActions";
import { SummaryCard, SuperadminSection } from "@/components/superadmin/SuperadminUi";
import { PageHeader } from "@/components/app/PageHeader";
import { ListSkeleton } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import {
  FISCALLY_INACTIVE_LABEL,
  isFiscallyInactive,
  registrationAnafLine,
} from "@/lib/registration-request-anaf";
import { PLAN_LABELS, keepsLegacyPrice, normalizePlan } from "@/lib/plans";
import { isOperationalAgency, orgStatusBadge } from "@/lib/superadmin-status";
import { isPartnerApiSandboxAgency } from "@/lib/partner-api/sandbox-identity";
import { appHead } from "@/components/app/app-head";
import { AgencyLogo, useAgencyLogoUrls } from "@/components/superadmin/AgencyLogo";
import { AgencyStatsTable } from "@/components/superadmin/AgencyStatsTable";
import { CreateAgencyDialog } from "@/components/superadmin/CreateAgencyDialog";

export const Route = createFileRoute("/_authenticated/superadmin/agencies/")({
  head: () => {
    const head = appHead("Habitoo CRM — agenții");
    const description = "Administrarea agențiilor Habitoo: înscrieri, utilizarea agențiilor active și lista agențiilor expirate sau suspendate.";
    return { ...head, meta: [...head.meta,
      { name: "description", content: description },
      { property: "og:title", content: "Habitoo CRM — agenții" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ] };
  },
  component: AgenciesPage,
});

type RegistrationRequestRow = {
  id: string;
  agency_name: string;
  legal_name: string;
  cui: string;
  trade_registry_number: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  anaf_status?: string | null;
  anaf_inactive_since?: string | null;
  anaf_verified_at?: string | null;
};

/** Rând extensibil pentru o cerere de înscriere: detaliile se încarcă la extindere. */
function RegistrationRequestListItem({
  r,
  approving,
  rejecting,
  rejectReason,
  onApprove,
  onToggleReject,
  onRejectReason,
  onConfirmReject,
  rejectPending,
}: {
  r: RegistrationRequestRow;
  approving: boolean;
  rejecting: boolean;
  rejectReason: string;
  onApprove: () => void;
  onToggleReject: () => void;
  onRejectReason: (v: string) => void;
  onConfirmReject: () => void;
  rejectPending: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const anafLine = registrationAnafLine(r);
  const fetchDetails = useServerFn(getRegistrationRequestDetails);
  const details = useQuery({
    queryKey: ["superadmin", "registration-request", r.id],
    queryFn: () => fetchDetails({ data: { requestId: r.id } }),
    enabled: expanded,
  });

  return (
    <li className="space-y-3 rounded-[14px] border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="mt-0.5 size-7 shrink-0 p-0"
            aria-label={expanded ? `Restrânge detaliile pentru ${r.agency_name}` : `Extinde detaliile pentru ${r.agency_name}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <ChevronDown
              className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </Button>
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-medium">
              <span className="truncate">{r.agency_name}</span>
              <StatusBadge tone="warning">În așteptare</StatusBadge>
              {isFiscallyInactive(r) ? (
                <StatusBadge tone="warning">{FISCALLY_INACTIVE_LABEL}</StatusBadge>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {r.legal_name} · {CIF_LABEL} {r.cui} · Reg. Com. {r.trade_registry_number}
            </p>
            {anafLine ? <p className="text-xs text-muted-foreground">{anafLine}</p> : null}
            <p className="text-xs text-muted-foreground">
              {r.full_name} · {r.phone ?? "fără telefon"} · {r.email ?? "fără email"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{formatDate(r.created_at)}</span>
          <Button size="sm" variant="ghost" className="h-11" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Ascunde detaliile" : "Vezi detalii"}
          </Button>
          <Button size="sm" className="h-11" disabled={approving} onClick={onApprove}>
            <Check className="mr-1.5 size-4" />
            Aprobă
          </Button>
          <Button size="sm" variant="outline" className="h-11" onClick={onToggleReject}>
            <X className="mr-1.5 size-4" />
            Respinge
          </Button>
        </div>
      </div>
      {rejecting ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={rejectReason}
            onChange={(e) => onRejectReason(e.target.value)}
            placeholder="Motivul respingerii (opțional, vizibil agenției)"
            className="max-w-md"
          />
          <Button size="sm" variant="destructive" disabled={rejectPending} onClick={onConfirmReject}>
            Confirmă respingerea
          </Button>
        </div>
      ) : null}
      {expanded ? (
        details.isLoading ? (
          <ListSkeleton rows={3} />
        ) : details.data ? (
          <RegistrationRequestDetails details={details.data} />
        ) : (
          <p className="text-xs text-muted-foreground">Detaliile nu au putut fi încărcate.</p>
        )
      ) : null}
    </li>
  );
}

function AgenciesPage() {
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const { approveRequest, rejectRequest } = useRegistrationRequestActions();

  const { data, isLoading } = useQuery({
    queryKey: ["superadmin", "agencies"],
    queryFn: async () => {
      const [orgs, profiles] = await Promise.all([
        supabase.from("organizations").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("id,organization_id"),
      ]);
      if (orgs.error) throw orgs.error;
      return { orgs: orgs.data, profiles: profiles.data ?? [] };
    },
  });

  const { data: requests, isLoading: loadingRequests } = useQuery({
    queryKey: ["superadmin", "registration-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("agency_registration_requests").select("*").eq("status", "pending").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const orgs = (data?.orgs ?? []).filter((org) => !isPartnerApiSandboxAgency(org.id));
  const logoUrls = useAgencyLogoUrls(orgs.map((org) => org.logo_path));
  const live = orgs.filter((o) => !o.archived_at);
  const counts = {
    pending: (requests ?? []).length,
    active: live.filter((o) => orgStatusBadge(o).tone === "success").length,
    trial: live.filter((o) => orgStatusBadge(o).label === "În probă").length,
    suspended: live.filter((o) => o.status === "suspended" || o.status === "cancelled").length,
  };
  const needle = q.trim().toLowerCase();
  const rows = orgs
    .filter((o) => isOperationalAgency(o))
    .filter((o) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "trial") return orgStatusBadge(o).label === "În probă";
      return o.status === statusFilter;
    })
    .filter((o) => (needle ? `${o.name} ${o.city ?? ""} ${o.cui ?? ""}`.toLowerCase().includes(needle) : true));
  const memberCount = (id: string) => data?.profiles.filter((p) => p.organization_id === id).length ?? 0;

  return (
    <div className="min-w-0 max-w-full space-y-8 overflow-x-hidden">
      <PageHeader title="Agenții" description="Cererile noi de înscriere și toate agențiile platformei. Deschide o agenție pentru plan, abonament, echipă și portaluri." actions={<CreateAgencyDialog />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Cereri în așteptare" value={loadingRequests ? "—" : counts.pending} tone="warning" />
        <SummaryCard label="Agenții active" value={isLoading ? "—" : counts.active} tone="success" />
        <SummaryCard label="În probă" value={isLoading ? "—" : counts.trial} tone="primary" />
        <SummaryCard label="Suspendate" value={isLoading ? "—" : counts.suspended} tone="danger" />
      </div>

      <span id={REGISTRATION_REQUESTS_HASH} aria-hidden className="sr-only scroll-mt-24" />
      <SuperadminSection title="Cereri de înscriere" description="Agenția se creează abia după aprobare.">
        {loadingRequests ? <ListSkeleton rows={3} /> : (requests ?? []).length === 0 ? (
          <div className="rounded-[14px] border border-border bg-card"><EmptyState icon={Building2} title="Nicio cerere în așteptare" /></div>
        ) : (
          <ul className="space-y-3">
            {(requests ?? []).map((r) => (
              <RegistrationRequestListItem
                key={r.id}
                r={r}
                approving={approveRequest.isPending}
                rejecting={rejecting === r.id}
                rejectReason={rejectReason}
                onApprove={() => approveRequest.mutate(r.id)}
                onToggleReject={() => setRejecting((cur) => (cur === r.id ? null : r.id))}
                onRejectReason={setRejectReason}
                rejectPending={rejectRequest.isPending}
                onConfirmReject={async () => { await rejectRequest.mutateAsync({ id: r.id, reason: rejectReason }); setRejecting(null); setRejectReason(""); }}
              />
            ))}
          </ul>
        )}
      </SuperadminSection>

      <SuperadminSection title="Utilizare per agenție" description="Anunțuri, publicări, lead-uri, agenți și activitate. Apasă pe nume pentru detaliu sau pe „Agenți” pentru echipă.">
        <AgencyStatsTable />
      </SuperadminSection>

      <SuperadminSection title="Toate agențiile" description="Agenții active sau în perioada de probă.">
        <div className="mb-4 grid gap-3 rounded-[14px] border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_200px] md:items-center">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută agenție, oraș sau CUI…" aria-label="Caută agenție" className="h-11 pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label="Filtrează după stare" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toate</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="trial">În probă</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {isLoading ? <ListSkeleton rows={6} /> : rows.length === 0 ? (
          <div className="rounded-[14px] border border-border bg-card"><EmptyState icon={Building2} title="Nicio agenție găsită" /></div>
        ) : (
          <ul className="space-y-2" data-agency-list>
            {rows.map((o) => {
              const badge = orgStatusBadge(o);
              return (
                <li key={o.id}>
                  <Link
                    to="/superadmin/agencies/$id"
                    params={{ id: o.id }}
                    className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border border-border bg-card p-4 transition-colors hover:border-gold/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:grid-cols-[auto_minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_auto_minmax(0,0.8fr)_auto]"
                  >
                    <AgencyLogo name={o.name} path={o.logo_path} urls={logoUrls} />
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-semibold text-foreground">{o.name}</span>{o.ai_enabled ? <StatusBadge tone="info">AI</StatusBadge> : null}</span>
                      <span className="block truncate text-xs text-muted-foreground">{o.city ?? "—"} · {CIF_LABEL} {orgPrintedCui(o) ?? "—"}</span>
                      <span className="mt-1 flex flex-wrap gap-1 md:hidden"><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge><span className="text-xs text-muted-foreground">{PLAN_LABELS[normalizePlan(o.plan)]}{keepsLegacyPrice(o.plan, o.legacy_price_plan) ? " · preț păstrat" : ""} · {memberCount(o.id)} agenți</span></span>
                    </span>
                    <span className="hidden text-sm md:block">{PLAN_LABELS[normalizePlan(o.plan)]}{keepsLegacyPrice(o.plan, o.legacy_price_plan) ? <span className="block text-xs text-muted-foreground">preț păstrat</span> : null}</span>
                    <span className="hidden text-sm tabular-nums text-muted-foreground md:block">{memberCount(o.id)} agenți</span>
                    <span className="hidden md:block"><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></span>
                    <span className="hidden text-xs text-muted-foreground md:block">Actualizată {formatDate(o.updated_at)}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Link to="/superadmin/stare-agentii" className="mt-4 inline-block text-sm text-muted-foreground hover:underline">Agenții expirate, suspendate sau arhivate →</Link>
      </SuperadminSection>
    </div>
  );
}
