import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SELF_DELETION_KIND_LABEL, SELF_DELETION_STATUS_LABEL, selfDeletionNextStep, type SelfDeletionRequestRow } from "@/lib/account-self-deletion";
import { cancelAccountDeletionRequest, listAccountDeletionRequests } from "@/lib/account-self-deletion.functions";
import { romanianDay } from "@/lib/ai-consent";

/**
 * IP2 — cererile „Șterge contul” făcute din aplicația de telefon. Apare numai când există cel puțin una.
 * O cerere în așteptare poate fi anulată la cererea omului: contul redevine activ.
 */
export function AccountDeletionRequests() {
  const fetchRequests = useServerFn(listAccountDeletionRequests);
  const cancel = useServerFn(cancelAccountDeletionRequest);
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<SelfDeletionRequestRow | null>(null);
  const { data } = useQuery({ queryKey: ["superadmin", "account-deletion-requests"], queryFn: () => fetchRequests() });
  const cancelling = useMutation({
    mutationFn: (id: string) => cancel({ data: { id, note: null } }),
    onSuccess: () => {
      toast.success("Cererea a fost anulată. Contul este din nou activ.");
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Cererea nu a putut fi anulată."),
  });

  const rows = data ?? [];
  if (!rows.length) return null;
  return (
    <section aria-labelledby="deletion-requests-title" className="rounded-[14px] border border-border bg-card p-4">
      <h2 id="deletion-requests-title" className="text-base font-semibold text-foreground">
        Cereri de ștergere a contului
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Făcute din aplicația de telefon, din Cont → „Șterge contul”. Accesul este deja închis.</p>
      <ul className="mt-3 divide-y divide-border">
        {rows.map((row) => {
          const next = selfDeletionNextStep(row);
          return (
            <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  {row.name ?? "Cont șters"}
                  {row.agencyName ? <span className="font-normal text-muted-foreground"> · {row.agencyName}</span> : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {SELF_DELETION_KIND_LABEL[row.kind]} · {SELF_DELETION_STATUS_LABEL[row.status]} · cerută pe {romanianDay(row.requestedAt)}, termen {romanianDay(row.deadlineAt)}
                </p>
                {row.email ? <p className="truncate text-sm text-muted-foreground">{row.email}</p> : null}
                {next ? <p className="mt-1 text-sm text-foreground">{next}</p> : null}
              </div>
              {row.status === "pending" || row.status === "failed" ? (
                <Button variant="outline" className="h-11 shrink-0" onClick={() => setAsking(row)}>
                  Anulează cererea
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <AlertDialog open={asking !== null} onOpenChange={(open) => (open ? undefined : setAsking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Anulezi cererea de ștergere?</AlertDialogTitle>
            <AlertDialogDescription>
              {asking?.kind === "sole_admin"
                ? `Contul ${asking?.name ?? ""} redevine activ, iar agenția ${asking?.agencyName ?? ""} repornește în starea dinaintea cererii. Anulează numai la cererea omului.`
                : `Contul ${asking?.name ?? ""} redevine activ și poate intra din nou. Anulează numai la cererea omului.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling.isPending}>Renunță</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelling.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (asking) cancelling.mutate(asking.id);
              }}
            >
              {cancelling.isPending ? "Se anulează…" : "Da, anulează cererea"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
