import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, type NativeScrollEvent, type NativeSyntheticEvent, Platform, Pressable, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { Icon, type IconName } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Photo } from "@/components/app/Photo";
import { SkeletonBlock, SkeletonRows } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { whatsappLink } from "@/lib/agenda";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import {
  APPROACH_NOTE,
  approachLabel,
  commentTime,
  commentToSend,
  IMPORT_NOTE,
  IMPORT_QUESTION,
  importDone,
  importLabel,
  OWNER_COMMENT_MAX,
  OWNER_COMMENTS_NOTE,
  ownerAge,
  type OwnerComment,
  ownerContact,
  ownerDetailRows,
  type OwnerListingDetail,
  ownerPrice,
  type OwnerProblem,
} from "@/lib/owner-listings";
import { call, whatsapp } from "@/lib/screen";
import { ownerActionProblem, ownerLoadProblem, useStore } from "@/lib/store";
import { useChrome, useThemeColors } from "@/lib/theme";

/** One owner's listing: photos, everything known about it, how to reach the owner, the agents' comments, the AI draft and the import. */
export default function OwnerListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const now = useNow("minute");
  const { fetchOwnerListing, fetchOwnerComments } = store;
  const [listing, setListing] = useState<OwnerListingDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [comments, setComments] = useState<OwnerComment[] | null>(null);
  const [commentsFailed, setCommentsFailed] = useState(false);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [importing, setImporting] = useState(false);
  const importLock = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftProblem, setDraftProblem] = useState<string | null>(null);

  const loadComments = useCallback(() => {
    setCommentsFailed(false);
    fetchOwnerComments(id)
      .then(setComments)
      .catch(() => setCommentsFailed(true));
  }, [fetchOwnerComments, id]);

  const load = useCallback(() => {
    setProblem(null);
    fetchOwnerListing(id)
      .then(setListing)
      .catch((error: unknown) => setProblem(ownerLoadProblem(error, "listing")));
    loadComments();
  }, [fetchOwnerListing, id, loadComments]);

  useEffect(load, [load]);

  const open = (url: string | null) => {
    if (url) Linking.openURL(url).catch(() => toast.show({ message: "Pagina nu a putut fi deschisă" }));
  };

  const send = () => {
    const body = commentToSend(comment);
    if (!body || sending) return;
    setSending(true);
    store
      .addOwnerComment(id, body)
      .then((added) => {
        setComment("");
        setComments((all) => [...(all ?? []), added]);
      })
      .catch((error: unknown) => toast.show({ message: ownerActionProblem(error, "Comentariul nu a putut fi salvat. Reîncearcă.") }))
      .finally(() => setSending(false));
  };

  const openDraftProperty = (propertyId: string) => router.push(`/property/${propertyId}`);

  /** Only „Da” reaches the server; „Nu” closes the question and nothing is written. */
  const confirmImport = () => {
    if (importLock.current) return;
    importLock.current = true;
    setAsking(false);
    setImporting(true);
    store
      .importOwnerListing(id, true)
      .then((result) => {
        success();
        setListing((current) => (current ? { ...current, importedPropertyId: result.propertyId } : current));
        toast.show({ message: importDone(result) });
        openDraftProperty(result.propertyId);
      })
      .catch((error: unknown) => toast.show({ message: ownerActionProblem(error, "Importul nu a putut fi finalizat. Reîncearcă.") }))
      .finally(() => {
        importLock.current = false;
        setImporting(false);
      });
  };

  const prepareDraft = () => {
    if (drafting) return;
    setDrafting(true);
    setDraftProblem(null);
    store
      .draftOwnerApproach(id)
      .then(setDraft)
      .catch((error: unknown) => setDraftProblem(ownerActionProblem(error, "Mesajul nu a putut fi pregătit. Încearcă din nou.")))
      .finally(() => setDrafting(false));
  };

  const header = listing ? (
    <View className="gap-[16px] pb-[16px]">
      <Gallery images={listing.images} />
      <View className="gap-[4px]">
        <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">
          {[listing.sourceLabel, listing.transactionLabel, ownerAge(listing.firstSeenAt, now)].filter(Boolean).join(" · ")}
        </Text>
        <Text accessibilityRole="header" className="font-mx text-[22px] leading-[28px] tracking-[-0.44px] text-foreground">
          {listing.title}
        </Text>
        <Text className="font-mx text-[26px] leading-[32px] tracking-[-0.5px] text-foreground">{ownerPrice(listing)}</Text>
        {listing.place ? <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{listing.place}</Text> : null}
      </View>

      <ContactRow listing={listing} onOpenOriginal={() => open(listing.originalUrl)} />

      <View className="overflow-hidden rounded-[20px] bg-card">
        {ownerDetailRows(listing, now).map((row, i) => (
          <Fact key={row.label} label={row.label} value={row.value} first={i === 0} />
        ))}
      </View>

      {listing.description ? (
        <View className="gap-[6px]">
          <SectionName>Descriere</SectionName>
          <Text selectable className="font-m text-[15px] leading-[22px] text-foreground">
            {listing.description}
          </Text>
        </View>
      ) : null}

      <View className="gap-[8px]">
        <SectionName>În portofoliu</SectionName>
        {asking ? (
          <View accessibilityRole="alert" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
            <Text className="font-mx text-[18px] leading-[24px] text-foreground">{IMPORT_QUESTION}</Text>
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{IMPORT_NOTE}</Text>
            <View className="flex-row gap-[8px]">
              <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => setAsking(false)}>
                Nu
              </Button>
              <Button className="min-h-[52px] flex-1" onPress={confirmImport}>
                Da
              </Button>
            </View>
          </View>
        ) : (
          <Button
            variant={listing.importedPropertyId ? "tinted" : "default"}
            className="min-h-[52px]"
            disabled={importing}
            accessibilityState={{ disabled: importing }}
            onPress={() => (listing.importedPropertyId ? openDraftProperty(listing.importedPropertyId) : setAsking(true))}
          >
            {importLabel(listing, importing)}
          </Button>
        )}
      </View>

      {listing.approachEnabled ? (
        <View className="gap-[8px]">
          <SectionName>Mesaj de abordare</SectionName>
          {draft !== null ? (
            <>
              <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">{APPROACH_NOTE}</Text>
              <Input value={draft} onChangeText={setDraft} multiline accessibilityLabel="Ciornă mesaj de abordare" placeholderTextColor={chrome.placeholder} className="min-h-[140px] bg-card text-[15px] leading-[21px]" textAlignVertical="top" />
              <View className="flex-row gap-[8px]">
                {listing.phone ? (
                  <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => open(whatsappLink(listing.phone, draft))}>
                    WhatsApp
                  </Button>
                ) : null}
                <Button variant="tinted" className="min-h-[48px] flex-1" onPress={() => void Share.share({ message: draft }).catch(() => undefined)}>
                  Distribuie
                </Button>
              </View>
            </>
          ) : null}
          {draftProblem ? (
            <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[20px] text-destructive">
              {draftProblem}
            </Text>
          ) : null}
          <Button variant={draft === null ? "tinted" : "ghost"} className="min-h-[48px]" disabled={drafting} accessibilityState={{ disabled: drafting }} onPress={prepareDraft}>
            {approachLabel(listing.approachCost, drafting, draft !== null)}
          </Button>
        </View>
      ) : null}

      <View className="gap-[4px]">
        <SectionName>{comments && comments.length > 0 ? `Comentarii (${comments.length})` : "Comentarii"}</SectionName>
        <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">{OWNER_COMMENTS_NOTE}</Text>
      </View>
    </View>
  ) : undefined;

  const commentBody = commentToSend(comment);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Anunț</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !listing ? (
        <View accessibilityLabel="Se încarcă anunțul" className="gap-[16px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[240px] rounded-[20px]" />
          <SkeletonBlock className="h-[28px] w-4/5 rounded-full" />
          <SkeletonBlock className="h-[32px] w-2/5 rounded-full" />
          <SkeletonBlock className="h-[200px] rounded-[20px]" />
        </View>
      ) : (
        <>
          <FlatList
            data={comments ?? []}
            keyExtractor={(c) => c.id}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 }]}
            ListHeaderComponent={header}
            ItemSeparatorComponent={CommentGap}
            ListEmptyComponent={
              commentsFailed ? (
                <View className="gap-[8px] rounded-[16px] bg-card p-[14px]">
                  <Text className="font-ms text-[15px] leading-[21px] text-foreground">Comentariile nu au putut fi încărcate.</Text>
                  <Button variant="tinted" className="min-h-[44px]" onPress={loadComments}>
                    Reîncearcă
                  </Button>
                </View>
              ) : comments === null ? (
                <SkeletonRows count={2} className="px-[0px]" />
              ) : (
                <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">Niciun comentariu încă. Scrie primul, mai jos.</Text>
              )
            }
            renderItem={({ item }) => (
              <View className="gap-[4px] rounded-[16px] bg-card p-[14px]">
                <Text className="font-m text-[13px] leading-[18px] text-muted-foreground">
                  <Text className="font-mb text-[13px] leading-[18px] text-foreground">{item.authorName}</Text>
                  {item.agencyName ? ` · ${item.agencyName}` : ""} · {commentTime(item.createdAt, now)}
                </Text>
                <Text selectable className="font-m text-[15px] leading-[21px] text-foreground">
                  {item.body}
                </Text>
              </View>
            )}
          />
          <View className="flex-row items-end gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 10 }}>
            <Input
              value={comment}
              onChangeText={setComment}
              multiline
              maxLength={OWNER_COMMENT_MAX}
              placeholder="Scrie un comentariu pentru ceilalți agenți…"
              placeholderTextColor={chrome.placeholder}
              accessibilityLabel="Comentariu nou"
              className="max-h-[120px] min-h-[48px] flex-1 bg-card text-[15px] leading-[21px]"
            />
            <Button className="min-h-[48px] px-[16px]" disabled={!commentBody || sending} accessibilityState={{ disabled: !commentBody || sending }} style={!commentBody || sending ? { opacity: 0.5 } : undefined} onPress={send}>
              {sending ? "Se trimite…" : "Trimite"}
            </Button>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function CommentGap() {
  return <View className="h-[8px]" />;
}

function SectionName({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
      {children}
    </Text>
  );
}

/** Sună and WhatsApp when the listing carries a phone; without one, the screen says so and points to the original listing. */
function ContactRow({ listing, onOpenOriginal }: { listing: OwnerListingDetail; onOpenOriginal: () => void }) {
  const contact = ownerContact(listing);
  return (
    <View className="gap-[8px]">
      {contact.kind === "phone" ? (
        <>
          <View className="flex-row gap-[8px]">
            <Action icon="phone" label="Sună" hint={contact.phone} primary onPress={() => call(contact.phone)} />
            <Action icon="chat" label="WhatsApp" hint={contact.phone} onPress={() => whatsapp(contact.phone)} />
          </View>
          <Text selectable className="font-ms text-[14px] leading-[19px] text-muted-foreground">
            Telefon proprietar: {contact.phone}
          </Text>
        </>
      ) : (
        <View className="rounded-[16px] bg-card p-[14px]">
          <Text className="font-mb text-[15px] leading-[21px] text-foreground">Telefon lipsă</Text>
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{contact.message}</Text>
        </View>
      )}
      {listing.originalUrl ? (
        <View className="flex-row">
          <Action icon="globe" label={`Anunțul original pe ${listing.sourceLabel}`} link primary={contact.kind === "missing"} onPress={onOpenOriginal} />
        </View>
      ) : null}
    </View>
  );
}

function Action({ icon, label, hint, primary, link, onPress }: { icon: IconName; label: string; hint?: string; primary?: boolean; link?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      className={primary ? "min-h-[52px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[16px] bg-primary px-[12px] py-[8px] active:opacity-80" : "min-h-[52px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[16px] bg-secondary px-[12px] py-[8px] active:opacity-80"}
    >
      <Icon name={icon} size={18} color={primary ? colors.primaryForeground : colors.foreground} weight={2} />
      <Text className={primary ? "shrink font-mb text-[15px] leading-[20px] text-primary-foreground" : "shrink font-mb text-[15px] leading-[20px] text-foreground"} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Every photo of the listing, swiped side to side, with where you are in the set. */
function Gallery({ images }: { images: string[] }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const height = width > 0 ? Math.round(width * 0.72) : 240;
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) setIndex(Math.min(images.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))));
  };
  if (images.length === 0) {
    return (
      <View className="h-[160px] items-center justify-center rounded-[20px] bg-card">
        <Text className="font-ms text-[15px] leading-[21px] text-muted-foreground">Anunțul nu are fotografii.</Text>
      </View>
    );
  }
  return (
    <View className="overflow-hidden rounded-[20px] bg-muted" style={{ height }} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
      {width > 0 ? (
        <FlatList
          data={images}
          keyExtractor={(url, i) => `${i}-${url}`}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          accessibilityLabel={`Fotografiile anunțului, ${images.length}`}
          renderItem={({ item, index: i }) => <Photo url={item} flat label={`Fotografia ${i + 1} din ${images.length}`} style={{ width, height }} />}
        />
      ) : null}
      {images.length > 1 ? (
        <View pointerEvents="none" className="absolute bottom-[10px] right-[10px] rounded-full bg-black/60 px-[10px] py-[4px]">
          <Text className="font-mb text-[12px] leading-[16px] text-white">
            {index + 1} / {images.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
