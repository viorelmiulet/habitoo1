import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { THEME_OPTIONS, nextTheme } from "@/components/app/ThemeSwitch";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

/**
 * Comutatorul de temă al paginilor publice: soare/lună, alegerea se salvează.
 * `withLabel` este rândul din meniul de pe telefon; altfel este pictograma cu tooltip din antet.
 */
export function PublicThemeSwitch({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const { resolved, setPreference } = useTheme();
  const active = THEME_OPTIONS.find((o) => o.value === resolved);
  const next = THEME_OPTIONS.find((o) => o.value === nextTheme(resolved));
  if (!active || !next) return null;
  const Icon = active.icon;
  const label = `Temă: ${active.label}. Treci la ${next.label}`;

  if (withLabel) {
    return (
      <Button
        type="button"
        variant="ghost"
        data-public-theme-switch="menu"
        onClick={() => setPreference(next.value)}
        aria-label={label}
        className={cn("min-h-12 w-full justify-start gap-3 rounded-2xl px-4 text-base font-semibold text-foreground hover:bg-muted", className)}
      >
        <Icon className="size-5" aria-hidden />
        Temă: {active.label}
      </Button>
    );
  }

  // Antet: butonul din modelul site-ului (44 px, cercul pe jumătate plin), fără contur.
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" data-public-theme-switch onClick={() => setPreference(next.value)} aria-label={label} className={cn("sp-th", className)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
            </svg>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Treci la tema {next.label.toLowerCase()}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
