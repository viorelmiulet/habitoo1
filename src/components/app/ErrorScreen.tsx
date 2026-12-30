import { useEffect, useState } from "react";
import { useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { handleStaleVersion, isChunkLoadError } from "@/lib/stale-chunk-reload";
import { cn } from "@/lib/utils";

/** WB5 — textele ecranului de eroare, aceleași pe site, în CRM și în administrare. Fără detalii tehnice. */
export const ERROR_TITLE = "Pagina nu s-a încărcat";
export const ERROR_TEXT = "Ceva nu a mers la noi. Încearcă din nou sau mergi la prima pagină.";
export const ERROR_RETRY = "Încearcă din nou";
export const ERROR_HOME = "Acasă";

/** Unde duce „Acasă”: Acasă din administrare, Acasă din CRM sau prima pagină a site-ului. */
export function errorHome(pathname: string): "/" | "/app" | "/superadmin" {
  if (pathname === "/superadmin" || pathname.startsWith("/superadmin/")) return "/superadmin";
  if (pathname === "/app" || pathname.startsWith("/app/") || pathname === "/abonament") return "/app";
  return "/";
}

/** Ecranul propriu-zis. `full` îl întinde pe tot ecranul (când a căzut și cadrul); altfel stă în locul paginii, în cadru. */
export function ErrorScreen({ home, onRetry, full = false }: { home: string; onRetry: () => void; full?: boolean }) {
  return (
    <div role="alert" data-testid="error-screen" className={cn("flex items-center justify-center px-4", full ? "min-h-screen bg-background" : "min-h-[60vh]")}>
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{ERROR_TITLE}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{ERROR_TEXT}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={onRetry} className="border-gold bg-gold text-gold-foreground">{ERROR_RETRY}</Button>
          <Button asChild variant="outline"><a href={home}>{ERROR_HOME}</a></Button>
        </div>
      </div>
    </div>
  );
}

export function NewVersionNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="text-base font-semibold text-foreground">A apărut o versiune nouă a aplicației.</p>
        <Button type="button" onClick={() => window.location.reload()} className="mt-4">Reîncarcă</Button>
      </div>
    </div>
  );
}

function StaleChunkError() {
  const router = useRouter();
  const [action, setAction] = useState<"pending" | "message">("pending");
  useEffect(() => {
    const target = router.state.location.href;
    const res = handleStaleVersion(target ? window.location.origin + target : undefined);
    if (res === "message") setAction("message");
  }, [router]);
  return action === "message" ? <NewVersionNotice /> : null;
}

function Caught({ error, reset, full, boundary }: ErrorComponentProps & { full: boolean; boundary: string }) {
  const router = useRouter();
  // Eroarea ajunge în jurnal întreagă; pe ecran nu apare nimic din ea.
  useEffect(() => {
    console.error(error);
    reportLovableError(error, { boundary });
  }, [error, boundary]);
  return <ErrorScreen full={full} home={errorHome(router.state.location.pathname)} onRetry={() => { void router.invalidate(); reset(); }} />;
}

/** Eroarea unei pagini: rămâne în cadrul în care era pagina (meniu și bară de sus). Implicită pentru toate rutele. */
export function RouteError(props: ErrorComponentProps) {
  if (isChunkLoadError(props.error)) return <StaleChunkError />;
  return <Caught {...props} full={false} boundary="tanstack_route_error_component" />;
}

/** Eroarea prinsă la rădăcină, când nu mai există cadru: ocupă tot ecranul. */
export function RootError(props: ErrorComponentProps) {
  if (isChunkLoadError(props.error)) return <StaleChunkError />;
  return <Caught {...props} full boundary="tanstack_root_error_component" />;
}
