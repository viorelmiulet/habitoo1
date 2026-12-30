import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { APP_VERSION_LABEL } from "@/lib/release";
import { brand } from "@/lib/theme";

// Eticheta de versiune de lângă numele Habitoo (V20): alamă cu litere bleumarin, la fel în ambele teme, ca pe site.
// E ascunsă de cititorul de ecran: titlul de lângă ea spune versiunea.
export function VersionTag() {
  return (
    <View
      testID="version-tag"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ backgroundColor: brand.brass, borderRadius: 9, paddingVertical: 2, paddingHorizontal: 8 }}
    >
      <Text className="font-mx text-[14px] leading-[18px]" style={{ color: brand.navy }}>
        {APP_VERSION_LABEL}
      </Text>
    </View>
  );
}
