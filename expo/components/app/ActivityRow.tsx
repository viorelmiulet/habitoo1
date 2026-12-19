import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { IconButton } from "@/components/app/IconButton";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Activity, activityKindLabel, activityStatusLabel, activitySubject } from "@/lib/agenda";
import { success } from "@/lib/haptics";
import { clock, dayTitle } from "@/lib/schedule";
import { problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** One activity: when, what and for whom; planned ones can be ticked off in place. */
export function ActivityRow({ activity, now, showDay, showAgent }: { activity: Activity; now: Date; showDay?: boolean; showAgent?: boolean }) {
  const store = useStore();
  const toast = useToast();
  const colors = useThemeColors();
  const at = new Date(activity.at);
  const kind = activityKindLabel(activity.kind);
  const detail = [showDay ? dayTitle(at, now) : null, kind, activitySubject(activity), showAgent ? activity.assignedTo?.name : null].filter(Boolean).join(", ");
  const cancelled = activity.status === "cancelled";

  const finish = () => {
    success();
    store
      .saveActivity(activity.id, { status: "done" })
      .then(() =>
        toast.show({
          message: "Activitate finalizată",
          action: { label: "Anulează", onPress: () => void store.saveActivity(activity.id, { status: "planned" }).catch(() => undefined) },
        }),
      )
      .catch((error: unknown) => toast.show({ message: problemText(error, "Activitatea nu a putut fi salvată") }));
  };

  return (
    <View className="min-h-[64px] flex-row items-center gap-item px-margin">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${clock(at)}, ${activity.title}, ${detail}, ${activityStatusLabel(activity.status)}`}
        onPress={() => router.push({ pathname: "/activity-form", params: { id: activity.id } })}
        className="min-h-[64px] flex-1 flex-row items-center gap-item py-item active:opacity-70"
      >
        <Text className="w-[52px] font-mb text-[15px] leading-[20px]" style={TABULAR}>
          {clock(at)}
        </Text>
        <View className="flex-1">
          <Text className={cn("font-mb text-[17px] leading-[22px]", cancelled && "text-muted-foreground line-through")} numberOfLines={1}>
            {activity.title}
          </Text>
          <Text variant="caption" className="text-[15px] leading-[20px]" numberOfLines={1}>
            {detail}
          </Text>
        </View>
      </Pressable>
      {activity.status === "planned" ? (
        <IconButton icon="checkmark" label={`Marchează ca finalizată: ${activity.title}`} tint={colors.foreground} onPress={finish} />
      ) : (
        <Text variant="caption">{activityStatusLabel(activity.status)}</Text>
      )}
    </View>
  );
}
