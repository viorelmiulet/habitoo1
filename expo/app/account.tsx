import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SectionTitle } from "@/components/app/SectionTitle";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { useStore } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { radius, space, useThemeColors } from "@/lib/theme";

export default function AccountScreen() {
  const store = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const clear = () => {
    store.clearExamples();
    toast.show({ message: "Exemplele au fost șterse", action: { label: "Anulează", onPress: store.restoreExamples } });
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[readable, { paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }]}
    >
      <View className="flex-row items-center gap-inset bg-plate p-inset" style={{ borderRadius: radius.hero }}>
        <Image source={require("../assets/habitoo-mark.png")} style={{ width: 56, height: 56 }} contentFit="contain" accessibilityLabel="Habitoo" />
        <View className="flex-1">
          <Text className="font-mx text-[28px] leading-[34px] tracking-tight text-on-plate">Habitoo</Text>
          <Text className="font-m text-[15px] leading-[20px] text-on-plate-muted">CRM imobiliar</Text>
        </View>
      </View>

      <SectionTitle className="mt-group">Contul agenției</SectionTitle>
      <Text>Conectarea cu contul Habitoo nu este încă disponibilă în aplicație. Până atunci, contul tău se deschide în browser.</Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL("https://habitoocrm.lovable.app/login").catch(() => undefined)}
        className="mt-item min-h-[52px] flex-row items-center justify-between rounded-card bg-card px-inset active:bg-secondary"
      >
        <Text className="flex-1 font-ms">Deschide Habitoo în browser</Text>
        <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
      </Pressable>

      <SectionTitle className="mt-group">Date de exemplu</SectionTitle>
      {store.cleared ? (
        <>
          <Text>Exemplele sunt șterse. Rămân doar lead-urile adăugate de tine.</Text>
          <Button variant="tinted" className="mt-item min-h-[52px]" onPress={store.restoreExamples}>
            Readu exemplele
          </Button>
        </>
      ) : (
        <>
          <Text>Proprietățile, lead-urile și vizionările pe care le vezi sunt exemple, nu datele agenției tale.</Text>
          <Button variant="tinted" className="mt-item min-h-[52px]" onPress={clear}>
            Șterge exemplele
          </Button>
        </>
      )}
    </ScrollView>
  );
}
