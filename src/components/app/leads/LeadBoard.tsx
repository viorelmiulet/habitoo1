import { useRef, useState, type CSSProperties } from "react";
import { AlertCircle, CalendarClock, Pencil, Trash2 } from "lucide-react";
import { LeadAiBadges, type LeadAiBadgeInfo } from "@/components/app/ai/LeadAiAssist";
import { portalKeyOf } from "@/components/app/LeadStageTable";
import { PortalLogo } from "@/components/app/PortalLogo";
import { StatusBadge } from "@/components/app/StatusBadge";
import { UserAvatar } from "@/components/app/UserAvatar";
import { useFlipBoard, useMovedInto } from "@/components/motion";
import type { Tables } from "@/integrations/supabase/types";
import { formatMoney, relativeDays } from "@/lib/format";
import { leadStageLabels } from "@/lib/labels";
import { leadStageColor, leadWish } from "@/lib/lead-pipeline";
import { STAGGERED_ROWS } from "@/lib/property-list-row";
import { cn } from "@/lib/utils";

type Lead = Tables<"leads">;
type Stage = Lead["stage"];

const STALE_MS = 7 * 24 * 60 * 60 * 1000;
/** Lead fără nicio atingere de peste o săptămână. */
export function isStaleLead(lead: Pick<Lead, "last_interaction_at" | "created_at">) {
  const last = lead.last_interaction_at ?? lead.created_at;
  return last ? Date.now() - new Date(last).getTime() > STALE_MS : false;
}

export type LeadCardShared = {
  aiInfo?: Map<string, LeadAiBadgeInfo> | undefined;
  propertyTitle: (id: string) => string | undefined;
  agentName: (id: string | null) => string | null;
  canDelete: (lead: Lead) => boolean;
  onOpen: (lead: Lead) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
};

/** Cardul unui lead, după modelul aprobat (`V.lea`): numele, ce caută și sursa în culoarea etapei; restul rămâne la îndemână dedesubt. */
export function LeadCard({
  lead: l, index = 0, draggable = false, dragging = false, onDragStart, onDragEnd,
  aiInfo, propertyTitle, agentName, canDelete, onOpen, onEdit, onDelete,
}: LeadCardShared & { lead: Lead; index?: number; draggable?: boolean; dragging?: boolean; onDragStart?: () => void; onDragEnd?: () => void }) {
  const portalKey = portalKeyOf(l.source);
  const agent = agentName(l.assigned_to);
  const wish = leadWish(l, propertyTitle);
  const overdue = l.next_followup_at ? new Date(l.next_followup_at).getTime() < Date.now() : false;
  const staggered = index < STAGGERED_ROWS;
  return (
    <div
      data-tour="lead-open"
      data-flip-key={l.id}
      data-lead-card={l.id}
      role="button"
      tabIndex={0}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(l)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(l); } }}
      className={cn("hb-ld", !staggered && "hb-still", dragging && "opacity-40")}
      style={{ "--i": staggered ? index : 0, "--k": leadStageColor(l.stage) } as CSSProperties}
    >
      <b>{l.name}</b>
      <div className="hb-ld-acts">
        <button type="button" aria-label="Editează" title="Editează" className="hb-ld-b" onClick={(e) => { e.stopPropagation(); onEdit(l); }}>
          <Pencil className="size-4" aria-hidden />
        </button>
        {canDelete(l) ? (
          <button type="button" aria-label={`Șterge lead-ul ${l.name}`} title="Șterge lead-ul" className="hb-ld-b hover:text-destructive" onClick={(e) => { e.stopPropagation(); onDelete(l); }}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {wish ? <small>{wish}</small> : <small aria-hidden> </small>}
      <div className="hb-ld-tags">
        <span className="hb-tag inline-flex max-w-full items-center gap-1.5">
          {portalKey ? <PortalLogo portalId={portalKey} name={l.source ?? portalKey} size={14} /> : null}
          <span className="truncate">{l.source ?? "sursă necunoscută"}</span>
        </span>
        {isStaleLead(l) ? <span title="Fără activitate de peste o săptămână"><StatusBadge tone="warning">stagnat</StatusBadge></span> : null}
        {l.value ? <span className="text-sm font-extrabold">{formatMoney(l.value)}</span> : null}
        <LeadAiBadges info={aiInfo?.get(l.id)} />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <UserAvatar name={agent} className="size-6 text-[10px]" />
          <span className="truncate">{agent ?? "Neasignat"}</span>
        </span>
        <span className="shrink-0">{relativeDays(l.last_interaction_at)}</span>
      </div>
      {l.next_followup_at ? (
        <p className={cn("mt-2 flex items-center gap-1 text-[13px]", overdue ? "font-bold text-destructive" : "text-muted-foreground")}>
          {overdue ? <AlertCircle className="size-3.5" aria-hidden /> : <CalendarClock className="size-3.5" aria-hidden />}
          Follow-up: {relativeDays(l.next_followup_at)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Tabla pe etape: câte o coloană pentru fiecare etapă reală, cu culoarea și numărul ei.
 * Coloanele se derulează în interiorul zonei lor; un lead se mută trăgându-l în altă coloană.
 */
export function LeadBoard({
  stages, leads, onMove, ...card
}: LeadCardShared & { stages: readonly Stage[]; leads: readonly Lead[]; onMove: (lead: Lead, stage: Stage) => void }) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  // Doar prezentare: cardul mutat alunecă la noul loc, iar coloana care îl primește se luminează scurt.
  const boardRef = useRef<HTMLDivElement>(null);
  useFlipBoard(boardRef, leads.map((l) => `${l.id}:${l.stage}`).join("|"));
  const movedInto = useMovedInto(Object.fromEntries(leads.map((l) => [l.id, l.stage])));
  let shown = 0;
  return (
    <div ref={boardRef} className="hb-kb" style={{ "--n": stages.length } as CSSProperties}>
      {stages.map((stage) => {
        const items = leads.filter((l) => l.stage === stage);
        const total = items.reduce((sum, l) => sum + (l.value ?? 0), 0);
        return (
          <section
            key={stage}
            data-stage={stage}
            data-drop={over === stage && dragId !== null ? "" : undefined}
            aria-label={`${leadStageLabels[stage]}, ${items.length}`}
            className={cn(movedInto.target === stage && "col-flash")}
            style={{ "--k": leadStageColor(stage) } as CSSProperties}
            onDragOver={(e) => { e.preventDefault(); if (over !== stage) setOver(stage); }}
            onDragLeave={() => setOver((s) => (s === stage ? null : s))}
            onDrop={() => {
              const lead = leads.find((l) => l.id === dragId);
              setOver(null);
              setDragId(null);
              if (lead) onMove(lead, stage);
            }}
          >
            <h2>{leadStageLabels[stage]}<span>{items.length}</span></h2>
            {total > 0 ? <p className="hb-kb-sum">{formatMoney(total)}</p> : null}
            {items.map((l) => (
              <LeadCard
                key={l.id}
                lead={l}
                index={shown++}
                draggable
                dragging={dragId === l.id}
                onDragStart={() => setDragId(l.id)}
                onDragEnd={() => { setDragId(null); setOver(null); }}
                {...card}
              />
            ))}
            {items.length === 0 ? <p className="hb-kb-none">Nimic în „{leadStageLabels[stage]}”. Trage un lead aici.</p> : null}
          </section>
        );
      })}
    </div>
  );
}
