import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Copy } from "lucide-react";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { markPropertyForPortalTextSuggestion } from "@/components/app/PortalTextSuggestionBanner";
import { duplicateProperty } from "@/lib/property-duplicate.functions";

export const CLONE_PROPERTY_CONFIRMATION = "Se creează o copie exactă a anunțului, cu toate datele, pozele și documentele. Clona nu e publicată pe niciun portal.";

export function ClonePropertyMenuItem({ propertyId }: { propertyId: string }) {
  const [open, setOpen] = useState(false);
  const duplicate = useServerFn(duplicateProperty);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => duplicate({ data: { propertyId } }),
    onSuccess: created => {
      void queryClient.invalidateQueries({ queryKey: ["properties"] });
      markPropertyForPortalTextSuggestion(created.id);
      toast.success(`Anunț clonat: ${created.reference ?? created.id}`);
      setOpen(false);
      void navigate({ to: "/app/properties/$id", params: { id: created.id } });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  async function confirm() {
    // Lock sincron: două clickuri înainte de rerandare nu pot crea două clone.
    if (inFlight.current) return;
    inFlight.current = true;
    try { await mutation.mutateAsync(); }
    finally { inFlight.current = false; }
  }
  return <>
    <DropdownMenuItem disabled={mutation.isPending} onSelect={() => { if (!mutation.isPending) setOpen(true); }}>
      <Copy />{mutation.isPending ? "Se clonează…" : "Clonează anunțul"}
    </DropdownMenuItem>
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Clonează anunțul?"
      description={CLONE_PROPERTY_CONFIRMATION}
      confirmLabel="Clonează anunțul"
      pendingLabel="Se clonează…"
      onConfirm={confirm}
    />
  </>;
}
