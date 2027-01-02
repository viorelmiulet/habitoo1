import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Rise, useRise } from "@/components/app/Rise";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard, AdminSkeleton } from "@/components/app/AdminParts";
import { Fact, Field } from "@/components/app/Choices";
import { NavRow } from "@/components/app/NavRow";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { Photo } from "@/components/app/Photo";
import { WebNote } from "@/components/app/ResultParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast, ToastLift } from "@/components/ui/Toast";
import { type AgencySettings, sendLock, SETTINGS_DIRTY, SETTINGS_LOGO_CHANGE, SETTINGS_LOGO_PICK, SETTINGS_NO_CHANGE, SETTINGS_SAVE, SETTINGS_SAVING, SETTINGS_TITLE, settingsChanges, type SettingsDraft, settingsDraft, type SettingsField, TICKET_OLD_APP } from "@/lib/admin";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { canPickPhotos, type PickedPhoto, pickOnePhoto } from "@/lib/photo-pick";
import { PORTALS_ROW } from "@/lib/portal-hub";
import { adminActionProblem, adminLoadProblem, useStore } from "@/lib/store";
import { useChrome } from "@/lib/theme";

const keyboard = (field: SettingsField) => (field.keyboard === "phone" ? "phone-pad" : field.keyboard === "email" ? "email-address" : field.keyboard === "number" ? "number-pad" : "default");

/** Setări agenție: the agency's data, contact, logo and contract numbering, with one save button and the site's checks. */
export default function AgencySettingsScreen() {
  const rise = useRise();
  const { fetchAgencySettings, saveAgencySettings } = useStore();
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  const toast = useToast();
  const [settings, setSettings] = useState<AgencySettings | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [logo, setLogo] = useState<PickedPhoto | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(sendLock()).current;

  const load = useCallback(() => {
    setProblem(null);
    fetchAgencySettings()
      .then((answer) => {
        setSettings(answer);
        setDraft(settingsDraft(answer));
      })
      .catch((error: unknown) => setProblem(adminLoadProblem(error, "settings")));
  }, [fetchAgencySettings]);
  useEffect(load, [load]);

  const changes = useMemo(() => (settings && draft ? settingsChanges(settings, { ...draft, logoUri: logo?.uri ?? null }) : null), [settings, draft, logo]);
  const dirty = changes !== null && ("problem" in changes || changes.any);

  const setValue = (key: string, value: string) => {
    setDraft((was) => (was ? { ...was, values: { ...was.values, [key]: value } } : was));
    setFailed(null);
  };
  const setSeries = (kind: string, part: "series" | "nextNumber", value: string) => {
    setDraft((was) => (was ? { ...was, series: { ...was.series, [kind]: { series: was.series[kind]?.series ?? "", nextNumber: was.series[kind]?.nextNumber ?? "1", [part]: value } } } : was));
    setFailed(null);
  };
  const pickLogo = async () => {
    try {
      const picked = await pickOnePhoto("library");
      if (picked) setLogo(picked);
    } catch {
      setFailed("Sigla nu a putut fi deschisă. Încearcă din nou.");
    }
  };

  const save = () => {
    if (!changes || !settings) return;
    if ("problem" in changes) {
      setFailed(changes.problem);
      return;
    }
    if (!changes.any || !lock.take()) return;
    setSaving(true);
    setFailed(null);
    saveAgencySettings(changes.input, logo)
      .then((answer) => {
        success();
        setSettings(answer.settings);
        setDraft(settingsDraft(answer.settings));
        setLogo(null);
        toast.show({ message: answer.message });
      })
      .catch((error: unknown) => setFailed(adminActionProblem(error, "Datele agenției nu au putut fi salvate. Încearcă din nou.")))
      .finally(() => {
        lock.free();
        setSaving(false);
      });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="agency-settings" title={SETTINGS_TITLE}>
        <TopBarTitle>{SETTINGS_TITLE}</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={load} />
      ) : !settings || !draft ? (
        <View className="px-[20px] pt-[12px]">
          <AdminSkeleton label="Se încarcă setările agenției" rows={3} />
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 14 }]}>
            {settings.readOnlyNote ? <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{settings.readOnlyNote}</Text> : null}
            {/* MB3: Setări → Portaluri, as on the site; only the administrator reaches this screen. */}
            {settings.canEdit ? (
              <View className="overflow-hidden rounded-[20px] bg-card">
                <NavRow first label={PORTALS_ROW.label} detail={PORTALS_ROW.detail} onPress={() => router.push("/agency-portals")} />
              </View>
            ) : null}
            {settings.groups.map((group, order) => (
              <Rise key={group.title} by={rise} index={order}>
              <AdminCard title={group.title} description={group.description}>
                {group.lines.length > 0 ? (
                  <View className="overflow-hidden rounded-[14px] bg-secondary">
                    {group.lines.map((line, i) => (
                      <Fact key={line.label} label={line.label} value={line.value} first={i === 0} />
                    ))}
                  </View>
                ) : null}
                {group.fields.map((field) => (
                  <Field key={field.key} label={field.label}>
                    <Input
                      value={draft.values[field.key] ?? ""}
                      onChangeText={(value) => setValue(field.key, value)}
                      editable={settings.canEdit && !saving}
                      accessibilityLabel={field.label}
                      keyboardType={keyboard(field)}
                      autoCapitalize={field.keyboard === "email" ? "none" : "sentences"}
                      autoCorrect={field.keyboard === "default"}
                      multiline={field.multiline}
                      textAlignVertical={field.multiline ? "top" : "center"}
                      placeholder={field.placeholder ?? undefined}
                      placeholderTextColor={chrome.placeholder}
                      className={field.multiline ? "min-h-[110px] bg-background text-[16px] leading-[22px]" : "bg-background text-[16px] leading-[22px]"}
                    />
                  </Field>
                ))}
              </AdminCard>
              </Rise>
            ))}
            <AdminCard title="Sigla agenției" description={settings.logo.note}>
              {logo || settings.logo.url ? <Photo url={logo?.uri ?? settings.logo.url} label="Sigla agenției" style={{ width: 120, height: 120, borderRadius: 16 }} /> : <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Agenția nu are încă o siglă.</Text>}
              {!settings.canEdit ? null : canPickPhotos ? (
                <Button variant="tinted" className="min-h-[48px]" disabled={saving} onPress={() => void pickLogo()}>
                  {logo || settings.logo.url ? SETTINGS_LOGO_CHANGE : SETTINGS_LOGO_PICK}
                </Button>
              ) : (
                <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{TICKET_OLD_APP.replace("a atașa imagini", "a alege sigla")}</Text>
              )}
            </AdminCard>
            <AdminCard title={settings.seriesTitle}>
              {settings.series.map((row) => (
                <View key={row.kind} className="gap-[8px]">
                  <Text className="font-mb text-[15px] leading-[21px] text-foreground">{row.label}</Text>
                  <View className="flex-row gap-[10px]">
                    <View className="min-w-0 flex-1">
                      <Field label="Seria">
                        <Input value={draft.series[row.kind]?.series ?? ""} onChangeText={(value) => setSeries(row.kind, "series", value)} editable={settings.canEdit && !saving} accessibilityLabel={`Seria, ${row.label}`} autoCapitalize="characters" autoCorrect={false} maxLength={20} placeholderTextColor={chrome.placeholder} className="bg-background text-[16px] leading-[22px]" />
                      </Field>
                    </View>
                    <View className="min-w-0 flex-1">
                      <Field label="Numărul de început">
                        <Input value={draft.series[row.kind]?.nextNumber ?? ""} onChangeText={(value) => setSeries(row.kind, "nextNumber", value)} editable={settings.canEdit && !saving} accessibilityLabel={`Numărul de început, ${row.label}`} keyboardType="number-pad" maxLength={10} placeholderTextColor={chrome.placeholder} className="bg-background text-[16px] leading-[22px]" />
                      </Field>
                    </View>
                  </View>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{row.next}</Text>
                </View>
              ))}
            </AdminCard>
            <View className="overflow-hidden rounded-[20px] bg-card">
              <Fact label={settings.plan.label} value={settings.plan.value} first />
            </View>
            <WebNote>{`${settings.plan.note} ${settings.webNote}`}</WebNote>
          </ScrollView>
          {settings.canEdit ? (
            <View className="gap-[8px] border-t border-border bg-background px-[20px] pt-[10px]" style={{ paddingBottom: insets.bottom + 12 }}>
              <ToastLift />
              <Text accessibilityRole={failed ? "alert" : "text"} accessibilityLiveRegion="polite" className={failed ? "font-ms text-[14px] leading-[19px] text-destructive" : "font-m text-[14px] leading-[19px] text-muted-foreground"}>
                {failed ?? (saving ? SETTINGS_SAVING : dirty ? SETTINGS_DIRTY : SETTINGS_NO_CHANGE)}
              </Text>
              <Button className="min-h-[52px]" disabled={saving || !dirty} onPress={save}>
                {saving ? SETTINGS_SAVING : SETTINGS_SAVE}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </KeyboardAvoidingView>
  );
}
