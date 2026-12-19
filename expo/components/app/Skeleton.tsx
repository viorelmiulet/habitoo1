import { View } from "react-native";

import { cn } from "@/lib/utils";

/** The shape of rows that are on their way. */
export function SkeletonRows({ count = 4, photo = false, className }: { count?: number; photo?: boolean; className?: string }) {
  return (
    <View accessibilityLabel="Se încarcă" className={cn("gap-item px-margin", className)}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="flex-row items-center gap-inset">
          <View className={cn("bg-muted", photo ? "h-[84px] w-[112px] rounded-control" : "h-[44px] w-[44px] rounded-full")} />
          <View className="flex-1 gap-stack">
            <View className="h-[16px] w-3/5 rounded-full bg-muted" />
            <View className="h-[14px] w-4/5 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <View accessibilityLabel="Se încarcă" className={cn("rounded-card bg-muted", className)} />;
}
