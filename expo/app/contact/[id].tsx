import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/app/Avatar";
import { AiShortcuts } from "@/components/app/AiShortcuts";
import { ContactSummary } from "@/components/app/ContactSummary";
import { Fact } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Empty } from "@/components/app/Empty";
import { HeaderActions } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { CONSENT_METHODS, contactTypeLabel } from "@/lib/clients";
import { readable } from "@/lib/layout";
import { longDate } from "@/lib/schedule";
import { WHATSAPP_SYMBOL } from "@/lib/inbox";
import { call, whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { whatsappNumber } from "@/lib/whatsapp";

import { RequestRow } from "../(tabs)/clients";
import { useHabiRoom } from "@/lib/habi-bubble-store";

export default function ContactScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const contact = store.contactDetail(id);
  const { loadContact } = store;

  const load = useCallback(() => {
    setFailed(null);
    loadContact(id)
      .catch((error: unknown) => setFailed(problemText(error, "Fișa contactului nu a putut fi încărcată.")))
      .finally(() => setLoaded(true));
  }, [id, loadContact]);

  useEffect(load, [load]);

  if (!contact) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
        {!loaded ? (
          <SkeletonRows className="mt-group" count={4} />
        ) : failed ? (
          <LoadError message={failed} onRetry={load} />
        ) : (
          <Empty title="Contactul nu mai este aici" action={{ label: "Înapoi", onPress: () => router.back() }} />
        )}
      </View>
    );
  }

  const phone = contact.phone;
  const method = CONSENT_METHODS.find((m) => m.value === contact.consentMethod)?.label.toLowerCase();
  const consent = contact.consent
    ? ["Acord dat", method, contact.consentAt ? longDate(new Date(contact.consentAt)).toLowerCase() : null].filter(Boolean).join(", ")
    : "Fără acord marketing";

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group + habiRoom }]}
    >
      <Stack.Screen options={{ title: "" }} />
      <HeaderActions actions={[{ label: "Activitate nouă", icon: "calendar.badge.plus", android: "event", onPress: () => router.push({ pathname: "/activity-form", params: { contactId: contact.id, about: contact.name } }) }, { label: "Editează", icon: "pencil", android: "edit", onPress: () => router.push({ pathname: "/contact-form", params: { id: contact.id } }) }]} />
      <View className="flex-row items-center gap-inset">
        <Avatar name={contact.name} size={64} />
        <View className="flex-1">
          <Text className="font-mx tracking-[-0.7px] text-[28px] leading-[34px]">{contact.name}</Text>
          {contact.type === "__unknown__" ? null : (
            <Text variant="caption" className="text-[15px] leading-[20px]">
              {contactTypeLabel(contact.type)}
            </Text>
          )}
        </View>
      </View>

      {phone ? (
        <>
          <View className="mt-margin flex-row gap-stack">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sună-l pe ${contact.name}`}
              onPress={() => call(phone)}
              className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-primary active:opacity-80"
            >
              <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={colors.primaryForeground} />
              <Text className="font-mb text-primary-foreground">Sună</Text>
            </Pressable>
            {whatsappNumber(phone) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Scrie-i lui ${contact.name} pe WhatsApp`}
                onPress={() => void whatsapp(phone)}
                className="min-h-[52px] flex-1 flex-row items-center justify-center gap-stack rounded-control bg-secondary active:opacity-80"
              >
                <SymbolView {...symbolProps(WHATSAPP_SYMBOL)} size={18} tintColor={colors.foreground} />
                <Text className="font-mb">WhatsApp</Text>
              </Pressable>
            ) : null}
          </View>
          <Text variant="caption" className="mt-stack text-center text-[15px] leading-[20px]">
            {phone}
          </Text>
        </>
      ) : (
        <Text variant="caption" className="mt-margin text-[15px] leading-[20px]">
          Contactul nu are un număr de telefon.
        </Text>
      )}

      <SectionTitle className="mt-group">Detalii</SectionTitle>
      <View className="overflow-hidden rounded-card bg-card">
        <Fact first label="Acord" value={consent} />
        {contact.email ? (
          <Pressable accessibilityRole="link" accessibilityLabel={`Scrie un email la ${contact.email}`} onPress={() => void Linking.openURL(`mailto:${contact.email}`).catch(() => undefined)} className="active:bg-secondary">
            <Fact label="Email" value={contact.email} />
          </Pressable>
        ) : null}
        {contact.company ? <Fact label="Companie" value={contact.company} /> : null}
        {contact.source ? <Fact label="Sursă" value={contact.source} /> : null}
      </View>

      {contact.notes ? (
        <>
          <SectionTitle className="mt-group">Notițe</SectionTitle>
          <Text>{contact.notes}</Text>
        </>
      ) : null}

      <ContactSummary contactId={contact.id} />
      <AiShortcuts kind="contact" id={contact.id} name={contact.name} className="mt-group" />

      <SectionTitle className="mt-group">Cereri</SectionTitle>
      {contact.requests.length > 0 ? (
        <View className="overflow-hidden rounded-card bg-card">
          {contact.requests.map((request, i) => (
            <View key={request.id}>
              {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
              <RequestRow request={request} inset />
            </View>
          ))}
        </View>
      ) : (
        <Text variant="caption" className="text-[15px] leading-[20px]">
          Nicio cerere pentru acest contact.
        </Text>
      )}
      <Button variant="tinted" className="mt-item min-h-[52px]" onPress={() => router.push({ pathname: "/request-form", params: { contactId: contact.id } })}>
        Adaugă o cerere
      </Button>
      <Button variant="tinted" className="mt-stack min-h-[52px]" onPress={() => router.push({ pathname: "/contracts/new", params: { contactId: contact.id } })}>
        Contract nou
      </Button>
    </ScrollView>
  );
}
