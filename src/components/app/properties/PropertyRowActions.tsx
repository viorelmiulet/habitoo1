import { Link } from "@tanstack/react-router";
import { ArchiveRestore, ExternalLink, MoreVertical, Pencil, Send, Trash2 } from "lucide-react";
import { ClonePropertyMenuItem } from "@/components/app/properties/ClonePropertyMenuItem";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { neutralOfferReason } from "@/lib/neutral-offer";
import { offerSendReason } from "@/lib/offer-client";
import { cn } from "@/lib/utils";

type OfferRow = Parameters<typeof offerSendReason>[0] & Parameters<typeof neutralOfferReason>[0];
export type PropertyActionsRow = OfferRow & { id: string; title: string; reference: string | null; status: string };

/** Meniul de acțiuni al unui anunț: același în rândul din listă și pe card. */
export function PropertyRowActions({
  property: p, canManage, canDelete, unarchivePending = false, className,
  onSendOffer, onCollaboratorOffer, onClone, onUnarchive, onDelete,
}: {
  property: PropertyActionsRow;
  /** Dreptul de a șterge anunțul dă și clonarea, ca până acum. */
  canManage: boolean;
  canDelete: boolean;
  unarchivePending?: boolean;
  className?: string;
  onSendOffer: () => void;
  onCollaboratorOffer: () => void;
  onClone: () => void;
  onUnarchive: () => void;
  onDelete: () => void;
}) {
  const offerReason = offerSendReason(p);
  const neutralReason = neutralOfferReason(p);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Acțiuni pentru ${p.reference ?? p.title}`} className={cn("size-9 border border-transparent hover:border-border focus-visible:border-border", className)}>
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><Link to="/app/properties/$id" params={{ id: p.id }}><ExternalLink /> Deschide</Link></DropdownMenuItem>
        <DropdownMenuItem disabled={Boolean(offerReason)} title={offerReason ?? undefined} onSelect={onSendOffer}><Send /> Trimite oferta</DropdownMenuItem>
        <DropdownMenuItem disabled={Boolean(neutralReason)} title={neutralReason ?? undefined} onSelect={onCollaboratorOffer}><Send /> Trimite unui colaborator</DropdownMenuItem>
        {offerReason ? <p className="max-w-64 px-2 py-1 text-xs text-muted-foreground">{offerReason}</p> : null}
        <DropdownMenuItem asChild><a href={`/app/properties/${p.id}?edit=true`}><Pencil /> Editează</a></DropdownMenuItem>
        {canManage ? <ClonePropertyMenuItem onRequest={onClone} /> : null}
        <DropdownMenuItem asChild><a href={`/app/properties/${p.id}?tab=publishing`}><ExternalLink /> Publicare pe portaluri</a></DropdownMenuItem>
        {p.status === "archived" ? <DropdownMenuItem disabled={unarchivePending} onSelect={onUnarchive}><ArchiveRestore /> Dezarhivează</DropdownMenuItem> : null}
        {canDelete ? <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}><Trash2 /> Șterge</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
