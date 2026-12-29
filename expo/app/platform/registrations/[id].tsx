import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Icon, type IconName } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { type DecideAsk, DecideModal, PlatformLine, PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import type { PlatformDecision, PlatformRegistration } from "@/lib/platform";
import { call, whatsapp } from "@/lib/screen";
import { platformLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { whatsappNumber } from "@/lib/whatsapp";

/**
 * One registration request: who asks, the company and what ANAF says about it, then „Respinge” and „Aprobă”. Each
 * asks first; the CRM decides again whether the request can still be answered and says who answered it meanwhile.
 */
export default function RegistrationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPlatformRegistration, decidePlatformRegistration } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [request, setRequest] = useState<PlatformRegistration | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState<PlatformDecision | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the CRM said when the request had already been answered by someone else. */
  const [already, setAlready] = useState<string | null>(null);
  const sending = useRef(false);
  const turn = useRef(0);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      if (!quiet) setProblem(null);
      fetchPlatformRegistration(id)
        .then((answer) => {
          if (mine !== turn.current) return;
          setRequest(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current || quiet) return;
          setProblem(platformLoadProblem(error, "request"));
        });
    },
    [fetchPlatformRegistration, id],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const decide = (reason: string) => {
    // One answer at a time: a second tap while the first is on its way sends nothing.
    if (!asking || sending.current) return;
    sending.current = true;
    setBusy(true);
    turn.current += 1;
    decidePlatformRegistration(id, asking, reason)
      .then((result) => {
        setRequest(result.request);
        setAlready(result.done ? null : result.message);
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Cererea nu a putut fi rezolvată. Încearcă din nou.") }))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  const ask: DecideAsk | null = !request || !asking ? null : asking === "approve" ? request.approve : request.reject;
  const phone = request?.contact.phone ?? null;
  const email = request?.contact.email ?? null;
  const canWrite = Boolean(whatsappNumber(phone));
  const canDecide = Boolean(request?.approve && request.reject);

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Cerere de înscriere</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !request ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă cererea" />
        </View>
      ) : (
        <>
          <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: canDecide ? 24 : insets.bottom + 24, gap: 12 }]}>
            <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
              <Text accessibilityRole="header" className="font-mx text-[20px] leading-[26px] text-foreground">
                {request.agencyName}
              </Text>
              <PlatformStatus label={request.statusLabel} tone={request.statusTone} />
              {request.resolved ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.resolved}</Text> : null}
            </View>
            {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}

            <AdminCard title="Starea firmei la ANAF">
              <View className="gap-[6px]">
                <PlatformStatus label={request.anaf.label} tone={request.anaf.tone} />
                {request.anaf.detail ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{request.anaf.detail}</Text> : null}
              </View>
            </AdminCard>

            <AdminCard title="Solicitant" description={request.contact.name}>
              {phone || email ? (
                <View className="flex-row gap-[8px]">
                  {phone ? <ContactAction icon="phone" label="Sună" said={`Sună pe ${request.contact.name}`} onPress={() => call(phone)} /> : null}
                  {email ? (
                    <ContactAction icon="mail" label="Email" said={`Scrie un email lui ${request.contact.name}`} onPress={() => Linking.openURL(`mailto:${email}`).catch(() => toast.show({ message: "Aplicația de email nu a putut fi deschisă" }))} />
                  ) : null}
                  {canWrite ? (
                    <ContactAction
                      icon="chat"
                      label="WhatsApp"
                      said={`Scrie pe WhatsApp lui ${request.contact.name}`}
                      onPress={() => void whatsapp(phone).then((opened) => (opened ? undefined : toast.show({ message: "WhatsApp nu a putut fi deschis" })))}
                    />
                  ) : null}
                </View>
              ) : (
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Cererea nu are telefon sau email.</Text>
              )}
            </AdminCard>

            {request.sections.map((section) => (
              <AdminCard key={section.title} title={section.title}>
                <View className="gap-[10px]">
                  {section.lines.map((line) => (
                    <PlatformLine key={line.label} label={line.label} value={line.value} />
                  ))}
                </View>
              </AdminCard>
            ))}
          </ScrollView>
          {canDecide ? (
            <View className="flex-row gap-[10px] border-t border-border bg-background px-[18px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <Button variant="tinted" className="min-h-[52px] flex-1" disabled={busy} onPress={() => setAsking("reject")}>
                Respinge
              </Button>
              <Button className="min-h-[52px] flex-1" disabled={busy} onPress={() => setAsking("approve")}>
                Aprobă
              </Button>
            </View>
          ) : null}
        </>
      )}
      <DecideModal ask={ask} busy={busy} onConfirm={decide} onCancel={() => (busy ? undefined : setAsking(null))} />
    </View>
  );
}

/** One way to reach the person who asked: its icon above its name, so three stand side by side on a narrow phone. */
function ContactAction({ icon, label, said, onPress }: { icon: IconName; label: string; said: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={said} onPress={onPress} className="min-h-[60px] flex-1 items-center justify-center gap-[4px] rounded-[14px] bg-secondary px-[6px] py-[8px] active:opacity-70">
      <Icon name={icon} size={20} color={colors.foreground} weight={1.9} />
      <Text className="text-center font-mb text-[13px] leading-[18px] text-foreground">{label}</Text>
    </Pressable>
  );
}
