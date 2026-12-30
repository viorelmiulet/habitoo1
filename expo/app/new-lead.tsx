import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, type TextInputInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function NewLeadScreen() {
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // Opened from a WhatsApp conversation with an unknown number: the name and number come filled in.
  const given = useLocalSearchParams<{ name?: string; phone?: string }>();
  const [name, setName] = useState(given.name ?? "");
  const [phone, setPhone] = useState(given.phone ?? "");
  const [wants, setWants] = useState("");
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const phoneRef = useRef<TextInputInstance>(null);
  const wantsRef = useRef<TextInputInstance>(null);

  const save = () => {
    if (!name.trim()) {
      setMissing(true);
      return;
    }
    if (saving) return;
    setSaving(true);
    setProblem(null);
    store
      .addLead({ name, phone, wants })
      .then((lead) => {
        success();
        router.back();
        toast.show({
          message: "Lead adăugat",
          action: {
            label: "Anulează",
            onPress: () => void store.removeLead(lead.id).catch((error: unknown) => toast.show({ message: problemText(error, "Lead-ul nu a putut fi șters.") })),
          },
        });
      })
      .catch((error: unknown) => {
        setProblem(problemText(error, "Lead-ul nu a putut fi salvat. Verifică internetul și încearcă din nou."));
        setSaving(false);
      });
  };

  return (
    <ScrollView
      className="bg-background"
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ padding: space.margin, paddingBottom: insets.bottom + space.margin, gap: space.item }}
    >
      <View className="gap-inline">
        <Text variant="caption" className="font-ms">
          Nume
        </Text>
        <Input
          autoFocus
          value={name}
          onChangeText={(t) => {
            setName(t);
            setMissing(false);
          }}
          placeholder="Numele clientului"
          accessibilityLabel="Nume"
          textContentType="name"
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        {missing ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">Scrie numele clientului ca să-l poți salva.</Text> : null}
      </View>
      <View className="gap-inline">
        <Text variant="caption" className="font-ms">
          Telefon
        </Text>
        <Input
          ref={phoneRef}
          value={phone}
          onChangeText={setPhone}
          placeholder="07xx xxx xxx"
          accessibilityLabel="Telefon"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          returnKeyType="next"
          onSubmitEditing={() => wantsRef.current?.focus()}
        />
      </View>
      <View className="gap-inline">
        <Text variant="caption" className="font-ms">
          Ce caută
        </Text>
        <Input
          ref={wantsRef}
          value={wants}
          onChangeText={setWants}
          placeholder="De exemplu: 2 camere în Titan, până la 90.000 €"
          accessibilityLabel="Ce caută"
          multiline
          className="min-h-[88px]"
          textAlignVertical="top"
        />
      </View>
      {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
      <Button className="mt-stack min-h-[52px]" onPress={save} disabled={saving}>
        {saving ? "Se salvează…" : "Salvează lead-ul"}
      </Button>
    </ScrollView>
  );
}
