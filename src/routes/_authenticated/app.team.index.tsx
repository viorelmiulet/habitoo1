import { StatValue } from "@/components/motion";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Mail, Phone, Search, UserPlus, Users, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { ListSkeleton } from "@/components/app/LoadingState";
import { EmptyState } from "@/components/app/EmptyState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCurrentUser } from "@/hooks/use-session";
import { UserAvatar } from "@/components/app/UserAvatar";
import { roleLabels } from "@/lib/labels";
import { getTeamOverview, inviteAgent, type TeamMember } from "@/lib/agency-team.functions";
import { useFilterList } from "@/hooks/use-list-state";
import { validateListSearch } from "@/lib/list-state";
import { appHead } from "@/components/app/app-head";
import { mobilePhoneSchema, normalizeRoMobile } from "@/lib/user-profile";
import { TeamMemberActions, teamQueryKey } from "@/components/app/team/TeamMemberActions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/app/team/")({
  head: () => { const title = "Habitoo CRM — agenți"; const description = "Echipa agenției, agenți activi, invitații și date de contact."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  validateSearch: (search: Record<string, unknown>) => validateListSearch(teamListDefaults, search),
  component: TeamPage,
});

type Filter = "all" | "active" | "inactive" | "invited" | "nophone";

const FILTERS: { key: Filter; label: string; match: (m: TeamMember) => boolean }[] = [
  { key: "all", label: "Toți", match: () => true },
  { key: "active", label: "Activi", match: (m) => m.is_active },
  { key: "inactive", label: "Inactivi", match: (m) => !m.is_active },
  { key: "invited", label: "Invitații", match: (m) => m.invited },
  { key: "nophone", label: "Fără telefon", match: (m) => normalizeRoMobile(m.phone) === null },
];

const teamListDefaults = { query: "", filter: "all" as Filter };

function TeamPage() {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getTeamOverview);
  const invite = useServerFn(inviteAgent);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: "", full_name: "", phone: "" });
  const navigate = useNavigate({ from: Route.fullPath });
  const persisted = useFilterList("team", user?.userId, teamListDefaults, Route.useSearch(),
    (next) => { void navigate({ search: next, replace: true, resetScroll: false }); });
  const query = persisted.state.query;
  const setQuery = (value: string) => persisted.set("query", value);
  const filter = persisted.state.filter;
  const setFilter = (value: Filter) => persisted.set("filter", value);
  const isAdmin = user?.isAdmin ?? false;

  const { data, isLoading, error } = useQuery({
    queryKey: teamQueryKey,
    queryFn: () => fetchOverview(),
    enabled: isAdmin,
  });

  const inviteMutation = useMutation({
    mutationFn: () => {
      const phone = mobilePhoneSchema.safeParse(form.phone);
      if (!phone.success) throw new Error(phone.error.issues[0]?.message ?? "Telefon invalid.");
      return invite({ data: { email: form.email, full_name: form.full_name, phone: form.phone } });
    },
    onSuccess: (overview) => {
      queryClient.setQueryData(teamQueryKey, overview);
      setOpen(false);
      setForm({ email: "", full_name: "", phone: "" });
      toast.success("Invitația a fost trimisă prin email.");
    },
    onError: (e: Error) => toastError(e),
  });

  const members = data?.members ?? [];
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ro");
    const f = FILTERS.find((x) => x.key === filter) ?? FILTERS[0];
    if (!f) return members;
    return members.filter(
      (m) =>
        f.match(m) &&
        (!q || [m.full_name, m.email, m.phone].some((v) => v?.toLocaleLowerCase("ro").includes(q))),
    );
  }, [members, query, filter]);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Agenți" description="Echipa agenției tale." />
        <div className="panel p-6 text-sm text-muted-foreground">
          Doar administratorul agenției poate gestiona agenții.
        </div>
      </>
    );
  }

  const limitReached = data ? !data.canInvite : false;
  const seatPct =
    data && data.seatLimit ? Math.min(100, Math.round((data.seatsUsed / data.seatLimit) * 100)) : 0;

  return (
    <>
      <PageHeader
        title="Agenți"
        description="Echipa agenției tale: cine e activ, cine are invitația în așteptare și cine are nevoie de date."
        actions={
          <Button data-tour="team-invite-open" onClick={() => setOpen(true)} disabled={!data || limitReached}>
            <UserPlus className="size-4" />
            Adaugă agent
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div data-tour="team-seats" className="rounded-[14px] border border-border bg-card p-4 sm:col-span-2 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{data ? `Plan ${data.planLabel}` : "Plan"}</p>
              <p className="mt-1 text-lg font-semibold">
                {data
                  ? data.seatLimit === null
                    ? `${data.seatsUsed} agenți activi`
                    : `${data.seatsUsed} din ${data.seatLimit} locuri`
                  : "—"}
              </p>
            </div>
            {data ? (
              <StatusBadge tone={limitReached ? "warning" : "success"}>
                {limitReached
                  ? "Limită atinsă"
                  : data.seatLimit === null
                    ? "Locuri nelimitate"
                    : `${data.seatLimit - data.seatsUsed} locuri libere`}
              </StatusBadge>
            ) : null}
          </div>
          {data?.seatLimit ? (
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn("h-full rounded-full", limitReached ? "bg-warning" : "bg-primary")}
                style={{ width: `${seatPct}%` }}
              />
            </div>
          ) : null}
        </div>
        <Stat label="Invitații în așteptare" value={data ? members.filter((m) => m.invited).length : null} />
        <Stat
          label="Fără telefon valid"
          value={data ? members.filter((m) => normalizeRoMobile(m.phone) === null).length : null}
          warn
        />
      </div>

      {limitReached && data?.upgradeHint ? (
        <div className="rounded-[12px] border border-gold/40 bg-gold-tint p-4 text-sm">{data.upgradeHint}</div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" data-tour="team-filters" role="group" aria-label="Filtrează agenții">
          <Button variant="link" className="h-11 px-1 text-sm font-semibold text-gold-dark sm:h-9" onClick={persisted.reset}><X className="size-4" /> Șterge filtre</Button>
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              size="sm"
              variant={filter === f.key ? "default" : "outline"}
              className="h-10 rounded-full sm:h-9"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              {data ? <span className="ml-1 opacity-70">{members.filter(f.match).length}</span> : null}
            </Button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Caută nume, email, telefon…"
            className="pl-9"
            data-tour="team-search" aria-label="Caută agenți"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="panel overflow-hidden">
          <ListSkeleton rows={5} />
        </div>
      ) : error ? (
        <div className="panel p-6 text-sm text-destructive">{(error as Error).message}</div>
      ) : members.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Users} title="Niciun membru în agenție" />
        </div>
      ) : visible.length === 0 ? (
        <div className="panel p-6 text-center text-sm text-muted-foreground">
          Niciun agent nu corespunde filtrului.
        </div>
      ) : (
        <ul data-tour="team-members" className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-card">
          {visible.map((m) => (
            <li key={m.id} className={cn("flex min-h-[52px] min-w-0 flex-col gap-2 px-4 py-3 sm:px-5", !m.is_active && "opacity-70")}>
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar name={m.full_name} path={m.avatar_url} className="size-10 shrink-0 text-sm" />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/app/team/$id"
                    params={{ id: m.id }}
                    className="block truncate text-[15px] font-bold hover:text-gold-dark"
                  >
                    {m.full_name}
                  </Link>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {m.job_title || m.roles.map((r) => roleLabels[r] ?? r).join(" · ")}
                  </p>
                </div>
                <TeamMemberActions member={m} members={members} currentUserId={user?.userId} />
              </div>
              <div className="flex min-w-0 flex-col gap-x-4 gap-y-1 text-[13px] sm:flex-row sm:pl-[52px]">
                <p className="flex min-w-0 items-center gap-2 text-muted-foreground">
                  <Mail className="size-3.5 shrink-0" />
                  <span className="truncate">{m.email ?? "—"}</span>
                </p>
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="size-3.5 shrink-0" />
                  {m.phone || "—"}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 sm:pl-[52px]">
                {m.roles.map((r) => (
                  <StatusBadge key={r} tone="primary">
                    {roleLabels[r] ?? r}
                  </StatusBadge>
                ))}
                <StatusBadge tone={m.is_active ? "success" : "neutral"} dot>
                  {m.is_active ? "Activ" : "Inactiv"}
                </StatusBadge>
                {m.invited ? <StatusBadge tone="warning">Invitație trimisă</StatusBadge> : null}
                {normalizeRoMobile(m.phone) === null ? (
                  <StatusBadge tone="warning">Fără telefon — nu poate publica</StatusBadge>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adaugă agent</DialogTitle>
            <DialogDescription>
              Agentul primește un email de invitație pentru a-și seta parola și intră direct în
              agenția ta.
            </DialogDescription>
          </DialogHeader>
          <form data-tour="team-invite-form"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="agent_name">Nume complet</Label>
              <Input
                id="agent_name"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent_email">Email</Label>
              <Input
                id="agent_email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent_phone">Telefon mobil</Label>
              <Input
                id="agent_phone"
                type="tel"
                inputMode="tel"
                placeholder="0722 123 456"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                required
              />
            </div>
            <DialogFooter>
              <Button data-tour="team-invite-cancel" type="button" variant="outline" onClick={() => setOpen(false)}>
                Anulează
              </Button>
              <Button type="submit" disabled={inviteMutation.isPending}>
                Trimite invitația
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Stat({ label, value, warn }: { label: string; value: number | null; warn?: boolean }) {
  return (
    <div className="lift rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", warn && value ? "text-warning-foreground" : "")}>
        <StatValue value={value ?? "—"} />
      </p>
    </div>
  );
}
