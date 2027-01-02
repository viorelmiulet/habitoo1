import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  RETURN_BACK,
  RETURN_FALLBACK_MS,
  RETURN_NO_ANSWER_MS,
  RETURN_SLOW,
  RETURN_WORKING,
  returnExit,
  returnLeaveNow,
  returnSkipsRedeem,
  type ReturnExit,
} from "@/lib/google-return";
import { arriveForGoogleConfirm, arriveFromGoogle } from "@/lib/google-sign-in-phone";
import { useSignInGate } from "@/lib/sign-in-gate";
import { useSession } from "@/lib/supabase-auth";

function go(exit: ReturnExit): void {
  if (exit.kind === "home") {
    // Un al doilea ecran al aceluiași link, rămas dedesubt, iese și el: în istoric rămâne numai Acasă.
    if (router.canDismiss()) router.dismissAll();
    router.replace("/");
  } else if (exit.kind === "sign-in") router.replace("/sign-in");
  else if (exit.kind === "back") router.back();
}

// Linkul „Înapoi în aplicație” de pe pagina Habitoo deschide această rută, și când Android a închis aplicația
// între timp. Codul din link se schimbă pe sesiune la CRM, cu secretul păstrat pe telefon; apoi ruta iese:
// pe Acasă, în locul ei, după o intrare reușită, și înapoi la intrare altfel (regulile: lib/google-return.ts).
export default function GoogleReturn() {
  const { code, r } = useLocalSearchParams<{ code?: string; r?: string }>();
  const { ready, held } = useSignInGate();
  const { session, loading } = useSession();
  const hasSession = Boolean(session);
  const started = useRef(false);
  const [entered, setEntered] = useState<boolean | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!ready || loading || started.current) return;
    started.current = true;
    const link = typeof code === "string" && code ? code : null;
    // DA6: linkul unei confirmări cu Google („Șterge contul”) merge la fereastra ei; ecranul iese fără să schimbe nimic.
    if (link && hasSession && !held && arriveForGoogleConfirm({ code: link, ref: typeof r === "string" && r ? r : null })) {
      setEntered(false);
      return;
    }
    if (returnSkipsRedeem({ hasSession, held, code: link }) || !link) {
      setEntered(false);
      return;
    }
    const done = (outcome: { entered: boolean } | undefined) => setEntered(outcome?.entered === true);
    void arriveFromGoogle({ code: link, ref: typeof r === "string" && r ? r : null }).then(done, () => done(undefined));
  }, [ready, loading, hasSession, held, code, r]);

  // Fără răspuns: un mesaj clar și butonul de întoarcere; răspunsul care mai vine este folosit oricum.
  useEffect(() => {
    if (entered !== null) return;
    const timer = setTimeout(() => setSlow(true), RETURN_NO_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [entered]);

  // Plecarea: după ce stiva a primit ecranele noii stări (un pas după afișare), și încă o dată la 5 secunde
  // dacă ecranul a rămas deschis. Ecranul plecat nu mai are cronometre.
  useEffect(() => {
    if (entered === null || held) return;
    const leave = () => go(returnExit({ entered, hasSession, held, canGoBack: router.canGoBack() }));
    const first = setTimeout(leave, 0);
    const again = setTimeout(leave, RETURN_FALLBACK_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(again);
    };
  }, [entered, hasSession, held]);

  const waiting = slow && entered === null;
  return (
    <View className="flex-1 items-center justify-center bg-background p-6" style={{ gap: 20 }}>
      <Text accessibilityLiveRegion="polite" className="text-center font-m text-[16px] leading-[22px] text-muted-foreground">
        {waiting ? RETURN_SLOW : RETURN_WORKING}
      </Text>
      {waiting ? (
        <Button className="min-h-[48px] min-w-[200px]" onPress={() => go(returnLeaveNow({ hasSession, held, canGoBack: router.canGoBack() }))}>
          {RETURN_BACK}
        </Button>
      ) : null}
    </View>
  );
}
