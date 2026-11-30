/** Comutator temă din meniul lateral CRM. */
import { Moon, SunMedium } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useTheme, type ThemePreference } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

export const THEME_OPTIONS: { value: ThemePreference; label: string; icon: typeof Moon }[] = [
  { value: "dark", label: "Întunecată", icon: Moon },
  { value: "light", label: "Luminoasă", icon: SunMedium },
];

export function nextTheme(current: ThemePreference): ThemePreference {
  return current === "dark" ? "light" : "dark";
}

export function ThemeSwitch({ collapsed = false }: { collapsed?: boolean }) {
  const { resolved, setPreference } = useTheme();

  if (collapsed) {
    const active = THEME_OPTIONS.find((o) => o.value === resolved);
    const next = THEME_OPTIONS.find((o) => o.value === nextTheme(resolved));
    if (!active || !next) return null;
    const Icon = active.icon;
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setPreference(next.value)}
            aria-label={`Temă: ${active.label}. Treci la ${next.label}`}
            className="mx-auto flex text-sidebar-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring"
          >
            <Icon className="size-4" aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Temă: {active.label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div role="radiogroup" aria-label="Temă" className="inline-flex items-center gap-0.5 rounded-full border border-sidebar-border bg-sidebar-accent/30 p-0.5">
      {THEME_OPTIONS.map((o) => {
        const on = resolved === o.value;
        const Icon = o.icon;
        return (
          <Tooltip key={o.value}>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                role="radio"
                aria-checked={on}
                aria-label={o.label}
                onClick={() => setPreference(o.value)}
                className={cn(
                  "grid size-11 place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none",
                  on ? "bg-sidebar-foreground/15 text-sidebar-primary shadow-sm" : "text-sidebar-foreground/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{o.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Element de meniu „Temă: Întunecată / Luminoasă” pentru meniul utilizatorului. */
export function ThemeMenuItems() {
  const Item = DropdownMenuItem;
  const { preference, setPreference } = useTheme();
  const current = preference === "light" ? "light" : "dark";
  return (
    <>
      {THEME_OPTIONS.map((o) => {
        const Icon = o.icon;
        return (
          <Item key={o.value} role="menuitemradio" aria-checked={current === o.value} onSelect={(e) => { e.preventDefault(); setPreference(o.value); }}>
            <Icon aria-hidden /> Temă: {o.label}{current === o.value ? <span className="ml-auto font-mono text-[10px] text-muted-foreground">activă</span> : null}
          </Item>
        );
      })}
    </>
  );
}
