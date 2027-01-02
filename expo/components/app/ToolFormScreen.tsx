import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { AskSheet, SwitchRow } from "@/components/app/PlatformControlParts";
import { PlatformNote, RequestsSkeleton } from "@/components/app/PlatformParts";
import { Photo } from "@/components/app/Photo";
import { SecretSheet } from "@/components/app/PortalToolParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { type PickedPhoto, canPickPhotos, pickOnePhoto } from "@/lib/photo-pick";
import { TOOL_TEXT, type AnyToolAct, type AnyToolForm, type AnyToolView, type ToolAsk, type ToolFamily, type ToolField, type ToolRequest, type ToolSecret, fieldShown, formDirty, formRequest, formStart, logoSlug, pressGate, targetOf, toolAsk, toolParams } from "@/lib/portal-tools";
import { platformProblem, problemText } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export interface ToolFormTalk {
  fetch: (ask: ToolAsk) => Promise<AnyToolView>;
  act: (request: ToolRequest) => Promise<AnyToolAct>;
  /** Sends a picked logo; only the portal tools have one. */
  sendLogo?: (slug: string, photo: PickedPhoto) => Promise<string>;
}

/**
 * A form of a family of the administrator's tools (SA2, SA3): a portal's connection data, a new or edited portal, a
 * setting, a newsletter's subject, an article's text. The fields, their names and their rules are the CRM's. A saved
 * secret never comes here: its field is empty, says whether one is saved, and a value typed in it replaces the old
 * one. Nothing is sent for an untouched form, and a form with a question is sent only after its answer.
 */
export function ToolFormScreen({ family, talk }: { family: ToolFamily; talk: ToolFormTalk }) {
  const params = useLocalSearchParams<{
    tool: string;
    id?: string;
    agencyId?: string;
    form: string;
  }>();
  const target = useMemo(() => targetOf(params, family.isTool), [params.tool, params.id, params.agencyId, family]); // eslint-disable-line react-hooks/exhaustive-deps
  const { fetch: fetchPortalTool, act: actPortalTool, sendLogo: sendPortalLogo } = talk;
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [form, setForm] = useState<AnyToolForm | null>(null);
  const [asking, setAsking] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [logo, setLogo] = useState<PickedPhoto | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<ToolField | null>(null);
  const [busy, setBusy] = useState(false);
  // A key made by this form lives only here, while its window is open.
  const [secret, setSecret] = useState<ToolSecret | null>(null);
  // One save on its way at a time: a second tap while the first is travelling sends nothing.
  const gate = useRef(pressGate()).current;

  const load = useCallback(() => {
    if (!target) return;
    setProblem(null);
    fetchPortalTool(toolAsk(target, { form: params.form }))
      .then((view) => {
        if (!view.form) throw new Error("no form");
        setForm(view.form);
        setValues(formStart(view.form));
      })
      .catch((error: unknown) =>
        setProblem(platformProblem(error, "Formularul nu a putut fi încărcat")),
      );
  }, [fetchPortalTool, params.form, target]);
  useEffect(load, [load]);

  const dirty = form ? formDirty(form, values, logo !== null) : false;
  const set = (key: string, value: string) => setValues((before) => ({ ...before, [key]: value }));
  const pickLogo = () => {
    if (!target) return;
    if (!canPickPhotos) return toast.error(TOOL_TEXT.logoOld);
    if (!logoSlug(target, values)) return toast.error(TOOL_TEXT.logoNeedsSlug);
    pickOnePhoto("library")
      .then((photo) => (photo ? setLogo(photo) : undefined))
      .catch(() => toast.error(TOOL_TEXT.logoFailed));
  };
  const save = async (confirmed = false) => {
    if (!target || !form || !dirty) return;
    // A form with a question asks it first; the answer comes back here as `confirmed`.
    if (form.ask && !confirmed) return setAsking(true);
    if (!gate.enter()) return;
    setBusy(true);
    setRefused(null);
    // The phone's own sentence when the logo stops the save before the CRM is asked.
    let said: string | null = null;
    try {
      let path: string | null = null;
      if (logo) {
        const slug = logoSlug(target, values);
        if (!slug) {
          said = TOOL_TEXT.logoNeedsSlug;
          throw new Error("logo");
        }
        if (!sendPortalLogo) {
          said = TOOL_TEXT.logoFailed;
          throw new Error("logo");
        }
        path = await sendPortalLogo(slug, logo).catch(() => {
          said = TOOL_TEXT.logoFailed;
          throw new Error("logo");
        });
      }
      const request = formRequest(target, form, values, path, confirmed);
      if (!request) return;
      const result = await actPortalTool(request);
      setAsking(false);
      if (result.secret) {
        // The key is shown before leaving; the form closes with its window.
        setSecret(result.secret);
        return;
      }
      if (result.done) toast.show({ message: result.message });
      else toast.error(result.message);
      // What was just made (a draft, an article) opens in place of its form.
      if (result.go && family.isTool(result.go.tool)) router.replace({ pathname: family.listPath, params: toolParams(result.go) });
      else router.back();
    } catch (error) {
      // What the CRM refused stays on screen, next to the fields, until the next try.
      const message = said ?? problemText(error, TOOL_TEXT.saveFailed);
      setAsking(false);
      setRefused(message);
      toast.error(message);
    } finally {
      gate.leave();
      setBusy(false);
    }
  };

  if (!target)
    return (
      <OwnerProblemView
        problem={{
          kind: "gone",
          title: "Nu mai există",
          message: "Pagina cerută nu există.",
          retry: false,
        }}
        onRetry={() => undefined}
      />
    );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      <TopBar>
        <TopBarTitle>{family.root}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !form ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă formularul" />
        </View>
      ) : (
        <>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={[
              readable,
              { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, gap: 12 },
            ]}
          >
            <View className="gap-[4px] px-[2px]">
              <Text
                accessibilityRole="header"
                className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground"
              >
                {form.title}
              </Text>
              {form.note ? (
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                  {form.note}
                </Text>
              ) : null}
            </View>
            {refused ? <PlatformNote tone="warning">{refused}</PlatformNote> : null}
            {form.sections.map((section) => {
              const fields = section.fields.filter((field) => fieldShown(field, values));
              if (fields.length === 0) return null;
              return (
                <AdminCard key={section.title} title={section.title}>
                  <View className="gap-[12px]">
                    {fields.map((field) => {
                      const value = values[field.key] ?? "";
                      if (field.kind === "switch")
                        return (
                          <SwitchRow
                            key={field.key}
                            first
                            label={field.label}
                            detail={field.hint ?? ""}
                            value={value === "true"}
                            disabled={busy}
                            onChange={() => set(field.key, value === "true" ? "false" : "true")}
                          />
                        );
                      const picked = field.choices.find((choice) => choice.value === value);
                      const secretField = field.kind === "secret";
                      const shortHint =
                        field.hint && field.hint.length <= 24 && !secretField
                          ? field.hint
                          : undefined;
                      return (
                        <View key={field.key} className="gap-[6px]">
                          <Text className="font-ms text-[13px] leading-[18px] text-muted-foreground">
                            {field.label}
                          </Text>
                          {field.kind === "choice" ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`${field.label}: ${picked?.label ?? "neales"}. Schimbă`}
                              disabled={busy}
                              onPress={() => setChoosing(field)}
                              className="min-h-[48px] flex-row items-center gap-[10px] rounded-control bg-input px-4 py-3 active:opacity-70"
                            >
                              <Text className="min-w-0 flex-1 font-m text-[16px] leading-[22px] text-foreground">
                                {picked?.label ?? "Alege"}
                              </Text>
                              <Icon
                                name="right"
                                size={16}
                                color={colors.mutedForeground}
                                weight={2}
                              />
                            </Pressable>
                          ) : (
                            <View className="flex-row items-center gap-[8px]">
                              <View className="min-w-0 flex-1">
                                <Input
                                  accessibilityLabel={field.label}
                                  value={value}
                                  onChangeText={(text) => set(field.key, text)}
                                  editable={!busy}
                                  maxLength={field.max}
                                  multiline={field.kind === "multiline"}
                                  textAlignVertical={field.kind === "multiline" ? "top" : "center"}
                                  autoCorrect={field.kind === "multiline"}
                                  autoComplete="off"
                                  autoCapitalize={
                                    field.kind === "text" || field.kind === "multiline"
                                      ? "sentences"
                                      : "none"
                                  }
                                  keyboardType={
                                    field.kind === "email"
                                      ? "email-address"
                                      : field.kind === "url"
                                        ? "url"
                                        : field.kind === "number"
                                          ? "number-pad"
                                          : "default"
                                  }
                                  // What is typed over a secret stays hidden unless the administrator asks to see it.
                                  secureTextEntry={secretField && revealed[field.key] !== true}
                                  placeholder={shortHint}
                                  placeholderTextColor={colors.mutedForeground}
                                  className={
                                    field.kind === "multiline"
                                      ? field.max > 5000
                                        ? "min-h-[360px] text-[16px] leading-[24px]"
                                        : "min-h-[110px] text-[16px] leading-[22px]"
                                      : "min-h-[48px] text-[16px] leading-[22px]"
                                  }
                                />
                              </View>
                              {secretField ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`${revealed[field.key] ? TOOL_TEXT.secretHide : TOOL_TEXT.secretShow} ce ai scris la ${field.label}`}
                                  onPress={() =>
                                    setRevealed((before) => ({
                                      ...before,
                                      [field.key]: !before[field.key],
                                    }))
                                  }
                                  className="min-h-[48px] min-w-[64px] items-center justify-center rounded-control bg-secondary px-[12px] active:opacity-70"
                                >
                                  <Text className="font-mb text-[14px] leading-[20px] text-foreground">
                                    {revealed[field.key]
                                      ? TOOL_TEXT.secretHide
                                      : TOOL_TEXT.secretShow}
                                  </Text>
                                </Pressable>
                              ) : null}
                            </View>
                          )}
                          {field.hint && !shortHint ? (
                            <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
                              {field.hint}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </AdminCard>
              );
            })}
            {form.image ? (
              <AdminCard title={form.image.label} description={form.image.hint}>
                <View className="flex-row items-center gap-[12px]">
                  {logo || form.image.current ? (
                    <Photo
                      url={logo?.uri ?? form.image.current}
                      flat
                      label="Sigla portalului"
                      style={{ width: 56, height: 56, borderRadius: 12 }}
                    />
                  ) : null}
                  <View className="min-w-0 flex-1 gap-[6px]">
                    {logo ? (
                      <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">
                        {TOOL_TEXT.logoPicked}
                      </Text>
                    ) : null}
                    <Button
                      variant="tinted"
                      className="min-h-[48px]"
                      disabled={busy}
                      onPress={pickLogo}
                    >
                      {logo || form.image.current ? TOOL_TEXT.logoChange : TOOL_TEXT.logoPick}
                    </Button>
                  </View>
                </View>
              </AdminCard>
            ) : null}
          </ScrollView>
          <View
            className="bg-card px-[18px] pt-[10px]"
            style={{ paddingBottom: insets.bottom + 10 }}
          >
            <View style={readable}>
              <Button
                className="min-h-[52px]"
                disabled={busy || !dirty}
                accessibilityState={{ disabled: busy || !dirty }}
                style={busy || !dirty ? { opacity: 0.5 } : undefined}
                onPress={() => void save()}
              >
                {busy ? form.busy : form.save}
              </Button>
            </View>
          </View>
        </>
      )}
      <ChoiceSheet
        title={choosing ? choosing.label : null}
        choices={(choosing?.choices ?? []).map((choice) => ({
          value: choice.value,
          label: choice.label,
          current: choice.value === (values[choosing?.key ?? ""] ?? ""),
        }))}
        onPick={(value) => {
          const field = choosing;
          setChoosing(null);
          if (field) set(field.key, value);
        }}
        onCancel={() => setChoosing(null)}
      />
      <AskSheet ask={asking ? (form?.ask ?? null) : null} busy={busy} onConfirm={() => void save(true)} onCancel={() => (busy ? undefined : setAsking(false))} />
      <SecretSheet
        secret={secret}
        onClose={() => {
          setSecret(null);
          router.back();
        }}
      />
    </KeyboardAvoidingView>
  );
}
