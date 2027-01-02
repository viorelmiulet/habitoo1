import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

import { FilterChips, PagedList } from "@/components/app/PlatformAdminParts";
import { AskSheet, Lines } from "@/components/app/PlatformControlParts";
import { PlatformNote } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { searchText } from "@/lib/platform-admin";
import { DELETED_KINDS, DELETED_TITLE, type DeletedKind, type DeletedRow, restoreRequest } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";

const SEARCH: Record<DeletedKind, string> = { properties: "Caută după referință sau agenție", leads: "Caută după client sau agenție" };

/**
 * „Elemente șterse”: the listings and the leads deleted in every agency, newest first. A row can be restored after a
 * question that names it; a restored listing is not published again on any portal. The site's page has no permanent
 * deletion of a listing or a lead, so neither has this screen.
 */
export default function DeletedScreen() {
  const rise = useRise();
  const { fetchPlatformDeleted, restorePlatformDeleted } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<DeletedKind>("properties");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [labels, setLabels] = useState<{ searchLabel: string; note: string } | null>(null);
  const [asking, setAsking] = useState<DeletedRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [already, setAlready] = useState<string | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = usePaged<DeletedRow>(
    `${kind}|${search}`,
    async (offset) => {
      const answer = await fetchPlatformDeleted({ kind, search, offset });
      setLabels({ searchLabel: answer.searchLabel, note: answer.note });
      return answer;
    },
    (error) => platformProblem(error, "Elementele șterse nu au putut fi încărcate"),
  );

  const restore = () => {
    // One restore at a time: a second tap while the first is on its way sends nothing.
    const row = asking;
    if (!row || sending.current) return;
    sending.current = true;
    setBusy(true);
    restorePlatformDeleted(restoreRequest(kind, row.id))
      .then((result) => {
        setAsking(null);
        setAlready(result.done ? null : result.message);
        if (result.done) toast.show({ message: result.message });
        list.refresh();
      })
      .catch((error: unknown) => toast.error(problemText(error, "Restabilirea nu a reușit. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="platform-deleted" title={DELETED_TITLE}>
        <TopBarTitle>{DELETED_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="gap-[10px]">
        <FilterChips
          options={DELETED_KINDS}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setAlready(null);
          }}
          label="Ce fel de elemente"
        />
        <View className="gap-[8px] px-[18px]">
          <SearchField accessibilityLabel={labels?.searchLabel ?? SEARCH[kind]} placeholder={labels?.searchLabel ?? SEARCH[kind]} value={typed} onChangeText={setTyped} />
          {labels ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{labels.note}</Text> : null}
          {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}
        </View>
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă elementele șterse"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <View className="gap-[10px] rounded-[20px] bg-card p-[16px]">
              <View className="gap-[2px]">
                <Text accessibilityRole="header" className="font-mx text-[16px] leading-[22px] text-foreground">
                  {item.title}
                </Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{item.when}</Text>
              </View>
              <Lines lines={item.lines} />
              <Button variant="tinted" className="min-h-[48px]" disabled={busy} accessibilityLabel={`Restabilește ${item.title}`} onPress={() => setAsking(item)}>
                Restabilește
              </Button>
            </View>
          </Rise>
        )}
      />
      <AskSheet ask={asking?.restore ?? null} busy={busy} onConfirm={restore} onCancel={() => (busy ? undefined : setAsking(null))} />
    </KeyboardAvoidingView>
  );
}
