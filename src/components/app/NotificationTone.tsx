import { AlertTriangle, Bell, CalendarClock, CheckCircle2, Flame, Info, Sparkles, Target, UserPlus, type LucideIcon } from "lucide-react";

import { NOTIFICATION_TONE_LABEL, type NotificationTone } from "@/lib/notification-display";
import { cn } from "@/lib/utils";

const TYPE_ICON: Record<string, LucideIcon> = {
  lead: UserPlus,
  match: Sparkles,
  active_match: Sparkles,
  activity: CalendarClock,
  followup: CalendarClock,
  calendar: CalendarClock,
  goal: Target,
};
/** Reușita și eroarea au forma lor; informarea păstrează iconița tipului, când tipul are una. */
function toneIcon(tone: NotificationTone, type: string | null | undefined, lead?: LucideIcon): LucideIcon {
  if (tone === "success") return CheckCircle2;
  if (tone === "error") return AlertTriangle;
  const own = type === "lead" && lead ? lead : type ? TYPE_ICON[type] : undefined;
  return own ?? (tone === "info" ? Info : Bell);
}
const TONE_CLASS: Record<NotificationTone, string> = {
  success: "bg-success-foreground text-success",
  error: "bg-danger-tint text-destructive",
  info: "bg-info-foreground text-info",
  neutral: "bg-muted text-muted-foreground",
};

/** Iconița unei notificări: forma și culoarea arată tonul, iar numele lui se citește și de cititoarele de ecran. */
export function NotificationToneIcon({ tone, type, className, leadIcon }: { tone: NotificationTone; type: string | null | undefined; className?: string; leadIcon?: LucideIcon }) {
  const Icon = toneIcon(tone, type, leadIcon);
  return (
    <span data-tone={tone} className={cn("flex shrink-0 items-center justify-center", TONE_CLASS[tone], className)}>
      <Icon className="size-4" aria-hidden />
      {NOTIFICATION_TONE_LABEL[tone] ? <span className="sr-only">{NOTIFICATION_TONE_LABEL[tone]}: </span> : null}
    </span>
  );
}
export { Flame as NotificationLeadFlame };
