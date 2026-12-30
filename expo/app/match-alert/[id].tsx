import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { whatsapp } from "@/lib/screen";
import { WHATSAPP_NOT_OPENED, whatsappNumber } from "@/lib/whatsapp";
import { type AlertDraft, mailLink } from "@/lib/agenda";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** The message for a match: prepared by the CRM, edited and sent by the agent. Nothing is sent from here on its own. */
export default function MatchAlertScreen() {
  const { id, title, client, status } = useLocalSearchParams<{ id: string; title?: string; client?: string; status?: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<AlertDraft | null>(null);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<"regenerate" | "sent" | null>(null);
  const { matchAlertDraft } = store;

  const load = useCallback(
    (regenerate: boolean) => {
      setFailed(null);
      if (regenerate) setBusy("regenerate");
      matchAlertDraft(id, regenerate)
        .then((next) => {
          setDraft(next);
          setText(next.text);
        })
        .catch((error: unknown) => {
          const message = problemText(error, "Mesajul nu a putut fi pregătit. Verifică internetul și încearcă din nou.");
          if (regenerate) toast.show({ message });
          else setFailed(message);
        })
        .finally(() => setBusy(null));
    },
    [id, matchAlertDraft, toast],
  );

  useEffect(() => load(false), [load]);

  const open = (url: string | null) => {
    if (url) Linking.openURL(url).catch(() => toast.show({ message: "Aplicația nu a putut fi deschisă" }));
  };

  const markSent = () => {
    if (busy) return;
    setBusy("sent");
    store
      .setMatchAlertStatus(id, "sent")
      .then(() => {
        success();
        toast.show({ message: "Marcat ca trimis și adăugat în istoricul clientului" });
        router.back();
      })
      .catch((error: unknown) => {
        toast.show({ message: problemText(error, "Potrivirea nu a putut fi marcată") });
        setBusy(null);
      });
  };

  const writable = draft ? whatsappNumber(draft.phone) !== null : false;
  const mail = draft ? mailLink(draft.email, draft.subject, text) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title: "Mesaj către client" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.item }]}
      >
        <View>
          <Text className="font-mx tracking-[-0.6px] text-[24px] leading-[30px]">{client ? `Pentru ${client}` : "Mesaj către client"}</Text>
          {title ? (
            <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
              {title}
            </Text>
          ) : null}
        </View>
        {failed ? (
          <LoadError message={failed} onRetry={() => load(false)} />
        ) : !draft ? (
          <SkeletonRows count={3} />
        ) : (
          <>
            <Text variant="caption" className="text-[15px] leading-[20px]">
              {draft.isAi ? "Ciornă AI: verifică înainte de trimitere." : "Mesaj simplu, fără AI."}
              {draft.notice ? ` ${draft.notice}` : ""}
            </Text>
            <Input value={text} onChangeText={setText} multiline accessibilityLabel="Mesaj către client" className="min-h-[160px]" textAlignVertical="top" />
            <View className="flex-row flex-wrap gap-stack">
              {writable ? (
                <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => void whatsapp(draft.phone, text).then((opened) => (opened ? undefined : toast.show({ message: WHATSAPP_NOT_OPENED })))}>
                  WhatsApp
                </Button>
              ) : null}
              {mail ? (
                <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => open(mail)}>
                  Email
                </Button>
              ) : null}
              <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => void Share.share({ message: text }).catch(() => undefined)}>
                Distribuie
              </Button>
            </View>
            {!writable && !mail ? (
              <Text variant="caption" className="text-[15px] leading-[20px]">
                Contactul nu are telefon sau email în Habitoo. Poți distribui mesajul din altă aplicație.
              </Text>
            ) : null}
            <Button variant="ghost" className="min-h-[48px]" disabled={busy !== null} onPress={() => load(true)}>
              {busy === "regenerate" ? "Se pregătește…" : "Regenerează mesajul"}
            </Button>
            {status === "sent" ? (
              <Text variant="caption" className="text-center text-[15px] leading-[20px]">
                Potrivirea este deja marcată ca trimisă.
              </Text>
            ) : (
              <>
                <Button className="min-h-[52px]" disabled={busy !== null} onPress={markSent}>
                  {busy === "sent" ? "Se salvează…" : "Am trimis"}
                </Button>
                <Text variant="caption" className="text-center text-[15px] leading-[20px]">
                  Mesajul nu pleacă singur: îl trimiți tu, apoi apeși „Am trimis”.
                </Text>
              </>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
