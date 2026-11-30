import { Button } from "@/components/ui/button";
import { THEME_OPTIONS, nextTheme } from "@/components/app/ThemeSwitch";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

/** Comutatorul de temă din antetul paginilor publice: soare/lună, alegerea se salvează. */
export function PublicThemeSwitch({ className }: { className?: string }) {
  const { resolved, setPreference } = useTheme();
  const active = THEME_OPTIONS.find((o) => o.value === resolved);
  const next = THEME_OPTIONS.find((o) => o.value === nextTheme(resolved));
  if (!active || !next) return null;
  const Icon = active.icon;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      data-public-theme-switch
      onClick={() => setPreference(next.value)}
      aria-label={`Temă: ${active.label}. Treci la ${next.label}`}
      title={`Temă: ${active.label}`}
      className={cn("size-11 shrink-0 rounded-full border-[color:var(--ds-line-strong)] bg-transparent text-navy-foreground hover:bg-surface/10 hover:text-surface", className)}
    >
      <Icon className="size-4" aria-hidden />
    </Button>
  );
}
