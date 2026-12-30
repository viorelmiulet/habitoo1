import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { CommissionBadge } from "@/components/app/CollabParts";
import { Gallery, SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import {
  COLLAB_IMPORT_NOTE,
  COLLAB_IMPORT_POINTS,
  COLLAB_IMPORT_QUESTION,
  COLLAB_PRIVACY_NOTE,
  collabDetailRows,
  collabImportDone,
  collabImportedElsewhere,
  collabImportedLine,
  type CollabImportResult,
  type CollabOfferDetail,
  collabPrice,
} from "@/lib/collaboration";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { collabLoadProblem, ownerActionProblem, useStore } from "@/lib/store";

/** One partner offer: photos, what the site shows about it, the agency and its terms, the import and „Propune unui client”. */
export default function CollaborationOfferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const now = useNow("minute");
  const { fetchCollabOffer } = store;
  const [offer, setOffer] = useState<CollabOfferDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProblem, setImportProblem] = useState<string | null>(null);
  const [result, setResult] = useState<CollabImportResult | null>(null);
  const importLock = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);

  // The question and its two buttons come into view when asked, instead of waiting below the fold.
  useEffect(() => {
    if (!asking) return;
    const frame = requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [asking]);

  const load = useCallback(() => {
    setProblem(null);
    fetchCollabOffer(id)
      .then(setOffer)
      .catch((error: unknown) => setProblem(collabLoadProblem(error, "offer")));
  }, [fetchCollabOffer, id]);
  useEffect(load, [load]);

  /** Only „Importă” reaches the server, once: a second press while it runs does nothing. */
  const confirmImport = () => {
    if (importLock.current) return;
    importLock.current = true;
    setAsking(false);
    setImporting(true);
    setImportProblem(null);
    store
      .importCollabOffer(id)
      .then((done) => {
        success();
        setResult(done);
        setOffer((current) => (current ? { ...current, imported: { propertyId: done.propertyId, reference: done.reference, importedByName: done.importedByName, importedByMe: done.importedByMe, importedAt: done.importedAt, canOpen: done.canOpen } } : current));
        // A new listing is said on the card itself; the toast only says the agency already had it.
        if (!done.created) toast.show({ message: collabImportDone(done) });
      })
      .catch((error: unknown) => setImportProblem(ownerActionProblem(error, "Oferta nu a putut fi importată. Reîncearcă.")))
      .finally(() => {
        importLock.current = false;
        setImporting(false);
      });
  };

  const imported = offer?.imported ?? null;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Ofertă</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !offer ? (
        <View accessibilityLabel="Se încarcă oferta" className="gap-[16px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[240px] rounded-[20px]" />
          <SkeletonBlock className="h-[28px] w-4/5 rounded-full" />
          <SkeletonBlock className="h-[32px] w-2/5 rounded-full" />
          <SkeletonBlock className="h-[200px] rounded-[20px]" />
        </View>
      ) : (
        <>
          <ScrollView ref={scroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 16 }]}>
            <Gallery images={offer.images} />
            <View className="gap-[4px]">
              {offer.transactionLabel ? <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{offer.transactionLabel}</Text> : null}
              <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
                {offer.title}
              </Text>
              <Text className="font-mx tracking-[-0.65px] text-[26px] leading-[32px] text-foreground">{collabPrice(offer.price, offer.currency)}</Text>
              <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{offer.place}</Text>
            </View>

            <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
              <SectionName>Agenția care deține anunțul</SectionName>
              <Text className="font-mb text-[17px] leading-[23px] text-foreground">{offer.agencyName}</Text>
              <CommissionBadge percent={offer.commissionPercent} />
              {offer.terms ? (
                <View className="gap-[2px] pt-[4px]">
                  <Text className="font-mb text-[13px] leading-[18px] text-muted-foreground">Condiții de colaborare</Text>
                  <Text selectable className="font-m text-[15px] leading-[21px] text-foreground">
                    {offer.terms}
                  </Text>
                </View>
              ) : null}
              <Text className="pt-[4px] font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{COLLAB_PRIVACY_NOTE}</Text>
            </View>

            <View className="overflow-hidden rounded-[20px] bg-card">
              {collabDetailRows(offer).map((row, i) => (
                <Fact key={row.label} label={row.label} value={row.value} first={i === 0} />
              ))}
            </View>

            {offer.description ? (
              <View className="gap-[6px]">
                <SectionName>Descriere</SectionName>
                <Text selectable className="font-m text-[15px] leading-[22px] text-foreground">
                  {offer.description}
                </Text>
              </View>
            ) : null}

            <View className="gap-[8px]">
              <SectionName>În portofoliul tău</SectionName>
              {imported ? (
                <View accessibilityRole={result ? "alert" : undefined} className="gap-[8px] rounded-[20px] bg-card p-[16px]">
                  <Text className="font-mb text-[16px] leading-[22px] text-foreground">{result?.created ? "Oferta a fost importată în portofoliul tău." : collabImportedLine(imported, now)}</Text>
                  {result?.created ? (
                    <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                      Anunțul nou are referința {imported.reference ?? "nouă"}. Este activ și nepublicat; pozele apar treptat.
                    </Text>
                  ) : null}
                  {imported.canOpen ? (
                    <Button variant={result?.created ? "default" : "tinted"} className="min-h-[52px]" onPress={() => router.push(`/property/${imported.propertyId}`)}>
                      Deschide anunțul
                    </Button>
                  ) : (
                    <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{collabImportedElsewhere(imported)}</Text>
                  )}
                </View>
              ) : asking ? (
                <View accessibilityRole="alert" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                  <Text className="font-mx text-[18px] leading-[24px] text-foreground">{COLLAB_IMPORT_QUESTION}</Text>
                  <View className="gap-[6px]">
                    {COLLAB_IMPORT_POINTS.map((point) => (
                      <View key={point} className="flex-row gap-[8px]">
                        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">•</Text>
                        <Text className="flex-1 font-m text-[14px] leading-[20px] text-muted-foreground">{point}</Text>
                      </View>
                    ))}
                  </View>
                  <View className="flex-row gap-[8px]">
                    <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => setAsking(false)}>
                      Renunță
                    </Button>
                    <Button className="min-h-[52px] flex-1" onPress={confirmImport}>
                      Importă
                    </Button>
                  </View>
                </View>
              ) : (
                <View className="gap-[8px]">
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{COLLAB_IMPORT_NOTE}</Text>
                  {importProblem ? (
                    <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-destructive">
                      {importProblem}
                    </Text>
                  ) : null}
                  <Button variant="tinted" className="min-h-[52px]" disabled={importing} accessibilityState={{ disabled: importing }} onPress={() => setAsking(true)}>
                    {importing ? "Se importă…" : "Importă în portofoliu"}
                  </Button>
                </View>
              )}
            </View>
          </ScrollView>
          <View className="border-t border-border bg-background px-[20px] pt-[12px]" style={{ paddingBottom: insets.bottom + 12 }}>
            <ToastLift />
            <Button className="min-h-[52px]" onPress={() => router.push({ pathname: "/collaboration/propose", params: { offerId: offer.id, title: offer.title, agency: offer.agencyName, commission: offer.commissionPercent === null ? "" : String(offer.commissionPercent) } })}>
              Propune unui client
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
