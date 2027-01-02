import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { PlatformNote, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { type PlatformForm, formDirty, formStart, formValues } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Field = PlatformForm["sections"][number]["fields"][number];

/**
 * „Editează datele” of an agency or „Editează contul” of a user: the fields the CRM gave, with its names, and one
 * „Salvează”. The CRM checks every value with the site's own rules and says in its words what is wrong; nothing is
 * sent for an untouched form.
 */
export default function PlatformEditScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const forUser = kind === "user";
  const { fetchPlatformAgencyCard, fetchPlatformUser, actPlatformAgency, actPlatformUser } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [form, setForm] = useState<PlatformForm | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<Field | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const load = useCallback(() => {
    setProblem(null);
    (forUser ? fetchPlatformUser(id) : fetchPlatformAgencyCard(id))
      .then((card) => {
        if (!card.form) throw new Error("no form");
        setForm(card.form);
        setValues(formStart(card.form));
      })
      .catch((error: unknown) => setProblem(platformProblem(error, "Formularul nu a putut fi încărcat", forUser ? "Contul nu mai există" : "Agenția nu mai există")));
  }, [fetchPlatformAgencyCard, fetchPlatformUser, forUser, id]);
  useEffect(load, [load]);

  const dirty = form ? formDirty(form, values) : false;
  const save = () => {
    // One save at a time: a second tap while the first is on its way sends nothing.
    if (!form || !dirty || sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const sent = formValues(form, values);
    (forUser ? actPlatformUser({ id, action: "edit", values: sent }) : actPlatformAgency({ id, action: "edit", values: sent }))
      .then((result) => {
        toast.show({ message: result.message });
        router.back();
      })
      .catch((error: unknown) => {
        // What the CRM refused stays on screen, next to the fields, until the next try.
        const message = problemText(error, "Datele nu au putut fi salvate. Încearcă din nou.");
        setRefused(message);
        toast.error(message);
      })
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>{forUser ? "Editează contul" : "Editează datele"}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !form ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă formularul" />
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, gap: 12 }]}>
            <View className="gap-[4px] px-[2px]">
              <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
                {form.title}
              </Text>
              {form.note ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{form.note}</Text> : null}
            </View>
            {refused ? <PlatformNote tone="warning">{refused}</PlatformNote> : null}
            {form.sections.map((section) => (
              <AdminCard key={section.title} title={section.title}>
                <View className="gap-[12px]">
                  {section.fields.map((field) => {
                    const value = values[field.key] ?? "";
                    const picked = field.choices.find((choice) => choice.value === value);
                    return (
                      <View key={field.key} className="gap-[6px]">
                        <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">{field.label}</Text>
                        {field.kind === "choice" ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${field.label}: ${picked?.label ?? "neales"}. Schimbă`}
                            disabled={busy}
                            onPress={() => setChoosing(field)}
                            className="min-h-[48px] flex-row items-center gap-[10px] rounded-control bg-input px-4 py-3 active:opacity-70"
                          >
                            <Text className="min-w-0 flex-1 font-m text-[16px] leading-[22px] text-foreground" numberOfLines={1}>
                              {picked?.label ?? "Alege"}
                            </Text>
                            <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
                          </Pressable>
                        ) : (
                          <Input
                            accessibilityLabel={field.label}
                            value={value}
                            onChangeText={(text) => setValues((before) => ({ ...before, [field.key]: text }))}
                            editable={!busy}
                            maxLength={field.max}
                            autoCorrect={false}
                            autoCapitalize={field.kind === "text" ? "sentences" : "none"}
                            keyboardType={field.kind === "email" ? "email-address" : field.kind === "phone" ? "phone-pad" : "default"}
                            placeholder={field.hint && field.hint.length <= 14 ? field.hint : undefined}
                            placeholderTextColor={colors.mutedForeground}
                            className="min-h-[48px] text-[16px] leading-[22px]"
                          />
                        )}
                        {field.hint && field.hint.length > 14 ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{field.hint}</Text> : null}
                      </View>
                    );
                  })}
                </View>
              </AdminCard>
            ))}
          </ScrollView>
          <View className="bg-card px-[18px] pt-[10px]" style={{ paddingBottom: insets.bottom + 10 }}>
            <View style={readable}>
              <Button className="min-h-[52px]" disabled={busy || !dirty} accessibilityState={{ disabled: busy || !dirty }} style={busy || !dirty ? { opacity: 0.5 } : undefined} onPress={save}>
                {busy ? form.busy : form.save}
              </Button>
            </View>
          </View>
        </>
      )}
      <ChoiceSheet
        title={choosing ? choosing.label : null}
        choices={(choosing?.choices ?? []).map((choice) => ({ value: choice.value, label: choice.label, current: choice.value === (values[choosing?.key ?? ""] ?? "") }))}
        onPick={(value) => {
          const field = choosing;
          setChoosing(null);
          if (field) setValues((before) => ({ ...before, [field.key]: value }));
        }}
        onCancel={() => setChoosing(null)}
      />
    </KeyboardAvoidingView>
  );
}
