import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { leadHandoffConfirmText } from "@/lib/lead-pipeline";

/** LH1 — confirmarea cerută agentului înainte să-și predea lead-ul unui coleg. */
export function LeadHandoffDialog({
  name,
  onConfirm,
  onCancel,
}: {
  /** Numele colegului; null = dialog închis. */
  name: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open={name !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Predare lead</AlertDialogTitle>
          <AlertDialogDescription>{name !== null ? leadHandoffConfirmText(name) : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Renunță</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Predă lead-ul</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
