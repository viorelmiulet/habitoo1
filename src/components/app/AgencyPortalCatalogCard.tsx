import { isKeyRequestPortal } from "@/lib/portals/imospot-key-request";
import { useEffect, useState } from "react";
import { HOUSERA_APPROVAL_NOTE } from "@/lib/portals/housera/config";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "@/components/ui/sonner";
import { FacebookCatalogCard } from "@/components/app/FacebookCatalogCard";
import { AgencyPortalSetupPage } from "@/components/app/AgencyPortalSetupPage";
import { PortalGridCard, PORTAL_GRID_CLASS } from "@/components/app/PortalGridCard";
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "@/components/app/PortalSearch";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { useCurrentUser } from "@/hooks/use-session";
import {
  getAgencyPortalCatalog,
  selfActivatePortal,
} from "@/lib/portal-activation.functions";
import { getPortalSlotMatrix } from "@/lib/portals/slots.functions";
import { getPortalPromotionSummary } from "@/lib/portals/promotions/promotion-limits.functions";
import { HouseraConnectionControls, useHouseraCallbackToast } from "@/components/app/HouseraConnectionControls";
import { agencyGridItems } from "@/lib/portals/grid-state";
import { imobiliareLast, portalCardStatus, portalCardSummary } from "@/lib/portals/portal-grid";

type CatalogItem = Awaited<ReturnType<typeof getAgencyPortalCatalog>>[number];

/** Starea de pe card, din aceleași date ca lista de până acum. */
function statusOf(item: CatalogItem) {
  const connected = item.connectionStatus === "connected";
  return portalCardStatus({
    activated: item.activated || (item.id === "facebook_catalog" && connected),
    connectionStatus: item.connectionStatus,
    requested:
      !item.activated &&
      (item.request?.status === "pending" || (isKeyRequestPortal(item.id) && item.request?.status === "approved")),
  });
}

export function AgencyPortalCatalogCard() {
  useHouseraCallbackToast();
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("zup");
    if (result === "connected") toast.success("Contul ZUP al agenției a fost conectat.");
    else if (result) toast.error("Conectarea ZUP nu s-a finalizat. Pornește conectarea din nou.");
  }, []);
  const queryClient = useQueryClient();
  const loadCatalog = useServerFn(getAgencyPortalCatalog);
  const loadSlots = useServerFn(getPortalSlotMatrix);
  const loadPromotions = useServerFn(getPortalPromotionSummary);
  const runActivate = useServerFn(selfActivatePortal);
  const { data: currentUser } = useCurrentUser();
  const organizationId = currentUser?.organization?.id ?? null;
  const isAdmin = currentUser?.roles?.includes("agency_admin") === true;
  const [openId, setOpenId] = useState<string | null>(null);

  const catalog = useQuery({
    queryKey: ["agency-portal-catalog"],
    queryFn: () => loadCatalog({}),
  });
  // Rezumatul de pe carduri: aceleași cifre ca tabelele din panou, doar citire.
  const slots = useQuery({
    queryKey: ["portal-slot-matrix", "session"],
    queryFn: () => loadSlots({ data: {} }),
    enabled: isAdmin,
  });
  const promotions = useQuery({
    queryKey: ["portal-promotion-summary", "session"],
    queryFn: () => loadPromotions({ data: {} }),
    enabled: isAdmin,
  });

  const items = imobiliareLast(agencyGridItems(catalog.data ?? []), (i) => i.id);
  const open = items.find((i) => i.id === openId) ?? null;
  const search = usePortalSearch(items, (i) => ({ id: i.id, name: i.displayName }));

  return (
    <section className="panel">
      <header className="space-y-1 border-b border-border px-4 py-4 sm:px-5">
        <h2 className="text-base font-bold text-foreground">Portaluri imobiliare</h2>
        <p className="text-[13px] text-muted-foreground">
          Cere activarea portalurilor de care ai nevoie: pe pagina fiecărui portal introduci datele de acces și îl activezi singur.
        </p>
      </header>

      {catalog.isLoading ? (
        <div className="p-5">
          <InlineLoading label="Se încarcă portalurile…" />
        </div>
      ) : catalog.isError ? (
        <div className="p-5">
          <QueryError
            error={new Error("Portalurile nu s-au încărcat. Încearcă din nou.")}
            onRetry={() => catalog.refetch()}
          />
        </div>
      ) : (
        <>
        <PortalSearchField {...search.field} className="mx-4 mt-4 sm:mx-5 sm:mt-5" />
        {search.empty ? <PortalSearchEmpty onReset={search.clear} className="p-4 sm:p-5" /> : null}
        <div data-portal-grid className={`${PORTAL_GRID_CLASS} p-4 sm:p-5`} hidden={search.empty}>
          {search.visible.map((item) => {
            const slot = slots.data?.portals.find((p) => p.portalId === item.id);
            return (
              <PortalGridCard
                key={item.id}
                portalId={item.id}
                name={item.displayName}
                status={statusOf(item)}
                summary={portalCardSummary({
                  slots: slot ? { used: slot.agencyUsed, total: slot.agencyTotal } : null,
                  promotionsRemaining: promotions.data?.remaining[item.id] ?? null,
                })}
                selected={item.id === openId}
                onOpen={() => setOpenId(item.id)}
              />
            );
          })}
        </div>
        </>
      )}

      <Sheet open={open !== null} onOpenChange={(next) => { if (!next) setOpenId(null); }}>
        {open ? (
          <SheetContent
            data-portal-panel={open.id}
            aria-describedby={undefined}
            className="w-full gap-0 overflow-y-auto p-0 sm:max-w-2xl"
          >
            <SheetTitle className="sr-only">Setări {open.displayName}</SheetTitle>
            {open.id === "facebook_catalog" ? (
              <div className="min-w-0 p-4 pt-12 sm:p-6 sm:pt-12">
                <FacebookCatalogCard portalList />
              </div>
            ) : (
              <AgencyPortalSetupPage
                embedded
                portalId={open.id}
                {...(open.id === "housera" && organizationId
                  ? {
                      connectionControls: (
                        <div className="space-y-3">
                          <p className="text-sm text-muted-foreground">{HOUSERA_APPROVAL_NOTE}</p>
                          <HouseraConnectionControls
                            layout="row"
                            organizationId={organizationId}
                            configured={open.houseraConfigured === true}
                            connected={open.houseraConnected === true}
                            oauth={open.houseraOAuth}
                            beforeConnect={() => runActivate({ data: { portalId: "housera" } })}
                            onChanged={() => void queryClient.invalidateQueries({ queryKey: ["agency-portal-catalog"] })}
                          />
                        </div>
                      ),
                    }
                  : {})}
              />
            )}
          </SheetContent>
        ) : null}
      </Sheet>
    </section>
  );
}
