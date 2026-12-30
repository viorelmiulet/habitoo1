import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, type TextInputInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GoogleButton, OrSeparator } from "@/components/app/GoogleButton";
import { VersionTag } from "@/components/app/VersionTag";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { getMobileLinks } from "@/lib/api.gen";
import { GOOGLE_CODE_BUTTON, GOOGLE_CODE_BUSY, GOOGLE_CODE_HINT, GOOGLE_CODE_LABEL, GOOGLE_OTHER_ACCOUNT, googleButtonShown } from "@/lib/google-sign-in";
import { continueWithGoogle as runGoogle, enterGoogleCode, useGoogleNote, useGooglePending } from "@/lib/google-sign-in-phone";
import { readable } from "@/lib/layout";
import { APP_VERSION_SPOKEN } from "@/lib/release";
import { signIn } from "@/lib/supabase-auth";
import { radius, space } from "@/lib/theme";

function signInProblem(error: unknown): string {
  const text = error instanceof Error ? error.message.toLowerCase() : "";
  if (text.includes("invalid login") || text.includes("invalid credentials")) return "Email sau parolă greșită.";
  if (text.includes("not confirmed")) return "Adresa de email nu este confirmată încă. Deschide linkul primit pe email.";
  return "Nu am putut face autentificarea. Verifică internetul și încearcă din nou.";
}

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const googleNote = useGoogleNote();
  // Câmpul pentru cod stă pe ecran cât așteaptă o intrare pornită de pe acest telefon.
  const codeShown = useGooglePending() && Platform.OS !== "web";
  const passwordRef = useRef<TextInputInstance>(null);
  // After a good sign-in the screen is replaced by the app, so nothing may be set on it any more.
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const continueWithGoogle = () => {
    if (busy || googleBusy || codeBusy) return;
    setGoogleBusy(true);
    setProblem(null);
    void runGoogle().then((outcome) => {
      if (!mounted.current || outcome.entered) return;
      setGoogleBusy(false);
    });
  };

  const submitCode = () => {
    if (busy || googleBusy || codeBusy || !code.trim()) return;
    setCodeBusy(true);
    setProblem(null);
    void enterGoogleCode(code.trim()).then((outcome) => {
      if (!mounted.current || outcome.entered) return;
      setCodeBusy(false);
    });
  };

  const submit = async () => {
    if (busy || googleBusy || codeBusy) return;
    if (!email.trim() || !password) {
      setProblem("Scrie emailul și parola contului tău Habitoo.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      setProblem(signInProblem(error));
      setBusy(false);
    }
  };

  const forgot = () => {
    getMobileLinks()
      .then((links) => Linking.openURL(links.forgotPasswordUrl))
      .catch(() => setProblem("Nu am putut deschide pagina de resetare a parolei. Încearcă din nou."));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          readable,
          { flexGrow: 1, justifyContent: "center", paddingHorizontal: space.margin, paddingTop: insets.top + space.group, paddingBottom: insets.bottom + space.group },
        ]}
      >
        <View className="flex-row items-center gap-inset bg-plate p-inset" style={{ borderRadius: radius.hero }}>
          <Image source={require("../assets/habitoo-mark.png")} style={{ width: 56, height: 56 }} contentFit="contain" accessibilityLabel="Habitoo" />
          <View className="flex-1">
            <View className="flex-row items-center" style={{ gap: 11 }}>
              <Text accessibilityRole="header" accessibilityLabel={APP_VERSION_SPOKEN} className="font-mx tracking-[-0.7px] text-[28px] leading-[34px] text-on-plate">
                Habitoo
              </Text>
              <VersionTag />
            </View>
            <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">Intră cu contul de pe site</Text>
          </View>
        </View>

        <View className="mt-group gap-item">
          <View className="gap-inline">
            <Text variant="caption" className="font-ms">
              Email
            </Text>
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder="nume@agentie.ro"
              accessibilityLabel="Email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          </View>
          <View className="gap-inline">
            <Text variant="caption" className="font-ms">
              Parolă
            </Text>
            <Input
              ref={passwordRef}
              value={password}
              onChangeText={setPassword}
              placeholder="Parola ta"
              accessibilityLabel="Parolă"
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </View>
          {problem ? (
            <Text accessibilityLiveRegion="polite" className="font-m text-[15px] leading-[20px] text-destructive">
              {problem}
            </Text>
          ) : null}
          <Button className="mt-stack min-h-[52px]" onPress={submit} disabled={busy || googleBusy || codeBusy}>
            {busy ? "Se verifică…" : "Intră în cont"}
          </Button>
          <Pressable accessibilityRole="link" onPress={forgot} className="min-h-[44px] items-center justify-center active:opacity-60">
            <Text className="font-ms text-[15px] leading-[20px] text-muted-foreground">Ai uitat parola?</Text>
          </Pressable>
          {googleButtonShown(Platform.OS) ? (
            <View className="gap-item">
              <OrSeparator />
              <GoogleButton busy={googleBusy} disabled={busy || googleBusy || codeBusy} onPress={continueWithGoogle} />
              {googleNote ? (
                <View accessibilityLiveRegion="polite" className="gap-inline">
                  <Text className="font-m text-[15px] leading-[20px] text-destructive">{googleNote.text}</Text>
                  {googleNote.otherAccount ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{GOOGLE_OTHER_ACCOUNT}</Text> : null}
                </View>
              ) : null}
              {codeShown ? (
                <View className="gap-inline">
                  <Text variant="caption" className="font-ms">
                    {GOOGLE_CODE_LABEL}
                  </Text>
                  <Input
                    value={code}
                    onChangeText={setCode}
                    placeholder="ABCD-EFGH"
                    accessibilityLabel={GOOGLE_CODE_LABEL}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoComplete="off"
                    maxLength={12}
                    returnKeyType="go"
                    onSubmitEditing={submitCode}
                  />
                  <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{GOOGLE_CODE_HINT}</Text>
                  <Button variant="tinted" className="min-h-[52px]" onPress={submitCode} disabled={busy || googleBusy || codeBusy || !code.trim()}>
                    {codeBusy ? GOOGLE_CODE_BUSY : GOOGLE_CODE_BUTTON}
                  </Button>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
