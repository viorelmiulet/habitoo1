import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AdminCard } from "@/components/app/AdminParts";
import { OwnerProblemView } from "@/components/app/OwnerProblemView";
import { ChoiceSheet } from "@/components/app/PlatformAdminParts";
import { ActionRow, AskSheet, type AskText, type ControlAsk, Lines, SiteLinks, SwitchRow } from "@/components/app/PlatformControlParts";
import { PlatformNote, PlatformStatus, RequestsSkeleton } from "@/components/app/PlatformParts";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import type { OwnerProblem } from "@/lib/owner-listings";
import { type UserActRequest, type UserCard, accessRequest, profileSwitchRequest, reassignRequest } from "@/lib/platform-control";
import { platformProblem, problemText, useStore } from "@/lib/store";

type Asking = { ask: ControlAsk; text: AskText | null; build: (typed: string) => UserActRequest } | { ask: ControlAsk; text: null; toggle: boolean };

/**
 * One account, as its page on the site: profile, agency and role, what is assigned to it, security, then every
 * action. Entering the account is not done here: the request is sent from the app, with the user's consent as on the
 * site, and the session itself opens on the site, where its band is always on screen.
 */
export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { fetchPlatformUser, actPlatformUser, setPlatformUserActive } = useStore();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [card, setCard] = useState<UserCard | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [already, setAlready] = useState<string | null>(null);
  const sending = useRef(false);
  const turn = useRef(0);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      if (!quiet) setProblem(null);
      fetchPlatformUser(id)
        .then((answer) => {
          if (mine !== turn.current) return;
          setCard(answer);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (mine !== turn.current || quiet) return;
          setProblem(platformProblem(error, "Contul nu a putut fi încărcat", "Contul nu mai există"));
        });
    },
    [fetchPlatformUser, id],
  );
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      load(seen.current);
      seen.current = true;
    }, [load]),
  );

  const once = (run: () => Promise<void>) => {
    // One change at a time: a second tap while the first is on its way sends nothing.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    turn.current += 1;
    run()
      .catch((error: unknown) => toast.error(problemText(error, "Contul nu a putut fi schimbat. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };
  const act = (request: UserActRequest) =>
    once(async () => {
      const result = await actPlatformUser(request);
      setCard(result.card);
      setAlready(result.done ? null : result.message);
      setAsking(null);
      if (result.done) toast.show({ message: result.message });
    });
  const toggle = (active: boolean) =>
    once(async () => {
      const result = await setPlatformUserActive(id, active);
      setAlready(result.done ? null : result.message);
      setAsking(null);
      if (result.done) toast.show({ message: result.message });
      setCard(await fetchPlatformUser(id));
    });

  const user = card?.user;
  const access = card?.access ?? null;
  const reassign = card?.reassign ?? null;

  return (
    <View className="flex-1 bg-background">
      <TopBar>
        <TopBarTitle>Utilizator</TopBarTitle>
      </TopBar>
      {problem ? (
        <OwnerProblemView problem={problem} onRetry={() => load(false)} />
      ) : !card || !user ? (
        <View className="px-[18px] pt-[12px]">
          <RequestsSkeleton label="Se încarcă utilizatorul" />
        </View>
      ) : (
        <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={[readable, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }]}>
          <View className="gap-[8px] rounded-[20px] bg-card p-[16px]">
            <Text accessibilityRole="header" className="font-mx tracking-[-0.5px] text-[20px] leading-[26px] text-foreground">
              {user.name}
            </Text>
            {user.email ? (
              <Text selectable className="font-m dark:font-ms text-[14px] leading-[20px] text-muted-foreground">
                {user.email}
              </Text>
            ) : null}
            <View className="flex-row flex-wrap gap-[6px]">
              <PlatformStatus label={user.state.label} tone={user.state.tone} />
              <PlatformStatus label={user.role} tone="quiet" />
            </View>
            <View className="mt-[4px] flex-row">
              {card.figures.map((figure, i) => (
                <View key={figure.label} accessible accessibilityLabel={`${figure.label}: ${figure.value === "–" ? "număr necunoscut" : figure.value}`} className={i > 0 ? "flex-1 border-l border-border pl-[14px]" : "flex-1"}>
                  <Text className="font-mx tracking-[-0.55px] text-[22px] leading-[28px] text-foreground">{figure.value}</Text>
                  <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{figure.label}</Text>
                </View>
              ))}
            </View>
          </View>
          {already ? <PlatformNote tone="warning">{already}</PlatformNote> : null}

          {card.sections.map((section) => (
            <AdminCard key={section.title} title={section.title}>
              <Lines lines={section.lines} />
              {section.title === "Agenție și rol" && card.agencyId ? (
                <Button variant="tinted" className="min-h-[48px]" onPress={() => router.push({ pathname: "/platform/agencies/[id]", params: { id: card.agencyId ?? "" } })}>
                  Deschide agenția
                </Button>
              ) : null}
              {section.title === "Profil"
                ? card.switches.map((item) => {
                    const request = profileSwitchRequest(id, item);
                    return request ? <SwitchRow key={item.id} label={item.label} detail={item.detail} value={item.on} disabled={busy} onChange={() => (item.ask ? setAsking({ ask: item.ask, text: null, build: () => request }) : act(request))} /> : null;
                  })
                : null}
            </AdminCard>
          ))}

          {access ? (
            <AdminCard title="Acces temporar în cont" description={access.note}>
              {access.state ? <PlatformNote>{access.state}</PlatformNote> : null}
              {access.request ? (
                <Button
                  variant="tinted"
                  className="min-h-[48px]"
                  disabled={busy}
                  onPress={() => {
                    const request = access.request;
                    if (request) setAsking({ ask: request, text: { kind: "reason", label: request.reasonLabel, hint: request.reasonHint, min: request.reasonMin, max: request.reasonMax }, build: (typed) => accessRequest(id, typed) });
                  }}
                >
                  {access.request.label}
                </Button>
              ) : null}
              {access.site ? <SiteLinks links={[access.site]} /> : null}
            </AdminCard>
          ) : null}

          <AdminCard title="Acțiuni" description="Fiecare schimbare rămâne în jurnalul platformei.">
            <View>
              {card.form ? <ActionRow first label="Editează" disabled={busy} onPress={() => router.push({ pathname: "/platform/edit", params: { kind: "user", id } })} /> : null}
              {user.toggle ? <ActionRow label={user.toggle.label} disabled={busy} onPress={() => (user.toggle ? setAsking({ ask: user.toggle.ask, text: null, toggle: user.toggle.active }) : undefined)} /> : null}
              {reassign ? <ActionRow label={reassign.label} detail={reassign.colleagues.length === 0 ? reassign.empty : null} disabled={busy || reassign.colleagues.length === 0} onPress={() => setPicking(true)} /> : null}
              <ActionRow label={card.deletion.label} danger refusal={card.deletion.refusal} disabled={busy} onPress={() => router.push({ pathname: "/platform/deletion", params: { kind: "user", id } })} />
            </View>
          </AdminCard>

          <AdminCard title="Pe site">
            <SiteLinks links={card.site} />
          </AdminCard>
        </ScrollView>
      )}
      <ChoiceSheet
        title={picking ? "Cine preia datele?" : null}
        choices={(reassign?.colleagues ?? []).map((colleague) => ({ value: colleague.id, label: colleague.name }))}
        onPick={(value) => {
          const colleague = reassign?.colleagues.find((c) => c.id === value);
          setPicking(false);
          if (colleague) setAsking({ ask: colleague.ask, text: null, build: () => reassignRequest(id, colleague.id) });
        }}
        onCancel={() => setPicking(false)}
      />
      <AskSheet
        ask={asking?.ask ?? null}
        text={asking?.text ?? null}
        busy={busy}
        onConfirm={(typed) => (asking ? ("toggle" in asking ? toggle(asking.toggle) : act(asking.build(typed))) : undefined)}
        onCancel={() => (busy ? undefined : setAsking(null))}
      />
    </View>
  );
}
