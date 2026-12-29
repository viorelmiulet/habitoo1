// CR6: ștergerea unui contract pe site. Administratorul agenției șterge după o singură întrebare; agentul cere
// ștergerea cu un motiv; cererea deschisă se vede pe fișă, cu răspunsul administratorului. Drepturile le aplică serverul.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import {
  decideContractDeletion, deleteContract, requestContractDeletion, withdrawContractDeletion,
} from "@/lib/contracts.functions";
import {
  DELETION_REASON_MAX, DELETION_REASON_MIN, deletionQuestion, reasonAccepted,
  type ContractDeletionInfo, type DeletionQuestionInput,
} from "@/lib/contracts/deletion";

function useRefresh(contractId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["contracts"] });
    void queryClient.invalidateQueries({ queryKey: ["contracts-deleted"] });
    void queryClient.invalidateQueries({ queryKey: ["contract", contractId] });
  };
}

/** Administratorul agenției: „Șterge contractul”, cu o singură întrebare de siguranță. */
export function DeleteContractButton({
  contractId, contract, onDeleted, compact = false,
}: { contractId: string; contract: DeletionQuestionInput; onDeleted?: () => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const run = useServerFn(deleteContract);
  const refresh = useRefresh(contractId);
  const question = deletionQuestion(contract);
  const remove = useMutation({
    mutationFn: () => run({ data: { id: contractId } }),
    onSuccess: () => { toast.success("Contractul a fost șters. Îl găsești în „Contracte șterse”."); refresh(); onDeleted?.(); },
    onError: (e: Error) => toastError(e),
  });
  return (
    <>
      {compact ? (
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
          aria-label={`Șterge contractul ${contract.title}`} onClick={() => setOpen(true)}>
          <Trash2 className="size-4" />
        </Button>
      ) : (
        <Button type="button" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
          <Trash2 className="size-4" /> Șterge contractul
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={question.title}
        description={<span data-testid="contract-delete-question" className="block space-y-2">{question.lines.map((line) => <span key={line} className="block">{line}</span>)}</span>}
        confirmLabel="Șterge contractul"
        destructive
        onConfirm={() => remove.mutateAsync()}
      />
    </>
  );
}

/** Agentul cu acces la contract: „Cere ștergerea”, cu motiv obligatoriu. */
export function RequestContractDeletionButton({ contractId, title }: { contractId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const run = useServerFn(requestContractDeletion);
  const refresh = useRefresh(contractId);
  const ask = useMutation({
    mutationFn: () => run({ data: { id: contractId, reason } }),
    onSuccess: () => { toast.success("Cererea a fost trimisă administratorului agenției."); setOpen(false); setReason(""); refresh(); },
    onError: (e: Error) => toastError(e),
  });
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Trash2 className="size-4" /> Cere ștergerea
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cere ștergerea contractului</DialogTitle>
            <DialogDescription>
              Administratorul agenției primește cererea pentru „{title}”. Până la răspuns, contractul rămâne neschimbat și poate fi folosit.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="contract-deletion-reason">Motivul ștergerii</Label>
            <Textarea id="contract-deletion-reason" value={reason} maxLength={DELETION_REASON_MAX} rows={4}
              onChange={(e) => setReason(e.target.value)} placeholder="De exemplu: contract creat din greșeală, pe altă proprietate." />
            <p className="text-xs text-muted-foreground">Minimum {DELETION_REASON_MIN} caractere.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Renunță</Button>
            <Button type="button" disabled={!reasonAccepted(reason) || ask.isPending} onClick={() => ask.mutate()}>
              {ask.isPending ? "Se trimite…" : "Trimite cererea"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Cererea deschisă pe fișa contractului: motivul, răspunsul administratorului sau retragerea de către agent. */
export function ContractDeletionPanel({
  contractId, contract, deletion, onDeleted,
}: { contractId: string; contract: DeletionQuestionInput; deletion: ContractDeletionInfo; onDeleted: () => void }) {
  const [refusing, setRefusing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [note, setNote] = useState("");
  const decideFn = useServerFn(decideContractDeletion);
  const withdrawFn = useServerFn(withdrawContractDeletion);
  const refresh = useRefresh(contractId);
  const request = deletion.open;
  const decide = useMutation({
    mutationFn: (approve: boolean) => decideFn({ data: { requestId: request?.id ?? "", approve, ...(approve || !note.trim() ? {} : { note }) } }),
    onSuccess: (_result, approve) => {
      toast.success(approve ? "Contractul a fost șters. Îl găsești în „Contracte șterse”." : "Cererea a fost refuzată. Agentul a fost anunțat.");
      setRefusing(false); setNote(""); refresh();
      if (approve) onDeleted();
    },
    // Un alt administrator a răspuns deja: mesajul spune cine, iar fișa se reîncarcă.
    onError: (e: Error) => { toastError(e); setRefusing(false); refresh(); },
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawFn({ data: { requestId: request?.id ?? "" } }),
    onSuccess: () => { toast.success("Cererea de ștergere a fost retrasă."); refresh(); },
    onError: (e: Error) => { toastError(e); refresh(); },
  });

  if (!request) {
    const answer = deletion.lastAnswer;
    if (!answer) return null;
    return (
      <div role="status" data-testid="contract-deletion-answer" className="rounded-[14px] border border-border bg-muted px-4 py-3 text-sm">
        <p className="font-medium">Cererea ta de ștergere a fost refuzată{answer.decidedByName ? ` de ${answer.decidedByName}` : ""}.</p>
        {answer.decisionNote ? <p className="mt-1 text-muted-foreground">Motiv: {answer.decisionNote}</p> : null}
      </div>
    );
  }
  const question = deletionQuestion(contract);
  return (
    <div role="status" data-testid="contract-deletion-request" className="space-y-3 rounded-[14px] border border-gold/40 bg-gold-tint px-4 py-3 text-sm">
      <div>
        <p className="font-semibold">Ștergere cerută</p>
        <p className="mt-1">
          {request.mine ? "Ai cerut" : `${request.requestedByName} a cerut`} ștergerea acestui contract la {formatDateTime(request.createdAt)}.
          Până la răspuns, contractul rămâne neschimbat.
        </p>
        <p className="mt-1 break-words"><span className="text-muted-foreground">Motiv:</span> {request.reason}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:h-11 sm:[&>*]:h-9">
        {deletion.canDelete ? (
          <>
            <Button type="button" size="sm" variant="destructive" disabled={decide.isPending} onClick={() => setApproving(true)}>Aprobă ștergerea</Button>
            <Button type="button" size="sm" variant="outline" disabled={decide.isPending} onClick={() => setRefusing(true)}>Refuză</Button>
          </>
        ) : null}
        {request.mine ? (
          <Button type="button" size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>Retrage cererea</Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={approving}
        onOpenChange={setApproving}
        title="Aprobă ștergerea"
        description={<span className="block space-y-2">{question.lines.map((line) => <span key={line} className="block">{line}</span>)}</span>}
        confirmLabel="Aprobă ștergerea"
        destructive
        onConfirm={() => decide.mutateAsync(true).catch(() => undefined)}
      />
      <Dialog open={refusing} onOpenChange={setRefusing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refuză cererea de ștergere</DialogTitle>
            <DialogDescription>Contractul rămâne neschimbat, iar agentul primește răspunsul ca notificare în aplicație.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="contract-deletion-note">Motivul refuzului (opțional)</Label>
            <Textarea id="contract-deletion-note" value={note} maxLength={DELETION_REASON_MAX} rows={3} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setRefusing(false)}>Renunță</Button>
            <Button type="button" disabled={decide.isPending} onClick={() => decide.mutate(false)}>Refuză cererea</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
