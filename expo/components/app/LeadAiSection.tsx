import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, Share, TextInput, View } from "react-native";

import { Choices } from "@/components/app/Choices";
import { Icon } from "@/components/app/Icon";
import { SwitchPill } from "@/components/app/SwitchPill";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { mailLink } from "@/lib/agenda";
import { type AiOverview, creditsWord, type LeadAi, leadRequestProblem, toggled } from "@/lib/ai";
import { success } from "@/lib/haptics";
import { whatsapp } from "@/lib/screen";
import { problemText, useStore } from "@/lib/store";
import { useWaitingTones } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { WHATSAPP_NOT_OPENED, whatsappNumber } from "@/lib/whatsapp";
import { HABI_TEXT } from "@/lib/habi-texts";
import { useHabiNamed } from "@/lib/use-habi-name";

const SOURCES: { value: "lead" | "note"; label: string }[] = [
  { value: "lead", label: "Ultimul mesaj" },
  { value: "note", label: "Nota lead-ului" },
];

/**
 * Habi on a lead: how warm the lead is, a reply to send and the request found in the conversation.
 * The reply never leaves on its own and the request is written only when the agent confirms what was ticked.
 * Hidden when the agency has this AI function off.
 */
export function LeadAiSection({ leadId, name, phone }: { leadId: string; name: string; phone: string | null }) {
  const store = useStore();
  const named = useHabiNamed();
  const toast = useToast();
  const { fetchAiOverview, fetchLeadAi } = store;
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [state, setState] = useState<LeadAi | null>(null);
  const [source, setSource] = useState<"lead" | "note">("lead");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"analyze" | "confirm" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const teal = useWaitingTones().teal;

  const take = useCallback((next: LeadAi) => {
    setState(next);
    setText(next.insight?.draft ?? "");
    setSelected([]);
    setEditing(false);
  }, []);

  useEffect(() => {
    let live = true;
    fetchAiOverview()
      .then((overview) => {
        if (!live) return;
        setAi(overview);
        if (overview.leadAssistEnabled) void fetchLeadAi(leadId).then((next) => live && take(next)).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [fetchAiOverview, fetchLeadAi, leadId, take]);

  if (!ai?.leadAssistEnabled) return null;

  const insight = state?.insight ?? null;
  const analyze = () => {
    if (busy) return;
    setBusy("analyze");
    setProblem(null);
    store
      .analyzeLead(leadId, state?.hasNote ? source : "lead")
      .then(take)
      .catch((error: unknown) => setProblem(problemText(error, "Analiza nu a putut fi făcută. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const requestProblem = insight ? leadRequestProblem(selected, insight) : null;
  const confirm = () => {
    if (busy || !insight || requestProblem) return;
    setBusy("confirm");
    setProblem(null);
    store
      .confirmLeadRequest(leadId, insight.id, selected)
      .then((next) => {
        take(next);
        success();
        toast.show({ message: "Cererea a fost salvată" });
      })
      .catch((error: unknown) => setProblem(problemText(error, "Cererea nu a putut fi salvată. Verifică internetul și încearcă din nou.")))
      .finally(() => setBusy(null));
  };

  const body = text.trim();
  const mail = mailLink(state?.email, "", body);
  // The proposed answer goes to WhatsApp on the phone, ready in the message field; the agent presses Send there.
  const sendWhatsapp = () => void whatsapp(phone, body).then((opened) => (opened ? undefined : toast.error(WHATSAPP_NOT_OPENED)));

  const sendMail = () => {
    if (mail) void Linking.openURL(mail).catch(() => toast.error("Emailul nu a putut fi deschis"));
  };
  const share = () => void Share.share({ message: body }).catch(() => undefined);
  // The one filled button: WhatsApp when the lead has a number it can be written to, otherwise email, otherwise the phone's share sheet.
  const send = whatsappNumber(phone) ? { label: "Trimite pe WhatsApp", run: sendWhatsapp } : mail ? { label: "Trimite pe email", run: sendMail } : { label: "Distribuie", run: share };

  // Asking Habi (again): what it reads, what went wrong last time, and the button with its cost.
  const again = (
    <>
      {state?.hasNote ? <Choices label="Ce analizează" options={SOURCES} value={source} onChange={setSource} /> : null}
      {problem ? (
        <Text accessibilityRole="alert" className="font-m dark:font-ms text-[13px] leading-[18px] text-destructive">
          {problem}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy !== null }}
        disabled={busy !== null}
        onPress={analyze}
        className={cn("h-[44px] items-center justify-center rounded-[14px] bg-secondary px-[12px] active:opacity-80", busy !== null && "opacity-40")}
      >
        <Text className="font-mb text-[15px] leading-[20px] text-foreground">
          {busy === "analyze" ? "Se pregătește…" : `${insight ? "Analizează din nou" : "Răspunde cu AI"} · ${creditsWord(ai.leadAssistCost)}`}
        </Text>
      </Pressable>
    </>
  );

  return (
    <>
      {insight?.draft ? (
        <View className="gap-[8px] rounded-[20px] bg-card p-[14px]">
          <View className="flex-row items-center gap-[6px]">
            <Icon name="sparkles" size={16} color={teal.icon} weight={2} />
            <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px]" style={{ color: teal.icon }}>
              {named(HABI_TEXT.reply)}
            </Text>
          </View>
          {editing ? (
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1500}
              accessibilityLabel="Răspuns propus"
              textAlignVertical="top"
              className="min-h-[120px] rounded-[14px] px-[12px] py-[10px] font-m text-[14px] leading-[20px] text-foreground"
              style={{ backgroundColor: teal.circle }}
            />
          ) : (
            <View className="rounded-[14px] px-[12px] py-[10px]" style={{ backgroundColor: teal.circle }}>
              <Text className="font-m text-[14px] leading-[20px] text-foreground">{text}</Text>
            </View>
          )}
          <View className="flex-row gap-[8px]">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !body }}
              disabled={!body}
              onPress={send.run}
              className={cn("h-[44px] flex-1 items-center justify-center rounded-[14px] bg-primary px-[12px] active:opacity-80", !body && "opacity-40")}
            >
              <Text className="font-mb text-[15px] leading-[21px] text-primary-foreground" numberOfLines={1}>
                {send.label}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setEditing((on) => !on)} className="h-[44px] items-center justify-center rounded-[14px] bg-secondary px-[16px] active:opacity-80">
              <Text className="font-mb text-[15px] leading-[21px] text-foreground">{editing ? "Gata" : "Schimbă"}</Text>
            </Pressable>
          </View>
          {editing ? (
            <>
              <View className="flex-row gap-[8px]">
                {phone && mail ? (
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: !body }} disabled={!body} onPress={sendMail} className={cn("h-[44px] flex-1 items-center justify-center rounded-[14px] bg-secondary active:opacity-80", !body && "opacity-40")}>
                    <Text className="font-mb text-[15px] leading-[20px] text-foreground">Email</Text>
                  </Pressable>
                ) : null}
                {phone || mail ? (
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: !body }} disabled={!body} onPress={share} className={cn("h-[44px] flex-1 items-center justify-center rounded-[14px] bg-secondary active:opacity-80", !body && "opacity-40")}>
                    <Text className="font-mb text-[15px] leading-[20px] text-foreground">Distribuie</Text>
                  </Pressable>
                ) : null}
              </View>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Răspunsul nu pleacă singur: îl verifici și îl trimiți tu.</Text>
              {again}
            </>
          ) : null}
        </View>
      ) : null}

      {insight?.score !== null && insight?.score !== undefined ? (
        <View className="gap-[2px] rounded-[20px] bg-card p-[14px]">
          <Text className="font-mb text-[15px] leading-[20px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            Scor lead: {insight.score} din 100
          </Text>
          {insight.scoreReason ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{insight.scoreReason}</Text> : null}
          {insight.intent ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Clientul {insight.intent}.</Text> : null}
        </View>
      ) : null}

      {insight && insight.changes.length > 0 ? (
        <View className="gap-[8px] rounded-[20px] bg-card p-[14px]">
          <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
            {insight.hasRequest ? "Actualizează cererea" : "Cerere din conversație"}
          </Text>
          <View>
            {insight.changes.map((change, index) => (
              <View key={change.field} className={cn("min-h-[56px] flex-row items-center gap-[12px] py-[8px]", index > 0 && "border-t border-border")}>
                <View className="min-w-0 flex-1">
                  <Text className="font-ms text-[15px] leading-[21px] text-foreground">{change.text}</Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{`„${change.evidence}”`}</Text>
                </View>
                <SwitchPill
                  label={`${change.text}, „${change.evidence}”`}
                  value={selected.includes(change.field)}
                  onChange={(on) => setSelected((before) => toggled(before, change.field, on))}
                />
              </View>
            ))}
          </View>
          {selected.length > 0 && requestProblem ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{requestProblem}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy !== null || requestProblem !== null }}
            disabled={busy !== null || requestProblem !== null}
            onPress={confirm}
            className={cn("h-[44px] items-center justify-center rounded-[14px] bg-secondary px-[12px] active:opacity-80", (busy !== null || requestProblem !== null) && "opacity-40")}
          >
            <Text className="font-mb text-[15px] leading-[20px] text-foreground">{busy === "confirm" ? "Se salvează…" : "Confirmă și salvează cererea"}</Text>
          </Pressable>
        </View>
      ) : insight?.requestConfirmed ? (
        <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">Cererea din conversație a fost confirmată.</Text>
      ) : null}

      {insight?.draft ? null : (
        <View className="gap-[8px] rounded-[20px] bg-card p-[14px]">
          <View className="flex-row items-center gap-[6px]">
            <Icon name="sparkles" size={16} color={teal.icon} weight={2} />
            <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px]" style={{ color: teal.icon }}>
              {named(HABI_TEXT.full)}
            </Text>
          </View>
          {again}
        </View>
      )}
    </>
  );
}
