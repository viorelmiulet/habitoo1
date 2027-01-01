import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Rise, useRise } from "@/components/app/Rise";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpRow } from "@/components/app/AcpParts";
import { RowsSkeleton } from "@/components/app/DevelopmentParts";
import { Empty } from "@/components/app/Empty";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ACP_EMPTY_NOTE, ACP_EMPTY_TITLE, ACP_LIST_TITLE, ACP_NEW, type AcpPage, acpTotal } from "@/lib/acp";
import { mergeById } from "@/lib/developments";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { acpLoadProblem, ownerActionProblem, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useHabiRoom } from "@/lib/habi-bubble-store";

/** ACP: the analyses the agent sees on the site, newest first, searched by title; from a property, only its own. */
export default function AcpListScreen() {
  // The last row can be scrolled above Habi's bubble.
  const habiRoom = useHabiRoom();
  const rise = useRise();
  const { propertyId, propertyTitle } = useLocalSearchParams<{ propertyId?: string; propertyTitle?: string }>();
  const { fetchAcpList } = useStore();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [loaded, setLoaded] = useState<AcpPage | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const turn = useRef(0);
  const shown = useRef<string | null>(null);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      const mine = ++turn.current;
      if (mode === "first") {
        setLoaded(null);
        setProblem(null);
      } else if (mode === "refresh") setRefreshing(true);
      fetchAcpList(asked, 0, propertyId)
        .then((page) => {
          if (mine !== turn.current) return;
          setProblem(null);
          setLoaded(page);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current) return;
          if (mode === "refresh") toast.error(ownerActionProblem(error, "Lista nu a putut fi reîmprospătată."));
          else if (mode === "first") setProblem(acpLoadProblem(error, "list"));
        })
        .finally(() => {
          if (mine === turn.current) setRefreshing(false);
        });
    },
    [fetchAcpList, asked, propertyId, toast],
  );

  // The first look and every new search load from the start; coming back from an analysis refreshes quietly.
  useFocusEffect(
    useCallback(() => {
      if (shown.current === asked) load("quiet");
      else {
        shown.current = asked;
        load("first");
      }
    }, [asked, load]),
  );

  // The search runs after a pause in typing.
  useEffect(() => {
    if (query.trim() === asked.trim()) return;
    const timer = setTimeout(() => setAsked(query), 500);
    return () => clearTimeout(timer);
  }, [query, asked]);

  const loadMore = () => {
    if (!loaded || loaded.nextOffset === null || loadingMore || refreshing) return;
    const mine = turn.current;
    setLoadingMore(true);
    fetchAcpList(asked, loaded.nextOffset, propertyId)
      .then((page) => {
        if (mine !== turn.current) return;
        setLoaded((was) => (was ? { ...page, analyses: mergeById(was.analyses, page.analyses) } : was));
      })
      .catch((error: unknown) => {
        if (mine === turn.current) toast.error(ownerActionProblem(error, "Următoarele analize nu au putut fi încărcate."));
      })
      .finally(() => setLoadingMore(false));
  };

  const startNew = () => router.push(propertyId ? { pathname: "/acp/new", params: { propertyId } } : { pathname: "/acp/new" });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="acp" title={ACP_LIST_TITLE}>
        <TopBarTitle>{ACP_LIST_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load("first")} />
      ) : (
        <FlatList
          data={loaded?.analyses ?? []}
          keyExtractor={(analysis) => analysis.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 + habiRoom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={colors.mutedForeground} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <View className="gap-[10px] pb-[10px]">
              <SearchField value={query} onChangeText={setQuery} placeholder="Titlul analizei" accessibilityLabel="Caută analize" onSubmitEditing={() => setAsked(query)} />
              {propertyId && propertyTitle ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Analizele proprietății „{propertyTitle}”</Text> : null}
              {loaded ? (
                <Text accessibilityRole="header" className="font-mb text-[15px] leading-[21px] text-foreground">
                  {acpTotal(loaded.total)}
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            !loaded ? (
              <RowsSkeleton label="Se încarcă analizele" />
            ) : asked.trim() ? (
              <Empty title="Nicio analiză găsită" description="Nicio analiză nu are acest text în titlu." action={{ label: "Șterge căutarea", onPress: () => { setQuery(""); setAsked(""); } }} />
            ) : (
              <Empty title={ACP_EMPTY_TITLE} description={ACP_EMPTY_NOTE} action={{ label: ACP_NEW, onPress: startNew }} />
            )
          }
          ItemSeparatorComponent={Gap}
          ListFooterComponent={loadingMore ? <ActivityIndicator className="py-[16px]" color={colors.mutedForeground} /> : undefined}
          renderItem={({ item, index }) => (
            <Rise by={rise} index={index}>
              <AcpRow analysis={item} onPress={() => router.push({ pathname: "/acp/[id]", params: { id: item.id } })} />
            </Rise>
          )}
        />
      )}
      {problem ? null : (
        <View className="border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
          <ToastLift />
          <Button className="min-h-[52px]" onPress={startNew}>
            {ACP_NEW}
          </Button>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Gap() {
  return <View className="h-[10px]" />;
}
