import { useRef, useState } from "react";
import { Linking, View } from "react-native";

import { PagedList } from "@/components/app/PlatformAdminParts";
import { type DecideAsk, DecideModal, PlatformLine, PlatformNote, PlatformStatus } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { Segments } from "@/components/app/Segments";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { PLATFORM_LINK_FAILED, type PlatformDecision, PORTALS_TITLE } from "@/lib/platform";
import { type PlatformPortalRow, PORTAL_FILTERS, type PortalFilter } from "@/lib/platform-admin";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";

/**
 * Activări portaluri: what each agency asked to have switched on. A portal that needs nothing more is approved here;
 * one that needs connection data opens the site, where that data is entered. The phone never receives such data.
 */
export default function PortalsScreen() {
  const rise = useRise();
  const { fetchPlatformPortals, decidePlatformPortal } = useStore();
  const toast = useToast();
  const [filter, setFilter] = useState<PortalFilter>("pending");
  const list = usePaged<PlatformPortalRow>(
    filter,
    (offset) => fetchPlatformPortals({ filter, offset }),
    (error) => platformProblem(error, "Cererile nu au putut fi încărcate"),
  );
  const [asking, setAsking] = useState<{ row: PlatformPortalRow; decision: PlatformDecision } | null>(null);
  const [busy, setBusy] = useState(false);
  const [already, setAlready] = useState<{ id: string; message: string } | null>(null);
  const sending = useRef(false);

  const decide = (reason: string) => {
    // One answer at a time: a second tap while the first is on its way sends nothing.
    if (!asking || sending.current) return;
    sending.current = true;
    setBusy(true);
    const { row, decision } = asking;
    decidePlatformPortal(row.id, decision, reason)
      .then((result) => {
        list.replace(result.request);
        setAlready(result.done ? null : { id: row.id, message: result.message });
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Cererea nu a putut fi rezolvată. Încearcă din nou.") }))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };
  const ask: DecideAsk | null = asking ? (asking.decision === "approve" ? asking.row.approve : asking.row.reject) : null;

  return (
    <View className="flex-1 bg-background">
      <TopBar icon="platform-portals" title={PORTALS_TITLE}>
        <TopBarTitle>{PORTALS_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="px-[18px]">
        <Segments label="Ce cereri se văd" options={PORTAL_FILTERS} value={filter} onChange={setFilter} />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă cererile de activare"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <PortalCard
              request={item}
              note={already?.id === item.id ? already.message : null}
              busy={busy}
              onDecide={(decision) => setAsking({ row: item, decision })}
              onSite={(url) => Linking.openURL(url).catch(() => toast.show({ message: PLATFORM_LINK_FAILED }))}
            />
          </Rise>
        )}
      />
      <DecideModal ask={ask} busy={busy} onConfirm={decide} onCancel={() => (busy ? undefined : setAsking(null))} />
    </View>
  );
}

function PortalCard({ request, note, busy, onDecide, onSite }: { request: PlatformPortalRow; note: string | null; busy: boolean; onDecide: (decision: PlatformDecision) => void; onSite: (url: string) => void }) {
  const site = request.site;
  return (
    <View className="gap-[12px] rounded-[20px] bg-card p-[16px]">
      <View className="gap-[6px]">
        <Text accessibilityRole="header" className="font-mx text-[17px] leading-[23px] text-foreground">
          {request.portalName}
        </Text>
        <PlatformStatus label={request.state.label} tone={request.state.tone} />
      </View>
      <View className="gap-[10px]">
        <PlatformLine label="Agenție" value={request.agencyName} />
        <PlatformLine label="Cerere" value={request.requested} />
        {request.note ? <PlatformLine label="Mesajul agenției" value={request.note} /> : null}
      </View>
      {request.resolved ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.resolved}</Text> : null}
      {note ? <PlatformNote tone="warning">{note}</PlatformNote> : null}
      {site ? <PlatformNote>{site.note}</PlatformNote> : null}
      {request.reject ? (
        <View className="flex-row gap-[10px]">
          <Button variant="tinted" className="min-h-[48px] flex-1" disabled={busy} accessibilityLabel={`Respinge cererea ${request.portalName} a agenției ${request.agencyName}`} onPress={() => onDecide("reject")}>
            Respinge
          </Button>
          {request.approve ? (
            <Button className="min-h-[48px] flex-1" disabled={busy} accessibilityLabel={`Aprobă ${request.portalName} pentru agenția ${request.agencyName}`} onPress={() => onDecide("approve")}>
              Aprobă
            </Button>
          ) : site ? (
            <Button className="min-h-[48px] flex-1" disabled={busy} accessibilityRole="link" accessibilityLabel={`${site.label}, se deschide în browser`} onPress={() => onSite(site.url)}>
              Pe site
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
