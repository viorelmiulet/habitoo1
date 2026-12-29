import { countPhrase } from "@/lib/ro-numbers";
import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { ListSkeleton } from "@/components/app/LoadingState";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Sparkles,
  ArrowRight,
  Download,
  X,
  Bookmark,
  Check,
  Mail,
  CalendarPlus,
  ExternalLink,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";
import { ActivityDialog } from "@/components/app/ActivityDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { brandingFromOrg, materialSignature } from "@/lib/materials";
import { clientOfferLink, matchMessage, type OfferChoice } from "@/lib/client-messages";
import { MultiOfferButton } from "@/components/app/MultiOfferButton";
import { formatMoney } from "@/lib/format";
import {
  propertyStatusLabels,
  propertyStatusTone,
  propertyTypeLabels,
  requestKindLabels,
} from "@/lib/labels";
import { matchLabel, matchTone, scoreMatch, type MatchScore } from "@/lib/matching";
import { downloadCsv, notifyOnce } from "@/lib/crm";
import type { Tables } from "@/integrations/supabase/types";
import { appHead } from "@/components/app/app-head";
import { LeadMatchesPanel, useActiveLeadSources } from "@/components/app/LeadMatches";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildLeadMatchRows, computeLeadMatches, filterLeadRows, leadPersonKey, type LeadMatchRow } from "@/lib/lead-matching";

export const Route = createFileRoute("/_authenticated/app/matching")({
  head: () => { const title = "Habitoo CRM — potriviri"; const description = "Potrivirile dintre cererile clienților și proprietățile agenției."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: MatchingPage,
});

type RequestRow = Tables<"requests">;
type PropertyRow = Tables<"properties">;
type ProfileRow = Tables<"profiles">;

type Mode = "request-to-property" | "property-to-request";

function ignoredKey(userId: string | undefined) {
  return `matching-ignored:${userId ?? "anon"}`;
}

function loadIgnored(userId: string | undefined): Set<string> {
  try {
    const raw = localStorage.getItem(ignoredKey(userId));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveIgnored(userId: string | undefined, set: Set<string>) {
  try {
    localStorage.setItem(ignoredKey(userId), JSON.stringify(Array.from(set)));
  } catch {
    /* best-effort */
  }
}

function activePropertyLabel(p: PropertyRow) {
  return `${p.title} — ${p.city ?? ""}`;
}

function MatchingPage() {
  const { data: me } = useCurrentUser();
  const orgId = me?.organization?.id;
  const userId = me?.userId;
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<Mode>("request-to-property");
  const [minScore, setMinScore] = useState(60);
  const [agentFilter, setAgentFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [ignored, setIgnored] = useState<Set<string>>(() => new Set());
  // Ofertele bifate pentru un singur client, în ordinea bifării.
  const [multi, setMulti] = useState<{ client: string; keys: string[] } | null>(null);
  const [activityFor, setActivityFor] = useState<{
    propertyId?: string;
    requestId?: string;
    contactId?: string;
    leadId?: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    setIgnored(loadIgnored(userId));
  }, [userId]);

  function ignore(key: string) {
    setIgnored((prev) => {
      const next = new Set(prev);
      next.add(key);
      saveIgnored(userId, next);
      return next;
    });
  }

  const { data: requests = [], isLoading: loadingRequests } = useQuery({
    queryKey: ["matching-requests", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("requests")
        .select("*")
        .eq("organization_id", orgId as string)
        .in("status", ["new", "active", "working"])
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as RequestRow[];
    },
  });

  const { data: properties = [], isLoading: loadingProperties } = useQuery({
    queryKey: ["matching-properties", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("*")
        .eq("organization_id", orgId as string)
        .in("status", ["active", "reserved", "negotiation"])
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as PropertyRow[];
    },
  });

  const { data: agents = [] } = useQuery({
    queryKey: ["matching-agents", orgId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("organization_id", orgId as string)
        .order("full_name");
      if (error) throw error;
      return data as ProfileRow[];
    },
  });

  const { data: leadSources, isLoading: loadingLeads } = useActiveLeadSources(orgId);
  const activeLeads = useMemo(() => leadSources?.leads ?? [], [leadSources]);

  const requestIds = useMemo(() => requests.map((r) => r.id), [requests]);
  const propertyIds = useMemo(() => properties.map((p) => p.id), [properties]);

  const { data: existingLeads = [] } = useQuery({
    queryKey: ["matching-leads", orgId, requestIds, propertyIds],
    enabled: Boolean(orgId) && (requestIds.length > 0 || propertyIds.length > 0),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id,property_id,request_id")
        .eq("organization_id", orgId as string)
        .not("property_id", "is", null)
        .not("request_id", "is", null);
      if (error) throw error;
      return data;
    },
  });

  const contactIds = useMemo(
    () => Array.from(new Set(requests.map((r) => r.contact_id).filter(Boolean))) as string[],
    [requests],
  );

  const { data: contacts = [] } = useQuery({
    queryKey: ["matching-contacts", orgId, contactIds],
    enabled: Boolean(orgId) && contactIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("contacts").select("*").in("id", contactIds);
      if (error) throw error;
      return data;
    },
  });

  const contactById = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const leadExists = useMemo(() => {
    const set = new Set<string>();
    for (const l of existingLeads) {
      if (l.property_id && l.request_id) set.add(`${l.property_id}:${l.request_id}`);
    }
    return set;
  }, [existingLeads]);

  const cities = useMemo(
    () => Array.from(new Set(properties.map((p) => p.city).filter(Boolean))) as string[],
    [properties],
  );

  const saveLead = useMutation({
    mutationFn: async (params: { request: RequestRow; property: PropertyRow; score: number }) => {
      if (!orgId || !userId) throw new Error("Sesiune invalidă.");
      const contact = params.request.contact_id ? contactById.get(params.request.contact_id) : null;
      const name = contact ? `${contact.first_name} ${contact.last_name}` : params.request.title;
      const { error } = await supabase.from("leads").insert({
        organization_id: orgId,
        contact_id: params.request.contact_id ?? null,
        property_id: params.property.id,
        request_id: params.request.id,
        name,
        created_by: userId,
        assigned_to: params.request.assigned_to ?? userId,
        stage: "new",
      } as never);
      if (error) throw error;
      if (params.score >= 85) {
        await notifyOnce({
          organizationId: orgId,
          userId,
          type: "match",
          title: `Match ${params.score}%: ${params.property.title}`,
          body: `Cererea „${params.request.title}” se potrivește cu proprietatea „${params.property.title}”.`,
          link: `/app/properties/${params.property.id}`,
        });
      }
    },
    onSuccess: () => {
      toast.success("Lead salvat.");
      queryClient.invalidateQueries({ queryKey: ["matching-leads"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (e: Error) => toastError(e),
  });

  type Row = {
    key: string;
    request: RequestRow;
    property: PropertyRow;
    match: MatchScore;
    saved: boolean;
  };

  const selectedLeadId = selectedRequestId?.startsWith("lead:") ? selectedRequestId.slice(5) : null;

  const allRows: Row[] = useMemo(() => {
    const rows: Row[] = [];
    if (mode === "request-to-property") {
      const reqList = selectedLeadId
        ? []
        : selectedRequestId
        ? requests.filter((r) => r.id === selectedRequestId)
        : requests;
      for (const request of reqList) {
        for (const property of properties) {
          rows.push({
            key: `${request.id}:${property.id}`,
            request,
            property,
            match: scoreMatch(request, property),
            saved: leadExists.has(`${property.id}:${request.id}`),
          });
        }
      }
    } else {
      const propList = selectedPropertyId
        ? properties.filter((p) => p.id === selectedPropertyId)
        : properties;
      for (const property of propList) {
        for (const request of requests) {
          rows.push({
            key: `${request.id}:${property.id}`,
            request,
            property,
            match: scoreMatch(request, property),
            saved: leadExists.has(`${property.id}:${request.id}`),
          });
        }
      }
    }
    return rows;
  }, [mode, requests, properties, selectedRequestId, selectedLeadId, selectedPropertyId, leadExists]);

  const leadRows: LeadMatchRow[] = useMemo(() => {
    if (!leadSources) return [];
    if (mode === "request-to-property") {
      if (selectedRequestId && !selectedLeadId) return [];
      const list = selectedLeadId ? activeLeads.filter((l) => l.id === selectedLeadId) : activeLeads;
      return buildLeadMatchRows(list, leadSources.sourceById, properties);
    }
    const props = selectedPropertyId ? properties.filter((p) => p.id === selectedPropertyId) : properties;
    return buildLeadMatchRows(activeLeads, leadSources.sourceById, props);
  }, [leadSources, activeLeads, mode, selectedRequestId, selectedLeadId, selectedPropertyId, properties]);

  const filteredLeadRows = useMemo(
    () =>
      filterLeadRows(leadRows, {
        minScore,
        agent: agentFilter,
        city: cityFilter,
        type: typeFilter,
        onlyMineUserId: onlyMine ? (userId ?? null) : null,
        search,
        ignored,
      }),
    [leadRows, minScore, agentFilter, cityFilter, typeFilter, onlyMine, userId, search, ignored],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows
      .filter((r) => r.match.score >= minScore)
      .filter((r) => !ignored.has(r.key))
      .filter((r) =>
        agentFilter === "all"
          ? true
          : r.property.assigned_to === agentFilter || r.request.assigned_to === agentFilter,
      )
      .filter((r) => (cityFilter === "all" ? true : r.property.city === cityFilter))
      .filter((r) => (typeFilter === "all" ? true : r.property.property_type === typeFilter))
      .filter((r) =>
        onlyMine ? r.request.assigned_to === userId || r.property.assigned_to === userId : true,
      )
      .filter((r) =>
        q
          ? r.request.title.toLowerCase().includes(q) || r.property.title.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, 200);
  }, [allRows, minScore, ignored, agentFilter, cityFilter, typeFilter, onlyMine, userId, search]);

  function shareText(request: RequestRow | null, property: PropertyRow) {
    const contact = request?.contact_id ? contactById.get(request.contact_id) : null;
    return matchMessage({
      firstName: contact?.first_name?.trim() || null,
      property,
      link: clientOfferLink(property, me?.organization?.public_hidden_by_admin),
      signature: materialSignature(brandingFromOrg(me?.organization)),
    });
  }

  function handleExport() {
    if (filteredRows.length === 0) return;
    downloadCsv(
      "matching.csv",
      filteredRows.map((r) => ({
        cerere: r.request.title,
        proprietate: r.property.title,
        scor: r.match.score,
        oras: r.property.city,
        pret: r.property.price,
        potriviri: r.match.reasons.join("; "),
        lipsuri: r.match.misses.join("; "),
      })),
    );
  }

  const isLoading = loadingRequests || loadingProperties || loadingLeads;
  type Item = { t: "request"; row: Row } | { t: "lead"; row: LeadMatchRow };
  const items: Item[] = [
    ...filteredRows.map((row) => ({ t: "request" as const, row })),
    ...filteredLeadRows.map((row) => ({ t: "lead" as const, row })),
  ]
    .sort((a, b) => b.row.match.score - a.row.match.score)
    .slice(0, 200);

  // Mai multe oferte pentru același client într-un singur mesaj: grupare pe client cu telefon.
  type ClientTarget = { name: string; firstName: string | null; phone: string; contactId: string | null; leadId: string | null };
  const hiddenAgency = me?.organization?.public_hidden_by_admin;
  const clientOf = (item: Item): { key: string; target: ClientTarget } | null => {
    if (item.t === "lead") {
      const lead = item.row.lead;
      return lead.phone ? { key: `l:${leadPersonKey(lead)}`, target: { name: lead.name, firstName: null, phone: lead.phone, contactId: null, leadId: lead.id } } : null;
    }
    const contact = item.row.request.contact_id ? contactById.get(item.row.request.contact_id) : null;
    if (!contact?.phone) return null;
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim() || item.row.request.title;
    return { key: `c:${contact.id}`, target: { name, firstName: contact.first_name?.trim() || null, phone: contact.phone, contactId: contact.id, leadId: null } };
  };
  const choiceOf = (item: Item): OfferChoice => ({ key: item.row.property.id, property: item.row.property, link: clientOfferLink(item.row.property, hiddenAgency) });
  const clientGroups = new Map<string, { target: ClientTarget; items: Item[] }>();
  for (const item of items) {
    const c = clientOf(item);
    if (!c) continue;
    const g = clientGroups.get(c.key);
    if (g) g.items.push(item);
    else clientGroups.set(c.key, { target: c.target, items: [item] });
  }
  const multiGroup = multi ? clientGroups.get(multi.client) : undefined;
  const multiPicked = multi && multiGroup ? multi.keys.flatMap((k) => multiGroup.items.filter((i) => i.row.key === k)) : [];
  function toggleMulti(client: string, rowKey: string, on: boolean) {
    setMulti((prev) => {
      const same = prev?.client === client ? prev.keys.filter((k) => k !== rowKey) : [];
      if (prev && prev.client !== client && prev.keys.length > 0 && on) toast("Selecția anterioară era pentru alt client și a fost înlocuită.");
      const keys = on ? [...same, rowKey] : same;
      return keys.length ? { client, keys } : null;
    });
  }
  const multiSelect = (item: Item) => {
    const c = clientOf(item);
    const group = c ? clientGroups.get(c.key) : undefined;
    if (!c || !group || group.items.length < 2) return null;
    const hasLink = Boolean(choiceOf(item).link);
    return (
      <Checkbox
        className="mt-0.5 shrink-0"
        checked={multi?.client === c.key && multi.keys.includes(item.row.key)}
        disabled={!hasLink}
        title={hasLink ? "Include în mesajul cu mai multe oferte" : "Oferta nu este publică, deci nu are link de trimis"}
        aria-label={`Include în mesaj: ${item.row.property.title}`}
        onCheckedChange={(v) => toggleMulti(c.key, item.row.key, v === true)}
      />
    );
  };

  return (
    <>
      <PageHeader
        title="Matching"
        description="Confruntă cererile clienților cu portofoliul de proprietăți și acționează direct pe potriviri."
        meta={
          !isLoading ? (
            <>
              <StatusBadge tone="primary" dot>
                {countPhrase(items.length, "potrivire afișată", "potriviri afișate")}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {requests.length} cereri · {activeLeads.length} lead-uri · {properties.length} proprietăți
              </StatusBadge>
            </>
          ) : undefined
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={filteredRows.length === 0}
          >
            <Download className="mr-1.5 size-4" /> Export CSV
          </Button>
        }
      />

      <div data-tour="matching-filters" className="min-w-0 space-y-4 rounded-[14px] border border-border bg-card p-4 sm:p-5">
        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList variant="segmented" className="w-full sm:w-auto">
            <TabsTrigger value="request-to-property" className="min-h-10 flex-1 sm:flex-none">Cerere → Proprietăți</TabsTrigger>
            <TabsTrigger value="property-to-request" data-tour="matching-direction" className="min-h-10 flex-1 sm:flex-none">Proprietate → Clienți</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {mode === "request-to-property" ? (
            <div className="space-y-1.5">
              <Label className="text-xs">Cerere</Label>
              <Select
                value={selectedRequestId ?? "all"}
                onValueChange={(v) => setSelectedRequestId(v === "all" ? null : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Toate cererile" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toate cererile</SelectItem>
                  <SelectGroup>
                    <SelectLabel>Cereri</SelectLabel>
                    {requests.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.title}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  {activeLeads.length > 0 ? (
                    <SelectGroup>
                      <SelectLabel>Lead-uri</SelectLabel>
                      {activeLeads.map((l) => (
                        <SelectItem key={l.id} value={`lead:${l.id}`}>
                          {l.name} — din {leadSources?.sourceById.get(l.property_id as string)?.reference ?? "—"}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs">Proprietate</Label>
              <Select
                value={selectedPropertyId ?? "all"}
                onValueChange={(v) => setSelectedPropertyId(v === "all" ? null : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Toate proprietățile" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toate proprietățile</SelectItem>
                  {properties.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {activePropertyLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Agent</Label>
            <Select value={agentFilter} onValueChange={setAgentFilter}>
              <SelectTrigger>
                <SelectValue />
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
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Oraș</Label>
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate orașele</SelectItem>
                {cities.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Tip proprietate</Label>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate tipurile</SelectItem>
                {Object.entries(propertyTypeLabels).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div data-tour="matching-score" className="flex min-w-0 flex-1 items-center gap-3 sm:min-w-56">
            <Label className="whitespace-nowrap text-xs">Scor minim: {minScore}%</Label>
            <Slider
              value={[minScore]}
              min={0}
              max={100}
              step={5}
              onValueChange={(v) => setMinScore(v[0] ?? 60)}
              className="max-w-xs"
            />
          </div>
          <Input
            data-tour="matching-search"
            placeholder="Caută cerere sau proprietate…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={onlyMine} onCheckedChange={(v) => setOnlyMine(Boolean(v))} />
            Doar ale mele
          </label>
        </div>
      </div>

      <Tabs defaultValue="matches" className="mt-4">
        <TabsList>
          <TabsTrigger value="matches">Potriviri</TabsTrigger>
          <TabsTrigger value="leads">Lead-uri active ({activeLeads.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="leads" className="mt-3">
          <ActiveLeadsMatches
            leads={activeLeads}
            sourceById={leadSources?.sourceById}
            properties={properties}
            organization={me?.organization}
          />
        </TabsContent>
        <TabsContent value="matches" className="mt-3">
      {isLoading ? (
        <ListSkeleton rows={6} className="panel" />
      ) : items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Sparkles}
            title="Nicio potrivire la acest scor"
            description="Coboară scorul minim sau schimbă filtrele active."
          />
        </div>
      ) : (
        <>
        {multi && multiGroup && multiPicked.length > 0 ? (
          <div className="panel sticky top-2 z-10 mb-3 flex min-w-0 flex-wrap items-center gap-2 p-3">
            <p className="min-w-0 truncate text-sm font-medium">{multiGroup.target.name}</p>
            <MultiOfferButton
              choices={multiPicked.map(choiceOf)}
              selected={multiPicked.length < multiGroup.items.length}
              firstName={multiGroup.target.firstName}
              signature={materialSignature(brandingFromOrg(me?.organization))}
              phone={multiGroup.target.phone}
              contactId={multiGroup.target.contactId}
              leadId={multiGroup.target.leadId}
              clientName={multiGroup.target.name}
            />
            {multiPicked.length < multiGroup.items.length ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMulti({ client: multi.client, keys: [...multi.keys, ...multiGroup.items.map((i) => i.row.key).filter((k) => !multi.keys.includes(k))] })}
              >
                Selectează toate ({multiGroup.items.length})
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setMulti(null)}>Renunță</Button>
          </div>
        ) : null}
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          {items.map((item) => {
            if (item.t === "lead") {
              const lr = item.row;
              return (
                <LeadMatchCard
                  key={lr.key}
                  row={lr}
                  select={multiSelect(item)}
                  text={shareText(null, lr.property)}
                  onActivity={() =>
                    setActivityFor({ propertyId: lr.property.id, leadId: lr.lead.id, title: `Vizionare: ${lr.property.title}` })
                  }
                  onIgnore={() => ignore(lr.key)}
                />
              );
            }
            const row = item.row;
            const contact = row.request.contact_id ? contactById.get(row.request.contact_id) : null;
            const text = shareText(row.request, row.property);
            const tone = matchTone(row.match.score);
            return (
              <article data-tour="matching-result" key={row.key} className="flex min-w-0 flex-col gap-4 overflow-hidden rounded-[14px] border border-border bg-card p-4 sm:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  {multiSelect(item)}
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      to="/app/requests/$id"
                      params={{ id: row.request.id }}
                      className="block truncate text-sm font-semibold hover:text-primary"
                    >
                      {row.request.title}
                    </Link>
                    <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                      <Link
                        to="/app/properties/$id"
                        params={{ id: row.property.id }}
                        className="truncate font-medium text-foreground hover:text-primary"
                      >
                        {row.property.title}
                      </Link>
                    </p>
                    <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1">
                      <StatusBadge tone={propertyStatusTone[row.property.status]}>
                        {propertyStatusLabels[row.property.status]}
                      </StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        {requestKindLabels[row.request.kind]} · {row.property.city ?? "—"} ·{" "}
                        {formatMoney(row.property.price, row.property.currency)}
                      </span>
                    </div>
                  </div>

                  <StatusBadge tone={tone === "info" ? "info" : tone === "success" ? "success" : tone === "warning" ? "warning" : "neutral"} className="shrink-0 tabular-nums">{row.match.score}% · {matchLabel(row.match.score)}</StatusBadge>
                </div>

                {row.match.reasons.length > 0 || row.match.misses.length > 0 ? (
                  <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                    {row.match.reasons.map((r) => (
                      <span
                        key={`ok-${r}`}
                        className="inline-flex min-w-0 items-center gap-1 text-[13px] text-muted-foreground"
                      >
                        <Check className="size-3.5 shrink-0 text-success" aria-hidden /> {r}
                      </span>
                    ))}
                    {row.match.misses.map((m) => (
                      <span
                        key={`no-${m}`}
                        className="inline-flex min-w-0 items-center gap-1 text-[13px] text-muted-foreground"
                      >
                        <X className="size-3.5 shrink-0 text-destructive" aria-hidden /> {m}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-auto flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border pt-3 max-sm:[&_button]:min-h-11 max-sm:[&_a]:min-h-11">
                  <Button
                    size="sm"
                    variant={row.saved ? "secondary" : "default"}
                    disabled={row.saved || saveLead.isPending}
                    onClick={() =>
                      saveLead.mutate({
                        request: row.request,
                        property: row.property,
                        score: row.match.score,
                      })
                    }
                  >
                    {row.saved ? (
                      <>
                        <Check className="mr-1 size-3.5" /> Salvat
                      </>
                    ) : (
                      <>
                        <Bookmark className="mr-1 size-3.5" /> Salvează lead
                      </>
                    )}
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link to="/app/properties/$id" params={{ id: row.property.id }}>
                      <ExternalLink className="mr-1 size-3.5" /> Deschide
                    </Link>
                  </Button>
                  {contact?.phone ? (
                    <Button size="sm" variant="outline" title="Trimite pe WhatsApp" asChild>
                      <WhatsappLink
                        href={`https://wa.me/${contact.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(text)}`}
                        contactId={contact.id}
                        phone={contact.phone}
                        text={text}
                        aria-label="Trimite pe WhatsApp"
                      >
                        <WhatsappIcon className="size-3.5" />
                      </WhatsappLink>
                    </Button>
                  ) : null}
                  {contact?.email ? (
                    <Button size="sm" variant="outline" title="Trimite pe email" asChild>
                      <a
                        href={`mailto:${contact.email}?subject=${encodeURIComponent(
                          `Proprietate potrivită: ${row.property.title}`,
                        )}&body=${encodeURIComponent(text)}`}
                      >
                        <Mail className="size-3.5" />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    title="Programează vizionare"
                    onClick={() =>
                      setActivityFor({
                        propertyId: row.property.id,
                        requestId: row.request.id,
                        contactId: row.request.contact_id ?? undefined,
                        title: `Vizionare: ${row.property.title}`,
                      })
                    }
                  >
                    <CalendarPlus className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto text-muted-foreground"
                    title="Ascunde potrivirea"
                    onClick={() => ignore(row.key)}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        </>
      )}

        </TabsContent>
      </Tabs>

      <ActivityDialog
        open={Boolean(activityFor)}
        onOpenChange={(open) => !open && setActivityFor(null)}
        orgId={orgId}
        userId={userId}
        defaults={
          activityFor
            ? {
                kind: "viewing",
                title: activityFor.title,
                propertyId: activityFor.propertyId,
                requestId: activityFor.requestId,
                contactId: activityFor.contactId,
                leadId: activityFor.leadId,
              }
            : undefined
        }
      />
    </>
  );
}

function LeadMatchCard({
  row,
  select,
  text,
  onActivity,
  onIgnore,
}: {
  row: LeadMatchRow;
  select?: ReactNode;
  text: string;
  onActivity: () => void;
  onIgnore: () => void;
}) {
  const tone = matchTone(row.match.score);
  const phone = (row.lead.phone ?? "").replace(/[^0-9]/g, "");
  return (
    <article data-tour="matching-result" className="flex min-w-0 flex-col gap-4 overflow-hidden rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <div className="flex min-w-0 items-start justify-between gap-3">
        {select}
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            to="/app/leads"
            search={{ lead: row.lead.id } as never}
            className="block truncate text-sm font-semibold hover:text-primary"
          >
            Lead: {row.lead.name} · din {row.source.reference}
          </Link>
          <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
            <Link
              to="/app/properties/$id"
              params={{ id: row.property.id }}
              className="truncate font-medium text-foreground hover:text-primary"
            >
              {row.property.title}
            </Link>
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1">
            <StatusBadge tone={propertyStatusTone[row.property.status]}>
              {propertyStatusLabels[row.property.status]}
            </StatusBadge>
            <span className="text-xs text-muted-foreground">
              {row.property.city ?? "—"} · {formatMoney(row.property.price, row.property.currency)}
            </span>
          </div>
        </div>
        <StatusBadge tone={tone === "info" ? "info" : tone === "success" ? "success" : tone === "warning" ? "warning" : "neutral"} className="shrink-0 tabular-nums">{row.match.score}% · {matchLabel(row.match.score)}</StatusBadge>
      </div>
      {row.match.reasons.length > 0 || row.match.misses.length > 0 ? (
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {row.match.reasons.map((r) => (
            <span key={`ok-${r}`} className="inline-flex min-w-0 items-center gap-1 text-[13px] text-muted-foreground">
              <Check className="size-3.5 shrink-0 text-success" aria-hidden /> {r}
            </span>
          ))}
          {row.match.misses.map((m) => (
            <span key={`no-${m}`} className="inline-flex min-w-0 items-center gap-1 text-[13px] text-muted-foreground">
              <X className="size-3.5 shrink-0 text-destructive" aria-hidden /> {m}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mt-auto flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border pt-3 max-sm:[&_button]:min-h-11 max-sm:[&_a]:min-h-11">
        <Button size="sm" asChild>
          <Link to="/app/leads" search={{ lead: row.lead.id } as never}>
            <ExternalLink className="mr-1 size-3.5" /> Deschide lead
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to="/app/properties/$id" params={{ id: row.property.id }}>
            <ExternalLink className="mr-1 size-3.5" /> Deschide
          </Link>
        </Button>
        {phone ? (
          <Button size="sm" variant="outline" title="Trimite pe WhatsApp" aria-label="Trimite pe WhatsApp" asChild>
            <WhatsappLink href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} leadId={row.lead.id} phone={row.lead.phone} text={text}>
              <WhatsappIcon className="size-3.5" />
            </WhatsappLink>
          </Button>
        ) : null}
        {row.lead.email ? (
          <Button size="sm" variant="outline" title="Trimite pe email" aria-label="Trimite pe email" asChild>
            <a href={`mailto:${row.lead.email}?subject=${encodeURIComponent(`Proprietate potrivită: ${row.property.title}`)}&body=${encodeURIComponent(text)}`}>
              <Mail className="size-3.5" />
            </a>
          </Button>
        ) : null}
        <Button size="sm" variant="outline" title="Programează vizionare" aria-label="Programează vizionare" onClick={onActivity}>
          <CalendarPlus className="size-3.5" />
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" title="Ascunde potrivirea" aria-label="Ascunde potrivirea" onClick={onIgnore}>
          <X className="size-3.5" />
        </Button>
      </div>
    </article>
  );
}

function ActiveLeadsMatches({
  leads,
  sourceById,
  properties,
  organization,
}: {
  leads: Tables<"leads">[];
  sourceById: Map<string, PropertyRow> | undefined;
  properties: PropertyRow[];
  organization: Parameters<typeof LeadMatchesPanel>[0]["organization"];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (leads.length === 0)
    return <div className="panel p-6 text-sm text-muted-foreground">Niciun lead activ cu proprietate asociată.</div>;
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-card">
      {leads.map((lead) => {
        const source = sourceById?.get(lead.property_id as string) ?? null;
        const matches = source ? computeLeadMatches(source, properties) : [];
        const open = openId === lead.id;
        return (
          <li key={lead.id} className="min-h-[52px] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{lead.name}</p>
                <p className="text-[13px] text-muted-foreground">din {source?.reference ?? "—"}</p>
              </div>
              <Button size="sm" variant={open ? "default" : "outline"} aria-expanded={open} onClick={() => setOpenId(open ? null : lead.id)}>
                Potriviri ({matches.length})
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/app/leads" search={{ lead: lead.id } as never}>
                  <ExternalLink className="mr-1 size-3.5" /> Deschide lead
                </Link>
              </Button>
            </div>
            {open ? (
              <div className="mt-3">
                <LeadMatchesPanel lead={lead} data={{ source, matches }} isLoading={false} organization={organization} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
