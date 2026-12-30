/** Pagina Acasă a agenției, partea din modelul aprobat: datele vin dintr-o singură cerere (`getHomeFrame`). */
import { useHabiCopy } from "@/components/habi/habi-look-context";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { NavGroup } from "@/components/app/AppSidebar";
import { openAssistant, useAssistantAvailable } from "@/components/app/ai-bubble/assistant-store";
import { useAgencyLeadsView } from "@/hooks/use-agency-leads-view";
import { AGENCY_CHART_TITLE, CHART_DAYS, chartBars, dayBounds, habiHint, homeSubLine, nextViewing, quickItems, waitingItems, type HomeFrameData, type QuickItem, type WaitingKey } from "@/lib/home-frame";
import { getHomeFrame } from "@/lib/home-frame.functions";
import { DayProgram, Figures, HabiHint, HomeLayout, IconList, NextViewing, QuickGrid, WeekChart, type FigureView, type ListRow, type PartState, type Target } from "./HomeBoard";

const NOTIFICATION_SETTINGS: QuickItem = { key: "/app/notifications", label: "Setări notificări", glyph: "bel", to: "/app/notifications" };
const WAITING_TARGET: Record<WaitingKey, Target> = {
  leads: { to: "/app/leads", search: { stage: "new" } },
  contracts: { to: "/app/contracts" },
  matches: { to: "/app/potriviri-noi" },
  descriptions: { to: "/app/properties" },
};
const SCHEDULE: Target = { to: "/app/activities", search: { new: true } };
const CALENDAR: Target = { to: "/app/calendar" };

/** Starea unei părți din răspuns: lipsa ei după încărcare înseamnă că citirea ei a eșuat. */
export function partState(loading: boolean, failed: boolean, value: unknown): PartState {
  if (loading) return "loading";
  return failed || value === undefined ? "error" : "ready";
}

export function AgencyHomeView({
  firstName,
  agencyName,
  groups,
  data,
  loading,
  failed,
  onRetry,
  now,
  days,
  habi,
  onHabi,
  live,
}: {
  firstName: string;
  agencyName: string | null;
  groups: NavGroup[];
  data: HomeFrameData | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  now: Date;
  days: string[];
  habi: boolean;
  onHabi: () => void;
  live?: React.ReactNode;
}) {
  const habiCopy = useHabiCopy();
  const state: PartState = loading ? "loading" : failed ? "error" : "ready";
  const figures: FigureView[] = [
    { key: "leads", glyph: "lea", value: data?.leads, label: "lead-uri noi", opens: "Lead-uri", to: "/app/leads", search: { stage: "new" } },
    { key: "viewings", glyph: "cal", value: data?.viewingsToday, label: "vizionări azi", opens: "Calendar", to: "/app/calendar" },
    { key: "contracts", glyph: "con", value: data?.contracts, label: "de semnat", opens: "Contracte", to: "/app/contracts" },
    { key: "matches", glyph: "mat", value: data?.matches, label: "potriviri noi", opens: "Potriviri noi", to: "/app/potriviri-noi" },
  ];
  const waiting: ListRow[] = waitingItems(data, now, { habi }).map((row) => ({ ...row, ...WAITING_TARGET[row.key] }));
  // „Te așteaptă” e gol doar când toate cifrele lui au sosit; altfel spune că nu s-a putut încărca.
  const waitingKnown = data !== undefined && [data.leads, data.contracts, data.matches, data.noDescription].every((value) => value !== undefined);
  const quick = [...quickItems(groups), NOTIFICATION_SETTINGS];
  return (
    <HomeLayout
      title={`Bună, ${firstName}`}
      sub={<>{homeSubLine(agencyName, now)}{live}</>}
      aside={habi ? <HabiHint text={habiHint(data, now)} onOpen={onHabi} /> : undefined}
      figures={<Figures items={figures} state={state} onRetry={onRetry} />}
      left={
        <>
          <NextViewing viewing={nextViewing(data?.viewings, now)} state={partState(loading, failed, data?.viewings)} now={now} onRetry={onRetry} schedule={SCHEDULE} />
          <QuickGrid items={quick} actions={habi ? [{ key: "habi", label: habiCopy.menu, glyph: "habi", onClick: onHabi }] : []} />
        </>
      }
      right={
        <>
          <IconList
            title="Te așteaptă"
            testId="home-waiting"
            rows={waiting}
            state={loading ? "loading" : failed || (!waitingKnown && waiting.length === 0) ? "error" : "ready"}
            empty="Nimic nu te așteaptă acum."
            failed="Lista nu a putut fi încărcată."
            onRetry={onRetry}
          />
          <DayProgram items={data?.agenda} state={partState(loading, failed, data?.agenda)} onRetry={onRetry} open={CALENDAR} add={SCHEDULE} />
          <WeekChart
            title={AGENCY_CHART_TITLE}
            bars={data?.leadsPerDay ? chartBars(data.leadsPerDay, days.slice(0, CHART_DAYS)) : undefined}
            state={partState(loading, failed, data?.leadsPerDay)}
            onRetry={onRetry}
          />
        </>
      }
    />
  );
}

export function AgencyHome({ userId, organizationId, firstName, agencyName, isAdmin, groups }: { userId: string; organizationId: string | null | undefined; firstName: string; agencyName: string | null; isAdmin: boolean; groups: NavGroup[] }) {
  const leadsView = useAgencyLeadsView();
  const habi = useAssistantAvailable();
  const load = useServerFn(getHomeFrame);
  const now = new Date();
  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const days = useMemo(() => dayBounds(new Date()), [dayKey]);
  const ownLeads = Boolean(leadsView.ownUserId);
  const query = useQuery({
    queryKey: ["home-frame", userId, organizationId ?? null, ownLeads, isAdmin, days[CHART_DAYS]],
    enabled: Boolean(organizationId),
    queryFn: () => load({ data: { days, ownLeads, mine: !isAdmin } }),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return (
    <AgencyHomeView
      firstName={firstName}
      agencyName={agencyName}
      groups={groups}
      data={query.data}
      loading={query.isPending && Boolean(organizationId)}
      failed={query.isError || !organizationId}
      onRetry={() => void query.refetch()}
      now={now}
      days={days}
      habi={habi}
      onHabi={openAssistant}
      live={
        <span data-testid="home-live" className="ml-3 inline-flex items-center gap-1.5 text-[13px] font-extrabold text-success">
          <span className="pulse-dot" aria-hidden />
          LIVE
        </span>
      }
    />
  );
}
