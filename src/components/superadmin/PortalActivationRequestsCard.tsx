/**
 * Superadmin → Portaluri: cererile de activare trimise de agenții.
 * De aici se ajunge direct la ecranul de activare al agenției respective sau
 * se respinge cererea, cu motiv opțional.
 */
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "@/components/app/PortalSearch";
import { keyRequestLabel } from "@/lib/portals/imospot-key-request";
import { activationNoticeLabel } from "@/lib/portals/activation-notice";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { EmptyState } from "@/components/app/EmptyState";
import { PortalLogoStack } from "@/components/app/PortalLogo";
import {
  listPortalActivationRequests,
  resendImospotKeyRequest,
  resolvePortalActivationRequest,
} from "@/lib/portal-activation.functions";

export function PortalActivationRequestsCard({
  onOpenOrganization,
}: {
  onOpenOrganization: (organizationId: string) => void;
}) {
  const queryClient = useQueryClient();
  const loadRequests = useServerFn(listPortalActivationRequests);
  const resolveRequest = useServerFn(resolvePortalActivationRequest);

  const [showAll, setShowAll] = useState(false);
  const [reasonFor, setReasonFor] = useState<string>("");
  const [reason, setReason] = useState("");

  const requests = useQuery({
    queryKey: ["portal-activation-requests", showAll ? "all" : "pending"],
    queryFn: () => loadRequests({ data: { status: showAll ? "all" : "pending" } }),
  });

  const search = usePortalSearch(requests.data, (r) => ({ id: r.portalId, name: r.portalName }));

  const resolve = useMutation({
    mutationFn: (input: { requestId: string; status: "approved" | "rejected"; reason?: string }) =>
      resolveRequest({ data: input }),
    onSuccess: (res) => {
      const n = res.providerNotify;
      if (n?.status === "incomplete") toast.warning(`Date firmă incomplete: ${n.missing.join(", ")}`);
      else if (n?.status === "failed") toast.error("Cererea de cheie către portal nu a fost trimisă.");
      else if (n?.status === "sent") toast.success("Cererea de cheie a fost trimisă către portal.");
      toast.success("Cererea a fost actualizată.");
      setReasonFor("");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: ["portal-activation-requests"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resendFn = useServerFn(resendImospotKeyRequest);
  const resend = useMutation({
    mutationFn: (requestId: string) => resendFn({ data: { requestId } }),
    onSuccess: (n) => {
      if (n.status === "sent") toast.success("Cererea a fost retrimisă către portal.");
      else if (n.status === "incomplete") toast.warning(`Date firmă incomplete: ${n.missing.join(", ")}`);
      else if (n.status === "failed") toast.error(n.error);
      else if (n.status === "no_recipient") toast.warning(n.error);
      void queryClient.invalidateQueries({ queryKey: ["portal-activation-requests"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pendingCount = (requests.data ?? []).filter((r) => r.status === "pending").length;

  return (
    <section className="panel rounded-[14px]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            Cereri de activare portal
            {pendingCount > 0 ? <Badge className="border-transparent bg-gold text-navy">{pendingCount}</Badge> : null}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Cererile trimise de administratorii de agenție. Activarea se face mai jos, pe agenția
            selectată.
          </p>
        </div>
        <Button variant="outline" className="h-11 w-full rounded-[10px] sm:h-10 sm:w-auto" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Doar în așteptare" : "Toate cererile"}
        </Button>
      </header>

      {requests.isLoading ? (
        <div className="p-5">
          <InlineLoading label="Se încarcă cererile…" />
        </div>
      ) : requests.isError ? (
        <div className="p-5">
          <QueryError error={requests.error} onRetry={() => requests.refetch()} />
        </div>
      ) : (requests.data ?? []).length === 0 ? (
        <EmptyState icon={BellRing} title="Nicio cerere de activare" />
      ) : (
        <>
        <PortalSearchField {...search.field} className="mx-4 my-3 sm:mx-5" />
        {search.empty ? <PortalSearchEmpty onReset={search.clear} className="px-4 sm:px-5" /> : null}
        <ul className="divide-y divide-border">
          {search.visible.map((r) => (
            <li key={r.id} className="min-h-[52px] space-y-2 px-4 py-3 text-sm sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <PortalLogoStack portalId={r.portalId} name={r.portalName} size={32} />
                <span className="text-sm font-semibold">{r.portalName}</span>
                <span className="text-muted-foreground">·</span>
                <span className="truncate">{r.organizationName}</span>
                {r.status === "pending" ? (
                  <StatusBadge tone="warning" dot>
                    În așteptare
                  </StatusBadge>
                ) : r.status === "approved" ? (
                  <StatusBadge tone="success" dot>
                    Aprobată
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="danger" dot>
                    Respinsă
                  </StatusBadge>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                Cerut de {r.requestedByName ?? "administrator agenție"} pe{" "}
                {new Date(r.requestedAt).toLocaleString("ro-RO")}
                {r.rejectionReason ? ` · Motiv respingere: ${r.rejectionReason}` : ""}
              </p>

              {r.confirmation ? (
                <p className="text-xs" data-confirmation-company>
                  <span className="text-muted-foreground">Firma: </span>
                  <span className="font-medium">{r.legalName ?? "–"}</span>
                  <span className="text-muted-foreground"> · CUI: </span>
                  <span className="font-medium">{r.cui ?? "–"}</span>
                  {r.status === "pending" ? <span className="text-muted-foreground"> · Aprobă numai după confirmarea primită de la portal, cu același CUI.</span> : null}
                </p>
              ) : null}

              {r.providerNotifyRequired ? (
                <div data-imospot-notify className="flex flex-wrap items-center gap-2 text-xs">
                  {r.providerNotifiedAt ? (
                    <span className="text-muted-foreground">
                      {activationNoticeLabel(r.portalId) ? "Cerere de activare" : "Cerere de cheie"} trimisă către{" "}
                      {activationNoticeLabel(r.portalId) ?? keyRequestLabel(r.portalId)} pe{" "}
                      {new Date(r.providerNotifiedAt).toLocaleString("ro-RO")}
                    </span>
                  ) : null}
                  {r.providerNotifyError ? (
                    <span className="text-destructive">{r.providerNotifyError}</span>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={resend.isPending}
                    onClick={() => {
                      if (
                        !r.providerNotifiedAt ||
                        window.confirm(`Cererea a fost deja trimisă. O retrimiți către ${activationNoticeLabel(r.portalId) ?? keyRequestLabel(r.portalId)}?`)
                      )
                        resend.mutate(r.id);
                    }}
                  >
                    {r.providerNotifiedAt || !activationNoticeLabel(r.portalId) ? "Retrimite" : "Trimite"} cererea către{" "}
                    {activationNoticeLabel(r.portalId) ?? keyRequestLabel(r.portalId)}
                  </Button>
                </div>
              ) : null}

              {r.status === "pending" ? (
                <div className="flex flex-wrap items-center gap-2">
                  {r.confirmation ? (
                    <Button
                      size="sm"
                      disabled={resolve.isPending}
                      onClick={() => {
                        if (window.confirm(`Aprobi cererea? ${r.portalName} devine activ pentru ${r.organizationName}.`)) resolve.mutate({ requestId: r.id, status: "approved" });
                      }}
                    >
                      Aprobă
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" onClick={() => onOpenOrganization(r.organizationId)}>
                        Deschide activarea
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolve.mutate({ requestId: r.id, status: "approved" })}
                        disabled={resolve.isPending}
                      >
                        Marchează rezolvată
                      </Button>
                    </>
                  )}
                  {reasonFor === r.id ? (
                    <>
                      <Input
                        className="h-9 w-56"
                        placeholder={r.confirmation ? "Motiv (obligatoriu)" : "Motiv (opțional)"}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={resolve.isPending || (r.confirmation && !reason.trim())}
                        onClick={() =>
                          resolve.mutate({
                            requestId: r.id,
                            status: "rejected",
                            reason: reason || undefined,
                          })
                        }
                      >
                        Confirmă respingerea
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setReasonFor(r.id)}>
                      Respinge
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        </>
      )}
    </section>
  );
}
