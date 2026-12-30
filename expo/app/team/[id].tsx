import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminSkeleton, Badges } from "@/components/app/AdminParts";
import { Avatar } from "@/components/app/Avatar";
import { ConfirmModal } from "@/components/app/DevelopmentParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Kpi, KpiGrid, WebNote } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { sendLock, type TeamMemberDetail } from "@/lib/admin";
import { contractDate } from "@/lib/contracts";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** One agent of the agency: who they are, how to reach them, their portfolio in three figures, and switching the account on or off. */
export default function TeamMemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchTeamMember, setTeamMemberActive } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [member, setMember] = useState<TeamMemberDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const lock = useRef(sendLock()).current;

  const load = useCallback(() => {
    setProblem(null);
    fetchTeamMember(id)
      .then(setMember)
      .catch((error: unknown) => setProblem(adminLoadProblem(error, "member")));
  }, [id, fetchTeamMember]);
  useEffect(load, [load]);

  const action = member?.action ?? null;
  const confirm = () => {
    if (!action || !lock.take()) return;
    setBusy(true);
    setFailed(null);
    setTeamMemberActive(id, action.activate)
      .then((answer) => {
        success();
        setMember(answer.member);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => setFailed(adminActionProblem(error, "Statusul agentului nu a putut fi schimbat. Încearcă din nou.")))
      .finally(() => {
        lock.free();
        setBusy(false);
        setAsking(false);
      });
  };
  const contact = (url: string) => Linking.openURL(url).catch(() => toast.error("Nu am putut deschide aplicația pentru contact."));

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>{member?.name ?? "Agent"}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !member ? (
        <View className="px-[20px] pt-[12px]">
          <AdminSkeleton label="Se încarcă agentul" rows={3} />
        </View>
      ) : (
        <>
          <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: action ? 24 : insets.bottom + 24, gap: 14 }]}>
            <View className="gap-[12px] rounded-[20px] bg-card p-[16px]">
              <View className="flex-row items-center gap-[14px]">
                <Avatar name={member.name} size={56} />
                <View className="min-w-0 flex-1">
                  <Text className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">{member.name}</Text>
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                    {member.subtitle} · în echipă din {contractDate(member.since, new Date())}
                  </Text>
                </View>
              </View>
              <Badges badges={member.badges} />
            </View>
            <View className="overflow-hidden rounded-[20px] bg-card">
              <ContactRow icon="send" label="Email" value={member.email} onPress={member.email ? () => contact(`mailto:${member.email}`) : undefined} color={colors.foreground} />
              <View className="ml-[52px] h-[1px] bg-border" />
              <ContactRow icon="phone" label="Telefon" value={member.phone} onPress={member.phone ? () => contact(`tel:${member.phone}`) : undefined} color={colors.foreground} />
            </View>
            <KpiGrid>
              {member.numbers.map((number) => (
                <Kpi key={number.label} label={number.label} value={number.value} half />
              ))}
            </KpiGrid>
            {member.actionNote ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{member.actionNote}</Text> : null}
            <WebNote>{member.webNote}</WebNote>
          </ScrollView>
          {action ? (
            <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              {failed ? (
                <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
                  {failed}
                </Text>
              ) : null}
              <Button variant={action.activate ? "default" : "tinted"} className="min-h-[52px]" disabled={busy} onPress={() => setAsking(true)}>
                {action.label}
              </Button>
            </View>
          ) : null}
          <ConfirmModal question={asking && action ? action.question : null} warning={action?.warning ?? null} confirm={action?.confirm ?? ""} busy={busy} busyLabel={action?.busy ?? ""} onConfirm={confirm} onCancel={() => (busy ? undefined : setAsking(false))} />
        </>
      )}
    </View>
  );
}

function ContactRow({ icon, label, value, onPress, color }: { icon: "send" | "phone"; label: string; value: string | null; onPress: (() => void) | undefined; color: string }) {
  return (
    <Pressable accessibilityRole={onPress ? "button" : "text"} accessibilityLabel={`${label}: ${value ?? "lipsește"}`} disabled={!onPress} onPress={onPress} className="min-h-[56px] flex-row items-center gap-[12px] px-[16px] py-[8px] active:opacity-70">
      <Icon name={icon} size={20} color={color} weight={1.9} />
      <View className="min-w-0 flex-1">
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{label}</Text>
        <Text className="font-ms text-[15px] leading-[21px] text-foreground">{value || "—"}</Text>
      </View>
    </Pressable>
  );
}
