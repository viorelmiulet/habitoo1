import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { leaveThisPhone } from "@/lib/sign-in-gate";
import { useStore } from "@/lib/store";
import { GATE_CHECKING, GATE_FAILED_FALLBACK, GATE_FAILED_TITLE, GATE_LEAVE, GATE_RETRY, roleGate } from "@/lib/workspace";
import { useWorkspaceChoice } from "@/lib/workspace-store";

/**
 * Stands in front of the app until the CRM has said who signed in: an agency account or the platform administrator.
 * While it asks, the loading screen in the shape of Acasă; when the answer did not come, the reason with „Reîncearcă”
 * and a way out of the account. Neither interface is shown by guess.
 */
export function RoleGate({ signedIn }: { signedIn: boolean }) {
  const store = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { ready } = useWorkspaceChoice(store.profile?.userId);
  const [leaving, setLeaving] = useState(false);
  const gate = roleGate({ signedIn, hasProfile: store.profile !== null, state: store.state, choiceReady: ready });
  if (gate === "open") return null;

  const leave = () => {
    setLeaving(true);
    leaveThisPhone()
      .catch(() => toast.show({ message: "Nu am putut ieși din cont" }))
      .finally(() => setLeaving(false));
  };

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { paddingTop: Math.max(54, insets.top + 10), paddingBottom: insets.bottom + 24, paddingHorizontal: 18 }]} className="bg-background">
      {gate === "checking" ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={GATE_CHECKING} className="gap-[18px]">
          <View className="flex-row items-center gap-[10px]">
            <View className="flex-1 gap-[8px]">
              <View className="h-[22px] w-3/5 rounded-full bg-muted" />
              <View className="h-[13px] w-2/5 rounded-full bg-muted" />
            </View>
            <View className="h-[42px] w-[42px] rounded-full bg-muted" />
            <View className="h-[42px] w-[42px] rounded-full bg-muted" />
          </View>
          <View className="h-[76px] rounded-[22px] bg-card" />
          {[0, 1].map((row) => (
            <View key={row} className="flex-row justify-between">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="items-center gap-[7px]">
                  <View className="h-[60px] w-[60px] rounded-[20px] bg-muted" />
                  <View className="h-[12px] w-[52px] rounded-full bg-muted" />
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View accessibilityRole="alert" className="mt-[24px] gap-[6px] rounded-[22px] bg-card p-[18px]">
          <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
            {GATE_FAILED_TITLE}
          </Text>
          <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{store.problem ?? GATE_FAILED_FALLBACK}</Text>
          <Button className="mt-[14px] min-h-[52px]" onPress={store.reload}>
            {GATE_RETRY}
          </Button>
          <Button variant="tinted" className="min-h-[48px]" disabled={leaving} onPress={leave}>
            {leaving ? "Se închide sesiunea…" : GATE_LEAVE}
          </Button>
        </View>
      )}
    </View>
  );
}
