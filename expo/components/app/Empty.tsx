import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";

/**
 * What a list says when it has nothing to show. Drawn by the app in the model's type, so it is the same on iPhone,
 * Android and Quick view; it takes what `EmptyState` takes.
 */
export function Empty({ title, description, action }: { title: string; description?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View className="flex-1 items-center justify-center gap-[4px] px-[28px] py-[32px]">
      <Text accessibilityRole="header" className="text-center font-mx text-[18px] leading-[24px] tracking-[-0.2px] text-foreground">
        {title}
      </Text>
      {description ? <Text className="text-center font-m text-[14px] leading-[20px] text-muted-foreground">{description}</Text> : null}
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} className="mt-[12px] min-h-[46px] items-center justify-center rounded-[14px] bg-primary px-[18px] py-[8px] active:opacity-80">
          <Text className="font-mb text-[15px] leading-[21px] text-primary-foreground">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
