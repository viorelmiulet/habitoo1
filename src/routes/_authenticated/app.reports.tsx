import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Building2, Download, Flame, Handshake, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KpiCard } from "@/components/app/KpiCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv } from "@/lib/crm";
import { formatMoney } from "@/lib/format";
import { transactionLabels } from "@/lib/labels";
import { reportSummary, type PeriodOption } from "@/lib/reports-summary";
import { appHead } from "@/components/app/app-head";
import { TeamPortfolioReport } from "@/components/app/dashboard/TeamPortfolioReport";
import { useCurrentUser } from "@/hooks/use-session";

export const Route = createFileRoute("/_authenticated/app/reports")({
  head: () => { const title = "Habitoo CRM — rapoarte"; const description = "Rapoarte despre portofoliu, lead-uri și activitatea echipei, cu filtre de perioadă."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: ReportsPage,
});

const pieColors = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
];

function ReportsPage() {
  const { data: user } = useCurrentUser();
  const isAgencyAdmin = !!user?.isAdmin;
  const [view, setView] = useState<"summary" | "team">("summary");
  const [period, setPeriod] = useState<PeriodOption>("6months");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [agentId, setAgentId] = useState("all");
  const [source, setSource] = useState("all");
  const [txKind, setTxKind] = useState("all");

  const { data } = useQuery({
    queryKey: ["reports-data"],
    queryFn: async () => {
      const [properties, leads, activities, profiles] = await Promise.all([
        supabase
          .from("properties")
          .select(
            "id,status,price,currency,city,assigned_to,transaction_kind,created_at,updated_at,source",
          ),
        supabase.from("leads").select("id,stage,source,assigned_to,created_at,value"),
        supabase.from("activities").select("id,kind,done,status,assigned_to,starts_at"),
        supabase.from("profiles").select("id,full_name"),
      ]);
      return {
        properties: properties.data ?? [],
        leads: leads.data ?? [],
        activities: activities.data ?? [],
        profiles: profiles.data ?? [],
      };
    },
  });

  const {
    byStatus, bySource, byStage, perAgent, activityByWeek, won, lost, qualified, conversion, sold, rented, expired, active, sources, newProperties, newLeads,
  } = reportSummary(
    { properties: data?.properties ?? [], leads: data?.leads ?? [], activities: data?.activities ?? [], profiles: data?.profiles ?? [] },
    { period, from, to, agentId, source, txKind },
  );

  return (
    <>
      <PageHeader
        title="Rapoarte"
        description="Performanța portofoliului, a lead-urilor și a echipei."
      />

      {isAgencyAdmin ? (
        <Tabs value={view} onValueChange={(v) => setView(v as "summary" | "team")}>
          <div className="scrollbar-hidden max-w-full overflow-x-auto">
            <TabsList className="w-max">
              <TabsTrigger value="summary">Rezumat</TabsTrigger>
              <TabsTrigger value="team">Echipă și portofoliu</TabsTrigger>
            </TabsList>
          </div>
        </Tabs>
      ) : null}

      {isAgencyAdmin && view === "team" ? (
        <TeamPortfolioReport />
      ) : (
      <>

      <div data-tour="reports-filters" className="panel flex flex-wrap items-end gap-3 rounded-[14px] p-4 sm:p-5">
        <div className="w-full min-w-0 space-y-1">
          <p className="text-[13px] text-muted-foreground">Perioadă</p>
          <Tabs value={period} onValueChange={(v) => setPeriod(v as PeriodOption)}>
            <div className="scrollbar-hidden max-w-full overflow-x-auto">
              <TabsList data-tour="reports-period" variant="segmented" className="w-max">
                <TabsTrigger value="month">Luna asta</TabsTrigger>
                <TabsTrigger value="3months">Ultimele 3 luni</TabsTrigger>
                <TabsTrigger value="6months">Ultimele 6 luni</TabsTrigger>
                <TabsTrigger value="year">Anul</TabsTrigger>
                <TabsTrigger value="custom">Interval custom</TabsTrigger>
              </TabsList>
            </div>
          </Tabs>
        </div>
        {period === "custom" ? (
          <>
            <div className="space-y-1">
              <p className="text-[13px] text-muted-foreground">De la</p>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <p className="text-[13px] text-muted-foreground">Până la</p>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </>
        ) : null}
        <div className="w-full space-y-1 sm:w-auto">
          <p className="text-[13px] text-muted-foreground">Agent</p>
          <Select value={agentId} onValueChange={setAgentId}>
            <SelectTrigger className="h-11 w-full rounded-[10px] sm:h-10 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toți agenții</SelectItem>
              {(data?.profiles ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full space-y-1 sm:w-auto">
          <p className="text-[13px] text-muted-foreground">Sursă</p>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger className="h-11 w-full rounded-[10px] sm:h-10 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toate</SelectItem>
              {sources.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full space-y-1 sm:w-auto">
          <p className="text-[13px] text-muted-foreground">Tip tranzacție</p>
          <Select value={txKind} onValueChange={setTxKind}>
            <SelectTrigger className="h-11 w-full rounded-[10px] sm:h-10 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toate</SelectItem>
              {Object.entries(transactionLabels).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div data-tour="reports-kpis" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Proprietăți active"
          value={active}
          hint={`${newProperties} noi în perioadă`}
          icon={Building2}
        />
        <KpiCard
          label="Lead-uri noi"
          value={newLeads}
          tone="accent"
          hint={`${qualified} calificate`}
          icon={Flame}
        />
        <KpiCard
          label="Rată conversie"
          value={`${conversion}%`}
          hint={`${won} câștigate · ${lost} pierdute`}
          tone="success"
          icon={TrendingUp}
        />
        <KpiCard
          label="Vândute / Închiriate"
          value={`${sold} / ${rented}`}
          hint={`${expired} expirate`}
          tone="info"
          icon={Handshake}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="panel min-w-0 rounded-[14px]">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 data-tour="reports-status" className="text-base font-bold">Proprietăți după status</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadCsv("proprietati-status.csv", byStatus)}
            >
              <Download className="size-3.5" /> CSV
            </Button>
          </div>
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={byStatus}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={95}
                >
                  {byStatus.map((_, i) => (
                    <Cell key={i} fill={pieColors[i % pieColors.length]} />
                  ))}
                </Pie>
                <Legend />
                <ReTooltip
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel min-w-0 rounded-[14px]">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 data-tour="reports-source" className="text-base font-bold">Lead-uri după sursă</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadCsv("leaduri-sursa.csv", bySource)}
            >
              <Download className="size-3.5" /> CSV
            </Button>
          </div>
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={bySource}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={95}
                >
                  {bySource.map((_, i) => (
                    <Cell key={i} fill={pieColors[i % pieColors.length]} />
                  ))}
                </Pie>
                <Legend />
                <ReTooltip
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel min-w-0 rounded-[14px]">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 data-tour="reports-funnel" className="text-base font-bold">Funnel lead-uri pe etape</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadCsv("leaduri-etape.csv", byStage)}
            >
              <Download className="size-3.5" /> CSV
            </Button>
          </div>
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byStage} layout="vertical">
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  horizontal={false}
                />
                <XAxis type="number" fontSize={12} tick={{ fill: "var(--color-muted-foreground)" }} tickLine={false} axisLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  fontSize={12} tick={{ fill: "var(--color-muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                  width={90}
                />
                <ReTooltip
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar
                  dataKey="leaduri"
                  name="Lead-uri"
                  fill="var(--color-chart-1)"
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel min-w-0 rounded-[14px]">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 data-tour="reports-activity" className="text-base font-bold">Activitate pe săptămâni</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadCsv("activitate-saptamani.csv", activityByWeek)}
            >
              <Download className="size-3.5" /> CSV
            </Button>
          </div>
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activityByWeek}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis dataKey="week" fontSize={12} tick={{ fill: "var(--color-muted-foreground)" }} tickLine={false} axisLine={false} />
                <YAxis fontSize={12} tick={{ fill: "var(--color-muted-foreground)" }} tickLine={false} axisLine={false} width={28} />
                <ReTooltip
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="apeluri"
                  name="Apeluri"
                  stroke="var(--color-chart-1)"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="intalniri"
                  name="Întâlniri"
                  stroke="var(--color-chart-2)"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="vizionari"
                  name="Vizionări"
                  stroke="var(--color-chart-3)"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="task"
                  name="Task-uri"
                  stroke="var(--color-chart-4)"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="panel overflow-hidden rounded-[14px]">
        <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
          <div>
            <h2 className="text-base font-bold">Activitatea agenților</h2>
            <p className="text-[13px] text-muted-foreground">
              Comparativ pe perioada și filtrele selectate.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => downloadCsv("agenti.csv", perAgent)}>
            <Download className="size-3.5" /> CSV
          </Button>
        </div>
        {perAgent.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            Nu există agenți în agenție pentru intervalul selectat.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-surface">
                <TableHead>Agent</TableHead>
                <TableHead className="text-right">Proprietăți</TableHead>
                <TableHead className="text-right">Lead-uri</TableHead>
                <TableHead className="text-right">Vizionări</TableHead>
                <TableHead className="text-right">Activități</TableHead>
                <TableHead className="text-right">Tranzacții</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {perAgent.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">
                    <span className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {a.name.slice(0, 2).toUpperCase()}
                      </span>
                      {a.name}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{a.proprietati}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.leaduri}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.vizionari}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.activitati}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {a.tranzactii}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      </>
      )}
    </>
  );
}
