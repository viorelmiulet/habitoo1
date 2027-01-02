import * as Crypto from "expo-crypto";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Choices, Field } from "@/components/app/Choices";
import { LoadError } from "@/components/app/LoadError";
import { SearchField } from "@/components/app/SearchField";
import { SkeletonRows } from "@/components/app/Skeleton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useHabiRoom } from "@/lib/habi-bubble-store";
import { readable } from "@/lib/layout";
import { type OfferChannel, type OfferDraft, type OfferKind, type OfferRecipient, offerButton, offerRequest, offerSearchable, smsLink } from "@/lib/property-actions";
import { whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { space } from "@/lib/theme";

const CHANNELS = new Set<string>(["whatsapp", "email", "sms", "copy"]);

/**
 * „Trimite oferta” and „Trimite unui colaborator”: the CRM prepares the message and the link and says why an offer
 * cannot be sent; the phone opens its own WhatsApp, messages or share sheet, and the CRM records the sending.
 */
export default function PropertyOfferScreen() {
  const params = useLocalSearchParams<{ id: string; kind?: string }>();
  const id = params.id;
  const kind: OfferKind = params.kind === "collaborator" ? "collaborator" : "client";
  const store = useStore();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const habiRoom = useHabiRoom();
  const { fetchPropertyOffer } = store;
  const [draft, setDraft] = useState<OfferDraft | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [channel, setChannel] = useState<OfferChannel>("whatsapp");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<OfferRecipient[]>([]);
  const [picked, setPicked] = useState<OfferRecipient | null>(null);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // One key per sending: a repeated tap or a retry records the same sending once.
  const sendKey = useRef(Crypto.randomUUID());
  const flight = useRef(false);
  const title = kind === "client" ? "Trimite oferta" : "Trimite unui colaborator";

  const load = useCallback(() => {
    setFailed(null);
    fetchPropertyOffer(id, kind)
      .then((answer) => {
        setDraft(answer);
        setMessage(answer.message);
        setCode(answer.code);
        setLink(answer.link);
      })
      .catch((error: unknown) => setFailed(problemText(error, "Oferta nu poate fi încărcată.")));
  }, [fetchPropertyOffer, id, kind]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!offerSearchable(query)) {
      setFound([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      fetchPropertyOffer(id, kind, query.trim())
        .then((answer) => live && setFound(answer.recipients))
        .catch(() => live && setFound([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [fetchPropertyOffer, id, kind, query]);

  const locked = busy || done || handoff;
  const request = () => offerRequest(id, kind, { channel, phone, email, message, sendKey: sendKey.current, code, picked });

  const run = async (work: () => Promise<void>, fallback: string) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(problemText(error, fallback));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  const finish = async () => {
    const notice = await store.sendOffer(request());
    setHandoff(false);
    setDone(true);
    toast.show({ message: notice });
  };

  const act = () =>
    run(async () => {
      if (handoff || channel === "email") return finish();
      const plan = await store.prepareOffer(request());
      if (channel === "copy") {
        const shared = await Share.share({ message: plan.message });
        if (shared.action !== Share.dismissedAction) await finish();
        return;
      }
      if (channel === "whatsapp") {
        if (!(await whatsapp(plan.phone, plan.message))) {
          setProblem("WhatsApp nu a putut fi deschis pentru acest număr.");
          return;
        }
      } else if (plan.url) await Linking.openURL(smsLink(plan.url, Platform.OS === "ios"));
      setHandoff(true);
    }, "Oferta nu a putut fi trimisă.");

  const makeLink = () =>
    run(async () => {
      const made = await store.createCollaboratorLink(id);
      setCode(made.code);
      setLink(made.link);
      setMessage(made.message);
    }, "Linkul nu poate fi generat.");

  const revoke = () =>
    run(async () => {
      if (!code) return;
      const notice = await store.revokeCollaboratorLink(id, code);
      setCode(null);
      setLink(null);
      setMessage("");
      setPicked(null);
      setDone(false);
      setHandoff(false);
      sendKey.current = Crypto.randomUUID();
      toast.show({ message: notice });
    }, "Codul nu poate fi dezactivat.");

  const pick = (person: OfferRecipient) => {
    setPicked(person);
    setQuery("");
    setPhone(person.phone ?? "");
    setEmail(person.email ?? "");
    setMessage(person.message);
  };

  const channels = (draft?.channels ?? []).filter((c) => CHANNELS.has(c.id)).map((c) => ({ value: c.id as OfferChannel, label: c.label }));
  const channelLabel = channels.find((c) => c.value === channel)?.label ?? "";
  const needsLink = kind === "collaborator" && !code;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ title }} />
      {failed ? (
        <LoadError message={failed} onRetry={load} />
      ) : !draft ? (
        <SkeletonRows className="mt-inset" count={5} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[readable, { padding: space.margin, paddingBottom: insets.bottom + space.group + habiRoom, gap: space.item }]}>
          <Text className="font-mb text-[20px] leading-[26px]">{draft.title}</Text>
          {draft.note ? <Text className="font-m text-[15px] leading-[20px] text-destructive">{draft.note}</Text> : null}
          {draft.reason ? (
            <Text accessibilityRole="alert" className="font-ms text-[16px] leading-[22px] text-destructive">
              {draft.reason}
            </Text>
          ) : needsLink ? (
            <Button className="min-h-[52px]" disabled={busy} onPress={makeLink}>
              {busy ? "Se generează…" : "Generează linkul neutru"}
            </Button>
          ) : (
            <>
              <Field label={kind === "client" ? "Client" : "Colaborator"}>
                <SearchField
                  accessibilityLabel={kind === "client" ? "Caută în contacte și lead-uri" : "Caută agentul sau agenția parteneră"}
                  placeholder={kind === "client" ? "Caută în contacte și lead-uri" : "Caută agentul sau agenția parteneră"}
                  value={query}
                  editable={!locked}
                  onChangeText={setQuery}
                />
              </Field>
              {found.length > 0 ? (
                <View className="overflow-hidden rounded-card bg-card">
                  {found.map((person, i) => (
                    <View key={person.key}>
                      {i > 0 ? <View className="ml-inset h-hairline bg-border" /> : null}
                      <Pressable accessibilityRole="button" accessibilityLabel={`${person.name}, ${person.detail}`} disabled={locked} onPress={() => pick(person)} className="min-h-[52px] flex-row items-center gap-item px-inset py-[8px] active:bg-secondary">
                        <Text className="flex-1 font-ms text-[16px] leading-[22px]">{person.name}</Text>
                        <Text variant="caption" className="max-w-[45%] text-right" numberOfLines={2}>
                          {person.detail}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}
              {picked ? (
                <Text variant="caption" className="text-[15px] leading-[20px]">
                  {`Ales: ${picked.name} · ${picked.detail}`}
                </Text>
              ) : null}
              <Field label="Telefon">
                <Input accessibilityLabel="Telefon" keyboardType="phone-pad" placeholder="+40…" value={phone} editable={!locked} onChangeText={setPhone} />
              </Field>
              {kind === "client" ? (
                <Field label="Email">
                  <Input accessibilityLabel="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="Emailul clientului" value={email} editable={!locked} onChangeText={setEmail} />
                </Field>
              ) : null}
              <Field label="Canal">
                <Choices label="Canal" options={channels} value={channel} onChange={(value) => (locked ? undefined : setChannel(value))} />
              </Field>
              <Field label="Mesaj">
                <Input accessibilityLabel="Mesaj" multiline textAlignVertical="top" className="min-h-[180px]" value={message} editable={!locked} onChangeText={setMessage} />
              </Field>
              {link ? (
                <Text variant="caption" selectable>
                  {link}
                </Text>
              ) : null}
              {problem ? (
                <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
                  {problem}
                </Text>
              ) : null}
              {handoff && !done ? <Text className="font-m text-[15px] leading-[20px] text-muted-foreground">{draft.handoff}</Text> : null}
              {done ? (
                <Button className="min-h-[52px]" onPress={() => router.back()}>
                  Închide
                </Button>
              ) : (
                <Button className="min-h-[52px]" disabled={busy} onPress={act}>
                  {offerButton(channel, channelLabel, { busy, handoff })}
                </Button>
              )}
              {kind === "collaborator" && !done ? (
                <Button variant="ghost" className="min-h-[48px]" disabled={busy} onPress={revoke}>
                  Dezactivează codul
                </Button>
              ) : null}
            </>
          )}
          {draft.reason || needsLink ? (
            problem ? (
              <Text accessibilityRole="alert" className="font-m text-[15px] leading-[20px] text-destructive">
                {problem}
              </Text>
            ) : null
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
