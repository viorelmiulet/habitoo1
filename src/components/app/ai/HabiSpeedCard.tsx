/** SuperAdmin → Funcții AI: cât de repede răspunde Habi pe ultimele 7 zile, ca medie și cel mai lent răspuns. */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { habiSpeedText, type HabiSpeedFigure } from "@/lib/ai/assistant/habi-speed";
import { getHabiSpeed } from "@/lib/ai/features/features.functions";

function Figure({ label, figure }: { label: string; figure: HabiSpeedFigure }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-sm font-medium">{label}</p>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Medie</dt>
          <dd className="text-lg font-semibold tabular-nums">{habiSpeedText(figure.averageMs)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Cel mai lent</dt>
          <dd className="text-lg font-semibold tabular-nums">{habiSpeedText(figure.slowestMs)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">{figure.count === 0 ? "Nicio măsurătoare încă." : `${figure.count} ${figure.count === 1 ? "răspuns măsurat" : figure.count % 100 === 0 || figure.count % 100 >= 20 ? "de răspunsuri măsurate" : "răspunsuri măsurate"}`}</p>
    </div>
  );
}

export function HabiSpeedCard() {
  const load = useServerFn(getHabiSpeed);
  const query = useQuery({ queryKey: ["superadmin", "habi-speed"], queryFn: () => load() });
  return (
    <Card data-testid="habi-speed">
      <CardHeader>
        <CardTitle>Viteza lui Habi</CardTitle>
        <CardDescription>Ultimele {query.data?.days ?? 7} zile, toate agențiile. Prima literă se măsoară numai la răspunsurile scrise pe măsură ce vin.</CardDescription>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <InlineLoading label="Se încarcă timpii…" />
        ) : query.isError || !query.data ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Figure label="Până la prima literă" figure={query.data.firstText} />
            <Figure label="Până la răspunsul întreg" figure={query.data.total} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
