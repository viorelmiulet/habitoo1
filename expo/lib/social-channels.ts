/**
 * Habitoo's own social pages (SOC1, SOC2), in the order shown everywhere. The same list as
 * `src/components/marketing/public-identity.ts`; `social-channels.test.ts` keeps the two equal.
 */
export const SOCIAL_CHANNELS = [
  { key: "facebook", name: "Facebook", url: "https://www.facebook.com/profile.php?id=61594347749722" },
  { key: "instagram", name: "Instagram", url: "https://www.instagram.com/habitoo.crm.ai/" },
  { key: "tiktok", name: "TikTok", url: "https://www.tiktok.com/@habitoo.crm.imobil" },
  { key: "google", name: "Google", url: "https://maps.app.goo.gl/jHxfZnVFjqM9ca5r8" },
] as const;
export const socialChannelLabel = (channel: { name: string }) => `Habitoo pe ${channel.name}`;
export const SOCIAL_FOLLOW_LABEL = "Urmărește Habitoo";
