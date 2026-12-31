import { SOCIAL_CHANNELS, SOCIAL_FOLLOW_LABEL, socialChannelLabel } from "@/components/marketing/public-identity";
import { SocialIcon } from "@/components/marketing/SocialIcon";

/** Rândul mic „Urmărește Habitoo” de sub tichetele de suport (SOC1): simple linkuri, deschise în filă nouă. */
export function FollowHabitoo() {
  return (
    <p className="mt-8 flex flex-wrap items-center gap-x-1 gap-y-1 text-[13px] text-muted-foreground" data-testid="follow-habitoo">
      <span className="mr-2">{SOCIAL_FOLLOW_LABEL}</span>
      {SOCIAL_CHANNELS.map((channel) => (
        <a
          key={channel.key}
          href={channel.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={socialChannelLabel(channel)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 font-medium text-foreground hover:underline"
        >
          <SocialIcon channel={channel.key} className="size-4" />
          {channel.name}
        </a>
      ))}
    </p>
  );
}
