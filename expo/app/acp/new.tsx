import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AcpChoice, AcpLines, AcpTick } from "@/components/app/AcpParts";
import { Field } from "@/components/app/Choices";
import { SectionName } from "@/components/app/OwnerListingParts";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { ACP_CREATE, ACP_CREATING, ACP_NEW, ACP_PROPERTY_NOTE, type AcpForm, acpLock, type AcpProperty, acpSourcesInput, toggleAcpSource } from "@/lib/acp";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ownerActionProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

/** „Analiză nouă”: the property, the title and the sources of the site's form; the site's engine runs at once. */
export default function AcpNewScreen() {
  const { propertyId } = useLocalSearchParams<{ propertyId?: string }>();
  const { fetchAcpForm, createAcp } = useStore();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<AcpForm | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [picked, setPicked] = useState<AcpProperty | null>(null);
  const [title, setTitle] = useState("");
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = useRef(0);
  const lock = useRef(acpLock());
  const first = useRef(true);

  // The search runs after a pause in typing; an older answer never replaces a newer one.
  useEffect(() => {
    const mine = ++turn.current;
    const timer = setTimeout(
      () => {
        setFailed(null);
        fetchAcpForm(q, propertyId)
          .then((answer) => {
            if (mine !== turn.current) return;
            setForm(answer);
            // Opened from a property, that property comes first and is already chosen.
            if (first.current && propertyId) setPicked(answer.properties.find((p) => p.id === propertyId) ?? null);
            first.current = false;
          })
          .catch((error: unknown) => {
            if (mine === turn.current) setFailed(ownerActionProblem(error, "Proprietățile nu au putut fi încărcate."));
          });
      },
      q.trim() ? 350 : 0,
    );
    return () => clearTimeout(timer);
  }, [q, propertyId, fetchAcpForm, again]);

  /** One analysis per tap: a second tap while the first runs does nothing, and the site reuses a run just started. */
  const create = () => {
    if (!picked || !form || !lock.current.take()) return;
    setSending(true);
    setProblem(null);
    createAcp({ propertyId: picked.id, title, sources: acpSourcesInput(form.sources, off) })
      .then((answer) => {
        success();
        toast.show({ message: answer.message });
        router.replace({ pathname: "/acp/[id]", params: { id: answer.id } });
      })
      .catch((error: unknown) => setProblem(ownerActionProblem(error, "Analiza nu a putut fi finalizată. Încearcă din nou.")))
      .finally(() => {
        lock.current.free();
        setSending(false);
      });
  };

  const rows = form ? form.properties.filter((p) => p.id !== picked?.id) : [];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{ACP_NEW}</TopBarTitle>
      </TopBar>
      <FlatList
        data={rows}
        keyExtractor={(property) => property.id}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 6 }]}
        ListHeaderComponent={
          <View className="gap-[10px] pb-[6px]">
            <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{ACP_PROPERTY_NOTE}</Text>
            {picked ? (
              <View className="gap-[10px]">
                <SectionName>Proprietatea analizată</SectionName>
                <AcpChoice label={picked.label} on onPress={() => setPicked(null)} />
                <AcpLines lines={picked.rows} />
                <Field label="Titlul analizei">
                  <Input value={title} onChangeText={setTitle} maxLength={200} accessibilityLabel="Titlul analizei" placeholder={`ACP · ${picked.title}`} placeholderTextColor={chrome.placeholder} className="bg-card text-[16px] leading-[22px]" />
                </Field>
                <SectionName>Surse pentru analiză</SectionName>
                <View className="gap-[6px]">
                  {form?.sources.map((source) => (
                    <AcpTick key={source.key} label={source.name} description={source.description} on={!off.has(source.key)} onPress={() => setOff((was) => toggleAcpSource(was, source.key))} />
                  ))}
                </View>
                {rows.length > 0 || q.trim() ? <SectionName>Altă proprietate</SectionName> : null}
              </View>
            ) : (
              <SectionName>Alege proprietatea</SectionName>
            )}
            <SearchField value={q} onChangeText={setQ} placeholder="Titlu sau referință" accessibilityLabel="Caută proprietăți" />
          </View>
        }
        ListEmptyComponent={
          failed ? (
            <View accessibilityRole="alert" className="gap-[8px] rounded-[16px] bg-card p-[14px]">
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">{failed}</Text>
              <Button variant="tinted" className="min-h-[44px]" onPress={() => setAgain((n) => n + 1)}>
                Reîncearcă
              </Button>
            </View>
          ) : form === null ? (
            <View accessibilityLabel="Se încarcă proprietățile" className="gap-[6px]">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="h-[56px] rounded-[14px] bg-card" />
              ))}
            </View>
          ) : picked ? undefined : (
            <Text className="py-[8px] font-m text-[15px] leading-[21px] text-muted-foreground">{q.trim() ? "Nicio proprietate nu se potrivește." : "Nu ai încă proprietăți în portofoliu. Adaugă una, apoi pornește analiza."}</Text>
          )
        }
        renderItem={({ item }) => (
          <AcpChoice
            label={item.label}
            on={false}
            onPress={() => {
              setPicked(item);
              setProblem(null);
            }}
          />
        )}
      />
      <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
        <ToastLift />
        {problem ? (
          <Text accessibilityRole="alert" className="font-ms text-[14px] leading-[19px] text-destructive">
            {problem}
          </Text>
        ) : form && picked ? (
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{form.note}</Text>
        ) : null}
        <Button className="min-h-[52px]" disabled={sending || !picked} accessibilityState={{ disabled: sending || !picked, busy: sending }} style={!picked ? { opacity: 0.5 } : undefined} onPress={create}>
          {sending ? ACP_CREATING : ACP_CREATE}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
