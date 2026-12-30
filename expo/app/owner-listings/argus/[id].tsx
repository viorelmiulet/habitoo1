import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { Action, Gallery, SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ARGUS_LIVE_NOTE, argusAdded, argusApproachLabel, type ArgusContactState, argusContactView, type ArgusDetail, argusPrice, argusProblem, type ArgusStatus } from "@/lib/argus";
import { readable } from "@/lib/layout";
import { APPROACH_NOTE, type OwnerProblem } from "@/lib/owner-listings";
import { call, whatsapp } from "@/lib/screen";
import { WHATSAPP_NOT_OPENED, whatsappNumber } from "@/lib/whatsapp";
import { problemText, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** One Argus listing, read live: photos, details, the original listing, the owner's phone on request and the AI draft. */
export default function ArgusListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const { fetchArgusListing, fetchArgusStatus, fetchArgusContact } = store;
  const [listing, setListing] = useState<ArgusDetail | null>(null);
  const [status, setStatus] = useState<ArgusStatus | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [contact, setContact] = useState<ArgusContactState>({ step: "idle" });
  const contactLock = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftProblem, setDraftProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    fetchArgusListing(id)
      .then(setListing)
      .catch((error: unknown) => setProblem(argusProblem(error, "listing")));
    // Whether the AI draft is offered and what it costs; without an answer the section stays hidden.
    fetchArgusStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [fetchArgusListing, fetchArgusStatus, id]);
  useEffect(load, [load]);

  const open = (url: string | null) => {
    if (url) Linking.openURL(url).catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  /** The only place the owner's phone is asked for, and only when the agent taps. */
  const showPhone = () => {
    if (contactLock.current) return;
    contactLock.current = true;
    setContact({ step: "loading" });
    fetchArgusContact(id)
      .then((phones) => setContact({ step: "done", phones }))
      .catch((error: unknown) => setContact({ step: "failed", message: problemText(error, "Telefonul nu a putut fi încărcat acum.") }))
      .finally(() => {
        contactLock.current = false;
      });
  };

  const prepareDraft = () => {
    if (drafting) return;
    setDrafting(true);
    setDraftProblem(null);
    store
      .draftArgusApproach(id)
      .then(setDraft)
      .catch((error: unknown) => setDraftProblem(problemText(error, "Mesajul nu a putut fi pregătit. Încearcă din nou.")))
      .finally(() => setDrafting(false));
  };

  const shown = argusContactView(contact, !!listing?.url);
  const firstPhone = contact.step === "done" ? (contact.phones[0] ?? null) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Anunț Argus</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !listing ? (
        <View accessibilityLabel="Se încarcă anunțul" className="gap-[16px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[240px] rounded-[20px]" />
          <SkeletonBlock className="h-[28px] w-4/5 rounded-full" />
          <SkeletonBlock className="h-[32px] w-2/5 rounded-full" />
          <SkeletonBlock className="h-[200px] rounded-[20px]" />
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 16 }]}>
          <Gallery images={listing.images.map((image) => image.full)} />
          <View className="gap-[4px]">
            <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">
              {["Argus", listing.sourceName, listing.listedByLabel, listing.transactionLabel, argusAdded(listing.date)].filter(Boolean).join(" · ")}
            </Text>
            <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
              {listing.title}
            </Text>
            <Text className="font-mx tracking-[-0.65px] text-[26px] leading-[32px] text-foreground">{argusPrice(listing)}</Text>
            {listing.place ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{listing.place}</Text> : null}
          </View>

          <View className="gap-[8px]">
            {shown.phones.map((phone) => (
              <View key={phone} className="gap-[6px]">
                <View className="flex-row gap-[8px]">
                  <Action icon="phone" label="Sună" hint={phone} primary onPress={() => call(phone)} />
                  {whatsappNumber(phone) ? <Action icon="chat" label="WhatsApp" hint={phone} onPress={() => void whatsapp(phone)} /> : null}
                </View>
                <Text selectable className="font-ms text-[14px] leading-[19px] text-muted-foreground">
                  Telefon proprietar: {phone}
                </Text>
              </View>
            ))}
            {shown.button ? (
              <View className="flex-row">
                <Action icon="phone" label={shown.button} primary={contact.step !== "failed"} onPress={showPhone} />
              </View>
            ) : null}
            {shown.note ? (
              <Text accessibilityRole={contact.step === "failed" ? "alert" : undefined} className="font-m text-[14px] leading-[20px] text-muted-foreground">
                {shown.note}
              </Text>
            ) : null}
            {listing.url ? (
              <View className="flex-row">
                <Action icon="globe" label="Anunțul original" link primary={contact.step === "done" && shown.phones.length === 0} onPress={() => open(listing.url)} />
              </View>
            ) : null}
            {listing.mapUrl ? (
              <View className="flex-row">
                <Action icon="pin" label="Vezi pe hartă" link onPress={() => open(listing.mapUrl)} />
              </View>
            ) : null}
          </View>

          {listing.details.length > 0 ? (
            <View className="overflow-hidden rounded-[20px] bg-card">
              {listing.details.map((row, i) => (
                <Fact key={row.label} label={row.label} value={row.value} first={i === 0} />
              ))}
            </View>
          ) : null}

          {listing.description ? (
            <View className="gap-[6px]">
              <SectionName>Descriere</SectionName>
              <Text selectable className="font-m text-[15px] leading-[22px] text-foreground">
                {listing.description}
              </Text>
            </View>
          ) : null}

          {status?.approachEnabled ? (
            <View className="gap-[8px]">
              <SectionName>Mesaj de abordare</SectionName>
              {draft !== null ? (
                <>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{APPROACH_NOTE}</Text>
                  <Input value={draft} onChangeText={setDraft} multiline accessibilityLabel="Ciornă mesaj de abordare" placeholderTextColor={chrome.placeholder} className="min-h-[140px] bg-card text-[15px] leading-[21px]" textAlignVertical="top" />
                  <View className="flex-row gap-[8px]">
                    {whatsappNumber(firstPhone) ? (
                      <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => void whatsapp(firstPhone, draft).then((opened) => (opened ? undefined : toast.show({ message: WHATSAPP_NOT_OPENED })))}>
                        WhatsApp
                      </Button>
                    ) : null}
                    <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => void Share.share({ message: draft }).catch(() => undefined)}>
                      Distribuie
                    </Button>
                  </View>
                </>
              ) : null}
              {draftProblem ? (
                <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-destructive">
                  {draftProblem}
                </Text>
              ) : null}
              <Button variant={draft === null ? "tinted" : "ghost"} className="min-h-[48px]" disabled={drafting} accessibilityState={{ disabled: drafting }} onPress={prepareDraft}>
                {argusApproachLabel(status.approachCost, drafting, draft !== null)}
              </Button>
            </View>
          ) : null}

          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{ARGUS_LIVE_NOTE}</Text>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
