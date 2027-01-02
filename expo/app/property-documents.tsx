import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Empty } from "@/components/app/Empty";
import { IconButton } from "@/components/app/IconButton";
import { LoadError } from "@/components/app/LoadError";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import type { ListMobilePropertyDocumentsOutput } from "@/lib/api.gen";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { openMedia } from "@/lib/media-open";
import { askForCamera, cameraAccess, canPickPhotos, canUseCamera, type PhotoSource, pickOnePhoto } from "@/lib/photo-pick";
import { documentName } from "@/lib/property-actions";
import { problemText, useStore } from "@/lib/store";
import { space, useThemeColors } from "@/lib/theme";

type Doc = ListMobilePropertyDocumentsOutput["documents"][number];

/** The property's documents: the list, opening one, adding one by photograph and deleting one, with the site's rights. */
export default function PropertyDocumentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const { fetchPropertyDocuments } = store;
  const [list, setList] = useState<ListMobilePropertyDocumentsOutput | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askCamera, setAskCamera] = useState(false);
  const [pending, setPending] = useState<Doc | null>(null);
  const flight = useRef(false);

  const load = useCallback(() => {
    setFailed(null);
    fetchPropertyDocuments(id)
      .then(setList)
      .catch((error: unknown) => setFailed(problemText(error, "Documentele nu au putut fi încărcate.")));
  }, [fetchPropertyDocuments, id]);
  useEffect(load, [load]);

  const run = async (work: () => Promise<void>, fallback: string) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(problemText(error, fallback));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  const add = (source: PhotoSource) =>
    run(async () => {
      const photo = await pickOnePhoto(source);
      if (!photo) return;
      setList(await store.addPropertyDocument(id, photo, documentName(new Date())));
      toast.show({ message: "Document încărcat." });
    }, "Documentul nu a putut fi încărcat.");

  const photograph = async () => {
    const access = await cameraAccess();
    if (access === "granted") return add("camera");
    if (access === "ask") return setAskCamera(true);
    toast.error("Aplicația nu are acces la cameră. Permite-l din setările telefonului.");
  };
  const continueToCamera = async () => {
    setAskCamera(false);
    if (await askForCamera()) return add("camera");
    toast.error("Aplicația nu are acces la cameră. Permite-l din setările telefonului.");
  };

  const open = (doc: Doc) =>
    run(async () => {
      await openMedia(await store.openPropertyDocument(id, doc.id));
    }, "Documentul nu a putut fi deschis.");

  const remove = (doc: Doc) =>
    run(async () => {
      setList(await store.removePropertyDocument(id, doc.id));
      setPending(null);
      toast.show({ message: "Document șters." });
    }, "Documentul nu a putut fi șters.");

  const header = (
    <View className="gap-item pb-item">
      {canPickPhotos ? (
        <View className="flex-row gap-stack">
          {canUseCamera ? (
            <Button className="min-h-[52px] flex-1" disabled={busy} onPress={photograph}>
              {busy ? "Se încarcă…" : "Fotografiază"}
            </Button>
          ) : null}
          <Button variant="tinted" className="min-h-[52px] flex-1" disabled={busy} onPress={() => add("library")}>
            Din galerie
          </Button>
        </View>
      ) : (
        <Text variant="caption">Pentru a adăuga documente, actualizează aplicația.</Text>
      )}
      {askCamera ? (
        <View className="gap-item rounded-card bg-card p-inset">
          <Text className="font-m text-[15px] leading-[21px]">Pentru a fotografia un document, aplicația are nevoie de camera telefonului. Fotografia ajunge doar în documentele proprietății.</Text>
          <View className="flex-row gap-stack">
            <Button className="min-h-[48px] flex-1" onPress={continueToCamera}>
              Continuă
            </Button>
            <Button variant="ghost" className="min-h-[48px] flex-1" onPress={() => setAskCamera(false)}>
              Nu acum
            </Button>
          </View>
        </View>
      ) : null}
      {pending ? (
        <View className="gap-item rounded-card bg-card p-inset">
          <Text accessibilityRole="header" className="font-mb text-[17px] leading-[22px]">
            Ștergi documentul?
          </Text>
          <Text className="font-m text-[15px] leading-[21px]">{`„${pending.name}” va fi șters definitiv. Această acțiune nu poate fi anulată.`}</Text>
          <View className="flex-row gap-stack">
            <Pressable accessibilityRole="button" accessibilityLabel="Șterge" disabled={busy} onPress={() => remove(pending)} className="min-h-[48px] flex-1 items-center justify-center rounded-control bg-destructive px-4 active:opacity-80" style={busy ? { opacity: 0.5 } : undefined}>
              <Text className="text-center font-mb text-[16px] leading-[22px] text-destructive-foreground">{busy ? "Se șterge…" : "Șterge"}</Text>
            </Pressable>
            <Button variant="ghost" className="min-h-[48px] flex-1" disabled={busy} onPress={() => setPending(null)}>
              Anulează
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Documente" }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !list ? (
        <SkeletonRows className="mt-inset" count={4} />
      ) : (
        <FlatList
          data={list.documents}
          keyExtractor={(doc) => doc.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom }]}
          ListHeaderComponent={header}
          ListEmptyComponent={<Empty title={list.emptyTitle} description={list.emptyNote} />}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => (
            <View className="min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset py-[8px]">
              <Pressable accessibilityRole="button" accessibilityLabel={`Deschide ${item.name}`} disabled={busy} onPress={() => open(item)} className="min-h-[48px] flex-1 justify-center active:opacity-70">
                <Text className="font-mb text-[16px] leading-[22px]">{item.name}</Text>
                <Text variant="caption">{item.detail}</Text>
              </Pressable>
              <IconButton icon="trash" label={`Șterge ${item.name}`} tint={colors.destructive} onPress={() => setPending(item)} />
            </View>
          )}
        />
      )}
    </View>
  );
}

function Separator() {
  return <View className="h-[8px]" />;
}
