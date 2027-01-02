import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

/** CT1: confirmarea de la semnare. Tot chenarul se poate apăsa; bifa nu este pusă dinainte. */
export function SignConfirmation({ text, checked, onChange }: { text: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label
      data-testid="sign-confirmation"
      className={cn(
        "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[12px] border p-3.5 text-[15px] leading-[1.5] transition-colors sm:p-4 sm:text-sm",
        checked ? "border-foreground/40 bg-muted" : "border-border bg-background hover:bg-muted/60",
      )}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="mt-0.5 size-5 shrink-0"
      />
      <span className="min-w-0 text-foreground">{text}</span>
    </label>
  );
}
