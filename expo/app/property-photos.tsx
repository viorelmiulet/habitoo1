import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Linking, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadError } from "@/components/app/LoadError";
import { Photo } from "@/components/app/Photo";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { PropertyPhoto } from "@/lib/listing";
import { askForCamera, cameraAccess, canPickPhotos, canUseCamera, type PhotoSource, pickPhotos } from "@/lib/photo-pick";
import { problemText, useStore } from "@/lib/store";
import { radius, space } from "@/lib/theme";

const COLUMNS = 3;

/** A property's gallery: add photographs from the phone, choose the cover, remove one. */
export default function PropertyPhotosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { fetchPropertyPhotos } = store;

  const [photos, setPhotos] = useState<PropertyPhoto[] | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  // Shown once before the system asks for the camera, and again with the way to Settings when it was refused.
  const [cameraNote, setCameraNote] = useState<"ask" | "denied" | null>(null);

  const load = useCallback(() => {
    setLoadProblem(null);
    fetchPropertyPhotos(id)
      .then(setPhotos)
      .catch((error: unknown) => setLoadProblem(problemText(error, "Pozele nu au putut fi încărcate.")));
  }, [id, fetchPropertyPhotos]);

  useEffect(load, [load]);

  const add = async (source: PhotoSource) => {
    if (busy) return;
    setProblem(null);
    setCameraNote(null);
    setBusy(true);
    try {
      const picked = await pickPhotos(source);
      if (picked.length === 0) return;
      let failed = 0;
      setProgress({ done: 0, total: picked.length });
      for (const [index, photo] of picked.entries()) {
        try {
          setPhotos(await store.addPropertyPhoto(id, photo));
        } catch (error: unknown) {
          failed += 1;
          setProblem(problemText(error, "O poză nu a putut fi încărcată. Verifică internetul și încearcă din nou."));
        }
        setProgress({ done: index + 1, total: picked.length });
      }
      const added = picked.length - failed;
      if (added > 0) {
        success();
        toast.show({ message: added === 1 ? "O poză adăugată" : `${added} poze adăugate` });
      }
    } catch {
      setProblem("Pozele nu au putut fi deschise. Încearcă din nou.");
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  const openCamera = async () => {
    const access = await cameraAccess();
    if (access === "granted") return add("camera");
    setCameraNote(access);
  };

  const continueToCamera = async () => {
    setCameraNote(null);
    if (await askForCamera()) return add("camera");
    setCameraNote("denied");
  };

  const act = (work: Promise<PropertyPhoto[]>, done: string, failed: string) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    work
      .then((list) => {
        setPhotos(list);
        setSelected(null);
        setConfirmRemove(false);
        toast.show({ message: done });
      })
      .catch((error: unknown) => setProblem(problemText(error, failed)))
      .finally(() => setBusy(false));
  };

  const side = Math.floor((Math.min(width, 640) - space.margin * 2 - space.stack * (COLUMNS - 1)) / COLUMNS);
  const chosen = photos?.find((photo) => photo.id === selected) ?? null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: "Poze" }} />
      <FlatList
        data={photos ?? []}
        keyExtractor={(photo) => photo.id}
        numColumns={COLUMNS}
        contentInsetAdjustmentBehavior="automatic"
        columnWrapperStyle={{ gap: space.stack }}
        contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.stack, flexGrow: 1 }]}
        ListHeaderComponent={
          <View className="gap-item pb-stack">
            {canPickPhotos ? (
              <View className="flex-row gap-stack">
                <Button className="min-h-[52px] flex-1" onPress={() => void add("library")} disabled={busy}>
                  Alege din galerie
                </Button>
                {canUseCamera ? (
                  <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => void openCamera()} disabled={busy}>
                    Fotografiază
                  </Button>
                ) : null}
              </View>
            ) : (
              <Text className="font-ms">Pentru a adăuga poze din telefon ai nevoie de versiunea nouă a aplicației. Până atunci le poți adăuga de pe site.</Text>
            )}
            {cameraNote === "ask" ? (
              <View className="rounded-card bg-card p-inset">
                <Text className="font-ms">Habitoo folosește camera ca să fotografiezi proprietatea și să adaugi pozele direct la anunț.</Text>
                <Button className="mt-item min-h-[48px]" onPress={() => void continueToCamera()}>
                  Continuă
                </Button>
              </View>
            ) : null}
            {cameraNote === "denied" ? (
              <View className="rounded-card bg-card p-inset">
                <Text className="font-ms">Camera este oprită pentru Habitoo. O poți porni din setările telefonului sau poți alege poze din galerie.</Text>
                <Button variant="tinted" className="mt-item min-h-[48px]" onPress={() => void Linking.openSettings().catch(() => undefined)}>
                  Deschide setările
                </Button>
              </View>
            ) : null}
            {progress ? (
              <Text className="font-ms" accessibilityLiveRegion="polite">
                Se încarcă poza {Math.min(progress.done + 1, progress.total)} din {progress.total}…
              </Text>
            ) : null}
            {problem ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
            {chosen ? (
              <View className="rounded-card bg-card p-inset">
                <Text className="font-ms">{chosen.cover ? "Aceasta este coperta anunțului." : "Ce faci cu poza aleasă?"}</Text>
                <View className="mt-item flex-row flex-wrap gap-stack">
                  {chosen.cover ? null : (
                    <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => act(store.setPropertyCover(id, chosen.id), "Copertă schimbată", "Coperta nu a putut fi schimbată.")}>
                      Fă-o copertă
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    className="min-h-[48px]"
                    disabled={busy}
                    onPress={() => (confirmRemove ? act(store.removePropertyPhoto(id, chosen.id), "Poză ștearsă", "Poza nu a putut fi ștearsă.") : setConfirmRemove(true))}
                  >
                    {confirmRemove ? "Confirmă ștergerea" : "Șterge poza"}
                  </Button>
                  <Button
                    variant="ghost"
                    className="min-h-[48px]"
                    onPress={() => {
                      setSelected(null);
                      setConfirmRemove(false);
                    }}
                  >
                    Renunță
                  </Button>
                </View>
              </View>
            ) : photos && photos.length > 0 ? (
              <Text variant="caption">Atinge o poză ca să o faci copertă sau să o ștergi. Prima poză este coperta.</Text>
            ) : null}
            {loadProblem ? (
              <View className="-mx-margin">
                <LoadError message={loadProblem} onRetry={load} />
              </View>
            ) : null}
            {photos === null && !loadProblem ? <SkeletonBlock className="h-[120px]" /> : undefined}
          </View>
        }
        ListEmptyComponent={
          photos !== null ? <EmptyState title="Nicio poză încă" description="Pozele adăugate aici apar în anunț, cu prima drept copertă." /> : undefined
        }
        renderItem={({ item, index }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: item.id === selected }}
            accessibilityLabel={item.cover ? `Poza ${index + 1}, copertă` : `Poza ${index + 1}`}
            onPress={() => {
              tick();
              setConfirmRemove(false);
              setSelected((before) => (before === item.id ? null : item.id));
            }}
            className="active:opacity-80"
          >
            <Photo url={item.url} style={{ width: side, height: side, borderRadius: radius.control, opacity: selected && selected !== item.id ? 0.45 : 1 }} />
            {item.cover ? (
              <View className="absolute bottom-1 left-1 rounded-full bg-primary px-2 py-0.5">
                <Text className="font-mb text-[13px] leading-[18px] text-primary-foreground">Copertă</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}
