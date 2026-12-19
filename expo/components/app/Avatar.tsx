import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { initials } from "@/lib/schedule";

/** A person shown as their initials. */
export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View
      accessible={false}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className="items-center justify-center bg-secondary"
    >
      <Text className="font-mb text-foreground" style={{ fontSize: size * 0.36, lineHeight: size * 0.5 }}>
        {initials(name)}
      </Text>
    </View>
  );
}
