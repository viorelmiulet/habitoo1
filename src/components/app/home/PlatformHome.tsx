/** „Acasă platformă” (SuperAdmin), partea din modelul aprobat (`V.sa`): datele vin dintr-o singură cerere. */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { REGISTRATION_REQUESTS_HASH, superadminNav, type NavGroup } from "@/components/app/AppSidebar";
import { relativeTime } from "@/components/app/dashboard/home-stats";
import { CHART_DAYS, PLATFORM_CHART_NOTE, PLATFORM_CHART_TITLE, PLATFORM_TASK_GLYPH, chartBars, dayBounds, quickItems, type PlatformHomeData, type PlatformTaskKind } from "@/lib/home-frame";
import { getPlatformHome } from "@/lib/home-frame.functions";
import { Figures, HomeLayout, IconList, QuickGrid, WeekChart, type FigureView, type ListRow, type PartState, type Target } from "./HomeBoard";
import { partState } from "./AgencyHome";

const TASK_TARGET: Record<PlatformTaskKind, Target> = {
  registration: { to: "/superadmin/agencies", hash: REGISTRATION_REQUESTS_HASH },
  subscription: { to: "/superadmin/cereri-abonament" },
  ticket: { to: "/superadmin/support" },
  portal: { to: "/superadmin/portals" },
};

/** Rândul de sub cerere, ca în model: „Cerere trimisă acum 2 ore”, iar la tichete „Acum 20 de minute”. */
export function taskAge(kind: PlatformTaskKind, age: string): string {
  return kind === "ticket" ? age.charAt(0).toUpperCase() + age.slice(1) : `Cerere trimisă ${age}`;
}

export function PlatformHomeView({ groups = superadminNav, data, loading, failed, onRetry, now, days }: { groups?: NavGroup[]; data: PlatformHomeData | undefined; loading: boolean; failed: boolean; onRetry: () => void; now: Date; days: string[] }) {
  const state: PartState = loading ? "loading" : failed ? "error" : "ready";
  const figures: FigureView[] = [
    { key: "registrations", glyph: "inb", value: data?.registrations, label: "cereri de înscriere", opens: "Cereri de înscriere", ...TASK_TARGET.registration },
    { key: "subscriptions", glyph: "abo", value: data?.subscriptions, label: "cereri abonament", opens: "Cereri abonament", ...TASK_TARGET.subscription },
    { key: "tickets", glyph: "tic", value: data?.tickets, label: "tichete deschise", opens: "Tichete", ...TASK_TARGET.ticket },
    { key: "portals", glyph: "por", value: data?.portals, label: "portaluri de activat", opens: "Portaluri", ...TASK_TARGET.portal },
  ];
  const tasks: ListRow[] = (data?.tasks ?? []).map((task) => ({
    key: `${task.kind}:${task.id}`,
    glyph: PLATFORM_TASK_GLYPH[task.kind],
    title: task.title,
    subtitle: task.note ?? taskAge(task.kind, relativeTime(task.at, now)),
    ...TASK_TARGET[task.kind],
  }));
  return (
    <HomeLayout
      title="Administrare platformă"
      sub="Tot ce are nevoie de tine, într-un loc"
      figures={<Figures items={figures} state={state} onRetry={onRetry} />}
      left={<QuickGrid items={quickItems(groups)} />}
      right={
        <>
          <IconList title="De rezolvat acum" testId="platform-tasks" rows={tasks} state={partState(loading, failed, data?.tasks)} empty="Nicio cerere în așteptare." failed="Cererile nu au putut fi încărcate." onRetry={onRetry} />
          <WeekChart
            title={PLATFORM_CHART_TITLE}
            note={PLATFORM_CHART_NOTE}
            bars={data?.lastSignIns ? chartBars(data.lastSignIns, days.slice(0, CHART_DAYS)) : undefined}
            state={partState(loading, failed, data?.lastSignIns)}
            onRetry={onRetry}
          />
        </>
      }
    />
  );
}

export function PlatformHome() {
  const load = useServerFn(getPlatformHome);
  const now = new Date();
  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const days = useMemo(() => dayBounds(new Date()), [dayKey]);
  const query = useQuery({
    queryKey: ["superadmin", "home-frame", days[CHART_DAYS]],
    queryFn: () => load({ data: { days } }),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return <PlatformHomeView data={query.data} loading={query.isPending} failed={query.isError} onRetry={() => void query.refetch()} now={now} days={days} />;
}
