import { router } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, type TextInputInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function NewLeadScreen() {
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [wants, setWants] = useState("");
  const [missing, setMissing] = useState(false);
  const phoneRef = useRef<TextInputInstance>(null);
  const wantsRef = useRef<TextInputInstance>(null);

  const save = () => {
    if (!name.trim()) {
      setMissing(true);
      return;
    }
    const lead = store.addLead({ name, phone, wants: wants.trim() || "Fără detalii încă" });
    success();
    router.back();
    toast.show({ message: "Lead adăugat", action: { label: "Anulează", onPress: () => store.removeLead(lead.id) } });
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
        {missing ? <Text className="font-m text-[13px] leading-[18px] text-destructive">Scrie numele clientului ca să-l poți salva.</Text> : null}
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
      <Button className="mt-stack min-h-[52px]" onPress={save}>
        Salvează lead-ul
      </Button>
    </ScrollView>
  );
}
