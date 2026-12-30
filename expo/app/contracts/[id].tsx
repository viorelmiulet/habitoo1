import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fact } from "@/components/app/Choices";
import { InventoryEditor } from "@/components/app/ContractNewParts";
import { ContractText, Fold, SignHere, type SignHereStage, StateLabel, Tick } from "@/components/app/ContractParts";
import { NavRow } from "@/components/app/NavRow";
import { Action, SectionName } from "@/components/app/OwnerListingParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { SkeletonBlock } from "@/components/app/Skeleton";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  bilingualTextNote,
  CANCEL_CONFIRM,
  CANCEL_LABEL,
  CANCEL_NOTE,
  CANCEL_QUESTION,
  canSignHere,
  type ContractDetail,
  contractFacts,
  type ContractLink,
  type ContractParty,
  contractTone,
  linkNote,
  linkShareText,
  LINKS_NOTE,
  LINKS_TITLE,
  partyNote,
  partyTone,
  PDF_OPEN,
  PDF_SHARE,
  pdfNote,
  SEND_LABEL,
  SIGN_HERE_FAILED,
  SIGN_HERE_LABEL,
  signHereOutcome,
  sendSelection,
  sendState,
  TRANSLATION_CHECK,
  TRANSLATION_LOCKED_NOTE,
  translationNote,
} from "@/lib/contracts";
import { type InventoryItem, namedItems } from "@/lib/contract-new";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { openSigningPage } from "@/lib/sign-page";
import type { OwnerProblem } from "@/lib/owner-listings";
import { contractLoadProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Busy = "open" | "share" | "send" | "review" | "cancel" | "inventory" | "sign" | null;

/**
 * One contract: its main data, who signed, the text to read, the PDF, „Trimite la semnat”, the translation check of a
 * bilingual contract and the cancellation. The PDF address and the signing links live only in this screen's memory.
 */
export default function ContractScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const now = useNow("minute");
  const { fetchContract } = store;
  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [links, setLinks] = useState<ContractLink[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  // One action at a time, also against a second tap before the first render.
  const lock = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<{ text: boolean; gdpr: boolean; inventory: boolean }>({ text: false, gdpr: false, inventory: false });
  const [pdfMinutes, setPdfMinutes] = useState<number | null>(null);
  // The inventory of a draft, while it is being changed; `null` when it is only shown.
  const [items, setItems] = useState<InventoryItem[] | null>(null);

  // „Semnează pe loc”: who signs on this phone and where the handover is; the link itself is never kept here.
  const [signing, setSigning] = useState<{ party: ContractParty; stage: SignHereStage; problem: string | null } | null>(null);

  const load = useCallback(
    (mode: "first" | "refresh" | "quiet") => {
      if (mode === "first") {
        setContract(null);
        setProblem(null);
      } else if (mode === "refresh") setRefreshing(true);
      return fetchContract(id)
        .then((found) => {
          setProblem(null);
          setContract(found);
        })
        .catch((error: unknown) => {
          if (mode === "first") setProblem(contractLoadProblem(error, "contract"));
          else toast.show({ message: problemText(error, "Contractul nu a putut fi reîncărcat.") });
        })
        .finally(() => setRefreshing(false));
    },
    [fetchContract, id, toast],
  );
  useEffect(() => {
    void load("first");
  }, [load]);

  /** Runs one action; a refusal is said in the CRM's own words, on the screen, and the contract is read again. */
  const run = (what: Exclude<Busy, null>, action: () => Promise<void>, fallback: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(what);
    setNotice(null);
    action()
      .catch((error: unknown) => {
        setNotice(problemText(error, fallback));
        void load("quiet");
      })
      .finally(() => {
        lock.current = false;
        setBusy(null);
      });
  };

  const openPdf = (share: boolean) =>
    run(
      share ? "share" : "open",
      async () => {
        // Asked at each tap and handed straight to the browser or the share sheet: the address is never kept.
        const document = await store.openContractDocument(id);
        setPdfMinutes(document.validMinutes);
        if (share) await Share.share({ message: `${contract?.title ?? "Contract"}\n${document.url}` }).catch(() => undefined);
        else await Linking.openURL(document.url);
      },
      "PDF-ul nu a putut fi deschis. Încearcă din nou.",
    );

  const send = () =>
    run(
      "send",
      async () => {
        if (!contract) return;
        const created = await store.sendContract(id, sendSelection(contract, selected));
        setLinks(created);
        setSelected([]);
        success();
        toast.show({ message: "Linkurile de semnare au fost create." });
        await load("quiet");
      },
      "Contractul nu a putut fi trimis la semnat. Încearcă din nou.",
    );

  /** Asks for this party's signing page and opens it at once; nothing is emailed and the link is not shown or stored. */
  const signHere = () => {
    const party = signing?.party;
    if (!party || lock.current) return;
    lock.current = true;
    setBusy("sign");
    setSigning({ party, stage: "opening", problem: null });
    store
      .signContractHere(id, party.id)
      .then((url) => {
        // A link made earlier for this person stopped working when this one was created.
        setLinks((all) => all.filter((link) => link.partyId !== party.id));
        return openSigningPage(url);
      })
      .then(() => setSigning((now) => (now ? { ...now, stage: "back", problem: null } : now)))
      .catch((error: unknown) => {
        setSigning((now) => (now ? { ...now, stage: "hand", problem: problemText(error, SIGN_HERE_FAILED) } : now));
        void load("quiet");
      })
      .finally(() => {
        lock.current = false;
        setBusy(null);
      });
  };

  /** The agent has the phone again: the contract is read again and the screen says whether the person signed. */
  const phoneBack = () => {
    const partyId = signing?.party.id;
    setSigning(null);
    if (!partyId) return;
    fetchContract(id)
      .then((found) => {
        setProblem(null);
        setContract(found);
        const outcome = signHereOutcome(found, partyId);
        if (outcome.signed) success();
        toast.show({ message: outcome.message });
      })
      .catch((error: unknown) => toast.show({ message: problemText(error, "Contractul nu a putut fi reîncărcat.") }));
  };

  const review = (verified: boolean) =>
    run(
      "review",
      async () => {
        await store.setContractReview(id, verified);
        toast.show({ message: verified ? "Traducerea a fost marcată ca verificată." : "Verificarea traducerii a fost scoasă." });
        await load("quiet");
      },
      "Verificarea traducerii nu a putut fi salvată. Încearcă din nou.",
    );

  const cancel = () => {
    setAsking(false);
    run(
      "cancel",
      async () => {
        await store.cancelContract(id);
        setLinks([]);
        setSelected([]);
        toast.show({ message: "Document anulat." });
        await load("quiet");
      },
      "Contractul nu a putut fi anulat. Încearcă din nou.",
    );
  };

  const saveInventory = () =>
    run(
      "inventory",
      async () => {
        if (!items) return;
        await store.saveContractInventory(id, namedItems(items));
        setItems(null);
        toast.show({ message: "Inventar salvat." });
        await load("quiet");
      },
      "Inventarul nu a putut fi salvat. Încearcă din nou.",
    );

  const shareLink = (link: ContractLink) => {
    void Share.share({ message: linkShareText(contract?.title ?? "Contract", link) }).catch(() => toast.show({ message: "Linkul nu a putut fi distribuit. Ține apăsat pe el ca să îl copiezi." }));
  };

  const sending = contract ? sendState(contract, selected, busy === "send") : null;
  const textNote = contract ? bilingualTextNote(contract.translation?.problem ? null : contract.language) : null;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Contract</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => void load("first")} />
      ) : !contract ? (
        <View accessibilityLabel="Se încarcă contractul" className="gap-[16px] px-[20px] pt-[12px]">
          <SkeletonBlock className="h-[28px] w-4/5 rounded-full" />
          <SkeletonBlock className="h-[20px] w-2/5 rounded-full" />
          <SkeletonBlock className="h-[52px] rounded-[16px]" />
          <SkeletonBlock className="h-[220px] rounded-[20px]" />
          <SkeletonBlock className="h-[160px] rounded-[20px]" />
        </View>
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.mutedForeground} />}
          contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 16 }]}
        >
          <View className="gap-[6px]">
            <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{[contract.kindLabel, contract.property?.reference].filter(Boolean).join(" · ")}</Text>
            <Text accessibilityRole="header" className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">
              {contract.title}
            </Text>
            <View className="flex-row flex-wrap items-center gap-x-[12px] gap-y-[4px]">
              <StateLabel tone={contractTone(contract.statusTone)}>{contract.statusLabel}</StateLabel>
              {contract.language ? <Text className="font-ms text-[13px] leading-[18px] text-brass-text">{contract.language.label}</Text> : null}
            </View>
          </View>

          <View className="gap-[8px]">
            <View className="flex-row gap-[8px]">
              <Action icon="doc" label={busy === "open" ? "Se pregătește…" : PDF_OPEN} primary onPress={() => openPdf(false)} />
              <Action icon="send" label={busy === "share" ? "Se pregătește…" : PDF_SHARE} onPress={() => openPdf(true)} />
            </View>
            {pdfMinutes !== null ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{pdfNote(pdfMinutes)}</Text> : null}
          </View>

          {notice ? (
            <View accessibilityRole="alert" className="rounded-[16px] bg-card p-[14px]">
              <Text className="font-ms text-[14px] leading-[20px] text-destructive">{notice}</Text>
            </View>
          ) : null}

          <View className="overflow-hidden rounded-[20px] bg-card">
            {contractFacts(contract, now).map((row, i) => (
              <Fact key={row.label} label={row.label} value={row.value} first={i === 0} />
            ))}
          </View>

          {contract.property ? (
            <View className="gap-[8px]">
              <SectionName>Proprietate</SectionName>
              <View className="overflow-hidden rounded-[20px] bg-card">
                <NavRow
                  first
                  label={contract.property.title ?? "Vezi proprietatea"}
                  {...(contract.property.reference ? { detail: contract.property.reference } : {})}
                  onPress={() => router.push({ pathname: "/property/[id]", params: { id: contract.property!.id } })}
                />
              </View>
            </View>
          ) : null}

          <View className="overflow-hidden rounded-[20px] bg-card">
            <NavRow first label="Adaugă comision" onPress={() => router.push({ pathname: "/commissions/edit", params: { contractId: contract.id } })} />
          </View>

          {contract.translation ? (
            <View className="gap-[8px]">
              <SectionName>Traducere</SectionName>
              <View className="gap-[8px] rounded-[20px] bg-card p-[12px]">
                <View className="flex-row items-start gap-[6px]">
                  <Tick checked={contract.translation.verified} label={TRANSLATION_CHECK} disabled={!contract.translation.canVerify || busy !== null} onChange={review} />
                  <View className="min-w-0 flex-1 pt-[10px]">
                    <Text className="font-mb text-[16px] leading-[22px] text-foreground">{TRANSLATION_CHECK}</Text>
                    <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{translationNote(contract.translation, now)}</Text>
                    {contract.translation.locked ? <Text className="mt-[4px] font-m text-[14px] leading-[20px] text-muted-foreground">{TRANSLATION_LOCKED_NOTE}</Text> : null}
                  </View>
                </View>
                {contract.translation.problem ? (
                  <Text accessibilityRole="alert" className="px-[6px] pb-[4px] font-ms text-[14px] leading-[20px] text-destructive">
                    {contract.translation.problem}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          <View className="gap-[8px]">
            <SectionName>Părți semnatare</SectionName>
            <View className="overflow-hidden rounded-[20px] bg-card">
              {contract.parties.map((party, i) => {
                const note = partyNote(party, now);
                const on = selected.includes(party.id);
                return (
                  <View key={party.id}>
                    {i > 0 ? <View className="ml-[16px] h-[1px] bg-border" /> : null}
                    <View className="flex-row items-start gap-[4px] py-[10px] pl-[6px] pr-[14px]">
                      {party.canSend ? (
                        <Tick checked={on} label={`Trimite link către ${party.fullName}`} disabled={busy !== null} onChange={(checked) => setSelected((all) => (checked ? [...all, party.id] : all.filter((p) => p !== party.id)))} />
                      ) : (
                        <View className="w-[10px]" />
                      )}
                      <View className="min-w-0 flex-1 gap-[2px] pt-[2px]">
                        <Text className="font-mb text-[16px] leading-[22px] text-foreground">{party.fullName}</Text>
                        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{[party.roleLabel, party.email, party.phone].filter(Boolean).join(" · ")}</Text>
                        <View className="mt-[2px] flex-row flex-wrap items-center gap-x-[10px] gap-y-[2px]">
                          <StateLabel tone={partyTone(party.state)}>{party.stateLabel}</StateLabel>
                          {note ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{note}</Text> : null}
                        </View>
                        {canSignHere(contract, party) ? (
                          <Button
                            variant="tinted"
                            className="mt-[8px] min-h-[44px] self-start px-[16px]"
                            accessibilityLabel={`${SIGN_HERE_LABEL}: ${party.fullName}`}
                            disabled={busy !== null}
                            onPress={() => setSigning({ party, stage: "hand", problem: null })}
                          >
                            {SIGN_HERE_LABEL}
                          </Button>
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
            {sending?.visible ? (
              <>
                <Button className="min-h-[52px]" disabled={sending.disabled} accessibilityState={{ disabled: sending.disabled }} style={sending.disabled ? { opacity: 0.5 } : undefined} onPress={send}>
                  {busy === "send" ? "Se trimite…" : SEND_LABEL}
                </Button>
                {sending.note ? (
                  <Text accessibilityRole={sending.alert ? "alert" : undefined} className="font-m text-[14px] leading-[20px] text-muted-foreground">
                    {sending.note}
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>

          {links.length > 0 ? (
            <View className="gap-[8px]">
              <SectionName>{LINKS_TITLE}</SectionName>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{LINKS_NOTE}</Text>
              {links.map((link) => (
                <View key={link.partyId} className="gap-[6px] rounded-[20px] bg-card p-[14px]">
                  <Text className="font-mb text-[16px] leading-[22px] text-foreground">{link.fullName}</Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{linkNote(link)}</Text>
                  <Text selectable accessibilityLabel={`Linkul de semnare pentru ${link.fullName}`} className="font-m dark:font-ms text-[13px] leading-[18px] text-foreground">
                    {link.url}
                  </Text>
                  <Button variant="tinted" className="mt-[4px] min-h-[48px]" accessibilityLabel={`Copiază sau distribuie linkul pentru ${link.fullName}`} onPress={() => shareLink(link)}>
                    Copiază sau distribuie linkul
                  </Button>
                </View>
              ))}
            </View>
          ) : null}

          <View className="gap-[8px]">
            <SectionName>Document</SectionName>
            <Fold title="Textul contractului" detail={textNote ?? "Pentru citire"} open={open.text} onToggle={() => setOpen((o) => ({ ...o, text: !o.text }))}>
              <ContractText rows={contract.text} languageName={contract.language?.name ?? null} />
            </Fold>
            {contract.gdprNotice ? (
              <Fold title="Notă de informare GDPR" detail="Anexă semnată pentru primire de fiecare parte" open={open.gdpr} onToggle={() => setOpen((o) => ({ ...o, gdpr: !o.gdpr }))}>
                <ContractText rows={contract.gdprNotice} languageName={contract.language?.name ?? null} />
              </Fold>
            ) : null}
            {contract.inventory ? (
              <Fold
                title="Anexa 1 — Inventar imobil"
                detail={contract.inventory.length === 1 ? "Un articol" : `${contract.inventory.length} articole`}
                open={open.inventory}
                onToggle={() => setOpen((o) => ({ ...o, inventory: !o.inventory }))}
              >
                {items ? (
                  <View className="gap-[10px]">
                    <InventoryEditor items={items} conditions={contract.inventoryConditions ?? []} onChange={setItems} disabled={busy !== null} />
                    {contract.language ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">La salvare se retraduc articolele schimbate, iar traducerea trebuie verificată din nou.</Text> : null}
                    <View className="flex-row gap-[8px]">
                      <Button variant="tinted" className="min-h-[52px] flex-1" disabled={busy !== null} onPress={() => setItems(null)}>
                        Renunță
                      </Button>
                      <Button className="min-h-[52px] flex-1" disabled={busy !== null} style={busy !== null ? { opacity: 0.5 } : undefined} onPress={saveInventory}>
                        {busy === "inventory" ? "Se salvează…" : "Salvează"}
                      </Button>
                    </View>
                  </View>
                ) : (
                  <View className="gap-[12px]">
                    {contract.inventory.map((item, i) => (
                      <View key={`${i}-${item.name}`} className="gap-[2px]">
                        <Text className="font-mb text-[15px] leading-[21px] text-foreground">
                          {item.quantity} × {item.name}
                        </Text>
                        {item.translatedName ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{item.translatedName}</Text> : null}
                        <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                          {[`Stare: ${item.condition}${item.translatedCondition ? ` (${item.translatedCondition})` : ""}`, item.notes ? `${item.notes}${item.translatedNotes ? ` (${item.translatedNotes})` : ""}` : null].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                {!items && contract.canEditInventory ? (
                  <Button
                    variant="tinted"
                    className="mt-[12px] min-h-[48px]"
                    disabled={busy !== null}
                    onPress={() => setItems((contract.inventory ?? []).map(({ name, quantity, condition, notes }) => ({ name, quantity, condition, notes })))}
                  >
                    Editează inventarul
                  </Button>
                ) : null}
              </Fold>
            ) : null}
          </View>

          {contract.canCancel ? (
            asking ? (
              <View accessibilityRole="alert" className="gap-[10px] rounded-[20px] bg-card p-[16px]">
                <Text className="font-mx text-[18px] leading-[24px] text-foreground">{CANCEL_QUESTION}</Text>
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{CANCEL_NOTE}</Text>
                <View className="flex-row gap-[8px]">
                  <Button variant="tinted" className="min-h-[52px] flex-1" onPress={() => setAsking(false)}>
                    Renunță
                  </Button>
                  <Pressable accessibilityRole="button" onPress={cancel} className="min-h-[52px] flex-1 items-center justify-center rounded-control bg-destructive px-[12px] py-[8px] active:opacity-80">
                    <Text className="text-center font-mb text-destructive-foreground">{CANCEL_CONFIRM}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={busy !== null}
                accessibilityState={{ disabled: busy !== null }}
                onPress={() => setAsking(true)}
                className="mt-[16px] min-h-[52px] items-center justify-center rounded-control px-[12px] active:bg-secondary"
              >
                <Text className="font-mb text-destructive">{busy === "cancel" ? "Se anulează…" : CANCEL_LABEL}</Text>
              </Pressable>
            )
          ) : null}
        </ScrollView>
      )}
      {signing ? <SignHere party={signing.party} stage={signing.stage} problem={signing.problem} onOpen={signHere} onCancel={() => setSigning(null)} onBack={phoneBack} /> : null}
    </View>
  );
}
