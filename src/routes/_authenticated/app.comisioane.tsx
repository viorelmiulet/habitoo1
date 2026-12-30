import { ListSkeleton } from "@/components/app/LoadingState";
import { StatusButton } from "@/components/motion";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-session";
import { propertyTypeLabels, transactionLabels } from "@/lib/labels";
import { formatMoney } from "@/lib/format";
import { useFilterList } from "@/hooks/use-list-state";
import { validateListSearch } from "@/lib/list-state";
import { appHead } from "@/components/app/app-head";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SlidersHorizontal } from "lucide-react";
import {
  COMMISSION_CURRENCIES,
  canEditCommission,
  commissionPayerLabels,
  commissionStatusLabels,
  emptyCommissionForm,
  prefillFromContract,
  prefillFromProperty,
  toCommissionPayload,
  type CommissionForm,
} from "@/lib/commissions";
import { CommissionReports } from "@/components/app/CommissionReports";
import { CommissionCurrencySelect } from "@/components/app/CommissionCurrencySelect";
import { CommissionExportButton } from "@/components/app/CommissionExportButton";
import { readCommissions } from "@/lib/commissions-data";
import { convertCommissionAmount, reportKpis, type DisplayCurrency } from "@/lib/commissions-reports";
import { getRonEurRate } from "@/lib/commissions-rates.functions";
import { resolveCommissionSaveRate } from "@/lib/commission-save-rate";

const searchSchema = z.object({
  from: z.string().optional(), to: z.string().optional(), agent: z.string().optional(), kind: z.string().optional(), ptype: z.string().optional(), status: z.string().optional(), tab: z.string().optional(),
  nou: z.coerce.boolean().optional(),
  proprietate: z.string().uuid().optional(),
  contract: z.string().uuid().optional(),
});

export const Route = createFileRoute("/_authenticated/app/comisioane")({
  validateSearch: searchSchema,
  head: () => ({ ...appHead("Habitoo CRM — comisioane"), meta: [...appHead("Habitoo CRM — comisioane").meta, { name: "description", content: "Comisioanele agenției, rapoarte și exporturi Excel, CSV și PDF." }, { property: "og:title", content: "Habitoo CRM — comisioane" }, { property: "og:description", content: "Comisioane și rapoarte ale agenției." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: CommissionsPage,
});

const NONE = "__none";
const ALL = "__all";
const statusTone: Record<string, "warning" | "success" | "neutral"> = {
  pending: "warning",
  collected: "success",
  cancelled: "neutral",
};
const PROPERTY_FIELDS =
  "id,reference,title,city,transaction_kind,property_type,owner_contact_id,price,sale_price,rent_price,currency,sale_currency,rent_currency,commission,assigned_to";

const commissionListDefaults = { from: "", to: "", agent: ALL, kind: ALL, ptype: ALL, status: ALL, tab: "lista" };

function CommissionsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: user } = useCurrentUser();
  const orgId = user?.organization?.id;
  const userId = user?.userId ?? "";
  const isAdmin = user?.role === "agency_admin";

  const persisted = useFilterList("commissions", user?.userId, commissionListDefaults, search,
    (next) => { void navigate({ to: "/app/comisioane", search: next, replace: true, resetScroll: false }); });
  const filters = persisted.state;
  const setFilters = (value: typeof filters) => { void navigate({ to: "/app/comisioane", search: { ...search, ...value }, replace: true, resetScroll: false }); };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CommissionForm>(() => emptyCommissionForm(""));
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [currency, setCurrency] = useState<DisplayCurrency>("EUR");
  const tab = persisted.state.tab;
  const setTab = (value: "lista" | "rapoarte") => persisted.set("tab", value);

  const refs = useQuery({
    queryKey: ["commission-refs", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      if (!orgId) throw new Error("Agenția nu este configurată.");
      const [profiles, properties, contacts] = await Promise.all([
        supabase.from("profiles").select("id,full_name").eq("organization_id", orgId).order("full_name"),
        supabase.from("properties").select("id,reference,title,city").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(1000),
        supabase.from("contacts").select("id,first_name,last_name").eq("organization_id", orgId).order("first_name").limit(2000),
      ]);
      return { profiles: profiles.data ?? [], properties: properties.data ?? [], contacts: contacts.data ?? [] };
    },
  });

  const list = useQuery({
    queryKey: ["commissions", orgId, userId, isAdmin, filters],
    enabled: !!orgId,
    queryFn: async () => {
      if (!orgId) throw new Error("Agenția nu este configurată.");
      return readCommissions(filters, { orgId, userId, isAdmin });
    },
  });

  // Precompletare din proprietate sau contract (?nou=1&proprietate=… / &contract=…).
  useEffect(() => {
    if (!search.nou || !userId) return;
    let cancelled = false;
    (async () => {
      let next = emptyCommissionForm(userId);
      if (search.contract) {
        const { data: c } = await supabase.from("contracts").select("property_id,contact_id,price,currency,commission").eq("id", search.contract).maybeSingle();
        if (c) {
          const { data: p } = c.property_id
            ? await supabase.from("properties").select(PROPERTY_FIELDS).eq("id", c.property_id).maybeSingle()
            : { data: null };
          next = prefillFromContract(next, c, p);
        } else {
          // CR6: contractul din link a fost șters între timp; comisionul se completează de mână.
          const { data: gone } = await supabase.rpc("contract_is_deleted", { _contract_id: search.contract });
          if (gone === true && !cancelled) toast.info("Contract șters. Completează comisionul de mână.");
        }
      } else if (search.proprietate) {
        const { data: p } = await supabase.from("properties").select(PROPERTY_FIELDS).eq("id", search.proprietate).maybeSingle();
        if (p) {
          next = prefillFromProperty(next, p);
          if (isAdmin && p.assigned_to) next.agent_id = p.assigned_to;
        }
      }
      if (cancelled) return;
      setEditingId(null);
      setForm(next);
      setOpen(true);
      navigate({ to: "/app/comisioane", search: {}, replace: true });
    })();
    return () => { cancelled = true; };
  }, [search.nou, search.contract, search.proprietate, userId, isAdmin, navigate]);

  const names = useMemo(() => new Map((refs.data?.profiles ?? []).map((p) => [p.id, p.full_name ?? "—"])), [refs.data]);
  const props = useMemo(() => new Map((refs.data?.properties ?? []).map((p) => [p.id, p])), [refs.data]);
  const rows = list.data ?? [];
  const totals = reportKpis(rows, currency);
  const prepareExport = async (ext: "xlsx" | "csv") => {
    if (!orgId) throw new Error("Agenția nu este configurată.");
    const snapshot = { ...filters };
    const selected = await readCommissions(snapshot, { orgId, userId, isAdmin });
    const { commissionFilename, commissionExportMatrix, commissionCsv, commissionXlsx } = await import("@/lib/commissions-export");
    const exportNames = { agents: names, properties: new Map((refs.data?.properties ?? []).map(p => [p.id, `${p.reference ?? ""} ${p.title ?? ""}`.trim()])), contacts: new Map((refs.data?.contacts ?? []).map(c => [c.id, `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim()])) };
    return { filename: commissionFilename(snapshot, user?.organization?.name ?? "Agenție", ext), blob: ext === "xlsx" ? await commissionXlsx(selected, exportNames, currency) : new Blob([commissionCsv(commissionExportMatrix(selected, exportNames, currency))], { type: "text/csv;charset=utf-8" }) };
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!orgId) throw new Error("Agenția nu este configurată.");
      const payload = toCommissionPayload({ ...form, agent_id: isAdmin ? form.agent_id : userId });
      if (!payload.agent_id) throw new Error("Alege agentul.");
      // Keep the saved historical rate unless the transaction date changes.
      const existing = editingId ? rows.find(r => r.id === editingId) : undefined;
      const resolved = await resolveCommissionSaveRate(payload.transaction_date, existing,
        date => getRonEurRate({ data: { date } }));
      const rateFields = { ron_to_eur_rate: resolved?.rate ?? null, rate_source: resolved?.source ?? null };
      if (editingId) {
        const { error } = await supabase.from("commissions").update({ ...payload, ...rateFields }).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("commissions").insert({ ...payload, ...rateFields, organization_id: orgId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Comision actualizat" : "Comision adăugat");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["commissions"] });
      qc.invalidateQueries({ queryKey: ["commission-reports"] });
    },
    onError: toastError,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("commissions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Comision șters");
      qc.invalidateQueries({ queryKey: ["commissions"] });
      qc.invalidateQueries({ queryKey: ["commission-reports"] });
    },
    onError: toastError,
  });

  const openNew = () => { setEditingId(null); setForm(emptyCommissionForm(userId)); setOpen(true); };
  const openEdit = (r: (typeof rows)[number]) => {
    setEditingId(r.id);
    setForm({
      agent_id: r.agent_id,
      transaction_date: r.transaction_date,
      transaction_kind: r.transaction_kind,
      property_type: r.property_type,
      property_id: r.property_id,
      contact_id: r.contact_id,
      location_text: r.location_text ?? "",
      transaction_value: String(r.transaction_value),
      agency_commission: String(r.agency_commission),
      agent_amount: String(r.agent_amount),
      currency: r.currency as CommissionForm["currency"],
      payer: r.payer as CommissionForm["payer"],
      status: r.status as CommissionForm["status"],
      collected_at: r.collected_at ?? "",
      notes: r.notes ?? "",
    });
    setOpen(true);
  };
  const set = <K extends keyof CommissionForm>(k: K, v: CommissionForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const activeFilterCount = [filters.from, filters.to, isAdmin && filters.agent !== ALL, filters.kind !== ALL, filters.ptype !== ALL, filters.status !== ALL].filter(Boolean).length;
  const renderFilterFields = () => (
    <>
        <div><Label>De la</Label><Input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></div>
        <div><Label>Până la</Label><Input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></div>
        {isAdmin ? (
          <FilterSelect label="Agent" value={filters.agent} onChange={(v) => setFilters({ ...filters, agent: v })}
            options={(refs.data?.profiles ?? []).map((p) => [p.id, p.full_name ?? "—"])} />
        ) : null}
        <FilterSelect label="Tranzacție" value={filters.kind} onChange={(v) => setFilters({ ...filters, kind: v })} options={Object.entries(transactionLabels)} />
        <FilterSelect label="Tip proprietate" value={filters.ptype} onChange={(v) => setFilters({ ...filters, ptype: v })} options={Object.entries(propertyTypeLabels)} />
        <FilterSelect label="Stare" value={filters.status} onChange={(v) => setFilters({ ...filters, status: v })} options={Object.entries(commissionStatusLabels)} />
    </>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Comisioane"
        description={isAdmin ? "Toate comisioanele agenției." : "Comisioanele tale."}
        actions={<Button data-tour="commission-new-open" onClick={openNew}><Plus className="size-4" /> Adaugă comision</Button>}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as "lista" | "rapoarte")}>
        <TabsList>
          {([["lista", "Comisioane"], ["rapoarte", "Rapoarte"]] as const).map(([key, label]) => (
            <TabsTrigger key={key} value={key} data-tour={`commissions-${key === "lista" ? "list" : "reports"}-tab`}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === "rapoarte" ? (
        <CommissionReports orgId={orgId} userId={userId} agencyName={user?.organization?.name ?? "Agenție"} isAdmin={isAdmin} profiles={refs.data?.profiles ?? []} currency={currency} onCurrencyChange={setCurrency} />
      ) : (
      <>
      <div className="rounded-[14px] border border-border bg-card p-4 sm:hidden">
        <Button type="button" variant="outline" className="h-11 w-full rounded-[10px]" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" /> Filtre ({activeFilterCount})
        </Button>
      </div>
      <div className="hidden gap-3 rounded-[14px] border border-border bg-card p-5 sm:grid sm:grid-cols-3 lg:grid-cols-6">
        {renderFilterFields()}
      </div>
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto">
          <SheetHeader><SheetTitle>Filtre</SheetTitle></SheetHeader>
          <div className="grid gap-3 px-4 py-2">{renderFilterFields()}</div>
          <SheetFooter className="flex-col gap-2">
            <Button className="h-11 w-full" onClick={() => setFiltersOpen(false)}>Aplică</Button>
            <Button variant="outline" className="h-11 w-full" onClick={persisted.reset}>Resetează</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <div data-tour="commissions-export" className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="link" size="sm" className="h-11 px-1 text-sm font-semibold text-gold-dark sm:h-10" onClick={persisted.reset}><X className="size-4" /> Șterge filtre</Button>
        <CommissionCurrencySelect value={currency} onChange={setCurrency} />
        <CommissionExportButton prepare={prepareExport} disabled={list.isFetching || !!list.error || !orgId} />
      </div>
      {list.error ? <p role="alert" className="rounded-[12px] border border-destructive/40 bg-danger-tint p-3 text-sm text-destructive">Nu am putut încărca comisioanele și cursurile BNR. <Button variant="outline" size="sm" onClick={() => void list.refetch()}>Reîncearcă</Button></p> : null}
      {list.isLoading ? (
        <ListSkeleton rows={6} className="rounded-[14px] border border-border bg-card" />
      ) : rows.length === 0 ? (
        <EmptyState title="Niciun comision" description="Adaugă primul comision pentru o tranzacție încheiată." />
      ) : (
        <div className="overflow-hidden rounded-[14px] border border-border bg-card">
          <ul className="divide-y divide-border sm:hidden">
            {rows.map((r) => {
              const p = r.property_id ? props.get(r.property_id) : null;
              const editable = canEditCommission(r, userId, isAdmin);
              return (
                <li key={r.id} className="space-y-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p ? `${p.reference ?? ""} ${p.title ?? ""}`.trim() : r.location_text ?? "—"}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{r.transaction_date} · {transactionLabels[r.transaction_kind]} · {propertyTypeLabels[r.property_type] ?? r.property_type}{isAdmin ? ` · ${names.get(r.agent_id) ?? "—"}` : ""}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[13px]">
                    <div><p className="text-muted-foreground">Comision agenție</p><p className="text-sm font-semibold tabular-nums">{formatMoney(convertCommissionAmount(Number(r.agency_commission), r.currency, currency, r.ron_to_eur_rate), currency)}</p></div>
                    <div><p className="text-muted-foreground">Suma agentului</p><p className="text-sm font-semibold tabular-nums">{formatMoney(convertCommissionAmount(Number(r.agent_amount), r.currency, currency, r.ron_to_eur_rate), currency)}</p></div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge tone={statusTone[r.status] ?? "neutral"}>{commissionStatusLabels[r.status]}</StatusBadge>
                    {editable ? (
                      <div className="flex">
                        <Button size="icon" variant="ghost" className="size-11" aria-label="Modifică" onClick={() => openEdit(r)}><Pencil className="size-4" /></Button>
                        <Button size="icon" variant="ghost" className="size-11" aria-label="Șterge" onClick={() => setDeleteId(r.id)}><Trash2 className="size-4" /></Button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Alocat de admin — doar citire"><Lock className="size-3" /> Alocat</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                {isAdmin ? <TableHead>Agent</TableHead> : null}
                <TableHead>Tranzacție</TableHead>
                <TableHead>Proprietate / zonă</TableHead>
                <TableHead className="text-right">Comision agenție</TableHead>
                <TableHead className="text-right">Suma agentului</TableHead>
                <TableHead>Stare</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const p = r.property_id ? props.get(r.property_id) : null;
                const editable = canEditCommission(r, userId, isAdmin);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{r.transaction_date}</TableCell>
                    {isAdmin ? <TableCell>{names.get(r.agent_id) ?? "—"}</TableCell> : null}
                    <TableCell>{transactionLabels[r.transaction_kind]} · {propertyTypeLabels[r.property_type] ?? r.property_type}</TableCell>
                    <TableCell>{p ? `${p.reference ?? ""} ${p.title ?? ""}`.trim() : r.location_text ?? "—"}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">{formatMoney(convertCommissionAmount(Number(r.agency_commission), r.currency, currency, r.ron_to_eur_rate), currency)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">{formatMoney(convertCommissionAmount(Number(r.agent_amount), r.currency, currency, r.ron_to_eur_rate), currency)}</TableCell>
                    <TableCell><StatusBadge tone={statusTone[r.status] ?? "neutral"}>{commissionStatusLabels[r.status]}</StatusBadge></TableCell>
                    <TableCell className="habi-lane text-right whitespace-nowrap">
                      {editable ? (
                        <>
                          <Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => openEdit(r)}><Pencil className="size-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => setDeleteId(r.id)}><Trash2 className="size-4" /></Button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Alocat de admin — doar citire"><Lock className="size-3" /> Alocat</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border p-4 text-[13px] tabular-nums">
            <span className="text-muted-foreground">{rows.length} comisioane (fără cele anulate în totaluri)</span>
            <span><strong>{currency}:</strong> agenție {formatMoney(totals.agencyEur, currency)} · agenți {formatMoney(totals.agentEur, currency)} · încasat {formatMoney(totals.collectedEur, currency)} · de încasat {formatMoney(totals.pendingEur, currency)}</span>
          </div>
        </div>
      )}
      </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editingId ? "Modifică comisionul" : "Adaugă comision"}</DialogTitle></DialogHeader>
          <div data-tour="commission-form" className="grid gap-3 sm:grid-cols-2">
            {isAdmin ? (
              <FormSelect label="Agent" value={form.agent_id} onChange={(v) => set("agent_id", v)}
                options={(refs.data?.profiles ?? []).map((p) => [p.id, p.full_name ?? "—"])} />
            ) : null}
            <div><Label>Data tranzacției</Label><Input type="date" value={form.transaction_date} onChange={(e) => set("transaction_date", e.target.value)} /></div>
            <FormSelect label="Tip tranzacție" value={form.transaction_kind} onChange={(v) => set("transaction_kind", v as CommissionForm["transaction_kind"])} options={Object.entries(transactionLabels)} />
            <FormSelect label="Tip proprietate" value={form.property_type} onChange={(v) => set("property_type", v)} options={Object.entries(propertyTypeLabels)} />
            <FormSelect label="Proprietate din portofoliu (opțional)" value={form.property_id ?? NONE} onChange={(v) => set("property_id", v === NONE ? null : v)}
              options={[[NONE, "— Fără —"], ...(refs.data?.properties ?? []).map((p) => [p.id, `${p.reference ?? ""} ${p.title ?? ""}`.trim() || p.id] as [string, string])]} />
            <FormSelect label="Client din Contacte (opțional)" value={form.contact_id ?? NONE} onChange={(v) => set("contact_id", v === NONE ? null : v)}
              options={[[NONE, "— Fără —"], ...(refs.data?.contacts ?? []).map((c) => [c.id, `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "—"] as [string, string])]} />
            {!form.property_id ? (
              <div className="sm:col-span-2"><Label>Adresă / zonă</Label><Input value={form.location_text} onChange={(e) => set("location_text", e.target.value)} maxLength={300} /></div>
            ) : null}
            <div><Label>Valoarea tranzacției</Label><Input inputMode="decimal" value={form.transaction_value} onChange={(e) => set("transaction_value", e.target.value)} /></div>
            <FormSelect label="Moneda" value={form.currency} onChange={(v) => set("currency", v as CommissionForm["currency"])} options={COMMISSION_CURRENCIES.map((c) => [c, c])} />
            <div><Label>Comision încasat de agenție</Label><Input inputMode="decimal" value={form.agency_commission} onChange={(e) => set("agency_commission", e.target.value)} /></div>
            <div><Label>Suma agentului</Label><Input inputMode="decimal" value={form.agent_amount} onChange={(e) => set("agent_amount", e.target.value)} /></div>
            <FormSelect label="Cine plătește" value={form.payer} onChange={(v) => set("payer", v as CommissionForm["payer"])} options={Object.entries(commissionPayerLabels)} />
            <FormSelect label="Stare" value={form.status} onChange={(v) => set("status", v as CommissionForm["status"])} options={Object.entries(commissionStatusLabels)} />
            {form.status === "collected" ? (
              <div><Label>Data încasării</Label><Input type="date" value={form.collected_at} onChange={(e) => set("collected_at", e.target.value)} /></div>
            ) : null}
            <div className="sm:col-span-2"><Label>Note</Label><Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={4000} /></div>
          </div>
          <DialogFooter>
            <Button data-tour="commission-cancel" variant="outline" onClick={() => setOpen(false)}>Renunță</Button>
            <StatusButton onClick={() => save.mutate(undefined)} disabled={save.isPending} pending={save.isPending} failed={save.isError}>Salvează</StatusButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Ștergi comisionul?"
        description="Acțiunea nu poate fi anulată."
        confirmLabel="Șterge"
        onConfirm={() => { if (deleteId) remove.mutate(deleteId); setDeleteId(null); }}
      />
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <FormSelect label={label} value={value} onChange={onChange} options={[[ALL, "Toate"], ...options]} />;
}

function FormSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-10 rounded-[10px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
