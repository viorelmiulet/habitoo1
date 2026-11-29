import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Copy } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { markPropertyForPortalTextSuggestion } from "@/components/app/PortalTextSuggestionBanner";
import { duplicateProperty } from "@/lib/property-duplicate.functions";

/** The menu only requests cloning; the page owns the mutation and lock. */
export function ClonePropertyMenuItem({ onRequest }: { onRequest: () => void }) {
  return (
    <DropdownMenuItem onSelect={() => onRequest()}>
      <Copy />Clonează anunțul
    </DropdownMenuItem>
  );
}

/** Call once in the page, never inside the unmounting dropdown content. */
export function useCloneProperty() {
  const duplicate = useServerFn(duplicateProperty);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inFlight = useRef(false);
  const progressToast = useRef<string | number | null>(null);
  const mutation = useMutation({
    mutationFn: async (id: string) => duplicate({ data: { propertyId: id } }),
    onSuccess: created => {
      void queryClient.invalidateQueries({ queryKey: ["properties"] });
      markPropertyForPortalTextSuggestion(created.id);
      toast.success(`Anunț clonat: ${created.reference ?? created.id}`);
      void navigate({ to: "/app/properties/$id", params: { id: created.id } });
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => {
      if (progressToast.current !== null) toast.dismiss(progressToast.current);
      progressToast.current = null;
      inFlight.current = false;
    },
  });
  function cloneProperty(propertyId: string) {
    // Synchronous lock also covers two selections before React rerenders.
    if (inFlight.current) return;
    inFlight.current = true;
    progressToast.current = toast.loading("Se clonează…");
    mutation.mutate(propertyId);
  }
  return cloneProperty;
}
