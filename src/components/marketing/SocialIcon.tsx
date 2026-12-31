import { Facebook, Instagram } from "lucide-react";
import type { SocialChannel } from "./public-identity";

/** Iconița unui canal social Habitoo, în culoarea textului din jur. TikTok nu există în lucide, deci este desenat aici. */
export function SocialIcon({ channel, className }: { channel: SocialChannel["key"]; className?: string }) {
  if (channel === "facebook") return <Facebook className={className} aria-hidden />;
  if (channel === "instagram") return <Instagram className={className} aria-hidden />;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  );
}
