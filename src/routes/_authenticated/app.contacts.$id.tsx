import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { StatusButton } from "@/components/motion";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  CalendarClock,
  Eye,
  FileText,
  Mail,
  Phone,
  Plus,
  StickyNote,
  Target,
  UserRound,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { ContactDeleteDialog } from "@/components/app/ContactDeleteDialog";
import { CONTACT_DELETED_TITLE } from "@/lib/contact-delete";
import { DetailSkeleton } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { UserAvatar } from "@/components/app/UserAvatar";
import { EmptyState } from "@/components/app/EmptyState";
import { DocumentsPanel } from "@/components/app/DocumentsPanel";
import { ActivityDialog } from "@/components/app/ActivityDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WhatsappConversation } from "@/components/app/whatsapp/WhatsappConversation";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  activityKindLabels,
  contactTypeLabels,
  leadStageLabels,
  propertyStatusLabels,
  propertyStatusTone,
  requestKindLabels,
} from "@/lib/labels";
import { requestStatusLabels, requestStatusTone, activityStatusLabels, activityStatusTone } from "@/lib/crm";
import { appHead } from "@/components/app/app-head";
import { ContactConsentFields } from "@/components/app/ContactConsentFields";
import { EMPTY_CONTACT_CONSENT, contactConsentPatch, consentHistory } from "@/lib/contact-consent";
import { ContactIdentitySection } from "@/components/app/contacts/ContactIdentitySection";
import { ClientAiPanel } from "@/components/app/ai/ClientAiPanel";

export const Route = createFileRoute("/_authenticated/app/contacts/$id")({
  head: () => { const title = "Habitoo CRM — detalii contact"; const description = "Datele contactului, proprietăți, cereri, activități și cronologia interacțiunilor."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: ContactDetailPage,
});

type ActivityDefaults = {
  kind: "call" | "viewing" | "meeting" | "task" | "email" | "followup" | "note";
  title?: string;
};

function ContactDetailPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const [note, setNote] = useState("");
  const [ficheTab, setFicheTab] = useState("overview");
  const [activityDialog, setActivityDialog] = useState<ActivityDefaults | null>(null);
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  // CT1: ștergerea definitivă, numai pentru administratorul agenției (serverul refuză pe oricine altcineva).
  const canDelete = Boolean(user?.roles.includes("agency_admin"));
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["contact", id],
    queryFn: async () => {
      const [contact, activities, leads, requests, properties, leadEventsRaw, agents] =
        await Promise.all([
          supabase.from("contacts").select("*").eq("id", id).maybeSingle(),
          supabase
            .from("activities")
            .select("*")
            .eq("contact_id", id)
            .order("starts_at", { ascending: false }),
          supabase.from("leads").select("*").eq("contact_id", id),
          supabase
            .from("requests")
            .select("*")
            .eq("contact_id", id)
            .order("created_at", { ascending: false }),
          supabase.from("properties").select("*").eq("owner_contact_id", id),
          supabase.from("leads").select("id").eq("contact_id", id),
          supabase.from("profiles").select("id,full_name"),
        ]);
      if (contact.error) throw contact.error;
      const leadIds = (leadEventsRaw.data ?? []).map((l) => l.id);
      const leadEvents =
        leadIds.length > 0
          ? await supabase
              .from("lead_events")
              .select("*")
              .in("lead_id", leadIds)
              .order("created_at", { ascending: false })
          : { data: [] as never[] };
      return {
        contact: contact.data,
        activities: activities.data ?? [],
        leads: leads.data ?? [],
        requests: requests.data ?? [],
        properties: properties.data ?? [],
        leadEvents: leadEvents.data ?? [],
        agents: agents.data ?? [],
      };
    },
  });

  const contact = data?.contact;
  // Fișa unui contact care nu mai există: a fost șters din agenție sau adresa este greșită?
  const wasDeleted = useQuery({
    queryKey: ["contact", id, "deleted"],
    enabled: !isLoading && !contact,
    queryFn: async () => {
      const { data: deleted, error } = await supabase.rpc("contact_was_deleted", { _id: id });
      if (error) return false;
      return deleted === true;
    },
  });
  const agentName = (aid: string | null) =>
    data?.agents.find((a) => a.id === aid)?.full_name ?? "Neasignat";

  const addNote = useMutation({
    mutationFn: async () => {
      if (!user?.organization?.id) throw new Error("Agenția nu este configurată.");
      const { error } = await supabase.from("activities").insert({
        organization_id: user.organization.id,
        contact_id: id,
        assigned_to: user.userId,
        created_by: user.userId,
        kind: "note",
        title: note,
        starts_at: new Date().toISOString(),
        done: true,
        status: "done",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      toast.success("Nota a fost salvată în istoric.");
    },
    onError: (e: Error) => toastError(e),
  });

  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [editConsent, setEditConsent] = useState(EMPTY_CONTACT_CONSENT);
  const withdraw = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("contacts").update({ gdpr_consent: false }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success("Retragerea acordului a fost înregistrată.");
    },
    onError: (e: Error) => toastError(e),
  });
  const save = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      const { error } = await supabase
        .from("contacts")
        .update({ ...patch, ...contactConsentPatch(editConsent) } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setEdit(null);
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success("Contact actualizat.");
      queryClient.invalidateQueries({ queryKey: ["contacts-meta"] });
    },
    onError: (e: Error) => toastError(e),
  });

  const [requestForm, setRequestForm] = useState({
    title: "",
    kind: "buy",
    budget_min: "",
    budget_max: "",
  });
  const createRequest = useMutation({
    mutationFn: async () => {
      if (!user?.organization?.id) throw new Error("Agenția nu este configurată.");
      const num = (v: string) => (v.trim() === "" ? null : Number(v));
      const { error } = await supabase.from("requests").insert({
        organization_id: user.organization.id,
        assigned_to: user.userId,
        created_by: user.userId,
        contact_id: id,
        title:
          requestForm.title ||
          `Cerere ${contact?.first_name ?? ""} ${contact?.last_name ?? ""}`.trim(),
        kind: requestForm.kind as never,
        budget_min: num(requestForm.budget_min),
        budget_max: num(requestForm.budget_max),
        status: "new",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setRequestDialogOpen(false);
      setRequestForm({ title: "", kind: "buy", budget_min: "", budget_max: "" });
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      toast.success("Cererea a fost creată.");
    },
    onError: (e: Error) => toastError(e),
  });

  const timeline = useMemo(() => {
    if (!data) return [];
    type Item = { at: string; kind: string; label: string; icon: typeof StickyNote };
    const items: Item[] = [];
    for (const a of data.activities) {
      items.push({
        at: a.starts_at,
        kind: a.kind,
        label: `${activityKindLabels[a.kind] ?? a.kind}: ${a.title}`,
        icon: a.kind === "note" ? StickyNote : a.kind === "viewing" ? Eye : CalendarClock,
      });
    }
    for (const r of data.requests) {
      items.push({
        at: r.created_at,
        kind: "request",
        label: `Cerere creată: ${r.title}`,
        icon: Target,
      });
    }
    for (const e of data.leadEvents as { created_at: string; to_stage: string }[]) {
      items.push({
        at: e.created_at,
        kind: "lead",
        label: `Lead → ${leadStageLabels[e.to_stage] ?? e.to_stage}`,
        icon: UserRound,
      });
    }
    return items.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  }, [data]);

  if (isLoading || (!contact && wasDeleted.isLoading)) return <DetailSkeleton />;
  if (!contact) {
    return (
      <EmptyState
        icon={UserRound}
        title={wasDeleted.data ? CONTACT_DELETED_TITLE : "Contactul nu a fost găsit"}
        action={
          <Button asChild size="sm">
            <Link to="/app/contacts">Înapoi la contacte</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <PageHeader
        backTo="/app/contacts"
        backLabel="Contacte"
        eyebrow="Contact"
        title={`${contact.first_name} ${contact.last_name}`}
        description={contact.company || contactTypeLabels[contact.type]}
        actions={
          <>
          {canDelete ? (
            <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDeleteOpen(true)}>
              Șterge
            </Button>
          ) : null}
          <Button
            size="sm"
            onClick={() => {
              setEditConsent({ source: contact.source ?? '', gdpr_consent: Boolean(contact.gdpr_consent), gdpr_consent_method: contact.gdpr_consent_method ?? '' });
              setEdit({
                first_name: contact.first_name,
                last_name: contact.last_name,
                phone: contact.phone ?? "",
                email: contact.email ?? "",
                company: contact.company ?? "",
                notes: contact.notes ?? "",
              });
            }}
          >
            Editează
          </Button>
          </>
        }
      />
      {canDelete ? (
        <ContactDeleteDialog
          ids={[id]}
          names={{ [id]: `${contact.first_name} ${contact.last_name}`.trim() }}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      ) : null}

      <div className="rounded-[14px] border border-border bg-card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <UserAvatar
            name={`${contact.first_name} ${contact.last_name}`}
            className="size-14 text-base"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="primary">
                {contactTypeLabels[contact.type] ?? contact.type}
              </StatusBadge>
              <StatusBadge tone={contact.status === "active" ? "success" : "neutral"}>
                {contact.status === "active" ? "Activ" : "Inactiv"}
              </StatusBadge>
              {contact.gdpr_consent ? (
                <StatusBadge tone="success">Consimțământ GDPR</StatusBadge>
              ) : <StatusBadge tone="neutral">Fără acord marketing</StatusBadge>}
            </div>
            <div className="mt-3 grid gap-x-6 gap-y-3 text-sm font-semibold sm:grid-cols-2 lg:grid-cols-5 [&_p:first-child]:text-xs [&_p:first-child]:font-normal [&_p:first-child]:text-muted-foreground">
              <div>
                <p className="text-xs text-muted-foreground">Telefon</p>
                <p>{contact.phone ?? "—"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Email</p>
                <p className="truncate">{contact.email ?? "—"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Agent</p>
                <p className="flex items-center gap-1.5">
                  <UserAvatar
                    name={agentName(contact.assigned_to)}
                    className="size-6 text-[10px]"
                  />
                  <span className="truncate">{agentName(contact.assigned_to)}</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Adăugat</p>
                <p>{formatDate(contact.created_at)}</p>
              </div>
              <div><p className="text-xs text-muted-foreground">Sursă</p><p>{contact.source || '—'}</p></div>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {contact.phone ? (
              <>
                <a
                  href={`tel:${contact.phone}`}
                  className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
                >
                  <Phone className="size-4" aria-hidden /> Sună
                </a>
                <WhatsappLink
                  href={`https://wa.me/${contact.phone.replace(/[^\d]/g, "")}`}
                  contactId={id}
                  phone={contact.phone}
                  onOpenInPlace={() => {
                    setFicheTab("whatsapp");
                    document.querySelector('[data-tour="contact-tabs"]')?.scrollIntoView({ block: "nearest" });
                  }}
                  className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
                >
                  <WhatsappIcon className="size-4" aria-hidden /> WhatsApp
                </WhatsappLink>
              </>
            ) : null}
            {contact.email ? (
              <a
                href={`mailto:${contact.email}`}
                className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
              >
                <Mail className="size-4" aria-hidden /> Email
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setActivityDialog({ kind: "meeting", title: "Activitate" })}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
            >
              <CalendarClock className="size-4" aria-hidden /> Activitate
            </button>
            <button
              type="button"
              onClick={() => setActivityDialog({ kind: "task", title: "Sarcină" })}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
            >
              <Plus className="size-4" aria-hidden /> Sarcină
            </button>
            <button
              type="button"
              onClick={() => setActivityDialog({ kind: "viewing", title: "Vizionare" })}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
            >
              <Eye className="size-4" aria-hidden /> Vizionare
            </button>
            <button
              type="button"
              onClick={() => setRequestDialogOpen(true)}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[10px] border border-border px-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-[18px] sm:[&_svg]:size-4"
            >
              <Target className="size-4" aria-hidden /> Cerere
            </button>
        </div>
      </div>

      {edit ? (
        <form
          className="space-y-4 rounded-[14px] border border-border bg-card p-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({
              first_name: edit.first_name,
              last_name: edit.last_name,
              phone: edit.phone || null,
              email: edit.email || null,
              company: edit.company || null,
              notes: edit.notes || null,
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ["first_name", "Prenume"],
              ["last_name", "Nume"],
              ["phone", "Telefon"],
              ["email", "Email"],
              ["company", "Companie"],
            ].map(([key, label]) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={key}>{label}</Label>
                <Input
                  id={key}
                  value={edit[key] ?? ""}
                  onChange={(e) => setEdit((d) => ({ ...(d ?? {}), [key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">Note</Label>
            <Textarea
              id="notes"
              rows={3}
              value={edit.notes ?? ""}
              onChange={(e) => setEdit((d) => ({ ...(d ?? {}), notes: e.target.value }))}
            />
          </div>
          <ContactConsentFields value={editConsent} onChange={patch => setEditConsent(f => ({ ...f, ...patch }))} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setEdit(null)}>
              Anulează
            </Button>
            <StatusButton type="submit" className="w-full sm:w-auto" disabled={save.isPending} pending={save.isPending} failed={save.isError}>
              Salvează
            </StatusButton>
          </div>
        </form>
      ) : null}

      <section aria-label="Istoricul acordului" className="space-y-3 rounded-[14px] border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Consimțământ GDPR</h2>{contact.gdpr_consent && <Button variant="outline" size="sm" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>Acordul a fost retras</Button>}</div>
        <p className="text-sm">{contact.gdpr_consent ? 'Acord marketing înregistrat' : 'Fără acord marketing'}{contact.gdpr_consent_at && <> · {formatDateTime(contact.gdpr_consent_at)} · {contact.gdpr_consent_method || 'Mod neînregistrat'} · {agentName(contact.gdpr_consent_by)}</>}</p>
        {contact.gdpr_withdrawn_at && <p className="text-sm">Retras la {formatDateTime(contact.gdpr_withdrawn_at)}</p>}
        {!contact.gdpr_consent && <p className="text-xs text-muted-foreground">Trimiterea unei oferte cerute de client rămâne posibilă.</p>}
        <ul className="divide-y divide-border text-[13px] [&>li]:py-1.5">{consentHistory(contact.gdpr_consent_history).map((event, i) => <li key={`${event.at}-${i}`}>{event.action === 'granted' ? 'Acord înregistrat' : 'Acord retras'} · {formatDateTime(event.at)} · {event.method || 'Mod neînregistrat'} · {agentName(event.agent_id)}</li>)}</ul>
      </section>
      <ContactIdentitySection contactId={contact.id} firstName={contact.first_name ?? ""} lastName={contact.last_name ?? ""} />
      <ClientAiPanel key={id} entity={{ kind: "contact", id }} />
      <Tabs value={ficheTab} onValueChange={setFicheTab}>
        <div className="sticky top-14 z-20 -mx-1 bg-background px-1 sm:top-16">
        <TabsList data-tour="contact-tabs" className="w-full">
          <TabsTrigger value="overview">Rezumat</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-properties" value="properties">Proprietăți ({data?.properties.length ?? 0})</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-requests" value="requests">Cereri ({data?.requests.length ?? 0})</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-leads" value="leads">Lead-uri ({data?.leads.length ?? 0})</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-activities" value="activities">Activități</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-viewings" value="viewings">Vizionări</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-documents" value="documents">Documente</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-notes" value="notes">Note</TabsTrigger>
          <TabsTrigger data-tour="contact-tab-timeline" value="timeline">Timeline</TabsTrigger>
        </TabsList>
        </div>

        <TabsContent value="overview" className="rounded-[14px] border border-border bg-card p-5">
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {([
              ["Sursă", contact.source ?? "—"],
              ["Companie", contact.company ?? "—"],
              ["Etichete", (contact.tags ?? []).join(", ") || "—"],
              ["Note", contact.notes ?? "—"],
            ] as const).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}:</dt>
                <dd className="mt-0.5 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </TabsContent>

        <TabsContent value="properties">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.properties.length ?? 0) === 0 ? (
              <EmptyState title="Nicio proprietate deținută" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.properties.map((p) => (
                  <li key={p.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <Link
                      to="/app/properties/$id"
                      params={{ id: p.id }}
                      className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1 hover:text-primary"
                    >
                      {p.title}
                    </Link>
                    <StatusBadge tone={propertyStatusTone[p.status]}>
                      {propertyStatusLabels[p.status]}
                    </StatusBadge>
                    <span className="ml-auto text-right sm:w-28">{formatMoney(p.price, p.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="requests">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.requests.length ?? 0) === 0 ? (
              <EmptyState title="Nicio cerere înregistrată" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.requests.map((r) => (
                  <li key={r.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <Link
                      to="/app/requests/$id"
                      params={{ id: r.id }}
                      className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1 hover:text-primary"
                    >
                      {r.title}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {requestKindLabels[r.kind]}
                    </span>
                    <StatusBadge tone={requestStatusTone[r.status] ?? "neutral"}>
                      {requestStatusLabels[r.status] ?? r.status}
                    </StatusBadge>
                    <span className="text-xs text-muted-foreground">
                      {formatMoney(r.budget_min, r.currency)} –{" "}
                      {formatMoney(r.budget_max, r.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="leads">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.leads.length ?? 0) === 0 ? (
              <EmptyState title="Niciun lead asociat" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.leads.map((l) => (
                  <li key={l.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <span className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1">{l.name}</span>
                    <StatusBadge tone="info">{leadStageLabels[l.stage]}</StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="activities">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.activities.length ?? 0) === 0 ? (
              <EmptyState title="Nicio activitate" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.activities.map((a) => (
                  <li key={a.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <StatusBadge tone={activityStatusTone[a.status] ?? "neutral"}>
                      {activityKindLabels[a.kind]}
                    </StatusBadge>
                    <span className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1 sm:order-none order-first">{a.title}</span>
                    <span className="text-[13px] text-muted-foreground">
                      {formatDateTime(a.starts_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="viewings">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.activities.filter((a) => a.kind === "viewing").length ?? 0) === 0 ? (
              <EmptyState title="Nicio vizionare" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.activities
                  .filter((a) => a.kind === "viewing")
                  .map((a) => (
                    <li key={a.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                      <StatusBadge tone={activityStatusTone[a.status] ?? "neutral"}>
                        {activityStatusLabels[a.status] ?? "–"}
                      </StatusBadge>
                      <span className="min-w-0 basis-full truncate font-semibold sm:basis-auto sm:flex-1 sm:order-none order-first">{a.title}</span>
                      <span className="text-[13px] text-muted-foreground">
                        {formatDateTime(a.starts_at)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="documents">
          {user?.organization?.id ? (
            <DocumentsPanel entityType="contact" entityId={id} orgId={user.organization.id} />
          ) : null}
        </TabsContent>

        <TabsContent value="notes" className="space-y-4">
          <div className="space-y-3 rounded-[14px] border border-border bg-card p-5">
            <Label htmlFor="note">Adaugă notă</Label>
            <Textarea
              id="note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: discuție telefonică, caută 3 camere în Cluj…"
            />
            <div className="flex justify-end">
              <StatusButton
                size="sm"
                disabled={!note.trim() || addNote.isPending}
                onClick={() => addNote.mutate()}
               pending={addNote.isPending} failed={addNote.isError}>
                Salvează nota
              </StatusButton>
            </div>
          </div>
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {(data?.activities.filter((a) => a.kind === "note").length ?? 0) === 0 ? (
              <EmptyState icon={FileText} title="Nicio notă" />
            ) : (
              <ul className="divide-y divide-border">
                {data?.activities
                  .filter((a) => a.kind === "note")
                  .map((a) => (
                    <li key={a.id} className="min-h-[52px] px-4 py-2.5 text-sm sm:px-5">
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-[13px] text-muted-foreground">{formatDateTime(a.starts_at)}</p>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </TabsContent>

        <TabsContent value="whatsapp">
          <WhatsappConversation target={{ contactId: id }} />
        </TabsContent>

        <TabsContent value="timeline">
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {timeline.length === 0 ? (
              <EmptyState title="Niciun eveniment" />
            ) : (
              <ul className="divide-y divide-border">
                {timeline.map((t, i) => (
                  <li key={i} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap sm:px-5">
                    <t.icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 font-semibold">{t.label}</span>
                    <span className="basis-full pl-7 text-[13px] text-muted-foreground sm:basis-auto sm:pl-0">{formatDateTime(t.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {user?.organization?.id && activityDialog ? (
        <ActivityDialog
          open={Boolean(activityDialog)}
          onOpenChange={(open) => !open && setActivityDialog(null)}
          orgId={user.organization.id}
          userId={user.userId}
          defaults={{ contactId: id, kind: activityDialog.kind, title: activityDialog.title }}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ["contact", id] })}
        />
      ) : null}

      <Dialog open={requestDialogOpen} onOpenChange={setRequestDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Cerere nouă pentru {contact.first_name} {contact.last_name}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createRequest.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="req_title">Titlu</Label>
              <Input
                id="req_title"
                value={requestForm.title}
                onChange={(e) => setRequestForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex: caută 2 camere Centru"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Tip</Label>
                <Select
                  value={requestForm.kind}
                  onValueChange={(v) => setRequestForm((f) => ({ ...f, kind: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(requestKindLabels).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div />
              <div className="space-y-2">
                <Label htmlFor="budget_min">Buget minim</Label>
                <Input
                  id="budget_min"
                  type="number"
                  value={requestForm.budget_min}
                  onChange={(e) => setRequestForm((f) => ({ ...f, budget_min: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="budget_max">Buget maxim</Label>
                <Input
                  id="budget_max"
                  type="number"
                  value={requestForm.budget_max}
                  onChange={(e) => setRequestForm((f) => ({ ...f, budget_max: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRequestDialogOpen(false)}>
                Renunță
              </Button>
              <StatusButton type="submit" disabled={createRequest.isPending} pending={createRequest.isPending} failed={createRequest.isError}>
                Salvează
              </StatusButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
