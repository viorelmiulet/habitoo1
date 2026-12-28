import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { StatusButton, SuccessCheck, useFlipBoard, useMovedInto, useSuccessMarks } from "@/components/motion";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { getPortalDefinition } from "@/lib/portals/registry";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
  Phone,
  MessageCircle,
  Plus,
  History,
  Mail,
  Clock,
  ArrowRight,
  Home,
  CalendarClock,
  StickyNote,
  Users,
  Trash2,
  Pencil,
  AlertCircle,
} from "lucide-react";
import { LEAD_LIST_DEFAULTS as leadListDefaults, leadAgentChoices, leadForDetail, leadHandoffDoneText, leadHandoffTarget, leadMatchesFilters, leadViewScope, parseLeadSort, pipelineLayout, resolveMobileStage, stageChangeAction } from "@/lib/lead-pipeline";
import { useAgencyLeadsView } from "@/hooks/use-agency-leads-view";
import { AgencyLeadsSwitch } from "@/components/app/AgencyLeadsSwitch";
import { LeadStageTable, portalKeyOf } from "@/components/app/LeadStageTable";
import { DeleteLeadDialog, canDeleteLead } from "@/components/app/DeleteLeadDialog";
import { LeadHandoffDialog } from "@/components/app/LeadHandoffDialog";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { CardGridSkeleton } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";
import { ActivityDialog } from "@/components/app/ActivityDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LeadAiAssist, LeadAiBadges, useLeadAiBadges } from "@/components/app/ai/LeadAiAssist";
import { ClientAiPanel } from "@/components/app/ai/ClientAiPanel";
import { Slider } from "@/components/ui/slider";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WhatsappConversation } from "@/components/app/whatsapp/WhatsappConversation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { formatDateTime, formatMoney, relativeDays } from "@/lib/format";
import { leadStageLabels, leadStages } from "@/lib/labels";
import { leadLostReasons, logAudit } from "@/lib/crm";
import type { Tables } from "@/integrations/supabase/types";
import { PortalLogo } from "@/components/app/PortalLogo";
import { HouseraReplyBox, HouseraRetryButton } from "@/components/app/HouseraReplyBox";
import { HomezzReplyBox, HomezzRetryButton } from "@/components/app/HomezzReplyBox";
import { VrexaReplyBox, VrexaRetryButton } from "@/components/app/VrexaReplyBox";
import { vrexaReplyRetryable, VREXA_UNCONFIRMED } from "@/lib/portals/vrexa/replies";
import { STORIA_REPLY_NOTE } from "@/lib/portals/storia/reply-note";
import { UserAvatar } from "@/components/app/UserAvatar";
import { PropertyThumb, usePropertyCovers } from "@/components/app/PropertyThumb";
import { cn } from "@/lib/utils";
import { LeadMatchesPanel, useLeadMatches } from "@/components/app/LeadMatches";
import { useFilterList } from "@/hooks/use-list-state";
import { validateListSearch } from "@/lib/list-state";
import { appHead } from "@/components/app/app-head";
import { leadFormForProperty, leadMatchesPropertyFilter } from "@/lib/lead-property-filter";
import { readCreatePrefill, type WhatsappCreatePrefill } from "@/lib/whatsapp/inbox";

export const Route = createFileRoute("/_authenticated/app/leads")({
  head: () => { const title = "Habitoo CRM — lead-uri"; const description = "Pipeline de lead-uri al agenției, cu filtre pe agent, sursă, campanie și etapă."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  validateSearch: (search: Record<string, unknown>): ReturnType<typeof validateListSearch<typeof leadListDefaults>> & { proprietate?: string; lead?: string; deschise?: boolean } & WhatsappCreatePrefill => {
    const result: ReturnType<typeof validateListSearch<typeof leadListDefaults>> & { proprietate?: string; lead?: string; deschise?: boolean } = validateListSearch(leadListDefaults, search);
    if (typeof search.lead === "string" && search.lead) result.lead = search.lead;
    if (typeof search.proprietate === "string" && search.proprietate) result.proprietate = search.proprietate;
    if (search.deschise === true || search.deschise === "1" || search.deschise === 1) result.deschise = true;
    return { ...result, ...readCreatePrefill(search) };
  },
  component: LeadsPage,
});

type Lead = Tables<"leads">;
type LeadStage = Lead["stage"];

const pipelineStages = leadStages.filter((s) => s !== "lost") as LeadStage[];
const allColumns = [...pipelineStages, "lost" as LeadStage];

const stageTone: Record<string, "neutral" | "success" | "warning" | "info" | "danger" | "primary"> =
  {
    new: "info",
    contacted: "primary",
    qualified: "primary",
    viewing: "warning",
    offer: "warning",
    negotiation: "warning",
    transaction: "success",
    won: "success",
    lost: "danger",
  };

const STALE_MS = 7 * 24 * 60 * 60 * 1000;

/** Lead fără nicio atingere de peste o săptămână. */
function isStale(lead: Lead) {
  const last = lead.last_interaction_at ?? lead.created_at;
  if (!last) return false;
  return Date.now() - new Date(last).getTime() > STALE_MS;
}

const LEAD_EVENT_ICONS: Record<string, typeof Phone> = {
  call: Phone,
  email: Mail,
  meeting: Users,
  viewing: Home,
  note: StickyNote,
};

function emptyForm() {
  return {
    id: "",
    name: "",
    phone: "",
    email: "",
    source: "site",
    campaign: "",
    stage: "new" as LeadStage,
    score: "50",
    value: "",
    property_id: "",
    request_id: "",
    assigned_to: "",
    next_followup_at: "",
    notes: "",
  };
}

function LeadsPage() {
  const urlSearch = Route.useSearch();
  const { new: openNew, proprietate: propertyFilter } = urlSearch;
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: user } = useCurrentUser();
  const persisted = useFilterList("leads", user?.userId, leadListDefaults, urlSearch,
    (next) => { void navigate({ search: { ...next, proprietate: propertyFilter, lead: urlSearch.lead, deschise: urlSearch.deschise }, replace: true, resetScroll: false }); });
  const stageParam = (leadStages as readonly string[]).includes(persisted.state.stage) ? persisted.state.stage : "";
  // Etapa primită din dashboard restrânge board-ul la o singură coloană.
  // „Lead-uri deschise” de pe Acasă ascunde coloanele Câștigat și Pierdut.
  const columns = stageParam ? [stageParam as LeadStage] : urlSearch.deschise ? allColumns.filter((s) => s !== "won" && s !== "lost") : allColumns;

  const orgId = user?.organization?.id;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(Boolean(openNew));
  const [editing, setEditing] = useState<Lead | null>(null);
  // LV1: implicit fiecare vede doar lead-urile lui; adminul pornește la cerere vizualizarea agenției.
  const leadsView = useAgencyLeadsView();
  const leadScope = leadViewScope(leadsView, persisted.state.agent);
  const search = persisted.state.q;
  const setSearch = (value: string) => persisted.set("q", value);
  const agentFilter = persisted.state.agent;
  const setAgentFilter = (value: string) => persisted.set("agent", value);
  const sourceFilter = persisted.state.source;
  const setSourceFilter = (value: string) => persisted.set("source", value);
  const campaignFilter = persisted.state.campaign;
  const setCampaignFilter = (value: string) => persisted.set("campaign", value);
  const leadSort = parseLeadSort(persisted.state.sort);
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);
  const [lostDialog, setLostDialog] = useState<{ lead: Lead } | null>(null);
  const [lostReason, setLostReason] = useState(leadLostReasons[0]);
  const [lostReasonFree, setLostReasonFree] = useState("");
  const [activityOpen, setActivityOpen] = useState(false);
  const [deleteLeadId, setDeleteLeadId] = useState<string | null>(null);
  // Etapa aleasă pe telefon: doar în memorie, nu în URL.
  const [mobileStage, setMobileStage] = useState<LeadStage | null>(null);
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsPhone(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ["leads", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("*")
        .eq("organization_id", orgId as string)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Lead[];
    },
  });

  const leadParam = urlSearch.lead;
  useEffect(() => {
    // Linkul direct deschide lead-ul și când e al altui agent, fără să pornească vizualizarea agenției.
    const found = leadForDetail(leads, leadParam);
    if (found) setDetailLead(found);
  }, [leadParam, leads]);
  const leadMatches = useLeadMatches(detailLead, orgId);

  const { data: agents = [] } = useQuery({
    queryKey: ["profiles", "org", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,is_active")
        .eq("organization_id", orgId as string)
        .order("full_name");
      if (error) throw error;
      return data;
    },
  });

  const propertyIds = useMemo(
    () => Array.from(new Set([...leads.map((l) => l.property_id), propertyFilter].filter(Boolean))) as string[],
    [leads, propertyFilter],
  );
  const { data: properties = [] } = useQuery({
    queryKey: ["properties", "for-leads", propertyIds],
    enabled: propertyIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("id,title,reference")
        .in("id", propertyIds);
      if (error) throw error;
      return data;
    },
  });
  const propertyById = useMemo(() => new Map(properties.map((p) => [p.id, p.title])), [properties]);
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a.full_name])), [agents]);
  const coverFor = usePropertyCovers(propertyIds);

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts", "for-leads", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contacts")
        .select("id,first_name,last_name,phone,email")
        .eq("organization_id", orgId as string)
        .order("first_name");
      if (error) throw error;
      return data;
    },
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["requests", "for-leads", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("requests")
        .select("id,title")
        .eq("organization_id", orgId as string)
        .order("title");
      if (error) throw error;
      return data;
    },
  });

  const leadAiBadges = useLeadAiBadges(useMemo(() => leads.map((l) => l.id), [leads])).data;
  const [aiDraft, setAiDraft] = useState<{ text: string; nonce: number } | null>(null);
  const [detailTab, setDetailTab] = useState("history");
  useEffect(() => { setAiDraft(null); setDetailTab("history"); }, [detailLead?.id]);

  const { data: detailData } = useQuery({
    queryKey: ["lead-detail", detailLead?.id],
    enabled: Boolean(detailLead?.id),
    queryFn: async () => {
      const [events, activities, messages] = await Promise.all([
        supabase
          .from("lead_events")
          .select("*")
          .eq("lead_id", detailLead!.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("activities")
          .select("*")
          .eq("lead_id", detailLead!.id)
          .order("starts_at", { ascending: false }),
        // Mesajele primite din portaluri; cele expirate nu mai sunt afișate.
        supabase
          .from("portal_messages")
          .select("*")
          .eq("lead_id", detailLead!.id)
          .gt("expires_at", new Date().toISOString())
          .order("sent_at", { ascending: true }),
      ]);
      return {
        events: events.data ?? [],
        activities: activities.data ?? [],
        messages: messages.data ?? [],
      };
    },
  });

  /** Prezentare: îmbină evenimentele de etapă și activitățile într-un singur fir. */
  const timelineItems = useMemo(() => {
    type Item = { id: string; at: string; label: string; note?: string | null; icon: typeof Phone };
    const items: Item[] = [];
    for (const ev of detailData?.events ?? []) {
      items.push({
        id: `ev-${ev.id}`,
        at: ev.created_at,
        // Fără săgeată când etapa nu s-a schimbat (de exemplu la predarea lead-ului).
        label: `${ev.from_stage && ev.from_stage !== ev.to_stage ? `${leadStageLabels[ev.from_stage]} → ` : ""}${leadStageLabels[ev.to_stage]}`,
        note: ev.note,
        icon: ArrowRight,
      });
    }
    for (const a of detailData?.activities ?? []) {
      items.push({
        id: `ac-${a.id}`,
        at: a.starts_at,
        label: a.title,
        note: a.description,
        icon: LEAD_EVENT_ICONS[a.kind] ?? CalendarClock,
      });
    }
    return items.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  }, [detailData]);

  // Precompletare din pagina WhatsApp („Creează lead”): doar la deschiderea formularului nou.
  const [form, setForm] = useState(() => (openNew ? { ...emptyForm(), name: urlSearch.nume ?? "", phone: urlSearch.telefon ?? "" } : emptyForm()));

  const openCreate = () => {
    setEditing(null);
    setForm(leadFormForProperty(emptyForm(), propertyFilter));
    setOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setEditing(lead);
    setForm({
      id: lead.id,
      name: lead.name,
      phone: lead.phone ?? "",
      email: lead.email ?? "",
      source: lead.source ?? "site",
      campaign: lead.campaign ?? "",
      stage: lead.stage,
      score: String(lead.score ?? 50),
      value: lead.value ? String(lead.value) : "",
      property_id: lead.property_id ?? "",
      request_id: lead.request_id ?? "",
      assigned_to: lead.assigned_to ?? "",
      next_followup_at: lead.next_followup_at ? lead.next_followup_at.slice(0, 16) : "",
      notes: lead.notes ?? "",
    });
    setOpen(true);
  };

  // Doar prezentare: bifa de succes lângă „Adaugă lead”, după un lead nou creat.
  const leadCreated = useSuccessMarks();
  // LH1: agentul care alege un coleg își predă lead-ul prin `handoff_lead`, după confirmare.
  const agentChoices = leadAgentChoices(agents, { isAdmin: leadsView.canToggle, userId: user?.userId, assignedTo: form.assigned_to });
  const handoffTarget = leadHandoffTarget({ editing: Boolean(editing), isAdmin: leadsView.canToggle, userId: user?.userId, assignedTo: form.assigned_to });
  const [handoffConfirm, setHandoffConfirm] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (handoffTo: string | null) => {
      if (!orgId) throw new Error("Agenția nu este configurată.");
      if (!form.name.trim()) throw new Error("Numele este obligatoriu.");
      const payload = {
        organization_id: orgId,
        // La predare, celelalte câmpuri se salvează cu agentul neschimbat; mutarea o face `handoff_lead`.
        assigned_to: handoffTo && editing ? editing.assigned_to : form.assigned_to || user?.userId || null,
        name: form.name.trim(),
        phone: form.phone || null,
        email: form.email || null,
        source: form.source || null,
        campaign: form.campaign || null,
        stage: form.stage as never,
        score: Number(form.score) || 0,
        value: form.value ? Number(form.value) : null,
        property_id: form.property_id || null,
        request_id: form.request_id || null,
        next_followup_at: form.next_followup_at
          ? new Date(form.next_followup_at).toISOString()
          : null,
        notes: form.notes || null,
      };
      if (editing) {
        const { error } = await supabase
          .from("leads")
          .update(payload as never)
          .eq("id", editing.id);
        if (error) throw error;
        await logAudit({
          organizationId: orgId,
          actorId: user?.userId,
          action: "lead.update",
          entity: "lead",
          entityId: editing.id,
          newValues: payload,
        });
        if (handoffTo) {
          const { error: handoffError } = await supabase.rpc("handoff_lead", { p_lead_id: editing.id, p_to_user: handoffTo });
          // Mesajul funcției este deja în română și se afișează ca atare.
          if (handoffError) throw new Error(handoffError.message);
          return handoffTo;
        }
      } else {
        const { error } = await supabase.from("leads").insert({
          ...payload,
          created_by: user?.userId,
          last_interaction_at: new Date().toISOString(),
        } as never);
        if (error) throw error;
        await logAudit({
          organizationId: orgId,
          actorId: user?.userId,
          action: "lead.create",
          entity: "lead",
          newValues: payload,
        });
      }
      return null;
    },
    onSuccess: (handedTo) => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      setOpen(false);
      if (handedTo) {
        // Lead-ul nu mai e vizibil agentului: se închide și panoul de detalii.
        setDetailLead(null);
        if (leadParam) void navigate({ search: (prev) => ({ ...prev, lead: undefined }), replace: true });
        toast.success(leadHandoffDoneText(agentById.get(handedTo) || "coleg"));
        return;
      }
      if (!editing) leadCreated.mark();
      toast.success(editing ? "Lead actualizat." : "Lead-ul a fost adăugat.");
    },
    onError: (e: Error) => toastError(e),
  });

  const moveStage = useMutation({
    mutationFn: async ({
      lead,
      stage,
      lostReasonValue,
    }: {
      lead: Lead;
      stage: LeadStage;
      lostReasonValue?: string;
    }) => {
      if (!orgId) throw new Error("Agenția nu este configurată.");
      const payload: Record<string, unknown> = {
        stage: stage as never,
        last_interaction_at: new Date().toISOString(),
      };
      if (stage === "lost") payload.lost_reason = lostReasonValue ?? null;
      const { error } = await supabase
        .from("leads")
        .update(payload as never)
        .eq("id", lead.id);
      if (error) throw error;
      const { error: eventError } = await supabase.from("lead_events").insert({
        organization_id: orgId,
        lead_id: lead.id,
        from_stage: lead.stage,
        to_stage: stage as never,
        actor_id: user?.userId ?? null,
        note: lostReasonValue ?? null,
      } as never);
      if (eventError) throw eventError;

      await logAudit({
        organizationId: orgId,
        actorId: user?.userId,
        action: "lead.stage_change",
        entity: "lead",
        entityId: lead.id,
        oldValues: { stage: lead.stage },
        newValues: { stage },
      });
    },
    onMutate: async ({ lead, stage }) => {
      await queryClient.cancelQueries({ queryKey: ["leads", orgId] });
      const prev = queryClient.getQueryData<Lead[]>(["leads", orgId]);
      queryClient.setQueryData<Lead[]>(["leads", orgId], (old) =>
        (old ?? []).map((l) => (l.id === lead.id ? { ...l, stage } : l)),
      );
      return { prev };
    },
    onError: (e: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["leads", orgId], ctx.prev);
      toastError(e);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["lead_events"] });
    },
  });

  /** Mutare comună pentru tragere și selectorul „Etapă” din panou. */
  const requestStageChange = (lead: Lead, stage: LeadStage) => {
    const action = stageChangeAction(lead.stage, stage);
    if (action === "none") return;
    if (action === "ask-lost-reason") {
      setLostDialog({ lead });
      setLostReason(leadLostReasons[0]);
      setLostReasonFree("");
      return;
    }
    moveStage.mutate({ lead, stage });
    setDetailLead((d) => (d && d.id === lead.id ? { ...d, stage } : d));
  };

  const handleDrop = (stage: LeadStage) => {
    if (!dragId) return;
    const lead = leads.find((l) => l.id === dragId);
    setDragId(null);
    if (!lead) return;
    requestStageChange(lead, stage);
  };

  const confirmLost = () => {
    if (!lostDialog) return;
    const reason = lostReason === "Altul" ? lostReasonFree || "Altul" : lostReason;
    moveStage.mutate({ lead: lostDialog.lead, stage: "lost", lostReasonValue: reason });
    setDetailLead((d) => (d && d.id === lostDialog.lead.id ? { ...d, stage: "lost" } : d));
    setLostDialog(null);
  };

  const sources = useMemo(
    () => Array.from(new Set(leads.map((l) => l.source).filter(Boolean))) as string[],
    [leads],
  );
  const campaigns = useMemo(
    () => Array.from(new Set(leads.map((l) => l.campaign).filter(Boolean))) as string[],
    [leads],
  );

  const visible = leads.filter(
    (l) =>
      leadMatchesPropertyFilter(l, propertyFilter) &&
      leadMatchesFilters(l, { ownView: leadScope.ownView, userId: user?.userId, agent: leadScope.agent, source: sourceFilter, campaign: campaignFilter, q: search }),
  );

  const isOverdue = (lead: Lead) =>
    lead.next_followup_at ? new Date(lead.next_followup_at).getTime() < Date.now() : false;
  const activeMobileStage = resolveMobileStage(mobileStage, columns, visible);

  // Doar prezentare: cardul mutat alunecă la noul loc, iar coloana care îl primește se luminează scurt.
  const boardRef = useRef<HTMLDivElement>(null);
  const stageByLead = Object.fromEntries(visible.map((l) => [l.id, l.stage]));
  useFlipBoard(boardRef, visible.map((l) => `${l.id}:${l.stage}`).join("|"));
  const movedInto = useMovedInto(stageByLead);

  const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted sm:size-8";
  const renderLeadCard = (l: Lead) => {
    const portalKey = portalKeyOf(l.source);
    const stale = isStale(l);
    const agentName = agentById.get(l.assigned_to ?? "") ?? null;
    return (
      <div
        data-tour="lead-open"
        key={l.id}
        data-flip-key={l.id}
        draggable={!isPhone}
        onDragStart={() => setDragId(l.id)}
        onDragEnd={() => {
          setDragId(null);
          setDragOverStage(null);
        }}
        onClick={() => setDetailLead(l)}
        className={cn(
          "lift cursor-pointer rounded-xl border border-border bg-card p-3.5 hover:border-primary/40",
          dragId === l.id && "opacity-40",
        )}
      >
        <div className="flex items-start justify-between gap-1">
          <p className="min-w-0 flex-1 truncate pt-1 text-[15px] font-bold">{l.name}</p>
          {stale ? (
            <span className="pt-1" title="Fără activitate de peste o săptămână">
              <StatusBadge tone="warning">stagnat</StatusBadge>
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Editează"
            title="Editează"
            className={iconBtn}
            onClick={(e) => {
              e.stopPropagation();
              openEdit(l);
            }}
          >
            <Pencil className="size-4" aria-hidden />
          </button>
          {canDeleteLead(user, l) ? (
            <button
              type="button"
              aria-label={`Șterge lead-ul ${l.name}`}
              title="Șterge lead-ul"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteLeadId(l.id);
              }}
              className={cn(iconBtn, "hover:text-destructive")}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>

        {l.property_id ? (
          <p className="mt-1 truncate text-[13px] text-muted-foreground">
            {propertyById.get(l.property_id) ?? "Proprietate"}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex max-w-40 items-center gap-1.5 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            {portalKey ? <PortalLogo portalId={portalKey} name={l.source ?? portalKey} size={14} /> : null}
            <span className="truncate">{l.source ?? "sursă necunoscută"}</span>
          </span>
          {l.value ? <span className="text-sm font-bold">{formatMoney(l.value)}</span> : null}
          <LeadAiBadges info={leadAiBadges?.get(l.id)} />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <UserAvatar name={agentName} className="size-6 text-[10px]" />
            <span className="truncate">{agentName ?? "Neasignat"}</span>
          </span>
          <span className="shrink-0">{relativeDays(l.last_interaction_at)}</span>
        </div>

        {l.next_followup_at ? (
          <p className={cn("mt-2 flex items-center gap-1 text-xs", isOverdue(l) ? "font-semibold text-destructive" : "text-muted-foreground")}>
            {isOverdue(l) ? <AlertCircle className="size-3.5" aria-hidden /> : <CalendarClock className="size-3.5" aria-hidden />}
            Follow-up: {relativeDays(l.next_followup_at)}
          </p>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Pipeline lead-uri"
        description={
          stageParam
            ? `Filtrat pe etapa „${leadStageLabels[stageParam]}”.`
            : "Urmărește fiecare lead pe etape, de la primul contact până la tranzacție."
        }
        actions={
          <>
            {stageParam ? (
              <Button variant="outline" size="sm" asChild>
                <Link to="/app/leads" search={{ ...urlSearch, stage: "" }}>Toate etapele</Link>
              </Button>
            ) : null}

            <AgencyLeadsSwitch view={leadsView} />
            {leadCreated.has() ? <SuccessCheck className="size-5 text-success" /> : null}
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-4" /> Adaugă lead
            </Button>
          </>
        }
      />

      <div data-tour="leads-filters" className="grid grid-cols-2 items-center gap-2 rounded-[14px] border border-border bg-card p-3 sm:flex sm:flex-wrap">
        {propertyFilter ? (
          <Button variant="secondary" size="sm" className="col-span-2 justify-self-start" aria-label="Scoate filtrul de proprietate" onClick={() => void navigate({ search: (prev) => ({ ...prev, proprietate: undefined }) })}>
            Proprietate: {properties.find((p) => p.id === propertyFilter)?.reference ?? "…"} ×
          </Button>
        ) : null}
        <Input
          data-tour="leads-search"
          placeholder="Caută nume, telefon, email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="col-span-2 h-10 w-full rounded-[10px] sm:w-56"
        />
        {leadScope.showAgentFilter ? (
        <Select value={agentFilter} onValueChange={setAgentFilter}>
          <SelectTrigger className="h-10 w-full rounded-[10px] sm:w-44">
            <SelectValue placeholder="Agent" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toți agenții</SelectItem>
            {agents.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        ) : null}
        <Select value={sourceFilter} onValueChange={setSourceFilter}>
          <SelectTrigger className="h-10 w-full rounded-[10px] sm:w-40">
            <SelectValue placeholder="Sursă" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toate sursele</SelectItem>
            {sources.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={campaignFilter} onValueChange={setCampaignFilter}>
          <SelectTrigger className="h-10 w-full rounded-[10px] sm:w-40">
            <SelectValue placeholder="Campanie" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toate campaniile</SelectItem>
            {campaigns.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button
          type="button"
          onClick={persisted.reset}
          className="inline-flex min-h-10 items-center justify-self-start text-sm font-semibold text-gold-dark underline-offset-4 hover:underline sm:ml-auto"
        >
          Șterge filtre
        </button>
      </div>
      {leadScope.ownView ? (
        <p className="mt-2 text-sm text-muted-foreground" data-leads-own-hint>
          Vezi doar lead-urile tale. Pornește «Lead-urile agenției» ca să le vezi și pe ale agenților.
        </p>
      ) : null}

      {isLoading ? (
        <CardGridSkeleton count={8} className="xl:grid-cols-4" />
      ) : visible.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Flame}
            title="Niciun lead"
            description="Adaugă primul lead sau conectează formularele de pe site."
            action={
              <Button size="sm" onClick={openCreate}>
                Adaugă lead
              </Button>
            }
          />
        </div>
      ) : (
        <div data-tour="leads-pipeline">
          {pipelineLayout(stageParam) === "table" ? (
            <LeadStageTable
              leads={visible.filter((l) => l.stage === stageParam)}
              stageLabel={leadStageLabels[stageParam as LeadStage]}
              sort={leadSort}
              onSortChange={(next) => persisted.set("sort", next)}
              compact={isPhone}
              aiInfo={leadAiBadges}
              propertyTitle={(id) => propertyById.get(id)}
              agentName={(id) => agentById.get(id ?? "") ?? null}
              canDelete={(l) => canDeleteLead(user, l)}
              onOpen={setDetailLead}
              onEdit={openEdit}
              onDelete={(l) => setDeleteLeadId(l.id)}
            />
          ) : isPhone ? (
            <div className="space-y-3">
              <div role="tablist" aria-label="Etape" className="scrollbar-hidden -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {columns.map((stage) => {
                  const count = visible.filter((l) => l.stage === stage).length;
                  const active = stage === activeMobileStage;
                  return (
                    <button
                      key={stage}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMobileStage(stage)}
                      className={cn(
                        "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {leadStageLabels[stage]}
                      <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>{count}</span>
                    </button>
                  );
                })}
              </div>
              {activeMobileStage ? (
                <div className="space-y-3">
                  {visible.filter((l) => l.stage === activeMobileStage).map(renderLeadCard)}
                  {visible.every((l) => l.stage !== activeMobileStage) ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                      Nimic în „{leadStageLabels[activeMobileStage]}”.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
        <div ref={boardRef} className="flex gap-4 overflow-x-auto pb-4">
          {columns.map((stage) => {
            const items = visible.filter((l) => l.stage === stage);
            const total = items.reduce((sum, l) => sum + (l.value ?? 0), 0);
            const isDropTarget = dragOverStage === stage && dragId !== null;
            return (
              <div
                key={stage}
                data-stage={stage}
                className={cn(
                  "flex w-[300px] shrink-0 flex-col rounded-[14px] border border-border bg-muted transition",
                  movedInto.target === stage && "col-flash",
                  isDropTarget && "border-2 border-gold bg-gold-tint",
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== stage) setDragOverStage(stage);
                }}
                onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
                onDrop={() => {
                  setDragOverStage(null);
                  handleDrop(stage);
                }}
              >
                <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{leadStageLabels[stage]}</p>
                    {total > 0 ? (
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{formatMoney(total)}</p>
                    ) : null}
                  </div>
                  <StatusBadge tone={stageTone[stage]}>{items.length}</StatusBadge>
                </div>
                <div className="flex-1 space-y-3 px-3 pb-3">
                  {items.map(renderLeadCard)}
                  {items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                      Nimic în „{leadStageLabels[stage]}”. Trage un lead aici.
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Editează lead" : "Lead nou"}</DialogTitle>
          </DialogHeader>
          <form
            className="max-h-[70vh] space-y-4 overflow-y-auto pr-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (handoffTarget) setHandoffConfirm(handoffTarget);
              else save.mutate(null);
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="name">Nume client</Label>
              <Input
                id="name"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="phone">Telefon</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Proprietate</Label>
                <Select
                  value={form.property_id || "none"}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, property_id: v === "none" ? "" : v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Opțional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Fără proprietate</SelectItem>
                    {properties.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Cerere</Label>
                <Select
                  value={form.request_id || "none"}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, request_id: v === "none" ? "" : v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Opțional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Fără cerere</SelectItem>
                    {requests.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Sursă</Label>
                <Select
                  value={form.source}
                  onValueChange={(v) => setForm((f) => ({ ...f, source: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="site">Site propriu</SelectItem>
                    <SelectItem value="portal">Portal imobiliar</SelectItem>
                    <SelectItem value="facebook">Facebook</SelectItem>
                    <SelectItem value="recomandare">Recomandare</SelectItem>
                    <SelectItem value="apel">Apel direct</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="campaign">Campanie</Label>
                <Input
                  id="campaign"
                  value={form.campaign}
                  onChange={(e) => setForm((f) => ({ ...f, campaign: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="value">Valoare estimată</Label>
                <Input
                  id="value"
                  type="number"
                  min="0"
                  value={form.value}
                  onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Etapă</Label>
                <Select
                  value={form.stage}
                  onValueChange={(v) => setForm((f) => ({ ...f, stage: v as LeadStage }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {leadStages.map((s) => (
                      <SelectItem key={s} value={s}>
                        {leadStageLabels[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Agent</Label>
                <Select
                  value={agentChoices.value}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, assigned_to: v === "none" ? "" : v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Neasignat" />
                  </SelectTrigger>
                  <SelectContent>
                    {agentChoices.allowUnassigned ? <SelectItem value="none">Neasignat</SelectItem> : null}
                    {agentChoices.options.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="followup">Follow-up</Label>
                <Input
                  id="followup"
                  type="datetime-local"
                  value={form.next_followup_at}
                  onChange={(e) => setForm((f) => ({ ...f, next_followup_at: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Scor: {form.score}</Label>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[Number(form.score) || 0]}
                onValueChange={([v]) => setForm((f) => ({ ...f, score: String(v) }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Note</Label>
              <Textarea
                id="notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Renunță
              </Button>
              <StatusButton type="submit" disabled={save.isPending} pending={save.isPending} failed={save.isError}>
                Salvează lead-ul
              </StatusButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(lostDialog)} onOpenChange={(v) => !v && setLostDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motiv pierdere lead</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Motiv</Label>
              <Select value={lostReason} onValueChange={setLostReason}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {leadLostReasons.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {lostReason === "Altul" ? (
              <div className="space-y-2">
                <Label>Detalii</Label>
                <Textarea
                  value={lostReasonFree}
                  onChange={(e) => setLostReasonFree(e.target.value)}
                  rows={3}
                />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLostDialog(null)}>
              Renunță
            </Button>
            <Button variant="destructive" onClick={confirmLost}>
              Confirmă pierderea
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LeadHandoffDialog
        name={handoffConfirm ? agentById.get(handoffConfirm) || "coleg" : null}
        onCancel={() => setHandoffConfirm(null)}
        onConfirm={() => {
          const to = handoffConfirm;
          setHandoffConfirm(null);
          if (to) save.mutate(to);
        }}
      />
      <DeleteLeadDialog
        leadId={deleteLeadId}
        open={deleteLeadId !== null}
        onOpenChange={(o) => !o && setDeleteLeadId(null)}
        onDeleted={() => {
          if (detailLead?.id === deleteLeadId) setDetailLead(null);
          setDeleteLeadId(null);
        }}
      />
      <Sheet open={Boolean(detailLead)} onOpenChange={(v) => {
        if (v) return;
        setDetailLead(null);
        if (leadParam) void navigate({ search: (prev) => ({ ...prev, lead: undefined }), replace: true });
      }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {detailLead ? (
            <div className="space-y-5 px-1">
              <SheetHeader className="pb-0">
                <SheetTitle>{detailLead.name}</SheetTitle>
              </SheetHeader>

              <div className="space-y-1.5">
                <Label htmlFor="lead-detail-stage">Etapă</Label>
                <Select value={detailLead.stage} onValueChange={(v) => requestStageChange(detailLead, v as LeadStage)}>
                  <SelectTrigger id="lead-detail-stage" className="h-10 w-full rounded-[10px] sm:w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {leadStages.map((s) => (
                      <SelectItem key={s} value={s}>
                        {leadStageLabels[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={stageTone[detailLead.stage]}>
                    {leadStageLabels[detailLead.stage]}
                  </StatusBadge>
                  <span className="inline-flex max-w-40 items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    {portalKeyOf(detailLead.source) ? (
                      <PortalLogo
                        portalId={portalKeyOf(detailLead.source) as string}
                        name={detailLead.source ?? ""}
                        size={14}
                      />
                    ) : null}
                    <span className="truncate">{detailLead.source ?? "sursă necunoscută"}</span>
                  </span>
                  {detailLead.value ? (
                    <span className="text-sm font-medium">{formatMoney(detailLead.value)}</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  {detailLead.phone ? (
                    <>
                      <a
                        href={`tel:${detailLead.phone}`}
                        className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Phone className="size-4" aria-hidden /> Sună
                      </a>
                      <WhatsappLink
                        href={`https://wa.me/${detailLead.phone.replace(/[^0-9]/g, "")}`}
                        leadId={detailLead.id}
                        phone={detailLead.phone}
                        onOpenInPlace={() => setDetailTab("whatsapp")}
                        className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <WhatsappIcon className="size-4" aria-hidden /> WhatsApp
                      </WhatsappLink>
                    </>
                  ) : null}
                  {detailLead.email ? (
                    <a
                      href={`mailto:${detailLead.email}`}
                      className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Mail className="size-4" aria-hidden /> Email
                    </a>
                  ) : null}
                  {canDeleteLead(user, detailLead) ? (
                    <button
                      type="button"
                      onClick={() => setDeleteLeadId(detailLead.id)}
                      className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] text-destructive transition-colors hover:bg-destructive/10"
                    >
                      <Trash2 className="size-4" aria-hidden /> Șterge lead-ul
                    </button>
                  ) : null}
                </div>
              </div>

              {detailLead.property_id ? (
                <Link
                  to="/app/properties/$id"
                  params={{ id: detailLead.property_id }}
                  className="flex items-center gap-3 rounded-[14px] border border-border bg-card p-3 transition hover:border-primary/40"
                >
                  <PropertyThumb
                    propertyId={detailLead.property_id}
                    title={propertyById.get(detailLead.property_id) ?? "Proprietate"}
                    cover={coverFor(detailLead.property_id)}
                    className="size-14 rounded-lg"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {propertyById.get(detailLead.property_id) ?? "Proprietate"}
                    </span>
                    <span className="block text-xs text-muted-foreground">Proprietatea legată</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              ) : null}

              <div className="grid grid-cols-2 gap-3 rounded-[14px] border border-border bg-card p-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Telefon</p>
                  <p>{detailLead.phone ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="truncate">{detailLead.email ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Campanie</p>
                  <p>{detailLead.campaign ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Scor</p>
                  <p>{detailLead.score}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Agent</p>
                  <p className="flex items-center gap-2">
                    <UserAvatar
                      name={agentById.get(detailLead.assigned_to ?? "") ?? null}
                      className="size-6 text-[10px]"
                    />
                    {agentById.get(detailLead.assigned_to ?? "") ?? "Neasignat"}
                  </p>
                </div>
              </div>

              {detailLead.notes ? (
                <p className="rounded-[14px] border border-border bg-card p-3 text-sm">{detailLead.notes}</p>
              ) : null}
              <ClientAiPanel key={`call-${detailLead.id}`} entity={{ kind: "lead", id: detailLead.id }} />
              <LeadAiAssist
                key={detailLead.id}
                leadId={detailLead.id}
                phone={detailLead.phone}
                email={detailLead.email}
                hasNote={Boolean(detailLead.notes?.trim())}
                messages={detailData?.messages ?? []}
                portalReply={(detailData?.messages ?? []).some(m => m.portal === "housera")}
                onUse={text => { setAiDraft({ text, nonce: Date.now() }); setDetailTab("messages"); }}
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setActivityOpen(true)}>
                  <Plus className="size-4" /> Adaugă activitate
                </Button>
              </div>

              <Tabs value={detailTab} onValueChange={setDetailTab}>
                <TabsList>
                  <TabsTrigger value="history">
                    <History className="size-4" /> Istoric
                  </TabsTrigger>
                  <TabsTrigger value="messages">
                    <MessageCircle className="size-4" /> Mesaje
                    {(detailData?.messages ?? []).length > 0 ? (
                      <span className="ml-1 rounded-full bg-primary/10 px-1.5 text-[11px] font-semibold text-primary">
                        {(detailData?.messages ?? []).length}
                      </span>
                    ) : null}
                  </TabsTrigger>
                  <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
                  <TabsTrigger value="matches">
                    Potriviri ({leadMatches.data?.matches.length ?? 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="whatsapp" className="mt-3">
                  {detailTab === "whatsapp" ? <WhatsappConversation target={{ leadId: detailLead.id }} /> : null}
                </TabsContent>

                <TabsContent value="matches" className="mt-3">
                  <LeadMatchesPanel
                    lead={detailLead}
                    data={leadMatches.data}
                    isLoading={leadMatches.isLoading}
                    organization={user?.organization}
                  />
                </TabsContent>

                <TabsContent value="history" className="mt-3">
                  {timelineItems.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Fără evenimente încă.</p>
                  ) : (
                    <ul className="space-y-3">
                      {timelineItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <li key={item.id} className="flex gap-3">
                            <span className="w-24 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
                              {formatDateTime(item.at)}
                            </span>
                            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                              <Icon className="size-3.5" aria-hidden />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm">{item.label}</span>
                              {item.note ? (
                                <span className="block text-xs text-muted-foreground">
                                  {item.note}
                                </span>
                              ) : null}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </TabsContent>

                <TabsContent value="messages" className="mt-3">
                  <ul className="space-y-3">
                    {(detailData?.messages ?? []).map((m) => (
                      <li
                        key={m.id}
                        className="rounded-xl border border-border bg-card p-4 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">
                            {m.direction === "out" ? "Tu" : (m.sender_name ?? "Contact")}
                          </p>
                          {m.direction === "out" ? (
                            <StatusBadge tone={m.delivery_status === "sent" ? "success" : m.delivery_status === "failed" ? "danger" : "neutral"}>
                              {m.delivery_status === "sent"
                                ? "Trimis"
                                : m.delivery_status === "failed"
                                  ? "Netrimis"
                                  : (m.delivery_error ?? "Se trimite")}
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="neutral">
                              Sursa: {m.portal === "storia" ? "Storia.ro" : m.portal === "housera" ? "Housera.ro" : m.portal === "homezz" ? "HomeZZ.ro" : m.portal === "vrexa" ? "Vrexa.ro" : detailLead.source || getPortalDefinition(m.portal)?.display_name || m.portal}
                            </StatusBadge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {m.sent_at ? formatDateTime(m.sent_at) : "Dată necunoscută"}
                        </p>
                        {m.body ? (
                          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">
                            {m.body}
                          </p>
                        ) : (
                          <p className="mt-3 text-sm italic text-muted-foreground">
                            Mesajul nu are conținut text.
                          </p>
                        )}
                        {m.portal === "vrexa" && m.direction === "out" && m.delivery_status !== "sent" && vrexaReplyRetryable(m, Date.now()) ? (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-destructive">{m.delivery_status === "failed" ? m.delivery_error : VREXA_UNCONFIRMED}</p>
                            <VrexaRetryButton leadId={detailLead.id} messageId={m.id} />
                          </div>
                        ) : m.portal !== "vrexa" && m.direction === "out" && m.delivery_status === "failed" ? (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-destructive">{m.delivery_error}</p>
                            {m.portal === "homezz" ? <HomezzRetryButton leadId={detailLead.id} messageId={m.id} /> : <HouseraRetryButton leadId={detailLead.id} messageId={m.id} />}
                          </div>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                          {m.sender_phone ? (
                            <a className="hover:text-foreground" href={`tel:${m.sender_phone}`}>
                              {m.sender_phone}
                            </a>
                          ) : null}
                          {m.sender_email ? (
                            <a
                              className="hover:text-foreground"
                              href={`mailto:${m.sender_email}`}
                            >
                              {m.sender_email}
                            </a>
                          ) : null}
                        </div>
                      </li>
                    ))}
                    {(detailData?.messages ?? []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Niciun mesaj primit din portaluri pentru acest lead.
                      </p>
                    ) : null}
                  </ul>
                  {(detailData?.messages ?? []).some((m) => m.portal === "storia" && m.direction !== "out") ? (
                    <p className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                      {STORIA_REPLY_NOTE}
                    </p>
                  ) : null}
                  <HouseraReplyBox leadId={detailLead.id} draft={aiDraft} />
                  <HomezzReplyBox leadId={detailLead.id} />
                  <VrexaReplyBox leadId={detailLead.id} />
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Mesajele primite din portaluri se păstrează 180 de zile, apoi se șterg automat.
                  </p>
                </TabsContent>
              </Tabs>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <ActivityDialog
        open={activityOpen}
        onOpenChange={setActivityOpen}
        orgId={orgId}
        userId={user?.userId}
        defaults={
          detailLead ? { leadId: detailLead.id, title: `Follow-up ${detailLead.name}` } : undefined
        }
        onCreated={() =>
          queryClient.invalidateQueries({ queryKey: ["lead-detail", detailLead?.id] })
        }
      />
    </>
  );
}
