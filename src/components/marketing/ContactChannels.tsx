import { Mail, MessageCircle, Phone } from "lucide-react";
import { SocialIcon } from "./SocialIcon";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  CONTACT_PHONE_DISPLAY,
  SOCIAL_CHANNELS,
  socialChannelLabel,
  WHATSAPP_URL,
} from "./structured-data";

/** Canalele de contact directe, randate în HTML-ul de pe server. */
export function ContactChannels() {
  return (
    <div className="lift mt-8 rounded-2xl border border-border bg-card p-5">
      <h2 className="text-sm font-semibold text-navy">Contact direct</h2>
      <p className="icon-rise-host mt-3 flex items-center gap-2 text-sm text-muted-foreground">
        <Phone className="icon-rise size-4 shrink-0 text-navy" aria-hidden />
        <span>
          Telefon / WhatsApp:{" "}
          <a href={`tel:${CONTACT_PHONE}`} className="font-medium text-navy hover:underline">
            {CONTACT_PHONE_DISPLAY}
          </a>
        </span>
      </p>
      <p className="icon-rise-host mt-2 flex items-center gap-2 text-sm text-muted-foreground">
        <Mail className="icon-rise size-4 shrink-0 text-navy" aria-hidden />
        <span>
          Email:{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="break-all font-medium text-navy hover:underline"
          >
            {CONTACT_EMAIL}
          </a>
        </span>
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-rise-host pulse-once inline-flex h-9 items-center justify-center gap-2 rounded-md bg-navy px-4 text-sm font-medium text-navy-foreground transition-colors hover:bg-navy/90"
        >
          <MessageCircle className="icon-rise size-4" aria-hidden />
          Scrie-ne pe WhatsApp
        </a>
        {SOCIAL_CHANNELS.map((channel) => (
          <a
            key={channel.key}
            href={channel.url}
            target="_blank"
            rel="noopener noreferrer"
            className="icon-rise-host inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border px-4 text-sm font-medium text-navy transition-colors hover:bg-muted"
          >
            <SocialIcon channel={channel.key} className="icon-rise size-4" />
            {socialChannelLabel(channel)}
          </a>
        ))}
      </div>
    </div>
  );
}
