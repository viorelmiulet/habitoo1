import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { getImopediaBoostInfo, runImopediaBoost } from "@/lib/portals/imopedia/boost.functions";

/** Butonul „Ridică pe primul loc (boost)” — doar pentru oferte publicate pe Imopedia; trimite direct, fără confirmare. */
export function ImopediaBoostButton({ organizationId, propertyId }: { organizationId?: string; propertyId: string }) {
  const infoFn = useServerFn(getImopediaBoostInfo);
  const boostFn = useServerFn(runImopediaBoost);
  const qc = useQueryClient();
  const payload = { ...(organizationId ? { organizationId } : {}), propertyId };
  const key = ["imopedia-boost", organizationId, propertyId] as const;
  const info = useQuery({ queryKey: key, queryFn: () => infoFn({ data: payload }), staleTime: 5 * 60_000 });
  const boost = useMutation({
    mutationFn: () => boostFn({ data: payload }),
    onSuccess: (r) => {
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  if (!info.data?.published) return null;
  const available = info.data.available;
  const none = available === 0;
  return (
    <div className="mt-2 space-y-1">
      <p className="text-xs text-muted-foreground">
        {info.data.error ? `Boost-uri: necunoscute (${info.data.error})` : `Boost-uri disponibile: ${available ?? "necunoscut"}`}
      </p>
      <Button size="sm" variant="outline" disabled={none || boost.isPending} onClick={() => boost.mutate()}>
        Ridică pe primul loc (boost)
      </Button>
      {none ? <p className="text-xs text-muted-foreground">Agenția nu mai are boost-uri în pachetul Imopedia.</p> : null}
      {boost.data && !boost.data.ok ? <p role="alert" className="break-words text-xs text-destructive">{boost.data.message}</p> : boost.error ? <p role="alert" className="break-words text-xs text-destructive">{boost.error instanceof Error ? boost.error.message : "Boost-ul nu a putut fi trimis."}</p> : null}
    </div>
  );
}
