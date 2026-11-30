import type * as React from "react";
import { PortalLogoStack } from "@/components/app/PortalLogo";
import { StatusBadge } from "@/components/app/StatusBadge";
import type { PortalCardStatus } from "@/lib/portals/portal-grid";
import { cn } from "@/lib/utils";

/** Clasele grilei: 1–2 carduri pe telefon, 3–4 pe desktop. */
export const PORTAL_GRID_CLASS = "grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/** Cardul unui portal din grilă: logo, nume, stare și rezumat; clicul deschide panoul. */
export function PortalGridCard({
  portalId, name, status, summary, selected = false, corner, onOpen,
}: {
  portalId: string;
  name: string;
  status: PortalCardStatus;
  summary: string[];
  selected?: boolean;
  /** Control suplimentar în colțul cardului (de exemplu bifa de activare din SuperAdmin). */
  corner?: React.ReactNode;
  onOpen: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Deschide setările ${name}`}
      data-portal-card={portalId}
      data-portal-state={status.key}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "panel min-w-0 cursor-pointer p-4 transition-shadow hover:shadow-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-gold",
        selected ? "border-gold ring-2 ring-gold/40" : "",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <PortalLogoStack
          portalId={portalId}
          name={name}
          size={32}
          className="shrink-0"
        />
        {corner}
      </div>
      <h3 className="mt-3 text-[15px] leading-6 font-semibold break-words">{name}</h3>
      <div data-portal-statuses className="mt-1 flex flex-wrap gap-2">
        <StatusBadge className="h-7 text-[13px]" tone={status.tone} dot>
          {status.label}
        </StatusBadge>
      </div>
      {summary.length ? (
        <ul data-portal-summary className="mt-2 space-y-0.5 text-[13px] leading-5 text-muted-foreground">
          {summary.map((line) => <li key={line}>{line}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
