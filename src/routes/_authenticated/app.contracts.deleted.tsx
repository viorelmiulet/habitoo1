// CR6: „Contracte șterse” — numai pentru administratorul agenției: data, cine a șters, cine a cerut, motivul,
// PDF-ul păstrat și restaurarea. Serverul verifică dreptul la fiecare cerere.
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { FileDown, RotateCcw, Trash2 } from "lucide-react";
import { appHead } from "@/components/app/app-head";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { EmptyState } from "@/components/app/EmptyState";
import { ListSkeleton } from "@/components/app/LoadingState";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { deletedContractDocumentUrl, listDeletedContracts, restoreContract } from "@/lib/contracts.functions";
import { contractNumberSaid, type DeletedContractRow } from "@/lib/contracts/deletion";
import { contractKindLabels, contractStatusLabels, contractStatusTone } from "@/lib/contracts/templates";
import { commaDiacritics } from "@/lib/contracts/printed";

export const Route = createFileRoute("/_authenticated/app/contracts/deleted")({
  head: () => {
    const title = "Habitoo CRM — contracte șterse";
    const description = "Contractele șterse ale agenției, cu data, motivul și restaurarea.";
    const head = appHead(title);
    return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  component: DeletedContractsPage,
});

function DeletedContractsPage() {
  const fetchDeleted = useServerFn(listDeletedContracts);
  const runRestore = useServerFn(restoreContract);
  const runDocument = useServerFn(deletedContractDocumentUrl);
  const queryClient = useQueryClient();
  const [restoring, setRestoring] = useState<DeletedContractRow | null>(null);
  const deleted = useQuery({ queryKey: ["contracts-deleted"], queryFn: () => fetchDeleted(), retry: false });
  const restore = useMutation({
    mutationFn: (id: string) => runRestore({ data: { id } }),
    onSuccess: () => {
      toast.success("Contractul a fost restaurat.");
      void queryClient.invalidateQueries({ queryKey: ["contracts-deleted"] });
      void queryClient.invalidateQueries({ queryKey: ["contracts"] });
    },
    onError: (e: Error) => toastError(e),
  });
  const openDocument = async (id: string) => {
    try {
      const { url } = await runDocument({ data: { id } });
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toastError(e as Error);
    }
  };
  const rows = deleted.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        backTo="/app/contracts"
        backLabel="Toate documentele"
        title="Contracte șterse"
        description="Contractele șterse rămân păstrate aici și pot fi restaurate. Le vede numai administratorul agenției."
      />
      <SectionCard title="Șterse" flush>
        {deleted.isLoading ? (
          <div className="p-5"><ListSkeleton rows={4} /></div>
        ) : deleted.isError ? (
          <p role="alert" className="p-5 text-sm text-destructive">{deleted.error instanceof Error ? deleted.error.message : "Contractele șterse nu au putut fi citite."}</p>
        ) : rows.length === 0 ? (
          <div className="p-5"><EmptyState icon={Trash2} title="Niciun contract șters" description="Contractele șterse de administrator apar aici." /></div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((c) => (
              <li key={c.id} data-testid="deleted-contract" className="grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:px-5">
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold">{commaDiacritics(c.title)}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {contractKindLabels[c.kind] ?? c.kind} · {contractNumberSaid(c)}
                    {c.clientName ? ` · ${c.clientName}` : ""} · {c.partiesSigned}/{c.partiesTotal} semnături
                  </p>
                  <p className="text-[13px]">
                    Șters la {formatDateTime(c.deletedAt)}{c.deletedByName ? ` de ${c.deletedByName}` : ""}
                    {c.requestedByName ? `, la cererea lui ${c.requestedByName}` : ""}.
                  </p>
                  {c.reason ? <p className="break-words text-[13px]"><span className="text-muted-foreground">Motiv:</span> {c.reason}</p> : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <StatusBadge dot tone={contractStatusTone[c.status] ?? "neutral"}>{contractStatusLabels[c.status] ?? c.status}</StatusBadge>
                    {c.docNumber != null ? (
                      <StatusBadge tone="neutral">{c.numberReleased ? "Număr eliberat" : "Număr păstrat"}</StatusBadge>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row [&>*]:h-11 sm:[&>*]:h-9">
                  {c.hasDocument ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => void openDocument(c.id)}><FileDown className="size-4" /> PDF</Button>
                  ) : null}
                  <Button type="button" size="sm" variant="outline" disabled={restore.isPending} onClick={() => setRestoring(c)}>
                    <RotateCcw className="size-4" /> Restaurează
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(open) => { if (!open) setRestoring(null); }}
        title="Restaurezi contractul?"
        description={restoring ? `„${commaDiacritics(restoring.title)}”, ${contractNumberSaid(restoring)}, revine în lista de contracte, iar linkurile lui de semnare funcționează din nou.` : undefined}
        confirmLabel="Restaurează"
        onConfirm={() => (restoring ? restore.mutateAsync(restoring.id) : undefined)}
      />
    </div>
  );
}
