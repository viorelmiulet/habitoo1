import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { arriveFromGoogle } from "@/lib/google-sign-in-phone";
import { useSignInGate } from "@/lib/sign-in-gate";

// Linkul „Înapoi în aplicație” de pe pagina Habitoo deschide această rută, și când Android a închis aplicația
// între timp. Codul din link se schimbă pe sesiune la CRM, cu secretul păstrat pe telefon; apoi ruta iese.
export default function GoogleReturn() {
  const { code, r } = useLocalSearchParams<{ code?: string; r?: string }>();
  const { ready } = useSignInGate();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const leave = () => {
      if (router.canGoBack()) router.back();
      else router.replace("/");
    };
    if (typeof code !== "string" || !code) {
      leave();
      return;
    }
    void arriveFromGoogle({ code, ref: typeof r === "string" && r ? r : null }).then(leave, leave);
  }, [ready, code, r]);

  return (
    <View className="flex-1 items-center justify-center bg-background p-6">
      <Text accessibilityLiveRegion="polite" className="text-center font-m text-[16px] leading-[22px] text-muted-foreground">
        Se termină intrarea cu Google…
      </Text>
    </View>
  );
}
