import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { deleteProperty } from "@/lib/property-delete.functions";

import { DELETE_PROPERTY_TEXT, canDeleteProperty } from "@/lib/property-delete-rules";

export { DELETE_PROPERTY_TEXT, canDeleteProperty };

export function DeletePropertyDialog({
  propertyId,
  open,
  onOpenChange,
  onDeleted,
}: {
  propertyId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const run = useServerFn(deleteProperty);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Ștergi anunțul?"
      description={DELETE_PROPERTY_TEXT}
      confirmLabel="Șterge anunțul"
      destructive
      onConfirm={async () => {
        if (!propertyId) return;
        try {
          await run({ data: { propertyId } });
        } catch (e) {
          toastError(e as Error);
          throw e;
        }
        toast.success("Anunțul a fost șters.");
        queryClient.invalidateQueries({ queryKey: ["properties"] });
        queryClient.invalidateQueries({ queryKey: ["property-portals-matrix"] });
        onDeleted();
      }}
    />
  );
}
