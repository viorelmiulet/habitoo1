import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { Choices } from "@/components/app/Choices";
import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { NavRow } from "@/components/app/NavRow";
import { Photo } from "@/components/app/Photo";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ZoomTarget } from "@/components/ui/ZoomLink";
import { roomsLabel, statusNote } from "@/lib/data";
import { readable } from "@/lib/layout";
import { STATUS_CHOICES, type StatusChoice, statusName, statusWithdraws } from "@/lib/listing";
import { type ActionKey, actionGroups, type PropertyActions } from "@/lib/property-actions";
import { price } from "@/lib/schedule";
import { call } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";
import { HABI_TEXT } from "@/lib/habi-texts";
import { useHabiNamed } from "@/lib/use-habi-name";
import { useHabiRoom } from "@/lib/habi-bubble-store";

export default function PropertyScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const named = useHabiNamed();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pickStatus, setPickStatus] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<StatusChoice | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusProblem, setStatusProblem] = useState<string | null>(null);
  const toast = useToast();
  const property = store.property(id);
  const detail = store.propertyDetail(id);
  const { loadProperty, fetchPropertyActions } = store;
  // MB1: what else the agent may do with this property, as the CRM says; read again whenever the record comes back into view.
  const [actions, setActions] = useState<PropertyActions | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchPropertyActions(id).then((answer) => {
        if (live) setActions(answer);
      });
      return () => {
        live = false;
      };
    }, [id, fetchPropertyActions]),
  );

  const load = useCallback(() => {
    setFailed(null);
    loadProperty(id)
      .catch((error: unknown) => setFailed(problemText(error, "Fișa proprietății nu a putut fi încărcată.")))
      .finally(() => setLoaded(true));
  }, [id, loadProperty]);

  useEffect(load, [load]);

  if (!property) {
    return (
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        {!loaded ? (
          <SkeletonBlock className="m-margin h-[280px]" />
        ) : (
          <Empty title="Proprietatea nu mai este aici" description={failed ?? undefined} action={{ label: "Înapoi", onPress: () => router.back() }} />
        )}
      </View>
    );
  }

  const cost = price(property.price, property.deal, property.currency, property.pricePlusVat);
  const rooms = roomsLabel(property.rooms);
  const note = statusNote(property.status);
  const matches = store.leads.filter((l) => l.propertyId === property.id);
  const facts = [
    property.rooms !== null ? { value: String(property.rooms), label: property.rooms === 1 ? "cameră" : "camere" } : null,
    property.area !== null ? { value: String(Math.round(property.area)), label: "mp utili" } : null,
    detail?.floor ? { value: detail.floor, label: "etaj" } : null,
    detail?.year ? { value: String(detail.year), label: "an" } : null,
  ].filter((fact): fact is { value: string; label: string } => fact !== null);
  const photoUrls = detail && detail.photoUrls.length > 0 ? detail.photoUrls : [property.photoUrl];
  const photoStyle = { width, aspectRatio: Platform.OS === "web" ? 4 / 3 : 1.1 };

  const applyStatus = (status: StatusChoice) => {
    if (statusBusy) return;
    setStatusBusy(true);
    setStatusProblem(null);
    store
      .setPropertyStatus(property.id, status)
      .then((withdrawals) => {
        setPendingStatus(null);
        setPickStatus(false);
        toast.show({ message: withdrawals > 0 ? "Status schimbat. Retragerea de pe portaluri rulează în fundal." : "Status schimbat" });
      })
      .catch((error: unknown) => setStatusProblem(problemText(error, "Statusul nu a putut fi schimbat.")))
      .finally(() => setStatusBusy(false));
  };

  const chooseStatus = (status: StatusChoice) => {
    setStatusProblem(null);
    // Sold or rented takes the listing off the portals: a rare step that is confirmed first.
    if (statusWithdraws(status)) setPendingStatus(status);
    else {
      setPendingStatus(null);
      applyStatus(status);
    }
  };

  const openAction = (key: ActionKey) => {
    if (key === "offer") router.push({ pathname: "/property-offer", params: { id: property.id, kind: "client" } });
    else if (key === "collaborator") router.push({ pathname: "/property-offer", params: { id: property.id, kind: "collaborator" } });
    else if (key === "promotion") router.push({ pathname: "/property-promotion", params: { id: property.id } });
    else if (key === "activity") router.push({ pathname: "/activity-form", params: { propertyId: property.id } });
    else if (key === "commission") router.push({ pathname: "/commissions/edit", params: { propertyId: property.id } });
    else if (key === "documents") router.push({ pathname: "/property-documents", params: { id: property.id } });
    else if (key === "stats") router.push({ pathname: "/property-stats", params: { id: property.id } });
    else if (key === "report") router.push({ pathname: "/property-owner-report", params: { id: property.id } });
    else router.push({ pathname: "/property-more", params: { id: property.id } });
  };

  const share = () => {
    const lines = [
      [property.title, property.zone].filter(Boolean).join(", "),
      cost,
      [rooms, property.area !== null ? `${Math.round(property.area)} mp` : null, detail?.floor ? `etaj ${detail.floor}` : null].filter(Boolean).join(", "),
      property.address,
    ].filter(Boolean);
    Share.share({ message: lines.join("\n") }).catch(() => undefined);
  };

  return (
    <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: insets.bottom + space.group + habiRoom }}>
      <ZoomTarget>
        <FlatList
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          data={photoUrls}
          keyExtractor={(url, i) => `${i}-${url ?? "none"}`}
          accessibilityLabel={`Fotografii: ${property.title}`}
          renderItem={({ item, index }) => <Photo url={item} label={`Fotografia ${index + 1} din ${photoUrls.length}`} style={photoStyle} />}
        />
      </ZoomTarget>

      <View style={readable} className="px-margin pt-margin">
        <Text className="font-mx tracking-[-0.85px] text-[34px] leading-[41px]" style={{ fontVariant: ["tabular-nums"] }}>
          {cost}
        </Text>
        <Text className="mt-inline font-mb text-[22px] leading-[28px]">{property.title}</Text>
        <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
          {[property.address, note].filter(Boolean).join(" · ")}
        </Text>

        {facts.length > 0 ? (
          <View className="mt-margin flex-row rounded-card bg-card py-inset">
            {facts.map((fact) => (
              <View key={fact.label} className="flex-1 items-center px-inline">
                <Text className="text-center font-mb text-[17px] leading-[22px]" style={{ fontVariant: ["tabular-nums"] }}>
                  {fact.value}
                </Text>
                <Text variant="caption">{fact.label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {failed && !detail ? (
          <View className="-mx-margin">
            <LoadError message={failed} onRetry={load} />
          </View>
        ) : null}
        {!detail && !failed ? <SkeletonBlock className="mt-margin h-[96px]" /> : null}
        {detail?.description ? <Text className="mt-margin">{detail.description}</Text> : null}

        <Button className="mt-margin min-h-[52px]" onPress={share}>
          Distribuie detaliile
        </Button>

        <SectionTitle className="mt-group">Anunț</SectionTitle>
        <View className="overflow-hidden rounded-card bg-card">
          <NavRow first label="Editează detaliile" onPress={() => router.push({ pathname: "/property-form", params: { id: property.id } })} />
          <NavRow label="Titlu și descriere" detail="Scrie cu AI" onPress={() => router.push({ pathname: "/property-text", params: { id: property.id } })} />
          <NavRow label="Verificarea anunțului" detail="Notă și sugestii" onPress={() => router.push({ pathname: "/property-check", params: { id: property.id } })} />
          <NavRow label="Anunț din poze și voce" detail="Completează cu AI" onPress={() => router.push({ pathname: "/property-autofill", params: { id: property.id } })} />
          <NavRow label={named(HABI_TEXT.ask)} onPress={() => router.push({ pathname: "/habi", params: { propertyId: property.id } })} />
          <NavRow
            label="Poze"
            detail={detail ? (detail.photoUrls.length === 0 ? "Nicio poză" : detail.photoUrls.length === 1 ? "O poză" : `${detail.photoUrls.length} poze`) : null}
            onPress={() => router.push({ pathname: "/property-photos", params: { id: property.id } })}
          />
          <NavRow
            label="Publicare pe portaluri"
            detail={detail ? (detail.portals.length === 0 ? "Nepublicat" : detail.portals.length === 1 ? "Un portal" : `${detail.portals.length} portaluri`) : null}
            onPress={() => router.push({ pathname: "/property-portals", params: { id: property.id } })}
          />
          <NavRow label="Contract nou" detail="Cu datele proprietății" onPress={() => router.push({ pathname: "/contracts/new", params: { propertyId: property.id } })} />
          <NavRow label="ACP" detail="Analiza de piață" onPress={() => router.push({ pathname: "/acp", params: { propertyId: property.id, propertyTitle: property.title } })} />
          <NavRow label="Status" detail={statusName(property.status)} onPress={() => setPickStatus((open) => !open)} />
        </View>
        {pickStatus ? (
          <View className="mt-item gap-item">
            <Choices label="Status" options={STATUS_CHOICES} value={property.status === "__unknown__" || property.status === "expired" || property.status === "archived" ? null : property.status} onChange={chooseStatus} />
            {pendingStatus ? (
              <View className="rounded-card bg-card p-inset">
                <Text className="font-ms">Cu statusul „{statusName(pendingStatus)}”, anunțul se retrage de pe portalurile unde e publicat.</Text>
                <View className="mt-item flex-row gap-stack">
                  <Button className="min-h-[48px] flex-1" disabled={statusBusy} onPress={() => applyStatus(pendingStatus)}>
                    Confirmă
                  </Button>
                  <Button variant="ghost" className="min-h-[48px] flex-1" onPress={() => setPendingStatus(null)}>
                    Renunță
                  </Button>
                </View>
              </View>
            ) : null}
            {statusProblem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{statusProblem}</Text> : null}
          </View>
        ) : null}

        {actionGroups(actions).map((group) => (
          <View key={group.title || "more"}>
            {group.title ? <SectionTitle className="mt-group">{group.title}</SectionTitle> : <View className="h-[12px]" />}
            <View className="overflow-hidden rounded-card bg-card">
              {group.rows.map((row, i) => (
                <NavRow key={row.key} first={i === 0} label={row.label} detail={row.detail} onPress={() => openAction(row.key)} />
              ))}
            </View>
          </View>
        ))}

        {detail?.owner ? (
          <>
            <SectionTitle className="mt-group">Proprietar</SectionTitle>
            <OwnerCard name={detail.owner.name} phone={detail.owner.phone} tint={colors.foreground} />
          </>
        ) : null}

        {matches.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Lead-uri pentru această proprietate</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {matches.map((lead, i) => (
                <View key={lead.id}>
                  {i > 0 ? <View className="ml-[72px] h-hairline bg-border" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={lead.name}
                    onPress={() => router.push(`/lead/${lead.id}`)}
                    className="min-h-[72px] flex-row items-center gap-item p-inset active:bg-secondary"
                  >
                    <Avatar name={lead.name} size={40} />
                    <View className="flex-1">
                      <Text className="font-mb text-[17px] leading-[22px]">{lead.name}</Text>
                      {lead.wants || lead.source ? (
                        <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={2}>
                          {lead.wants || lead.source}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {detail && detail.portals.length > 0 ? (
          <>
            <SectionTitle className="mt-group">Publicat pe</SectionTitle>
            <View className="overflow-hidden rounded-card bg-card">
              {detail.portals.map((portal, i) => (
                <View key={portal}>
                  {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                  <View className="min-h-[48px] justify-center px-inset">
                    <Text className="font-ms">{portal}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function OwnerCard({ name, phone, tint }: { name: string; phone: string | null; tint: string }) {
  return (
    <View className="flex-row items-center gap-item rounded-card bg-card p-inset">
      <Avatar name={name} />
      <View className="flex-1">
        <Text className="font-mb text-[17px] leading-[22px]">{name}</Text>
        <Text variant="caption" className="text-[15px] leading-[20px]">
          {phone ?? "Fără telefon"}
        </Text>
      </View>
      {phone ? <IconButton icon="phone.fill" label={`Sună-l pe ${name}`} tint={tint} onPress={() => call(phone)} /> : null}
    </View>
  );
}
