import { ToastHost } from "@/components/ui/Toast";
import { useRef } from "react";
import { ActivityIndicator, FlatList, type ListRenderItem, Modal, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { RequestsSkeleton } from "@/components/app/PlatformParts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import type { usePaged } from "@/lib/use-paged";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The pieces the administrator's lists share: the list read page by page, the row of filters and the sheet of choices.

/** One of several filters, in a row that scrolls sideways when the names do not fit the phone. */
export function FilterChips<T extends string>({ options, value, onChange, label }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={label} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }} style={{ flexGrow: 0 }}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-[16px] active:opacity-80", on ? "bg-primary" : "bg-card")}
          >
            <Text className={on ? "font-mb text-[14px] leading-[20px] text-primary-foreground" : "font-ms text-[14px] leading-[20px] text-foreground"}>{option.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * A list read page by page: the shape of its rows while the first page is on its way, what it says when empty, the
 * problem with „Reîncearcă” when the first read fails, pull to refresh, and the next page as the end comes near.
 */
export function PagedList<T extends { id: string }>({ list, renderItem, loadingLabel }: { list: ReturnType<typeof usePaged<T>>; renderItem: ListRenderItem<T>; loadingLabel: string }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  if (list.problem) return <OwnerProblemView problem={list.problem} onRetry={list.retry} />;
  return (
    <FlatList
      data={list.rows ?? []}
      keyExtractor={(row) => row.id}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 18, paddingTop: 14, paddingBottom: insets.bottom + 24 }]}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={colors.mutedForeground} />}
      onEndReached={list.more === "failed" ? undefined : list.loadMore}
      onEndReachedThreshold={0.4}
      ListEmptyComponent={list.rows === null ? <RequestsSkeleton label={loadingLabel} /> : <Empty title={list.empty?.title ?? ""} description={list.empty?.description} />}
      ListFooterComponent={
        list.more === "busy" ? (
          <View accessibilityLabel="Se încarcă următoarele" className="items-center py-[16px]">
            <ActivityIndicator color={colors.mutedForeground} />
          </View>
        ) : list.more === "failed" ? (
          <View className="gap-[8px] pt-[14px]">
            <Text accessibilityRole="alert" className="text-center font-m text-[14px] leading-[20px] text-muted-foreground">
              Următoarele nu au putut fi încărcate.
            </Text>
            <Button variant="tinted" className="min-h-[48px]" onPress={list.loadMore}>
              Reîncearcă
            </Button>
          </View>
        ) : undefined
      }
      ItemSeparatorComponent={ListGap}
      renderItem={renderItem}
    />
  );
}

function ListGap() {
  return <View className="h-[12px]" />;
}

export interface SheetChoice {
  value: string;
  label: string;
  detail?: string | null;
  /** The choice in force now: shown, marked, not tappable. */
  current?: boolean;
  /** Why this choice cannot be taken; it is then not tappable. */
  refusal?: string | null;
}

/** A short list to pick one from (a plan, a term, a state). Picking sends nothing: the question comes next. */
export function ChoiceSheet({ title, choices, onPick, onCancel }: { title: string | null; choices: readonly SheetChoice[]; onPick: (value: string) => void; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  // While the sheet fades out its words stay, so it never shows as an empty card.
  const last = useRef<{ title: string; choices: readonly SheetChoice[] } | null>(null);
  if (title !== null) last.current = { title, choices };
  const shown = last.current;
  return (
    <Modal visible={title !== null} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-end p-[20px]">
        <Pressable accessibilityRole="button" accessibilityLabel="Renunță" className="absolute bottom-0 left-0 right-0 top-0 bg-black/50 dark:bg-black/60" onPress={onCancel} />
        <View accessibilityViewIsModal className="w-full gap-[10px] rounded-[22px] bg-card p-[18px]" style={{ maxWidth: 480, marginBottom: insets.bottom + 12, maxHeight: "86%" }}>
          <Text accessibilityRole="header" className="font-mb text-[17px] leading-[24px] text-foreground">
            {shown?.title ?? ""}
          </Text>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {(shown?.choices ?? []).map((choice) => {
              const off = choice.current === true || Boolean(choice.refusal);
              return (
                <Pressable
                  key={choice.value}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: off, selected: choice.current === true }}
                  accessibilityLabel={`${choice.label}${choice.current ? ", ales acum" : ""}${choice.detail ? `. ${choice.detail}` : ""}${choice.refusal ? `. ${choice.refusal}` : ""}`}
                  disabled={off}
                  onPress={() => onPick(choice.value)}
                  className={cn("min-h-[52px] justify-center gap-[2px] rounded-[14px] px-[14px] py-[9px]", choice.current ? "bg-primary/15" : "bg-secondary active:opacity-70")}
                >
                  <View className="flex-row items-center gap-[8px]">
                    <Text className={cn("flex-1 font-mb text-[15px] leading-[21px]", choice.refusal ? "text-muted-foreground" : "text-foreground")}>{choice.label}</Text>
                    {choice.current ? <Text className="font-mb text-[12px] leading-[16px] text-foreground dark:text-brass-text">Acum</Text> : null}
                  </View>
                  {choice.detail ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{choice.detail}</Text> : null}
                  {choice.refusal ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{choice.refusal}</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Button variant="tinted" className="min-h-[48px]" onPress={onCancel}>
            Renunță
          </Button>
        </View>
      </View>
      {/* Deasupra acestei ferestre, ca mesajele să nu rămână ascunse sub ea. */}
      <ToastHost edge="top" open={title !== null} />
    </Modal>
  );
}
