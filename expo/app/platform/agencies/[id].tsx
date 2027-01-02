import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { Icon } from "@/components/app/Icon";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { ActionRow, AskSheet, type ControlAsk, Lines, SiteLinks, SwitchRow } from "@/components/app/PlatformControlParts";
import { ContactActions, type DecideAsk, DecideModal, PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import type { PlatformAgency, PlatformAgencyAction } from "@/lib/platform-admin";
import { type AgencyActRequest, type AgencyCard, agencyActionRequest, agencySwitchRequest, creditsTyped, shownActions } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Member = AgencyCard["team"]["members"][number];

/**
 * One agency, as its page on the site: state, figures, contact, subscription and company data, then the team, the
 * portals' state, recent activity, the switches and every action. Each change asks first, with the agency's name
 * written by the CRM, and is sent once. What needs a file or a token stays on the site and says so.
 */
export default function AgencyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPlatformAgency, changePlatformAgency, fetchPlatformAgencyCard, actPlatformAgency } = useStore();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const [agency, setAgency] = useState<PlatformAgency | null>(null);
  /** The rest of the page. A server older than it answers nothing: the screen then shows what it showed before. */
  const [card, setCard] = useState<AgencyCard | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [sheet, setSheet] = useState<"plan" | "term" | null>(null);
  const [asking, setAsking] = useState<{ ask: DecideAsk; change: PlatformAgencyAction } | null>(null);
  const [acting, setActing] = useState<{ ask: ControlAsk; request: AgencyActRequest; danger: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the CRM said when the agency was already in the asked state. */
  const [already, setAlready] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [portalsOpen, setPortalsOpen] = useState(false);
  const [credits, setCredits] = useState<string | null>(null);
  const sending = useRef(false);
  const turn = useRef(0);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      if (!quiet) setProblem(null);
      fetchPlatformAgency(id)
        .then((answer) => {
          if (mine !== turn.current) return;
          setAgency(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current || quiet) return;
          setProblem(platformProblem(error, "Agenția nu a putut fi încărcată", "Agenția nu mai există"));
        });
      fetchPlatformAgencyCard(id)
        .then((answer) => {
          if (mine === turn.current) setCard(answer);
        })
        .catch(() => undefined);
    },
    [fetchPlatformAgency, fetchPlatformAgencyCard, id],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const failed = (error: unknown) => toast.error(problemText(error, "Agenția nu a putut fi schimbată. Încearcă din nou."));
  const once = (run: () => Promise<void>) => {
    // One change at a time: a second tap while the first is on its way sends nothing.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    turn.current += 1;
    run()
      .catch(failed)
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  const send = () => {
    const current = asking;
    if (!current) return;
    once(async () => {
      const result = await changePlatformAgency(id, current.change);
      setAgency(result.agency);
      setAlready(result.done ? null : result.message);
      setAsking(null);
      if (result.done) toast.show({ message: result.message });
      fetchPlatformAgencyCard(id).then(setCard).catch(() => undefined);
    });
  };

  /** Sends one request of the card and shows what the CRM answered; the figures above are read again. */
  const act = (request: AgencyActRequest) =>
    once(async () => {
      const result = await actPlatformAgency(request);
      setCard(result.card);
      setAlready(result.done ? null : result.message);
      setWarnings(result.warnings);
      setActing(null);
      setCredits(null);
      if (result.done) toast.show({ message: result.message });
      fetchPlatformAgency(id).then(setAgency).catch(() => undefined);
    });

  const pick = (value: string) => {
    if (!agency || !sheet) return;
    const found = sheet === "plan" ? agency.plans.find((p) => p.value === value) : agency.terms.find((t) => t.value === value);
    setSheet(null);
    if (found?.ask) setAsking({ ask: found.ask, change: sheet === "plan" ? { action: "plan", plan: value } : { action: "extend", term: value } });
  };

  const creditsText = credits ?? (card?.credits ? String(card.credits.value) : "");
  const creditsValue = card?.credits ? creditsTyped(creditsText, card.credits.max) : null;
  const extra = card ? shownActions(card.actions) : [];
  const hasActions = agency ? agency.plans.length > 0 || agency.terms.length > 0 || Boolean(agency.block) || Boolean(agency.unblock) || extra.length > 0 || Boolean(card?.form) || Boolean(card?.deletion) : false;

  const header = agency ? (
    <View className="gap-[12px] pb-[12px]">
      <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
        <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
          {card?.name ?? agency.name}
        </Text>
        <View className="flex-row flex-wrap gap-[6px]">
          <PlatformStatus label={agency.state.label} tone={agency.state.tone} />
          {[...agency.marks, ...(card?.marks ?? [])].map((mark) => (
            <PlatformStatus key={mark} label={mark} tone="quiet" />
          ))}
        </View>
        <View className="mt-[4px] flex-row">
          {agency.figures.map((figure, i) => (
            <View key={figure.label} accessible accessibilityLabel={`${figure.label}: ${figure.value === "–" ? "număr necunoscut" : figure.value}`} className={i > 0 ? "flex-1 border-l border-border pl-[14px]" : "flex-1"}>
              <Text className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">{figure.value}</Text>
              <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{figure.label}</Text>
            </View>
          ))}
        </View>
      </View>
      {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}
      {warnings.map((warning) => (
        <PlatformNote key={warning} tone="warning">
          {warning}
        </PlatformNote>
      ))}
      {agency.note ? <PlatformNote>{agency.note}</PlatformNote> : null}

      <AdminCard title="Contact" description={agency.contact.name}>
        <ContactActions name={agency.contact.name} phone={agency.contact.phone} email={agency.contact.email} none="Agenția nu are telefon sau email." />
      </AdminCard>

      {agency.sections.map((section) => (
        <AdminCard key={section.title} title={section.title}>
          <Lines lines={section.lines} />
        </AdminCard>
      ))}

      {card ? (
        <AdminCard title="Setări">
          <View>
            {card.switches.map((item, i) => {
              const request = agencySwitchRequest(id, item);
              return request ? <SwitchRow key={item.id} first={i === 0} label={item.label} detail={item.detail} value={item.on} disabled={busy} onChange={() => (item.ask ? setActing({ ask: item.ask, request, danger: false }) : act(request))} /> : null;
            })}
          </View>
          {card.credits ? (
            <View className="gap-[6px] border-t border-border pt-[12px]">
              <Text className="font-mb text-[16px] leading-[22px] text-foreground">{card.credits.label}</Text>
              {card.credits.usage ? <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{card.credits.usage}</Text> : null}
              <View className="flex-row items-center gap-[8px]">
                <Input accessibilityLabel={card.credits.label} value={creditsText} onChangeText={setCredits} editable={!busy} keyboardType="number-pad" maxLength={7} className="min-h-[48px] flex-1 text-[16px] leading-[22px]" />
                <Button
                  variant="tinted"
                  className="min-h-[48px]"
                  disabled={busy || creditsValue === null || creditsValue === card.credits.value}
                  accessibilityLabel={`${card.credits.save} creditele bonus`}
                  onPress={() => (creditsValue === null ? undefined : act({ id, action: "credits", credits: creditsValue }))}
                >
                  {card.credits.save}
                </Button>
              </View>
            </View>
          ) : null}
        </AdminCard>
      ) : null}

      {card?.demo ? (
        <AdminCard title="Date demo" description="Numai pentru agenția demonstrativă.">
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">{card.demo.note}</Text>
          {card.demo.partnerId && card.demo.partnerLabel ? (
            <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/platform/agencies/[id]", params: { id: card.demo?.partnerId ?? "" } })}>
              {card.demo.partnerLabel}
            </Button>
          ) : null}
        </AdminCard>
      ) : null}

      {hasActions ? (
        <AdminCard title="Acțiuni" description="Fiecare schimbare cere confirmare și rămâne în jurnalul platformei.">
          <View className="gap-[8px]">
            {agency.plans.length > 0 ? (
              <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => setSheet("plan")}>
                Schimbă planul
              </Button>
            ) : null}
            {agency.terms.length > 0 ? (
              <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => setSheet("term")}>
                Prelungește abonamentul
              </Button>
            ) : null}
            {agency.unblock ? (
              <Button className="min-h-[48px]" disabled={busy} onPress={() => (agency.unblock ? setAsking({ ask: agency.unblock, change: { action: "unblock" } }) : undefined)}>
                Deblochează agenția
              </Button>
            ) : null}
            {agency.block ? (
              <Button variant="tinted" className="min-h-[48px]" disabled={busy} onPress={() => (agency.block ? setAsking({ ask: agency.block, change: { action: "block" } }) : undefined)}>
                Blochează agenția
              </Button>
            ) : null}
          </View>
          {card ? (
            <View>
              {card.form ? <ActionRow label="Editează datele" disabled={busy} onPress={() => router.push({ pathname: "/platform/edit", params: { kind: "agency", id } })} /> : null}
              {extra.map((action) => {
                const request = agencyActionRequest(id, action);
                return <ActionRow key={action.id} label={action.label} danger={action.danger} refusal={action.refusal} disabled={busy} onPress={() => (request && action.ask ? setActing({ ask: action.ask, request, danger: action.danger }) : undefined)} />;
              })}
              {card.deletion ? <ActionRow label={card.deletion.label} danger refusal={card.deletion.refusal} disabled={busy} onPress={() => router.push({ pathname: "/platform/deletion", params: { kind: "organization", id } })} /> : null}
            </View>
          ) : null}
        </AdminCard>
      ) : null}

      {card ? (
        <View className="gap-[2px] px-[2px] pt-[6px]">
          <Text accessibilityRole="header" className="font-mb text-[16px] leading-[22px] text-foreground">
            Echipă
          </Text>
          <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{card.team.note}</Text>
        </View>
      ) : null}
    </View>
  ) : null;

  const footer = card ? (
    <View className="gap-[12px] pt-[12px]">
      <AdminCard title="Portaluri" description={card.portals.note}>
        {card.portals.rows.length > 0 ? (
          <View>
            <ActionRow first label={portalsOpen ? "Ascunde lista" : `Arată cele ${card.portals.rows.length} portaluri`} onPress={() => setPortalsOpen((open) => !open)} />
            {portalsOpen
              ? card.portals.rows.map((portal) => (
                  <View key={portal.name} className="min-h-[44px] flex-row items-center gap-[10px] border-t border-border py-[8px]">
                    <Text className="min-w-0 flex-1 font-ms text-[15px] leading-[21px] text-foreground">{portal.name}</Text>
                    <PlatformStatus label={portal.state.label} tone={portal.state.tone} />
                  </View>
                ))
              : null}
          </View>
        ) : null}
      </AdminCard>

      <AdminCard title="Activitate recentă">
        {card.activity.length > 0 ? (
          <View className="gap-[10px]">
            {card.activity.map((row, i) => (
              <View key={`${row.label}-${row.when}-${i}`} className="gap-[1px]">
                <Text selectable className="font-ms text-[15px] leading-[21px] text-foreground">
                  {row.label}
                </Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{row.when}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className="font-m text-[14px] leading-[20px] text-muted-foreground">Nicio schimbare înregistrată încă.</Text>
        )}
        <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/platform/audit", params: { agencyId: id } })}>
          Vezi jurnalul agenției
        </Button>
      </AdminCard>

      <AdminCard title="Pe site">
        <SiteLinks links={card.site} />
      </AdminCard>
    </View>
  ) : undefined;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar>
        <TopBarTitle>Agenție</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !agency ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă agenția" />
        </View>
      ) : (
        <FlatList<Member>
          data={card?.team.members ?? []}
          keyExtractor={(member) => member.id}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24 }]}
          ListHeaderComponent={header ?? undefined}
          ListFooterComponent={footer}
          ItemSeparatorComponent={MemberGap}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.role}, ${item.state.label}. Deschide contul`}
              onPress={() => router.push({ pathname: "/platform/users/[id]", params: { id: item.id } })}
              className="min-h-[60px] flex-row items-center gap-[10px] rounded-[16px] bg-card px-[14px] py-[10px] active:opacity-80"
            >
              <View className="min-w-0 flex-1 gap-[1px]">
                <Text className="font-mb text-[15px] leading-[21px] text-foreground" numberOfLines={1}>
                  {item.name}
                </Text>
                <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                  {item.role}
                </Text>
              </View>
              <PlatformStatus label={item.state.label} tone={item.state.tone} />
              <Icon name="right" size={16} color={colors.mutedForeground} weight={2} />
            </Pressable>
          )}
        />
      )}
      <ChoiceSheet
        title={sheet === "plan" ? "Alege planul" : sheet === "term" ? "Alege termenul" : null}
        choices={sheet === "plan" ? (agency?.plans ?? []) : (agency?.terms ?? [])}
        onPick={pick}
        onCancel={() => setSheet(null)}
      />
      <DecideModal ask={asking?.ask ?? null} busy={busy} onConfirm={send} onCancel={() => (busy ? undefined : setAsking(null))} />
      <AskSheet ask={acting?.ask ?? null} busy={busy} danger={acting?.danger} onConfirm={() => (acting ? act(acting.request) : undefined)} onCancel={() => (busy ? undefined : setActing(null))} />
    </KeyboardAvoidingView>
  );
}

function MemberGap() {
  return <View className="h-[8px]" />;
}
