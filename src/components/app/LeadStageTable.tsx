import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import type { LeadAiBadgeInfo } from "@/components/app/ai/LeadAiAssist";
import { PortalLogo, hasPortalLogo } from "@/components/app/PortalLogo";
import { StatusBadge } from "@/components/app/StatusBadge";
import { UserAvatar } from "@/components/app/UserAvatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LEAD_INTENT_LABELS, type LeadIntent } from "@/lib/ai/lead-assist/schema";
import { relativeDays } from "@/lib/format";
import {
  LEAD_SORTS,
  LEAD_SORT_LABELS,
  leadAiStates,
  leadDateOf,
  leadSortColumn,
  nextLeadSort,
  sortLeads,
  type LeadSort,
  type LeadSortColumn,
} from "@/lib/lead-pipeline";
import { cn } from "@/lib/utils";

type Lead = Tables<"leads">;

/** Prezentare: potrivește o sursă textuală cu un portal care are logo local. */
const SOURCE_PORTAL_KEYS = ["storia", "olx", "imobiliare_ro", "imobiliare", "publi24", "clickimob", "imospot", "homepitch", "imove"];

export function portalKeyOf(source: string | null): string | null {
  if (!source) return null;
  const s = source.toLowerCase().replace(/[\s.-]/g, "_");
  for (const key of SOURCE_PORTAL_KEYS) {
    if (s.includes(key)) {
      const normalized = key === "imobiliare" ? "imobiliare_ro" : key;
      return hasPortalLogo(normalized) ? normalized : null;
    }
  }
  return null;
}

type Props = {
  /** Lead-urile etapei, deja trecute prin filtrele de sus. */
  leads: readonly Lead[];
  stageLabel: string;
  sort: LeadSort;
  onSortChange: (sort: LeadSort) => void;
  /** Pe telefon: carduri compacte în loc de tabel. */
  compact: boolean;
  aiInfo: ReadonlyMap<string, LeadAiBadgeInfo> | undefined;
  propertyTitle: (propertyId: string) => string | undefined;
  agentName: (agentId: string | null) => string | null;
  canDelete: (lead: Lead) => boolean;
  onOpen: (lead: Lead) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
};

const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted sm:size-8";
const dash = <span className="text-muted-foreground">—</span>;

function intentLabel(info: LeadAiBadgeInfo | undefined): string | null {
  if (!info?.intent || info.intent === "other") return null;
  return LEAD_INTENT_LABELS[info.intent as LeadIntent] ?? null;
}

/**
 * O singură etapă filtrată: lead-urile pe toată lățimea, ca tabel sortabil
 * (sau carduri compacte pe telefon). Click pe rând deschide lead-ul.
 */
export function LeadStageTable({ leads, stageLabel, sort, onSortChange, compact, aiInfo, propertyTitle, agentName, canDelete, onOpen, onEdit, onDelete }: Props) {
  const rows = sortLeads(leads, sort, (l) => aiInfo?.get(l.id)?.score);
  const activeColumn = leadSortColumn(sort);
  const ascending = sort === "date_asc" || sort === "score_asc" || sort === "name";

  const source = (l: Lead) => {
    const key = portalKeyOf(l.source);
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {key ? <PortalLogo portalId={key} name={l.source ?? key} size={16} /> : null}
        <span className="truncate">{l.source ?? "sursă necunoscută"}</span>
      </span>
    );
  };
  const aiState = (l: Lead) => {
    const states = leadAiStates(aiInfo?.get(l.id));
    if (states.length === 0) return null;
    return (
      <span className="flex flex-wrap gap-1">
        {states.map((s) => <StatusBadge key={s.label} tone={s.tone}>{s.label}</StatusBadge>)}
      </span>
    );
  };
  const score = (l: Lead) => {
    const info = aiInfo?.get(l.id);
    if (!info || info.score === null) return null;
    return (
      <span title={info.scoreReason ?? ""}>
        <StatusBadge tone={info.score > 70 ? "success" : "neutral"}>{info.score}/100</StatusBadge>
      </span>
    );
  };
  const actions = (l: Lead) => (
    <span className="inline-flex items-center">
      <button type="button" aria-label={`Editează lead-ul ${l.name}`} title="Editează" className={iconBtn}
        onClick={(e) => { e.stopPropagation(); onEdit(l); }}>
        <Pencil className="size-4" aria-hidden />
      </button>
      {canDelete(l) ? (
        <button type="button" aria-label={`Șterge lead-ul ${l.name}`} title="Șterge lead-ul" className={cn(iconBtn, "hover:text-destructive")}
          onClick={(e) => { e.stopPropagation(); onDelete(l); }}>
          <Trash2 className="size-4" aria-hidden />
        </button>
      ) : null}
    </span>
  );

  if (rows.length === 0) {
    return (
      <p data-lead-stage-view="empty" className="rounded-[14px] border border-dashed border-border bg-card px-3 py-8 text-center text-sm text-muted-foreground">
        Nimic în „{stageLabel}” cu filtrele alese.
      </p>
    );
  }

  if (compact) {
    return (
      <div data-lead-stage-view="cards" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{stageLabel} ({rows.length})</p>
          <Select value={sort} onValueChange={(v) => onSortChange(v as LeadSort)}>
            <SelectTrigger aria-label="Sortare" className="h-11 w-44 rounded-[10px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LEAD_SORTS.map((s) => <SelectItem key={s} value={s}>{LEAD_SORT_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <ul className="space-y-2">
          {rows.map((l) => {
            const agent = agentName(l.assigned_to);
            const intent = intentLabel(aiInfo?.get(l.id));
            const state = aiState(l);
            const sc = score(l);
            return (
              <li key={l.id} data-lead-row={l.id} data-tour="lead-open" onClick={() => onOpen(l)}
                className="cursor-pointer rounded-xl border border-border bg-card px-3 py-2 transition hover:border-primary/40">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
                  <button type="button" className="min-w-0 truncate text-left text-[15px] font-bold">{l.name}</button>
                  {actions(l)}
                </div>
                {l.property_id ? <p className="truncate text-[13px] text-muted-foreground">{propertyTitle(l.property_id) ?? "Proprietate"}</p> : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {source(l)}
                  {state}
                  {sc ? <span className="inline-flex items-center gap-1">Scor AI {sc}</span> : null}
                  {intent ? <StatusBadge tone="neutral">{intent}</StatusBadge> : null}
                </div>
                <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs text-muted-foreground">
                  <span className="truncate">{agent ?? "Neasignat"}</span>
                  <span>{relativeDays(leadDateOf(l))}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const sortHeader = (column: LeadSortColumn, label: string) => {
    const active = activeColumn === column;
    const Icon = !active ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
    return (
      <th scope="col" aria-sort={active ? (ascending ? "ascending" : "descending") : "none"} className="px-3 py-2.5 text-left font-semibold">
        <button type="button" onClick={() => onSortChange(nextLeadSort(sort, column))}
          className={cn("inline-flex items-center gap-1 rounded-md hover:text-foreground", active && "text-foreground")}>
          {label}
          <Icon className="size-3.5" aria-hidden />
        </button>
      </th>
    );
  };
  const th = "px-3 py-2.5 text-left font-semibold";
  const td = "px-3 py-2 align-middle";

  return (
    <div data-lead-stage-view="table" className="overflow-x-auto rounded-[14px] border border-border bg-card">
      <table className="w-full min-w-[980px] text-sm">
        <caption className="sr-only">Lead-uri în etapa „{stageLabel}” ({rows.length})</caption>
        <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
          <tr>
            {sortHeader("name", "Nume")}
            <th scope="col" className={th}>Proprietate</th>
            <th scope="col" className={th}>Sursă</th>
            <th scope="col" className={th}>Stare AI</th>
            {sortHeader("score", "Scor AI")}
            <th scope="col" className={th}>Intenție</th>
            <th scope="col" className={th}>Agent</th>
            {sortHeader("date", "Dată")}
            <th scope="col" className={cn(th, "text-right")}>Acțiuni</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => {
            const agent = agentName(l.assigned_to);
            const title = l.property_id ? (propertyTitle(l.property_id) ?? "Proprietate") : null;
            return (
              <tr key={l.id} data-lead-row={l.id} data-tour="lead-open" onClick={() => onOpen(l)}
                className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/60">
                <td className={cn(td, "max-w-52")}>
                  <button type="button" className="block max-w-full truncate text-left font-bold" title={l.name}>{l.name}</button>
                </td>
                <td className={cn(td, "max-w-64")}>
                  {title ? <span className="block truncate text-muted-foreground" title={title}>{title}</span> : dash}
                </td>
                <td className={cn(td, "max-w-44")}>{source(l)}</td>
                <td className={td}>{aiState(l) ?? dash}</td>
                <td className={td}>{score(l) ?? dash}</td>
                <td className={td}>{intentLabel(aiInfo?.get(l.id)) ?? dash}</td>
                <td className={cn(td, "max-w-44")}>
                  <span className="flex min-w-0 items-center gap-1.5">
                    <UserAvatar name={agent} className="size-6 text-[10px]" />
                    <span className="truncate">{agent ?? "Neasignat"}</span>
                  </span>
                </td>
                <td className={cn(td, "whitespace-nowrap text-muted-foreground")}>{relativeDays(leadDateOf(l))}</td>
                <td className={cn(td, "text-right")}>{actions(l)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
