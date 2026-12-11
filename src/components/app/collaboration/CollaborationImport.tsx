/**
 * CO2: importul unei oferte din Colaborare în portofoliu — butonul din detaliul ofertei, eticheta din listă,
 * nota de pe pagina anunțului importat și blocarea oferirii lui mai departe. Regulile sunt în baza de date (CO1).
 */
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Download, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDate } from "@/lib/format";
import { COLLABORATION_IMPORT_LOCKED_TEXT, type CollaborationImportResult, type CollaborationImportState } from "@/lib/collaboration-import";
import { getCollaborationImportStates, getPropertyCollaborationImport, importCollaborationOffer } from "@/lib/collaboration-import.functions";

const STATES_KEY = "collaboration-import-states";

/** Importurile active ale agenției mele (cheia ofertei → import): toate, pentru listă, sau al unei oferte. */
export function useCollaborationImportStates(offerId?: string) {
  const load = useServerFn(getCollaborationImportStates);
  return useQuery({
    queryKey: [STATES_KEY, offerId ?? "all"],
    queryFn: () => load({ data: offerId ? { offerId } : {} }),
  });
}

export function usePropertyCollaborationImport(propertyId: string | null | undefined, enabled = true) {
  const load = useServerFn(getPropertyCollaborationImport);
  return useQuery({
    queryKey: ["property-collaboration-import", propertyId],
    enabled: enabled && Boolean(propertyId),
    staleTime: 5 * 60_000,
    queryFn: () => load({ data: { propertyId: propertyId as string } }),
  });
}

/** Eticheta „Importat” din lista de oferte. */
export function CollaborationImportedBadge({ className = "" }: { className?: string }) {
  return <span className={`inline-flex w-fit items-center rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 text-xs font-bold text-success ${className}`}>Importat</span>;
}

function OpenProperty({ id }: { id: string }) {
  return <Button asChild className="h-11 w-full sm:h-10 sm:w-auto">
    <Link to="/app/properties/$id" params={{ id }}>Deschide anunțul<ArrowUpRight aria-hidden /></Link>
  </Button>;
}

/** Zona de import din detaliul unei oferte: buton + confirmare, apoi rezultatul sau importul deja făcut. */
export function CollaborationImportAction({ offerId }: { offerId: string }) {
  const states = useCollaborationImportStates(offerId);
  const run = useServerFn(importCollaborationOffer);
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ offerId: string; value: CollaborationImportResult } | null>(null);
  const mutation = useMutation({
    mutationFn: () => run({ data: { offerId } }),
    onSuccess: (value) => {
      setResult({ offerId, value });
      void queryClient.invalidateQueries({ queryKey: [STATES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["properties"] });
    },
  });
  const mine = result?.offerId === offerId ? result.value : null;
  const existing: CollaborationImportState | null = mine && !mine.created
    ? { propertyId: mine.propertyId, reference: mine.reference, importedByName: mine.importedByName, importedByMe: mine.importedByMe, importedAt: mine.importedAt, canOpen: mine.importedByMe }
    : (states.data?.[offerId] ?? null);
  const box = "rounded-xl border border-border bg-muted/40 p-3 text-sm";

  if (mine?.created) {
    return <div className={box} role="status">
      <p className="font-semibold">Oferta a fost importată în portofoliul tău.</p>
      <p className="mt-1 text-muted-foreground">Anunțul nou are referința <span className="font-semibold text-foreground">{mine.reference ?? "nouă"}</span>. Este activ și nepublicat; pozele apar treptat.</p>
      <div className="mt-3"><OpenProperty id={mine.propertyId} /></div>
    </div>;
  }
  if (existing) {
    return <div className={box}>
      <p className="font-semibold">Importat de {existing.importedByMe ? "tine" : existing.importedByName}, {formatDate(existing.importedAt)}</p>
      {existing.canOpen
        ? <div className="mt-3"><OpenProperty id={existing.propertyId} /></div>
        : <p className="mt-1 text-muted-foreground">Anunțul{existing.reference ? ` ${existing.reference}` : ""} este în portofoliul colegului tău.</p>}
    </div>;
  }
  if (states.isPending) return null;

  return <div className={box}>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <p className="min-w-0 text-muted-foreground">Adaugă oferta în portofoliul tău, ca anunț propriu pe care îl poți publica.</p>
      <Button type="button" variant="outline" className="h-11 w-full sm:h-10 sm:w-auto" disabled={mutation.isPending} onClick={() => setConfirming(true)}>
        <Download aria-hidden />{mutation.isPending ? "Se importă…" : "Importă în portofoliu"}
      </Button>
    </div>
    {mutation.error ? <p role="alert" className="mt-2 font-medium text-destructive">{mutation.error instanceof Error ? mutation.error.message : "Oferta nu a putut fi importată. Reîncearcă."}</p> : null}
    <AlertDialog open={confirming} onOpenChange={setConfirming}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Imporți oferta în portofoliu?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <ul className="list-disc space-y-1.5 pl-5 text-left text-sm text-muted-foreground">
              <li>Anunțul intră în portofoliul tău ca anunț nou, activ și nepublicat.</li>
              <li>Pozele apar treptat, în câteva minute.</li>
              <li>Agenția care deține anunțul este anunțată.</li>
              <li>Dacă oferta nu are locație exactă publică, pui tu poziția pe hartă înainte de publicare.</li>
            </ul>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Renunță</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate()}>Importă</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}

/** Nota de pe pagina anunțului importat. Nu apare la anunțurile obișnuite. */
export function PropertyCollaborationImportNote({ propertyId }: { propertyId: string }) {
  const note = usePropertyCollaborationImport(propertyId).data?.note;
  if (!note) return null;
  return <aside aria-label="Import din Colaborare" className="flex min-w-0 basis-full items-start gap-2 border-l-2 border-primary bg-muted px-3 py-3 text-sm leading-relaxed text-foreground">
    <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
    <div className="min-w-0 space-y-1 break-words">
      <p className="font-semibold">Importat din Colaborare de la {note.agencyName ?? "o agenție parteneră"}, {formatDate(note.importedAt)}</p>
      <p>Comision de colaborare afișat la import: {note.commissionPercent !== null ? `${String(note.commissionPercent).replace(".", ",")}%` : "nespecificat"}.</p>
      {note.terms ? <p className="whitespace-pre-line">Condiții de colaborare la import: {note.terms}</p> : null}
    </div>
  </aside>;
}

/** În locul opțiunii „Colaborare Habitoo” la un anunț importat: explicația, fără bifă. */
export function PropertyCollaborationGate({ locked, children }: { locked: boolean; children: ReactNode }) {
  if (!locked) return <>{children}</>;
  return <div className="min-h-14 min-w-0 rounded-[14px] border border-border bg-card p-3 text-sm">
    <p className="text-[15px] font-semibold leading-5">Colaborare Habitoo</p>
    <p className="mt-1 text-xs text-muted-foreground">{COLLABORATION_IMPORT_LOCKED_TEXT}</p>
  </div>;
}
