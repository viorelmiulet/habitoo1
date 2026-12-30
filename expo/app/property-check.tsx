import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { SectionTitle } from "@/components/app/SectionTitle";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { type AiOverview, creditsLine, creditsWord, handTexts, hasSuggestions, issueGroups, type ListingCheck, scoreTone, type Suggestions } from "@/lib/ai";
import { readable } from "@/lib/layout";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

const TONE = { good: "text-foreground", fair: "text-foreground", poor: "text-destructive" } as const;

/**
 * The listing check: a score and what to fix by the site's fixed rules, then AI suggestions when the agent asks.
 * Nothing here changes the listing; a suggested text is carried to the title and description form, unsaved.
 */
export default function PropertyCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const { fetchListingCheck, fetchAiOverview } = store;
  const [check, setCheck] = useState<ListingCheck | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const loadCredits = useCallback(() => {
    fetchAiOverview()
      .then(setAi)
      .catch(() => undefined);
  }, [fetchAiOverview]);

  const load = useCallback(() => {
    setFailed(null);
    fetchListingCheck(id)
      .then(setCheck)
      .catch((error: unknown) => setFailed(problemText(error, "Anunțul nu a putut fi verificat. Verifică internetul și încearcă din nou.")));
    loadCredits();
  }, [fetchListingCheck, id, loadCredits]);

  useEffect(load, [load]);

  const suggest = () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    store
      .suggestListing(id)
      .then(setSuggestions)
      .catch((error: unknown) => setProblem(problemText(error, "Sugestiile AI nu sunt disponibile acum. Încearcă din nou.")))
      .finally(() => {
        setBusy(false);
        loadCredits();
      });
  };

  const use = (texts: { title?: string; description?: string }) => {
    handTexts(id, texts);
    router.push({ pathname: "/property-text", params: { id } });
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Verificarea anunțului" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !check ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group }]}>
          <View className="flex-row items-baseline gap-stack" accessibilityLabel={`Nota ${check.score} din 100`}>
            <Text className={`font-mx tracking-[-1.4px] text-[56px] leading-[66px] ${TONE[scoreTone(check.score)]}`} style={{ fontVariant: ["tabular-nums"] }}>
              {check.score}
            </Text>
            <Text variant="caption" className="text-[17px] leading-[22px]">
              din 100
            </Text>
          </View>
          <Text variant="caption" className="text-[15px] leading-[20px]">
            {check.issues.length === 0 ? "Nicio problemă găsită." : "Reguli fixe, aceleași ca pe site. Verificarea nu schimbă anunțul."}
          </Text>

          {issueGroups(check.issues).map((group) => (
            <View key={group.label}>
              <SectionTitle className="mt-group">{`${group.label} (${group.issues.length})`}</SectionTitle>
              <View className="overflow-hidden rounded-card bg-card">
                {group.issues.map((issue, i) => (
                  <View key={`${issue.field}-${i}`}>
                    {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                    <View className="px-inset py-item">
                      <Text className="font-m">{issue.message}</Text>
                      <Text variant="caption" className="mt-inline">
                        {issue.field}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ))}

          {check.issues.length > 0 ? (
            <Button variant="tinted" className="mt-margin min-h-[48px]" onPress={() => router.push({ pathname: "/property-form", params: { id } })}>
              Editează detaliile
            </Button>
          ) : null}

          {ai?.suggestionsEnabled ? (
            <>
              <SectionTitle className="mt-group">Sugestii AI</SectionTitle>
              <View className="gap-item">
                {suggestions ? (
                  <>
                    {suggestions.title ? (
                      <View className="gap-item rounded-card bg-card p-inset">
                        <Text variant="caption" className="font-ms">
                          Titlu propus
                        </Text>
                        <Text className="font-mb">{suggestions.title}</Text>
                        <Button variant="tinted" className="min-h-[48px]" onPress={() => use({ title: suggestions.title ?? "" })}>
                          Folosește titlul
                        </Button>
                      </View>
                    ) : null}
                    {suggestions.description ? (
                      <View className="gap-item rounded-card bg-card p-inset">
                        <Text variant="caption" className="font-ms">
                          Descriere propusă
                        </Text>
                        <Text className="font-m text-[15px] leading-[22px]">{suggestions.description}</Text>
                        <Button variant="tinted" className="min-h-[48px]" onPress={() => use({ description: suggestions.description ?? "" })}>
                          Folosește descrierea
                        </Button>
                      </View>
                    ) : null}
                    {suggestions.fields.map((field) => (
                      <View key={field.label} className="rounded-card bg-card p-inset">
                        <Text className="font-ms">
                          {field.label}: {field.value}
                        </Text>
                        <Text variant="caption" className="mt-inline text-[15px] leading-[20px]">
                          Din descriere: „{field.evidence}”. Completezi din „Editează detaliile”.
                        </Text>
                      </View>
                    ))}
                    {suggestions.questions.length > 0 ? (
                      <View className="gap-stack rounded-card bg-card p-inset">
                        <Text variant="caption" className="font-ms">
                          Întrebări pentru tine
                        </Text>
                        {suggestions.questions.map((question) => (
                          <Text key={question} className="font-m text-[15px] leading-[22px]">
                            {question}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    {suggestions.price ? (
                      <View className="rounded-card bg-card p-inset">
                        <Text variant="caption" className="font-ms">
                          Preț
                        </Text>
                        <Text className="mt-inline font-m text-[15px] leading-[22px]">{suggestions.price.note}</Text>
                        <Text variant="caption" className="mt-inline">
                          Sursa: {suggestions.price.source}
                        </Text>
                      </View>
                    ) : null}
                    {hasSuggestions(suggestions) ? null : <Text variant="caption" className="text-[15px] leading-[20px]">Nicio sugestie în plus.</Text>}
                  </>
                ) : busy ? (
                  <View className="h-[120px] rounded-card bg-muted" accessibilityLabel="Se pregătesc sugestiile" />
                ) : (
                  <Text variant="caption" className="text-[15px] leading-[20px]">
                    Un titlu și o descriere mai bune, doar din datele anunțului. Un text ales ajunge în anunț abia după ce îl salvezi.
                  </Text>
                )}
                {problem ? (
                  <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
                    {problem}
                  </Text>
                ) : null}
                <Button variant={suggestions ? "ghost" : "tinted"} className="min-h-[52px]" disabled={busy} onPress={suggest}>
                  {busy ? "Se pregătesc sugestiile…" : `${suggestions ? "Cere din nou sugestii" : "Cere sugestii AI"} · ${creditsWord(ai.suggestionsCost)}`}
                </Button>
                <Text variant="caption">{creditsLine(ai)}</Text>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
