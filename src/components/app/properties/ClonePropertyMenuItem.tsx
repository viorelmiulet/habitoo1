import { useRef } from "react";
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

/**
 * Elementul de meniu doar cere clonarea. Starea și dialogul stau în pagina
 * părinte (`ClonePropertyDialog`), în afara `DropdownMenuContent`: conținutul
 * meniului se demontează la închidere, deci un dialog randat aici ar dispărea
 * înainte să apară.
 */
export function ClonePropertyMenuItem({ onRequest }: { onRequest: () => void }) {
  return (
    <DropdownMenuItem onSelect={() => onRequest()}>
      <Copy />Clonează anunțul
    </DropdownMenuItem>
  );
}

/** Confirmarea și clonarea; `propertyId` null înseamnă dialog închis. */
export function ClonePropertyDialog({ propertyId, onClose }: { propertyId: string | null; onClose: () => void }) {
  const duplicate = useServerFn(duplicateProperty);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inFlight = useRef<Promise<unknown> | null>(null);
  const mutation = useMutation({
    mutationFn: async (id: string) => duplicate({ data: { propertyId: id } }),
    onSuccess: created => {
      void queryClient.invalidateQueries({ queryKey: ["properties"] });
      markPropertyForPortalTextSuggestion(created.id);
      toast.success(`Anunț clonat: ${created.reference ?? created.id}`);
      onClose();
      void navigate({ to: "/app/properties/$id", params: { id: created.id } });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  async function confirm() {
    if (!propertyId) return;
    // Lock sincron: două clickuri înainte de rerandare așteaptă aceeași clonare,
    // deci nu pot crea două clone, iar dialogul rămâne „Se clonează…” până la final.
    // La eroare, excepția ajunge la ConfirmDialog, care rămâne deschis pentru reîncercare.
    if (!inFlight.current) {
      inFlight.current = mutation.mutateAsync(propertyId).finally(() => { inFlight.current = null; });
    }
    await inFlight.current;
  }
  return (
    <ConfirmDialog
      open={propertyId !== null}
      onOpenChange={open => { if (!open && !inFlight.current) onClose(); }}
      title="Clonează anunțul?"
      description={CLONE_PROPERTY_CONFIRMATION}
      confirmLabel="Clonează anunțul"
      pendingLabel="Se clonează…"
      onConfirm={confirm}
    />
  );
}
